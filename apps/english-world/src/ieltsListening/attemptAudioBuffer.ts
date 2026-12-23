import { audioFetch } from "@/aiListening/api";

const MAX_DOWNLOADS = 3;
const WINDOW_SIZE = 6;

type Job = {
  index: number;
  resolve: (url: string) => void;
  reject: (error: unknown) => void;
};

// A visit owns its Blob URLs. Saves change the revision, not the recordings.
export function attemptAudioBuffer(id: string) {
  const urls = new Map<number, string>();
  const requests = new Map<number, Promise<string>>();
  const queue: Job[] = [];
  const active = new Map<AbortController, number>();
  let visit = 0;
  let disposed = false;

  async function download(job: Job) {
    const controller = new AbortController();
    active.set(controller, job.index);
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const blob = await audioFetch(
        `/ielts-listening/attempts/${encodeURIComponent(id)}/audio/${job.index}`,
        undefined,
        controller.signal,
      );
      if (controller.signal.aborted) throw new Error("音频加载超时，请重试");
      const url = URL.createObjectURL(blob);
      urls.set(job.index, url);
      job.resolve(url);
    } catch (error) {
      job.reject(controller.signal.aborted ? new Error("音频加载超时，请重试") : error);
    } finally {
      window.clearTimeout(timeout);
      active.delete(controller);
      pump();
    }
  }

  function pump() {
    while (!disposed && active.size < MAX_DOWNLOADS && queue.length) void download(queue.shift()!);
  }

  function enqueue(index: number) {
    if (requests.has(index)) return;
    const pending = new Promise<string>((resolve, reject) => {
      queue.push({ index, resolve, reject });
    });
    // A failed prefetch belongs to its own segment. Only surface it if the
    // listener reaches that segment; keep earlier playable clips intact.
    void pending.catch(() => {});
    requests.set(index, pending);
  }

  function read(index: number, end: number) {
    enqueue(index);
    const queued = queue.findIndex((job) => job.index === index);
    if (queued > 0) queue.unshift(...queue.splice(queued, 1));
    pump();
    // An immediately cancelled visit only starts its first request.
    const current = visit;
    void Promise.resolve().then(() => {
      if (disposed || current !== visit) return;
      for (let i = index + 1; i < Math.min(end, index + WINDOW_SIZE); i++) enqueue(i);
      pump();
    });
    return urls.get(index) ?? requests.get(index)!;
  }

  function invalidate(index: number) {
    const url = urls.get(index);
    if (url) URL.revokeObjectURL(url);
    urls.delete(index);
    requests.delete(index);
  }

  function cancelPending() {
    visit++;
    active.forEach((index, controller) => {
      requests.delete(index);
      controller.abort();
    });
    queue.splice(0).forEach((job) => {
      requests.delete(job.index);
      job.reject(new Error("音频加载已取消"));
    });
  }

  function dispose() {
    disposed = true;
    cancelPending();
    urls.forEach((url) => URL.revokeObjectURL(url));
    urls.clear();
    requests.clear();
  }

  return { read, invalidate, cancelPending, dispose };
}
