import type { Node as DocNode } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";
import { closeHistory } from "prosemirror-history";
import type { ProofIssue } from "./journalApi";
import { sentenceEnd } from "./journalHints";

// start/end refer to the plain UTF-16 payload. from is the absolute editor
// position. ProseMirror's list and paragraph boundaries are not plain text.
type Line = { start: number; end: number; from: number };
export type Sentence = Line & { text: string };
type Paper = { text: string; lines: Line[]; sentences: Sentence[] };

export function paperFor(doc: DocNode): Paper {
  const paper: Paper = { text: "", lines: [], sentences: [] };
  doc.descendants((node, pos) => {
    if (node.type.name !== "paragraph")
      return !node.isTextblock && !node.isAtom;
    let from = pos + 1;
    for (const text of node
      .textBetween(0, node.content.size, "", "\n")
      .split("\n")) {
      if (paper.lines.length) paper.text += "\n";
      const start = paper.text.length;
      paper.text += text;
      paper.lines.push({ start, end: paper.text.length, from });
      let i = 0;
      while (i < text.length) {
        if (/\s/.test(text[i])) {
          i++;
          continue;
        }
        const first = i;
        while (i < text.length && !sentenceEnd(text, i)) i++;
        if (i < text.length) i++;
        const value = text.slice(first, i).trimEnd();
        if (value)
          paper.sentences.push({
            start: start + first,
            end: start + first + value.length,
            from: from + first,
            text: value,
          });
      }
      from += text.length + 1;
    }
    return false;
  });
  return paper;
}

export function sentenceAt(paper: Paper, from: number, to: number) {
  const line = paper.lines.find(
    (l) => l.from <= from && to <= l.from + l.end - l.start,
  );
  if (!line) return;
  const a = from - line.from + line.start,
    b = to - line.from + line.start;
  const sentences = paper.sentences.filter(
    (s) => s.start >= line.start && s.end <= line.end,
  );
  return (
    sentences.find((s) => s.start <= a && b <= s.end && a < s.end) ??
    sentences.find((s) => s.end === a && a === b) ??
    (a === b
      ? (sentences.find((s) => s.start > a) ?? sentences[sentences.length - 1])
      : undefined)
  );
}

export function previewError(text: string, whole: boolean) {
  if (!text.trim())
    return whole
      ? "请先写下日记正文。"
      : "请把光标放在要检查的句子里，或选择整篇正文。";
  if (text.length > (whole ? 20000 : 400))
    return whole
      ? "正文超过 20,000 个字符，请改选当前句。"
      : "这句话超过 400 个字符，请缩短后再试。";
  if (
    /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\uFFFC]/u.test(
      whole ? text.replace(/\n/g, " ") : text,
    )
  )
    return "请先移除特殊控制字符，再重新预览。";
}

export function locate(paper: Paper, issue: ProofIssue) {
  const line = paper.lines.find(
    (l) => l.start <= issue.start && issue.end <= l.end,
  );
  if (!line || paper.text.slice(issue.start, issue.end) !== issue.original)
    return;
  const from = line.from + issue.start - line.start;
  return { from, to: from + issue.original.length };
}

export function shiftIssue(issue: ProofIssue, delta: number): ProofIssue {
  return { ...issue, start: issue.start + delta, end: issue.end + delta };
}

// A single text run has one mark set. Don't flatten different formatting or
// turn a suggestion into structure. The editor owns history and persistence.
export function correction(
  state: EditorState,
  paper: Paper,
  issue: ProofIssue,
) {
  const range = locate(paper, issue);
  if (!range) return;
  const { from, to } = range;
  const original = state.doc.slice(from, to).content;
  if (
    original.childCount !== 1 ||
    !original.firstChild?.isText ||
    original.firstChild.text !== issue.original
  )
    return;
  const tr = closeHistory(state.tr);
  if (!issue.replacement) tr.delete(from, to);
  else
    tr.replaceWith(
      from,
      to,
      state.schema.text(issue.replacement, original.firstChild.marks),
    );
  const full = tr.doc.textBetween(0, tr.doc.content.size, "\n", (n) =>
    n.type.name === "hard_break" ? "\n" : "",
  );
  if (!full.trim() || full.length > 20000) return;
  return tr;
}
