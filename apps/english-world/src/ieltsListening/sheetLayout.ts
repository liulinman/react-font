import type { Group, Material } from "./types";

type Section = Material["sections"][number];

export type QuestionStop = {
  part: number;
  id: number;
  ids: number[];
  label: string;
};

// The response still has one value per score. Only navigation merges shared prompts.
export function questionStops(section: Section): QuestionStop[] {
  return section.groups.flatMap((group) => {
    const ids = group.questions.map((q) => q.id);
    const stops = group.kind === "multiple" ? [ids] : ids.map((id) => [id]);
    return stops.map((numbers) => ({
      part: section.part,
      id: numbers[0],
      ids: numbers,
      label:
        numbers.length > 1
          ? `${numbers[0]}–${numbers.at(-1)}`
          : String(numbers[0]),
    }));
  });
}

export type PaperRow = {
  left: Group[];
  right?: Group[];
  layout: "one" | "equal" | "wide-left" | "wide-right" | "map";
};

// Estimate wrapped lines at the width of a laptop column. A single group
// is indivisible even if it is taller than the viewport.
function height(group: Group) {
  const lines = (value: string, width = 52) => Math.ceil(value.length / width);
  const prompts = group.questions.map((q) =>
    lines((q.before || q.prompt) + (q.after || ""), 40),
  );
  const options =
    group.options?.reduce((sum, option) => sum + lines(option.text), 0) ?? 0;
  const header = lines(group.instruction) + 2;
  if (group.kind === "multiple") return header + prompts[0] + options * 1.4;
  if (group.kind === "single")
    return prompts.reduce((sum, p) => sum + p + options * 1.4 + 1, 0);
  const rows = prompts.reduce((sum, p) => sum + p + 1, 0);
  if (group.kind === "matching")
    return header + rows + (options > 4 ? options : 1);
  if (group.format === "flow")
    return (
      header + rows + new Set(group.questions.map((q) => q.stage)).size * 2
    );
  return header + rows;
}

function regularRow(groups: Group[]): PaperRow {
  if (groups.length < 2) return { layout: "one", left: groups };
  const sizes = groups.map(height);
  const total = sizes.reduce((sum, n) => sum + n, 0);
  let leftSize = 0,
    best = Infinity,
    cut = 1;
  for (let i = 1; i < groups.length; i++) {
    leftSize += sizes[i - 1];
    const breaksRun =
      groups[i].kind === "single" && groups[i - 1].kind === "single";
    const cost = Math.abs(total - 2 * leftSize) + (breaksRun ? 8 : 0);
    if (cost < best) {
      best = cost;
      cut = i;
    }
  }
  const left = groups.slice(0, cut),
    right = groups.slice(cut);
  const width = (items: Group[]) =>
    Math.max(
      ...items.map((g) =>
        g.format === "table"
          ? 3
          : g.kind === "matching"
            ? g.reusable && (g.options?.length ?? 0) <= 4
              ? 1
              : 2
            : g.format === "flow"
              ? 1
              : 0,
      ),
    );
  const delta = width(left) - width(right);
  return {
    left,
    right,
    layout: delta >= 2 ? "wide-left" : delta <= -2 ? "wide-right" : "equal",
  };
}

// Keep brief follow-up exercises beside the map, with long option banks
// in their own full-width row. Never separate the items in a shared bank.
function fitsBesideMap(map: Group, tail: Group[]) {
  if (!tail.length) return false;
  const [next] = tail;
  const compact = (group: Group) =>
    group.questions.every((q) => q.prompt.length <= 26) &&
    group.options?.every((o) => o.text.length <= 20);
  if (next.kind === "single")
    return (
      tail.length <= 5 &&
      tail.every(
        (g) =>
          g.kind === "single" &&
          g.instruction === next.instruction &&
          g.questions.length === 1 &&
          g.options?.length === 3 &&
          compact(g),
      )
    );
  if (tail.length > 1) return false;
  if (next.kind === "matching")
    return (
      !next.reusable &&
      next.questions.length <= 4 &&
      !!next.options &&
      next.options.length <= 6 &&
      compact(next)
    );
  return (
    ["short", "sentence", "completion"].includes(next.kind) &&
    !["flow", "table"].includes(next.format ?? "") &&
    height(next) + map.questions.length * 2 <= 30
  );
}

export function paperRows(groups: Group[]): PaperRow[] {
  const mapIndex = groups.findIndex((g) => g.kind === "map" && g.map);
  if (mapIndex < 0) return [regularRow(groups)];
  const map = groups[mapIndex],
    tail = groups.slice(mapIndex + 1);
  const rows = mapIndex ? [regularRow(groups.slice(0, mapIndex))] : [];
  const besideMap = fitsBesideMap(map, tail);
  rows.push({ layout: "map", left: [map], right: besideMap ? tail : [] });
  if (!besideMap && tail.length) rows.push(...paperRows(tail));
  return rows;
}
