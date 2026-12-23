import { describe, expect, it } from "vitest";
import type { Group } from "./types";
import { paperRows, questionStops } from "./sheetLayout";

function group(
  kind: string,
  start: number,
  count: number,
  format?: string,
): Group {
  return {
    kind,
    format,
    title: kind,
    instruction: "Choose the correct answer.",
    questions: Array.from({ length: count }, (_, index) => ({
      id: start + index,
      prompt: "Booking",
    })),
  };
}

describe("IELTS Part layout", () => {
  it("keeps a long single bank together and gives table columns extra room", () => {
    const table = group("completion", 7, 4, "table");
    const notes = group("completion", 1, 6, "note");
    expect(paperRows([notes, table])).toEqual([
      { left: [notes], right: [table], layout: "wide-right" },
    ]);
    const all = group("completion", 1, 10, "table");
    expect(paperRows([all])).toEqual([{ layout: "one", left: [all] }]);
  });
  it("uses the space under the map answers for short questions only", () => {
    const map = {
      ...group("map", 11, 6),
      map: { paths: [], landmarks: [], nodes: [] },
    };
    const short = group("short", 17, 4);
    expect(paperRows([map, short])).toEqual([
      { layout: "map", left: [map], right: [short] },
    ]);
    const long = {
      ...short,
      questions: short.questions.map((q) => ({
        ...q,
        prompt: "long ".repeat(50),
      })),
    };
    expect(paperRows([map, long])).toEqual([
      { layout: "map", left: [map], right: [] },
      { layout: "one", left: [long] },
    ]);
  });
  it("keeps a small timetable beside the map but gives lengthy matching options a whole row", () => {
    const map = {
      ...group("map", 11, 6),
      map: { paths: [], landmarks: [], nodes: [] },
    };
    const times = {
      ...group("matching", 17, 4),
      options: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((text, i) => ({
        text,
        id: String(i),
      })),
    };
    expect(paperRows([map, times])).toEqual([
      { layout: "map", left: [map], right: [times] },
    ]);
    times.options[0].text =
      "Every other Thursday from early morning until noon";
    expect(paperRows([map, times])).toHaveLength(2);
  });
  it("retains all independent schedule choices together beside a map when prompts are short", () => {
    const map = {
      ...group("map", 11, 5),
      map: { paths: [], landmarks: [], nodes: [] },
    };
    const choices = Array.from({ length: 5 }, (_, index) => ({
      ...group("single", 16 + index, 1),
      options: ["Monday", "Tuesday", "Friday"].map((text, i) => ({
        text,
        id: String(i),
      })),
    }));
    expect(paperRows([map, ...choices])).toEqual([
      { layout: "map", left: [map], right: choices },
    ]);
    choices[0].instruction = "A different task";
    expect(paperRows([map, ...choices])).toHaveLength(2);
  });
  it("merges only shared multiple choice stops while preserving every score and the original group order", () => {
    const options = [
      { id: "A", text: "Ana" },
      { id: "B", text: "Adam" },
      { id: "C", text: "Both" },
    ];
    const groups = [
      { ...group("single", 21, 1), options },
      { ...group("single", 22, 1), options },
      { ...group("multiple", 23, 2), options },
      { ...group("matching", 25, 6), reusable: true, options },
    ];
    const rows = paperRows(groups);
    expect(rows).toEqual([
      { layout: "equal", left: groups.slice(0, 3), right: groups.slice(3) },
    ]);
    const stops = questionStops({
      part: 3,
      title: "Project",
      groups,
      audioCount: 2,
    });
    expect(stops.map((stop) => stop.label)).toEqual([
      "21",
      "22",
      "23–24",
      "25",
      "26",
      "27",
      "28",
      "29",
      "30",
    ]);
    expect(stops.flatMap((stop) => stop.ids)).toEqual(
      Array.from({ length: 10 }, (_, i) => 21 + i),
    );
  });
  it("does not split flow stages from a word bank or rearrange a series of independent single choices", () => {
    const flow = group("completion", 31, 5, "flow"),
      sentences = group("sentence", 36, 5);
    expect(paperRows([flow, sentences])).toEqual([
      { layout: "equal", left: [flow], right: [sentences] },
    ]);
    const singles = Array.from({ length: 10 }, (_, i) =>
      group("single", 21 + i, 1),
    );
    expect(paperRows(singles)).toEqual([
      { layout: "equal", left: singles.slice(0, 5), right: singles.slice(5) },
    ]);
  });
});
