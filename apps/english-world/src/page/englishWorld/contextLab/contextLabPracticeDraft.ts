import type { ContextLabTask } from "../types/learning";

export type ContextLabPracticeDraft = {
  version: 1;
  taskId: number;
  content: string;
  answers: Record<string, number>;
  elapsedSeconds: number;
  updatedAt: number;
};

const STORAGE_PREFIX = "context-lab:practice-draft:v1";

export const contextLabPracticeDraftStorageKey = (taskId: number) =>
  `${STORAGE_PREFIX}:${taskId}`;

export function contextLabPracticeDraftContent(task: ContextLabTask) {
  return JSON.stringify({
    articleExerciseId: task.articleExerciseId ?? task.taskId,
    questions: (task.questions ?? []).map(
      (question, index) => question.id || `q-${index}`,
    ),
  });
}

export function createContextLabPracticeDraft(
  task: ContextLabTask,
  answers: Record<string, number>,
  elapsedSeconds: number,
): ContextLabPracticeDraft {
  return {
    version: 1,
    taskId: task.taskId,
    content: contextLabPracticeDraftContent(task),
    answers: { ...answers },
    elapsedSeconds: Math.max(0, Math.floor(elapsedSeconds)),
    updatedAt: Date.now(),
  };
}

export function restoreContextLabPracticeDraft(
  raw: string | null,
  task: ContextLabTask,
): ContextLabPracticeDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ContextLabPracticeDraft>;
    if (
      value.version !== 1 ||
      value.taskId !== task.taskId ||
      value.content !== contextLabPracticeDraftContent(task) ||
      !value.answers ||
      typeof value.answers !== "object" ||
      typeof value.elapsedSeconds !== "number" ||
      !Number.isFinite(value.elapsedSeconds) ||
      value.elapsedSeconds < 0
    ) {
      return null;
    }

    const answers: Record<string, number> = {};
    (task.questions ?? []).forEach((question, index) => {
      const key = question.id || `q-${index}`;
      const selected = value.answers?.[key];
      if (
        typeof selected === "number" &&
        Number.isInteger(selected) &&
        selected >= 0 &&
        selected < question.options.length
      ) {
        answers[key] = selected;
      }
    });

    return {
      version: 1,
      taskId: task.taskId,
      content: value.content,
      answers,
      elapsedSeconds: Math.floor(value.elapsedSeconds),
      updatedAt:
        typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt)
          ? value.updatedAt
          : 0,
    };
  } catch {
    return null;
  }
}

export function readContextLabPracticeDraft(
  task: ContextLabTask,
): ContextLabPracticeDraft | null {
  try {
    return restoreContextLabPracticeDraft(
      localStorage.getItem(contextLabPracticeDraftStorageKey(task.taskId)),
      task,
    );
  } catch {
    // Browser storage may be unavailable (private mode, quota, SSR).
    return null;
  }
}

export function writeContextLabPracticeDraft(
  draft: ContextLabPracticeDraft,
): boolean {
  try {
    localStorage.setItem(
      contextLabPracticeDraftStorageKey(draft.taskId),
      JSON.stringify(draft),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearContextLabPracticeDraft(taskId: number) {
  try {
    localStorage.removeItem(contextLabPracticeDraftStorageKey(taskId));
  } catch {
    // Ignore unavailable storage so submitting or discarding still works in memory.
  }
}

export function hasContextLabPracticeDraft(taskId: number): boolean {
  try {
    return localStorage.getItem(contextLabPracticeDraftStorageKey(taskId)) !== null;
  } catch {
    return false;
  }
}
