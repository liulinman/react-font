import { describe, expect, it, vi } from "vitest";
import {
  checkImport,
  submitReviewedImport,
  getImportDifferences,
  reviewedValues,
} from "./bulkImportReview";

const request = vi.hoisted(() => vi.fn());
vi.mock("@font/api", () => ({ default: request }));

describe("BulkImport reviewed updates", () => {
  const original = {
    id: 9,
    englishWord: "hill slope",
    englishLevel: 2,
    englishChinese: "坡",
    englishNote: "我的笔记",
    englishPartSpeech: [2],
  };
  const words = [
    {
      englishWord: " Hill  Slope ",
      englishLevel: 0,
      englishChinese: "山坡",
      englishNote: " ",
      englishPartSpeech: [2],
    },
    {
      englishWord: "HILL SLOPE",
      englishChinese: "重复",
      englishNote: "新笔记",
    },
  ];
  const check = {
    received: 2,
    normalized: 1,
    importable: 0,
    existingWords: ["hill slope"],
    duplicateWords: ["hill slope"],
    skippedExisting: 1,
    skippedDuplicate: 1,
  };

  it("shows only changes to the first occurrence and keeps blank fields", () => {
    const [row] = getImportDifferences({
      ...check,
      words,
      existingEntries: [original],
    });
    expect(row.changes).toEqual([
      { field: "englishChinese", before: "坡", after: "山坡" },
      { field: "englishLevel", before: "熟练", after: "不会" },
    ]);
    expect(reviewedValues(original, ["englishChinese"])).toEqual({
      id: 9,
      englishWord: "hill slope",
      fields: ["englishChinese"],
      englishChinese: "坡",
    });
  });

  it("does not proceed if a previous server cannot return the reviewed values", async () => {
    request.mockResolvedValueOnce(check);
    await expect(checkImport(words, true)).rejects.toThrow("无法核对旧值");
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: "/english/importMissingWords/preview",
        data: { words, overwriteExisting: true },
      }),
    );
  });

  it("never sends a blank word for review", async () => {
    request.mockClear();
    await expect(checkImport([{ englishWord: "  " }], true)).rejects.toThrow(
      "空白词条",
    );
    expect(request).not.toHaveBeenCalled();
  });

  it("requires a confirmation step when reviewing a list of only new words", async () => {
    request.mockClear();
    const candidate = [{ englishWord: "stratum" }];
    request.mockResolvedValueOnce({
      received: 1,
      normalized: 1,
      importable: 1,
      skippedExisting: 0,
      skippedDuplicate: 0,
      existingWords: [],
      duplicateWords: [],
      existingEntries: [],
    });
    expect(await checkImport(candidate, true)).toMatchObject({
      words: candidate,
      existingEntries: [],
      importable: 1,
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])(
    "does not resurrect a skipped word if it disappears after preview (review %s)",
    async (review) => {
      request.mockClear();
      const candidate = [{ englishWord: "stratum" }, ...words];
      request.mockResolvedValueOnce({
        received: 1,
        normalized: 1,
        inserted: 1,
        updated: 0,
        insertedWords: ["stratum"],
        updatedWords: [],
        skippedExisting: 0,
        skippedDuplicate: 0,
        skippedWords: [],
      });
      const result = await submitReviewedImport(
        candidate,
        {
          ...check,
          words: candidate,
          importable: 1,
          received: 3,
          normalized: 2,
          existingEntries: review ? [original] : undefined,
        },
        review ? [] : undefined,
      );
      expect(request).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            overwriteExisting: false,
            words: [{ englishWord: "stratum" }],
          },
        }),
      );
      expect(result).toMatchObject({
        received: 3,
        normalized: 2,
        inserted: 1,
        skippedExisting: 1,
        skippedDuplicate: 1,
        skippedWords: ["hill slope"],
      });
    },
  );

  it("never posts when the whole selection should be skipped", async () => {
    request.mockClear();
    const result = await submitReviewedImport(words, { ...check, words });
    expect(request).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      received: 2,
      normalized: 1,
      inserted: 0,
      updated: 0,
      skippedExisting: 1,
      skippedDuplicate: 1,
      skippedWords: ["hill slope"],
    });
  });
});
