import { useLayoutEffect } from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { audioFetch } from "@/aiListening/api";
import { useAttemptAudio } from "./useAttemptAudio";
import type { Attempt } from "./types";

vi.mock("@/aiListening/api", () => ({ audioFetch: vi.fn() }));

const blob = new Blob(["audio"], { type: "audio/mpeg" });
function record(overrides: Partial<Attempt> = {}): Attempt {
  return {
    id: "A",
    revision: 0,
    mode: "training",
    status: "ready",
    played: 0,
    interrupted: false,
    assists: { replays: 0, slow: false },
    answers: {},
    flags: [],
    result: null,
    material: {
      id: "material",
      title: "Listening",
      source: "AI",
      status: "ready",
      requestedParts: [1, 2, 3, 4],
      completedParts: 4,
      sections: [2, 1, 2, 1].map((audioCount, i) => ({
        part: i + 1, title: "Part", audioCount, groups: [],
      })),
    },
    ...overrides,
  };
}

function pending<T>() {
  let finish!: (value: T) => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<T>((resolve, reject) => { finish = resolve; fail = reject; });
  return { promise, finish, fail };
}

function mount(initial = record()) {
  let attempt = initial;
  let playback: ReturnType<typeof useAttemptAudio>;
  const onPartChange = vi.fn();
  const setError = vi.fn();
  const update = vi.fn(async (event: string, extra?: Record<string, unknown>) => {
    if (event === "start") attempt = { ...attempt, status: "playing" };
    if (event === "segment-ended") {
      expect(extra?.index).toBe(attempt.played);
      const played = attempt.played + 1;
      attempt = { ...attempt, played, status: played === 6 ? "checking" : "playing" };
    }
    if (event === "interrupt") attempt = { ...attempt, interrupted: true };
    view.rerender(<Player />);
    return attempt;
  });
  function Player() {
    const value = useAttemptAudio({ attempt, update, setError, onPartChange });
    useLayoutEffect(() => { playback = value; });
    return <audio key={attempt.id} {...value.audioProps} />;
  }
  const view = render(<Player />);
  return {
    get playback() { return playback; },
    get audio() { return view.container.querySelector("audio")!; },
    get attempt() { return attempt; },
    update, setError, onPartChange,
    change(next: Attempt) { attempt = next; view.rerender(<Player />); },
    ready: () => waitFor(() => expect(playback.audioReady).toBe(true)),
    ended: async () => act(async () => { fireEvent.ended(view.container.querySelector("audio")!); }),
  };
}

