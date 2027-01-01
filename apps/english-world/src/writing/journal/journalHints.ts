import { Plugin, TextSelection, type EditorState } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import { closeHistory } from "prosemirror-history";
import type { Node as DocNode } from "prosemirror-model";
import type { HintInput } from "./journalApi";

export type WordTarget = {
  input: HintInput;
  from: number;
  to: number;
  entireBody: boolean;
};
const words = /[\p{Script=Han}]+|[A-Za-z]+(?:[’'-][A-Za-z]+)*/gu;
export const sentenceEnd = (text: string, i: number) =>
  /[!?。！？…．｡﹒﹖﹗\r\n\u2028\u2029]/.test(text[i]) ||
  (text[i] === "." &&
    !(/[0-9]/.test(text[i - 1]) && /[0-9]/.test(text[i + 1])));

// Offsets inside a ProseMirror text block and NSRange are both UTF-16.
// Only a flat text block is inspected. Never serialize a draft to find a word.
export function currentPhrase(text: string, lo: number, hi: number) {
  if (lo < 0 || hi < lo || hi > text.length) return;
  if (lo === hi) {
    const matches = Array.from(text.matchAll(words));
    const m =
      matches.find((m) => lo >= m.index! && lo < m.index! + m[0].length) ??
      matches.find((m) => lo === m.index! + m[0].length);
    if (!m) return;
    lo = m.index!;
    hi = lo + m[0].length;
  }
  while (lo < hi && /\s/.test(text[lo])) lo++;
  while (hi > lo && /\s/.test(text[hi - 1])) hi--;
  const part = text.slice(lo, hi);
  if (
    !part ||
    part.length > 60 ||
    /[.!?。！？…．｡﹒﹖﹗\r\n\u2028\u2029]/.test(part) ||
    !/[\p{L}]/u.test(part) ||
    /[\uDC00-\uDFFF]/.test(part[0]) ||
    /[\uD800-\uDBFF]/.test(part[part.length - 1])
  )
    return;
  let first = lo,
    last = hi;
  while (first > 0 && !sentenceEnd(text, first - 1)) first--;
  while (last < text.length && !sentenceEnd(text, last)) last++;
  if (last < text.length && !/\s/.test(text[last])) last++;
  while (first < lo && /\s/.test(text[first])) first++;
  const sentence = text.slice(first, last).trimEnd();
  if (
    sentence.length > 400 ||
    /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\uFFFC]/u.test(sentence)
  )
    return;
  return { input: { sentence, start: lo - first, end: hi - first }, lo, hi };
}

export function targetAt(
  state: EditorState,
  at?: number,
): WordTarget | undefined {
  const { doc, selection } = state;
  const pos = at == null ? selection.$from : doc.resolve(at);
  if (
    pos.parent.type.name !== "paragraph" ||
    (at == null &&
      (!(selection instanceof TextSelection) || !pos.sameParent(selection.$to)))
  )
    return;
  const text = pos.parent.textBetween(0, pos.parent.content.size, "", "\n");
  const hit = currentPhrase(
    text,
    pos.parentOffset,
    at == null ? selection.$to.parentOffset : pos.parentOffset,
  );
  if (!hit) return;
  const { input, lo, hi } = hit;
  return {
    input,
    from: pos.start() + lo,
    to: pos.start() + hi,
    entireBody:
      doc
        .textBetween(0, doc.content.size, "\n", (n) =>
          n.type.name === "hard_break" ? "\n" : "",
        )
        .trim() === input.sentence,
  };
}

function ranges(doc: DocNode) {
  const items: Decoration[] = [];
  doc.descendants((node, position) => {
    if (node.type.name !== "paragraph") return;
    const text = node.textBetween(0, node.content.size, "", "\n");
    for (const hit of text.matchAll(/\p{Script=Han}+/gu)) {
      const start = position + 1 + hit.index!;
      items.push(
        Decoration.inline(start, start + hit[0].length, {
          class: "jr-chinese",
          "data-jr-word": String(start),
        }),
      );
    }
    return false;
  });
  return DecorationSet.create(doc, items);
}

// Decorations never become document marks or affect the saved format.
export function wordHints(open: (view: EditorView, pos: number) => void) {
  return new Plugin<DecorationSet>({
    state: {
      init: (_, state) => ranges(state.doc),
      apply: (tr, previous) => (tr.docChanged ? ranges(tr.doc) : previous),
    },
    props: {
      decorations(state) {
        return this.getState(state);
      },
      handleDOMEvents: {
        compositionstart(view) {
          view.dom.classList.add("jr-composing");
          return false;
        },
        compositionend(view) {
          view.dom.classList.remove("jr-composing");
          return false;
        },
        click(view, event) {
          const target =
            event.target instanceof Element
              ? event.target.closest<HTMLElement>("[data-jr-word]")
              : null;
          if (
            !view.editable ||
            !target ||
            view.composing ||
            event.detail > 1 ||
            view.dom.ownerDocument.getSelection()?.isCollapsed === false
          )
            return false;
          const pos = Number(target.dataset.jrWord);
          if (
            Number.isSafeInteger(pos) &&
            pos > 0 &&
            pos < view.state.doc.content.size
          ) {
            // Touch selectionchange may run after click. Use the live collapsed
            // selection above and retire the previous range before opening.
            if (!view.state.selection.empty) {
              view.dispatch(
                view.state.tr.setSelection(
                  TextSelection.create(view.state.doc, pos),
                ),
              );
            }
            open(view, pos);
          }
          return false;
        },
      },
    },
  });
}

export function matchesSnapshot(view: EditorView, snapshot: EditorState) {
  return (
    !view.isDestroyed &&
    view.editable &&
    view.state.doc === snapshot.doc &&
    view.state.selection.eq(snapshot.selection)
  );
}

export function replacePhrase(
  state: EditorState,
  target: WordTarget,
  word: string,
) {
  const { from, to, input } = target;
  if (
    state.doc.textBetween(from, to) !==
    input.sentence.slice(input.start, input.end)
  )
    return;
  const marks =
    state.doc.resolve(from).marksAcross(state.doc.resolve(to)) ?? [];
  const tr = closeHistory(state.tr).replaceWith(
    from,
    to,
    state.schema.text(word, marks),
  );
  tr.setSelection(TextSelection.create(tr.doc, from + word.length));
  return tr.scrollIntoView();
}
