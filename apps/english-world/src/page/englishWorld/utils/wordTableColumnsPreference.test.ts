import { describe, expect, it } from "vitest";
import {
  WORD_TABLE_COLUMN_ORDER,
  WORD_TABLE_DEFAULT_COLUMNS,
  wordTableColumnsPreference,
} from "./wordTableColumnsPreference";

describe("wordTableColumnsPreference", () => {
  it("reads the default columns when nothing is stored", () => {
    expect(
      wordTableColumnsPreference.read({ getItem: () => null }),
    ).toEqual(WORD_TABLE_DEFAULT_COLUMNS);
  });

  it("reads and re-orders a stored subset into canonical order", () => {
    const stored = JSON.stringify(["sourceUrl", "englishLevel", "index"]);
    expect(wordTableColumnsPreference.read({ getItem: () => stored })).toEqual([
      "index",
      "englishLevel",
      "sourceUrl",
    ]);
  });

  it.each([
    "not json",
    '["englishWord", "made-up-column"]',
    '{"englishWord": true}',
    "[]",
  ])("falls back to defaults for invalid payload %s", (value) => {
    expect(wordTableColumnsPreference.read({ getItem: () => value })).toEqual(
      WORD_TABLE_DEFAULT_COLUMNS,
    );
  });

  it("falls back when storage throws", () => {
    expect(
      wordTableColumnsPreference.read({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toEqual(WORD_TABLE_DEFAULT_COLUMNS);
  });

  it("writes a deduplicated canonical column list", () => {
    const values = new Map<string, string>();

    wordTableColumnsPreference.write(
      ["sourceUrl", "englishWord", "sourceUrl"],
      {
        setItem: (key, value) => values.set(key, value),
      },
    );

    expect(values.get("english-world:word-table-columns")).toBe(
      JSON.stringify(["englishWord", "sourceUrl"]),
    );
  });

  it("round-trips a custom column set", () => {
    const stored = new Map<string, string>();
    const write = {
      setItem: (key: string, value: string) => {
        stored.set(key, value);
      },
    };

    wordTableColumnsPreference.write(["index", "englishType"], write);
    expect(
      wordTableColumnsPreference.read({ getItem: () => stored.get("english-world:word-table-columns")! }),
    ).toEqual(["index", "englishType"]);
  });

  it("does not block interaction when writing fails", () => {
    expect(() =>
      wordTableColumnsPreference.write(WORD_TABLE_COLUMN_ORDER, {
        setItem: () => {
          throw new Error("blocked");
        },
      }),
    ).not.toThrow();
  });
});