describe("IELTS attempt audio", () => {
  beforeEach(() => {
    vi.mocked(audioFetch).mockReset().mockResolvedValue(blob);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    let track = 0;
    URL.createObjectURL = vi.fn(() => `blob:track-${track++}`);
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("applies each speaker's gain and resets it for an unmarked recording", async () => {
    const attempt = record();
    attempt.material.sections[0].audioVolumes = [0.42, 1];
    attempt.material.sections[1].audioVolumes = [0.42];
    const player = mount(attempt);
    await player.ready();
    await act(player.playback.start);
    expect(player.audio.volume).toBeCloseTo(0.42);
    await player.ended();
    expect(player.audio.volume).toBe(1);
    await player.ended();
    expect(player.audio.volume).toBeCloseTo(0.42);
    await player.ended();
    expect(player.audio.volume).toBe(1);
  });

  it("blocks incomplete recordings without requesting any audio", async () => {
    const incomplete = record();
    incomplete.material.sections[2].audioCount = 0;
    const player = mount(incomplete);
    expect(player.playback.audioError).toBe("材料缺少音频，暂时无法播放");
    expect(player.playback.audioReady).toBe(false);
    expect(audioFetch).not.toHaveBeenCalled();
    player.change(record());
    await player.ready();
    expect(player.playback.audioError).toBe("");
  });

  it("fills freed slots without waiting for a batch and plays in source order", async () => {
    const tracks = Array.from({ length: 6 }, () => pending<Blob>());
    vi.mocked(audioFetch).mockImplementation(path => tracks[Number(path.split("/").at(-1))].promise);
    const player = mount();
    await act(async () => {});
    expect(audioFetch).toHaveBeenCalledTimes(3);
    for (const [completed, index] of [2, 3, 4, 5, 1].entries()) {
      await act(async () => { tracks[index].finish(blob); });
      expect(audioFetch).toHaveBeenCalledTimes(Math.min(completed + 4, 6));
      expect(player.playback.audioReady).toBe(false);
    }
    await act(player.playback.start);
    expect(player.update).not.toHaveBeenCalled();
    await act(async () => { tracks[0].finish(blob); });
    await player.ready();
    await act(player.playback.start);
    // Object URLs are allocated in completion order, playback follows segment IDs.
    for (const urlIndex of [5, 4, 0, 1, 2, 3]) {
      expect(player.audio.src).toBe(`blob:track-${urlIndex}`);
      await player.ended();
    }
    expect(player.onPartChange.mock.calls).toEqual([[1], [2], [3], [4]]);
  });

  it("starts with just the first segment and waits for the next without skipping", async () => {
    const second = pending<Blob>();
    const later = pending<Blob>();
    vi.mocked(audioFetch).mockImplementation(path =>
      path.endsWith("/0") ? Promise.resolve(blob) : path.endsWith("/1") ? second.promise : later.promise);
    const player = mount(record({ mode: "simulation" }));
    await act(async () => {});
    expect(player.playback.audioReady).toBe(true);
    expect(player.audio.play).not.toHaveBeenCalled();
    await act(player.playback.start);
    expect(player.audio.src).toBe("blob:track-0");
    await player.ended();
    expect(player.playback.buffering).toBe(true);
    expect(player.attempt.played).toBe(1);
    await player.ended();
    expect(player.update).toHaveBeenCalledTimes(2);
    await act(async () => { second.finish(blob); });
    expect(player.playback.buffering).toBe(false);
    expect(player.audio.src).toBe("blob:track-1");
    expect(player.attempt.interrupted).toBe(false);
  });

  it("limits prefetching to a six-segment window with three concurrent GETs", async () => {
    const attempt = record();
    for (const section of attempt.material.sections) section.audioCount = 16;
    let inFlight = 0;
    let peak = 0;
    vi.mocked(audioFetch).mockImplementation(async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await Promise.resolve();
      inFlight--;
      return blob;
    });
    const player = mount(attempt);
    await player.ready();
    expect(peak).toBe(3);
    expect(audioFetch).toHaveBeenCalledTimes(6);
    await act(player.playback.start);
    await player.ended();
    expect(vi.mocked(audioFetch).mock.calls.map(([path, body]) => [path, body])).toEqual(
      Array.from({ length: 7 }, (_, i) => [`/ielts-listening/attempts/A/audio/${i}`, undefined]),
    );
    cleanup();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(7);
    expect(new Set(vi.mocked(URL.revokeObjectURL).mock.calls.map(([url]) => url)).size).toBe(7);
  });

  it("waits to surface a failed prefetch until it is needed and retries only that segment", async () => {
    vi.mocked(audioFetch).mockResolvedValueOnce(blob).mockRejectedValueOnce(new Error("下载中断"));
    const player = mount(record({ mode: "simulation" }));
    await player.ready();
    expect(player.playback.audioError).toBe("");
    await act(player.playback.start);
    await player.ended();
    expect(player.playback.audioError).toBe("下载中断");
    expect(player.playback.audioReady).toBe(false);
    expect(player.attempt.interrupted).toBe(true);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    act(player.playback.retryAudio);
    await player.ready();
    expect(player.playback.audioError).toBe("");
    expect(audioFetch).toHaveBeenCalledTimes(7);
    expect(audioFetch).toHaveBeenLastCalledWith("/ielts-listening/attempts/A/audio/1", undefined, expect.any(AbortSignal));
    expect(player.audio.play).toHaveBeenCalledTimes(1);
    await act(player.playback.start);
    expect(player.audio.src).toBe("blob:track-5");
    await player.ended();
    expect(player.audio.src).toBe("blob:track-1");
  });

  it("can pause during buffering without a late response reviving playback", async () => {
    const second = pending<Blob>();
    vi.mocked(audioFetch).mockResolvedValueOnce(blob).mockReturnValueOnce(second.promise);
    const player = mount();
    await player.ready();
    await act(player.playback.start);
    await player.ended();
    expect(player.playback.buffering).toBe(true);
    act(player.playback.pause);
    expect(player.playback.buffering).toBe(false);
    await act(async () => { second.finish(blob); });
    expect(player.audio.play).toHaveBeenCalledTimes(1);
    await act(player.playback.start);
    expect(player.audio.play).toHaveBeenCalledTimes(2);
    expect(player.audio.src).toBe("blob:track-5");
  });

  it("cancels downloads and ignores late responses when changing attempts", async () => {
    const first = pending<Blob>();
    vi.mocked(audioFetch).mockReturnValueOnce(first.promise);
    const player = mount();
    const signal = vi.mocked(audioFetch).mock.calls[0][2]!;
    player.change(record({ id: "B" }));
    expect(signal.aborted).toBe(true);
    await player.ready();
    await act(async () => { first.finish(blob); });
    expect(audioFetch).toHaveBeenCalledTimes(7);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(6);
    expect(player.setError).not.toHaveBeenCalled();
  });

  it("clears the old source and resumes training at the new attempt's recorded part", async () => {
    const player = mount();
    await player.ready();
    await act(player.playback.start);
    const old = player.audio;
    old.currentTime = 11;
    player.change(record({ id: "B", status: "playing", played: 3 }));
    expect(old.hasAttribute("src")).toBe(false);
    expect(old.pause).toHaveBeenCalled();
    expect(old.load).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(6);
    await player.ready();
    expect(player.playback.playingPart).toBe(3);
    expect(player.playback.segmentIndex).toBe(3);
    await act(player.playback.start);
    expect(vi.mocked(audioFetch).mock.calls.slice(6).map(([path]) => path)).toEqual(
      [3, 4, 5].map(i => `/ielts-listening/attempts/B/audio/${i}`),
    );
    expect(player.audio.src).toBe("blob:track-6");
    expect(player.onPartChange.mock.calls).toEqual([[1], [3]]);
    fireEvent.ended(old);
    fireEvent.error(old);
    expect(player.update.mock.calls).toEqual([["start"], ["resume"]]);
    expect(player.playback.playing).toBe(true);
  });

  it("does not revive playback when an old play promise resolves late", async () => {
    const first = pending<void>();
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValueOnce(first.promise);
    const player = mount();
    await player.ready();
    let started!: Promise<void>;
    await act(async () => { started = player.playback.start(); });
    expect(player.audio.play).toHaveBeenCalledOnce();
    player.change(record({ id: "B" }));
    await player.ready();
    await act(async () => { first.finish(); await started; });
    expect(player.playback.playing).toBe(false);
    expect(player.onPartChange).not.toHaveBeenCalled();
    expect(player.setError).not.toHaveBeenCalled();
  });

  it("advances once per segment, follows part boundaries, and stops for checking", async () => {
    const player = mount(record({ mode: "simulation" }));
    await player.ready();
    await act(player.playback.start);
    await act(player.playback.start);
    await act(player.playback.replay);
    await act(player.playback.toggleSlow);
    act(player.playback.pause);
    expect(player.playback.playing).toBe(true);
    expect(player.update.mock.calls).toEqual([["start"]]);
    for (let i = 0; i < 6; i++) {
      expect(player.playback.segmentIndex).toBe(i);
      expect(player.playback.playingPart).toBe([1, 1, 2, 3, 3, 4][i]);
      await player.ended();
    }
    expect(player.onPartChange.mock.calls).toEqual([[1], [2], [3], [4]]);
    expect(player.attempt.status).toBe("checking");
    expect(player.playback.playing).toBe(false);
    await act(player.playback.start);
    expect(player.audio.play).toHaveBeenCalledTimes(6);
    expect(audioFetch).toHaveBeenCalledTimes(6);
    expect(player.update).toHaveBeenCalledTimes(7);
  });

  it("preserves pause position, records training aids and keeps the speed across segments", async () => {
    const player = mount();
    await player.ready();
    await act(player.playback.start);
    player.audio.currentTime = 9;
    act(player.playback.pause);
    expect(player.playback.playing).toBe(false);
    const source = vi.spyOn(player.audio, "src", "set");
    await act(player.playback.start);
    expect(source).not.toHaveBeenCalled();
    await act(player.playback.toggleSlow);
    expect(player.audio.playbackRate).toBe(0.8);
    await act(player.playback.replay);
    expect(source).toHaveBeenCalledWith("blob:track-0");
    await player.ended();
    expect(player.audio.playbackRate).toBe(0.8);
    expect(player.update.mock.calls).toEqual([
      ["start"], ["resume"], ["assist", { slow: true }], ["assist", { replay: true }],
      ["segment-ended", { index: 0 }],
    ]);
  });

  it("does not restart or duplicate a pending segment when paused", async () => {
    const transition = pending<Attempt>();
    const player = mount();
    await player.ready();
    await act(player.playback.start);
    player.update.mockReturnValueOnce(transition.promise);
    await player.ended();
    fireEvent.pause(player.audio);
    await player.ended();
    expect(player.playback.playing).toBe(true);
    expect(player.update).toHaveBeenCalledTimes(2);
    act(player.playback.pause);
    await act(async () => { transition.finish(record({ played: 1, status: "playing" })); });
    expect(player.audio.play).toHaveBeenCalledOnce();
    expect(player.playback.playing).toBe(false);
  });

  it("marks simulation interruptions on tab hide, seeking and failed media playback", async () => {
    const player = mount(record({ mode: "simulation" }));
    await player.ready();
    await act(player.playback.start);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(player.playback.playing).toBe(false);
    expect(player.attempt.interrupted).toBe(true);
    hidden.mockRestore();
    await act(player.playback.start);
    fireEvent.seeking(player.audio);
    await act(player.playback.start);
    fireEvent.error(player.audio);
    expect(player.playback.audioError).toBeTruthy();
    expect(player.playback.audioReady).toBe(false);
    expect(player.update.mock.calls).toEqual([
      ["start"], ["interrupt"], ["resume"], ["interrupt"], ["resume"], ["interrupt"],
    ]);
  });

  it("cancels a slow review part on selection change and leaves the next part playable", async () => {
    const player = mount(record({
      status: "submitted", played: 6, result: { items: [], score: 0, total: 40, sections: [] },
    }));
    const old = pending<Blob>();
    vi.mocked(audioFetch).mockReturnValueOnce(old.promise);
    await act(async () => { void player.playback.reviewPart(1); });
    expect(player.playback.buffering).toBe(true);
    await act(async () => { await player.playback.reviewPart(2); });
    expect(vi.mocked(audioFetch).mock.calls[0][2]?.aborted).toBe(true);
    expect(player.playback.buffering).toBe(false);
    expect(player.playback.playingPart).toBe(2);
    await act(async () => { old.finish(blob); });
    expect(player.audio.play).toHaveBeenCalledTimes(1);
    expect(player.update).not.toHaveBeenCalled();
    expect(player.playback.audioError).toBe("");
  });

  it("interrupts simulation while buffering and ignores the old response", async () => {
    const second = pending<Blob>();
    vi.mocked(audioFetch).mockResolvedValueOnce(blob).mockReturnValueOnce(second.promise);
    const player = mount(record({ mode: "simulation" }));
    await player.ready();
    await act(player.playback.start);
    await player.ended();
    expect(player.playback.buffering).toBe(true);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    hidden.mockRestore();
    await act(async () => { second.finish(blob); });
    expect(player.playback.playing).toBe(false);
    expect(player.playback.buffering).toBe(false);
    expect(player.audio.play).toHaveBeenCalledTimes(1);
    expect(player.attempt.interrupted).toBe(true);
    await act(player.playback.start);
    expect(player.audio.src).toBe("blob:track-5");
    expect(player.attempt.played).toBe(1);
  });

  it("replays only the chosen part without updating submitted records", async () => {
    const player = mount(record({
      status: "submitted", played: 6, result: { items: [], score: 0, total: 40, sections: [] },
    }));
    await player.ready();
    expect(audioFetch).not.toHaveBeenCalled();
    await act(async () => { await player.playback.reviewPart(3); });
    expect(vi.mocked(audioFetch).mock.calls.map(([path]) => path)).toEqual(
      [3, 4].map(i => `/ielts-listening/attempts/A/audio/${i}`),
    );
    expect(player.audio.src).toBe("blob:track-0");
    await player.ended();
    expect(player.audio.src).toBe("blob:track-1");
    await player.ended();
    expect(player.playback.playing).toBe(false);
    expect(player.audio.play).toHaveBeenCalledTimes(2);
    await act(async () => { await player.playback.reviewPart(1); });
    act(player.playback.stop);
    await player.ended();
    expect(player.audio.play).toHaveBeenCalledTimes(3);
    expect(player.update).not.toHaveBeenCalled();
    expect(player.onPartChange).not.toHaveBeenCalled();
  });
});
