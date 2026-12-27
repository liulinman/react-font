export type Task = 1 | 2;
export type Question = {
  source: "generated" | "own";
  title: string;
  prompt: string;
  chart?: { title: string; labels: string[]; series: { name: string; values: number[] }[]; unit: string };
  table?: string;
  img?: string;
};
export type Criterion = { score?: number; quote: string; why: string; rewrite: string };
export type Feedback = { priority: string; feedback: Criterion[]; score?: number }; // 四项按 PRD 顺序，quote 必须为原文连续片段，遗漏可空
export type Evaluation = {
  tasks: Partial<Record<Task, Feedback>>;
  score?: number;
  errors?: Partial<Record<Task, string>>;
};
export type Attempt = {
  id: string;
  mode: 1 | 2 | 3;
  task: Task;
  title: string;
  qs: Partial<Record<Task, Question>>;
  answers: Record<Task, string>;
  ai: boolean;
  rewrite: boolean;
  previous?: Record<Task, string>;
  parentId?: string;
  version: number;
  started: number;
  end: number | null;
  submitted: number | null;
  status: "writing" | "saved" | "pending" | "ready" | "failed";
  timeout: boolean;
  evaluation?: Evaluation;
  error?: string;
  serverNow: number;
};
export type Summary = Pick<
  Attempt,
  "id" | "mode" | "title" | "status" | "started" | "submitted" | "rewrite" | "end" | "version"
> & { score?: number };
