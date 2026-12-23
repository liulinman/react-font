import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { attemptAudioBuffer } from "./attemptAudioBuffer";
import type { Attempt } from "./types";

type AudioBuffer = ReturnType<typeof attemptAudioBuffer>;

type Options = {
  attempt: Attempt | null;
  update: (event: string, extra?: Record<string, unknown>) => Promise<Attempt>;
  onPartChange: (part: number) => void;
  setError: (message: string) => void;
};

type Playback = {
  index: number;
  end: number;
  phase: "starting" | "playing" | "advancing";
  src?: string;
};

function audioSegments(attempt: Attempt | null) {
  const sections = attempt?.material.sections ?? [];
  if (sections.some(({ audioCount }) => !Number.isInteger(audioCount) || audioCount < 1))
    return [];
  return sections.flatMap(({ part, audioCount, audioVolumes }) =>
    Array.from({ length: audioCount }, (_, i) => {
      const gain = audioVolumes?.[i] ?? 1;
      return { part, volume: gain > 0 && gain <= 1 ? gain : 1 };
    }),
  );
}

export function useAttemptAudio(options: Options) {
  const { attempt, update, setError } = options;
  const id = attempt?.id;
  const segments = audioSegments(attempt);
  const parts = segments.map((segment) => segment.part);
  const count = parts.length;
  const media = useRef<HTMLAudioElement>(null);
  const latest = useRef(options);
  const active = useRef<Playback | null>(null);
  const buffer = useRef<AudioBuffer | null>(null);
  const [primed, setPrimed] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [failure, setFailure] = useState<{ index: number; message: string }>();
  const audioError = id && !count ? "材料缺少音频，暂时无法播放" : failure?.message ?? "";
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [position, setPosition] = useState<number>();
  const segmentIndex = position ?? Math.max(0, Math.min(attempt?.played ?? 0, count - 1));
  const audioReady = !!id && count > 0 && primed && (!!attempt?.result || (!audioError && !buffering));

  useLayoutEffect(() => {
    latest.current = options;
  });

  function prime(clips: AudioBuffer, index: number, end: number) {
    setFailure(undefined);
    setPrimed(false);
    void Promise.resolve(clips.read(index, end)).then(
      () => { if (buffer.current === clips) setPrimed(true); },
      error => {
        if (buffer.current === clips)
          setFailure({ index, message: error instanceof Error ? error.message : "音频加载失败" });
      },
    );
  }

  function retryAudio() {
    const clips = buffer.current;
    if (!clips || !failure) return;
    clips.invalidate(failure.index);
    prime(clips, failure.index, failure.index + 1);
  }

  // Start at the saved position. Reviewing answers needs no audio until the
  // learner selects a part. Progress saves must never reset the download window.
  useLayoutEffect(() => {
    if (!id || !count) return;
    const el = media.current;
    const clips = attemptAudioBuffer(id);
    buffer.current = clips;
    const current = latest.current.attempt!;
    if (current.result) setPrimed(true);
    else prime(clips, Math.max(0, Math.min(current.played, count - 1)), count);
    return () => {
      buffer.current = null;
      active.current = null;
      if (el?.hasAttribute("src")) {
        el.pause();
        el.removeAttribute("src");
        el.defaultPlaybackRate = 1;
        el.load();
      }
      clips.dispose();
      setPrimed(false);
      setBuffering(false);
      setFailure(undefined);
      setPlaying(false);
      setSlow(false);
      setPosition(undefined);
    };
  }, [id, count]);

  const stop = useCallback(() => {
    if (active.current && latest.current.attempt?.result) buffer.current?.cancelPending();
    active.current = null;
    media.current?.pause();
    setBuffering(false);
    setPlaying(false);
  }, []);

  const interrupt = useCallback(() => {
    const { attempt: current, update: send } = latest.current;
    if (!current || (!active.current && current.status === "ready")) return;
    stop();
    if (current.result) return;
    void send("interrupt").catch(() => {});
  }, [stop]);

  useLayoutEffect(() => {
    const hidden = () => {
      if (document.hidden && latest.current.attempt?.mode === "simulation") interrupt();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", interrupt);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", interrupt);
    };
  }, [interrupt]);

  function playbackFailed(error: unknown) {
    interrupt();
    setError(error instanceof Error ? error.message : "音频播放中断，请重试");
  }

  function sourceFailed(index: number, message = "音频无法播放，请重新加载") {
    interrupt();
    setFailure({ index, message });
  }

  async function playAt(run: Playback, index: number, resume = false) {
    const el = media.current;
    const clips = buffer.current;
    if (active.current !== run || !el || !clips) return;
    const previous = run.phase === "advancing" ? parts[run.index] : undefined;
    run.phase = "starting";
    run.index = index;
    run.src = undefined;
    const next = clips.read(index, run.end);
    if (typeof next === "string") run.src = next;
    else {
      setBuffering(true);
      try {
        run.src = await next;
      } catch (error) {
        if (active.current === run)
          sourceFailed(index, error instanceof Error ? error.message : "音频加载失败");
        return;
      }
      if (active.current !== run) return;
      setBuffering(false);
    }
    // A saved "playing" attempt may have been opened in a different session.
    if (!resume || el.src !== run.src || el.ended || el.currentTime <= 0)
      el.src = run.src;
    // A speed change may have completed during the segment-ended request.
    el.volume = segments[index].volume;
    el.playbackRate = attempt?.result ? 1 : el.defaultPlaybackRate;
    try {
      await el.play();
    } catch (error) {
      if (active.current !== run) return;
      if (error instanceof Error && error.name === "NotSupportedError") sourceFailed(index);
      else playbackFailed(new Error("浏览器未能播放音频，请重试"));
      return;
    }
    if (active.current !== run) return;
    run.phase = "playing";
    setPosition(index);
    setPlaying(true);
    if (!attempt?.result && parts[index] !== previous)
      latest.current.onPartChange(parts[index]);
  }

  async function start() {
    if (!attempt || attempt.result || !audioReady || active.current ||
        !["ready", "playing"].includes(attempt.status)) return;
    const run: Playback = { index: segmentIndex, end: count, phase: "starting" };
    active.current = run;
    const resume = attempt.status === "playing";
    try {
      const current = await update(resume ? "resume" : "start");
      if (active.current !== run) return;
      if (current.status !== "playing" || current.played >= count) return stop();
      await playAt(run, current.played, resume && current.mode === "training");
    } catch (error) {
      if (active.current !== run) return;
      stop();
      throw error;
    }
  }

  async function ended() {
    const run = active.current;
    if (!attempt || !run || run.phase !== "playing") return;
    run.phase = "advancing";
    try {
      if (!attempt.result && attempt.status === "playing" && run.index === attempt.played)
        await update("segment-ended", { index: run.index });
      // A pause, submission or record change can happen while the save is queued.
      if (active.current !== run) return;
      if (run.index + 1 < run.end) await playAt(run, run.index + 1);
      else stop();
    } catch (error) {
      if (active.current === run) playbackFailed(error);
    }
  }

  const training = attempt?.mode === "training" && !attempt.result && attempt.status !== "ready";
  async function replay() {
    if (!training || !audioReady) return;
    stop();
    const run: Playback = { index: segmentIndex, end: count, phase: "starting" };
    active.current = run;
    try {
      await update("assist", { replay: true });
      await playAt(run, segmentIndex);
    } catch (error) {
      if (active.current !== run) return;
      stop();
      throw error;
    }
  }

  async function toggleSlow() {
    const el = media.current;
    if (!training || !el || !audioReady) return;
    await update("assist", { slow: !slow });
    if (media.current !== el || latest.current.attempt?.result) return;
    setSlow(!slow);
    el.defaultPlaybackRate = slow ? 1 : 0.8;
    el.playbackRate = el.defaultPlaybackRate;
  }

  async function reviewPart(part: number) {
    const index = parts.indexOf(part);
    if (!attempt?.result || !audioReady || index < 0) return;
    stop();
    if (failure) {
      buffer.current?.invalidate(failure.index);
      setFailure(undefined);
    }
    const run: Playback = { index, end: parts.lastIndexOf(part) + 1, phase: "starting" };
    active.current = run;
    await playAt(run, index);
  }

  const simulation = attempt?.mode === "simulation" && !attempt.result;
  const audioProps = {
    ref: media,
    onEnded: ended,
    onPlay() {
      if (!active.current) media.current?.pause();
    },
    onPause() {
      const el = media.current;
      if (active.current?.phase !== "playing" || !el?.paused || el.ended) return;
      if (simulation) interrupt();
      else stop();
    },
    onSeeking() {
      if (simulation && active.current) interrupt();
    },
    onRateChange() {
      if (simulation && active.current && media.current?.playbackRate !== 1) interrupt();
    },
    onError() {
      const run = active.current;
      if (!run?.src) return;
      if (media.current?.src === run.src) sourceFailed(run.index);
      else playbackFailed(new Error("音频播放中断，答案保留。可恢复播放，本次标记为中断。"));
    },
  };

  return {
    audioProps,
    audioReady,
    audioError,
    retryAudio,
    buffering,
    playing,
    slow,
    playingPart: parts[segmentIndex],
    segmentIndex,
    start,
    pause: () => { if (training) stop(); },
    replay,
    toggleSlow,
    reviewPart,
    stop,
  };
}
