import { describe, expect, it } from "vitest";
import type { ContextLabTask } from "../types/learning";
import {
  clearContextLabPracticeDraft,
  createContextLabPracticeDraft,
  hasContextLabPracticeDraft,
  readContextLabPracticeDraft,
  restoreContextLabPracticeDraft,
  writeContextLabPracticeDraft,
} from "./contextLabPracticeDraft";

const task: ContextLabTask = {
  id: 7,
  taskId: 7,
  status: "succeeded",
  sourceType: "custom",
  words: ["fragile"],
  articleExerciseId: 99,
  article: "A short article.",
  questions: [
    { id: "q1", stem: "What does fragile mean?", options: ["Easy to break", "Fast"] },
    { id: "q2", stem: "Pick a word", options: ["steady", "recover"] },
  ],
};

describe("context lab practice draft", () => {
  it("round-trips answers and elapsed time for the same practice pack", () => {
    const draft = createContextLabPracticeDraft(task, { q1: 0, q2: 1 }, 83.7);
    const restored = restoreContextLabPracticeDraft(JSON.stringify(draft), task);

    expect(restored?.answers).toEqual({ q1: 0, q2: 1 });
    expect(restored?.elapsedSeconds).toBe(83);
  });

  it("rejects drafts from a different or regenerated practice pack", () => {
    const draft = createContextLabPracticeDraft(task, { q1: 0 }, 10);
    const regenerated = {
      ...task,
      questions: [{ id: "q1", stem: "Changed stem", options: ["A", "B", "C"] }],
    };

    expect(restoreContextLabPracticeDraft(JSON.stringify(draft), regenerated)).toBeNull();
    expect(restoreContextLabPracticeDraft("{broken", task)).toBeNull();
    expect(restoreContextLabPracticeDraft(null, task)).toBeNull();
  });

  it("filters answers that no longer match a valid option index", () => {
    const draft = { ...createContextLabPracticeDraft(task, {}, 0), answers: { q1: 9, q2: 0, ghost: 1 } };

    expect(restoreContextLabPracticeDraft(JSON.stringify(draft), task)?.answers).toEqual({ q2: 0 });
  });

  it("persists drafts in local storage per task and clears them on demand", () => {
    window.localStorage.clear();
    const draft = createContextLabPracticeDraft(task, { q1: 1 }, 12);

    expect(writeContextLabPracticeDraft(draft)).toBe(true);
    expect(hasContextLabPracticeDraft(task.taskId)).toBe(true);
    expect(readContextLabPracticeDraft(task)?.answers).toEqual({ q1: 1 });

    clearContextLabPracticeDraft(task.taskId);
    expect(hasContextLabPracticeDraft(task.taskId)).toBe(false);
    expect(readContextLabPracticeDraft(task)).toBeNull();
  });
});
