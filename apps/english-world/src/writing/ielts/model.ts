import type { Task, Attempt, Question, Criterion } from "./types";
import { ReadOutlined, EditOutlined, BarChartOutlined } from "@ant-design/icons";
export const modes = {
  1: { label: "小作文", type: "Task 1", time: 20, min: 150, Icon: BarChartOutlined },
  2: { label: "大作文", type: "Task 2", time: 40, min: 250, Icon: EditOutlined },
  3: { label: "完整模拟", type: "Task 1 + 2", time: 60, min: 0, Icon: ReadOutlined },
};
export const taskIds = (mode: Attempt["mode"]): Task[] => (mode === 3 ? [1, 2] : [mode]);
export const wordCount = (text: string) =>
  (text?.match(/[a-zA-Z0-9]+(?:[’'-][a-zA-Z0-9]+)*/g) || []).length;
export const stamp = (time: number) =>
  new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(time);
export const timeText = (s: number) =>
  [Math.floor(s / 60), s % 60].map((i) => String(i).padStart(2, "0")).join(":");
export function validateQuestion(task: Task, q?: Question) {
  if (!q) return "请先生成 Task " + task + " 的题目，或切换为自带题目。";
  if (!q.prompt.trim()) return "请先粘贴英文题目。";
  if (q.prompt.length > 2000) return "英文题目最多 2000 个字符。";
  if (task === 1 && !q.chart && !q.img && !q.table?.trim()) return "小作文请补充题图、数据表或图意说明。";
  if ((q.table?.length ?? 0) > 4000) return "数据表或图意说明最多 4000 个字符。";
  return "";
}
export function quoteRanges(text: string, feedback: Criterion[], current: number) {
  // Prefer the selected evidence if two criteria cite overlapping sentences.
  const candidates = feedback
    .map(({ quote }, id) => ({ quote, id, index: text.indexOf(quote) }))
    .filter((x) => x.quote.trim() && x.index >= 0)
    .sort((a, b) => Number(b.id === current) - Number(a.id === current));
  const ranges: typeof candidates = [];
  for (const x of candidates) {
    if (ranges.every((y) => x.index + x.quote.length <= y.index || y.index + y.quote.length <= x.index))
      ranges.push(x);
  }
  return ranges.sort((a, b) => a.index - b.index);
}
