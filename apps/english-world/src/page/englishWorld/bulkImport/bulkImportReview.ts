import request from "@font/api";
import {
  wordImportMissing,
  wordImportMissingPreview,
} from "@/server/word/word";
import type {
  BulkImportPreviewItem,
  ImportMissingWordsPreviewResult,
  ImportMissingWordsResult,
  ImportUpdateField,
  ReviewedImportUpdate,
  WordList,
} from "@/server/word/word.type";
import {
  getLevelLabel,
  getPartSpeechLabel,
  getTypeLabel,
} from "../utils/wordLabels";

export type ImportConflict = ImportMissingWordsPreviewResult & {
  words: BulkImportPreviewItem[];
};

export const updateLabels: Record<ImportUpdateField, string> = {
  englishChinese: "中文释义",
  englishPhonetic: "音标",
  englishType: "类型",
  englishLevel: "掌握程度",
  englishPartSpeech: "词性",
  englishNote: "笔记",
  englishReference: "来源",
};

export function wordKey(word: string) {
  return word.trim().replace(/\s+/g, " ").toLowerCase();
}

// Keep the exact candidates reviewed, even if reading enrichment finishes later.
export async function checkImport(
  words: BulkImportPreviewItem[],
  updateExisting: boolean,
): Promise<ImportConflict | null> {
  if (words.some((item) => !item.englishWord.trim())) {
    throw new Error("请填写或移除空白词条");
  }
  const check = await request<ImportMissingWordsPreviewResult>(
    wordImportMissingPreview({
      words,
      ...(updateExisting ? { overwriteExisting: true } : {}),
    }),
  );
  if (
    updateExisting &&
    (!Number.isInteger(check.skippedExisting) ||
      (check.existingEntries?.length ?? 0) !== check.skippedExisting)
  ) {
    throw new Error("暂时无法核对旧值，请稍后重试或关闭更新，仅导入新词");
  }
  if (!updateExisting && !check.skippedDuplicate && !check.skippedExisting)
    return null;
  if (check.existingWords?.length !== check.skippedExisting) {
    throw new Error("无法确认已有词条，请重新预览");
  }
  return {
    ...check,
    words,
    existingEntries: updateExisting ? (check.existingEntries ?? []) : undefined,
  };
}

// A skipped word might be deleted or renamed in another tab after preview.
// Exclude it from the write entirely and account for local skips in the result.
export async function submitReviewedImport(
  words: BulkImportPreviewItem[],
  conflict: ImportConflict | null,
  selectedUpdates?: ReviewedImportUpdate[],
): Promise<ImportMissingWordsResult> {
  const skipped = new Set(conflict?.existingWords.map(wordKey));
  const updates = selectedUpdates?.filter((update) => update.fields.length);
  for (const { englishWord } of updates ?? [])
    skipped.delete(wordKey(englishWord));
  const unique = new Map<string, BulkImportPreviewItem>();
  for (const word of words) {
    const key = wordKey(word.englishWord);
    if (!unique.has(key)) unique.set(key, word);
  }
  const candidates = Array.from(unique.values()).filter(
    (item) => !skipped.has(wordKey(item.englishWord)),
  );
  const result = candidates.length
    ? await request<ImportMissingWordsResult>(
        wordImportMissing({
          words: candidates,
          overwriteExisting: false,
          ...(updates?.length ? { selectedUpdates: updates } : {}),
        }),
      )
    : {
        inserted: 0,
        updated: 0,
        insertedWords: [],
        updatedWords: [],
        skippedWords: [],
      };
  for (const word of result.skippedWords) skipped.add(wordKey(word));
  return {
    ...result,
    received: words.length,
    normalized: unique.size,
    skippedExisting: skipped.size,
    skippedDuplicate: words.length - unique.size,
    skippedWords: Array.from(skipped),
  };
}

function fieldValue(item: BulkImportPreviewItem, key: ImportUpdateField) {
  const value = item[key];
  if (value == null) return "";
  if (key === "englishLevel") return getLevelLabel(item.englishLevel).label;
  if (key === "englishType") return getTypeLabel(item.englishType).label;
  if (Array.isArray(value))
    return value.map((v) => getPartSpeechLabel(v).label).join("、");
  return String(value).trim();
}

export function getImportDifferences(conflict: ImportConflict) {
  const byWord = new Map<string, BulkImportPreviewItem>();
  for (const item of conflict.words) {
    const key = wordKey(item.englishWord);
    if (!byWord.has(key)) byWord.set(key, item);
  }
  const keys = Object.keys(updateLabels) as ImportUpdateField[];
  return (conflict.existingEntries ?? []).map((original) => {
    const candidate = byWord.get(wordKey(original.englishWord));
    const changes = candidate
      ? keys.flatMap((field) => {
          const before = fieldValue(original, field);
          const after = fieldValue(candidate, field);
          return after && after !== before ? [{ field, before, after }] : [];
        })
      : [];
    return { original, changes };
  });
}

export function reviewedValues(
  original: WordList,
  fields: ImportUpdateField[],
): ReviewedImportUpdate {
  return {
    id: original.id,
    englishWord: original.englishWord,
    fields,
    ...Object.fromEntries(fields.map((key) => [key, original[key]])),
  };
}
