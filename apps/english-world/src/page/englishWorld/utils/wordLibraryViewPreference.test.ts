import { describe, expect, it } from "vitest";
import { wordLibraryViewPreference } from "./wordLibraryViewPreference";

describe("wordLibraryViewPreference", () => {
  it.each(["dictionary", "table", "card"] as const)("reads %s", (value) => {
    expect(wordLibraryViewPreference.read({ getItem: () => value })).toBe(
      value,
    );
  });

  it("migrates the legacy list value to the dictionary view", () => {
    expect(wordLibraryViewPreference.read({ getItem: () => "list" })).toBe(
      "dictionary",
    );
  });

  it.each([null, "grid", "", "CARD"])(
    "falls back to dictionary for %s",
    (value) => {
      expect(
        wordLibraryViewPreference.read({ getItem: () => value }),
      ).toBe("dictionary");
    },
  );

  it("falls back when storage throws", () => {
    expect(
      wordLibraryViewPreference.read({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe("dictionary");
  });

  it("writes the validated view", () => {
    const values = new Map<string, string>();

    wordLibraryViewPreference.write("card", {
      setItem: (key, value) => values.set(key, value),
    });

    expect(values.get("english-world:word-library-view")).toBe("card");
  });

  it("does not block view changes when writing fails", () => {
    expect(() =>
      wordLibraryViewPreference.write("table", {
        setItem: () => {
          throw new Error("blocked");
        },
      }),
    ).not.toThrow();
  });
});
