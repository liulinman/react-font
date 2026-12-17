import { createLocalStoragePreference } from "../../../shared/storage/localStoragePreference";

export type WordTableColumnKey =
  | "index"
  | "englishWord"
  | "englishPhonetic"
  | "englishPartSpeech"
  | "englishChinese"
  | "englishLevel"
  | "englishImg"
  | "englishType"
  | "englishReference"
  | "sourceUrl"
  | "englishCreateTime"
  | "englishUpdateTime";

/** 表格列的规范顺序（操作列不参与配置，始终显示在最右）。 */
export const WORD_TABLE_COLUMN_ORDER: WordTableColumnKey[] = [
  "index",
  "englishWord",
  "englishPhonetic",
  "englishPartSpeech",
  "englishChinese",
  "englishLevel",
  "englishImg",
  "englishType",
  "englishReference",
  "sourceUrl",
  "englishCreateTime",
  "englishUpdateTime",
];

/** 默认只显示高频阅读列，其余收进「列设置」。 */
export const WORD_TABLE_DEFAULT_COLUMNS: WordTableColumnKey[] = [
  "englishWord",
  "englishPhonetic",
  "englishPartSpeech",
  "englishChinese",
  "englishLevel",
];

const COLUMN_KEY_SET = new Set<string>(WORD_TABLE_COLUMN_ORDER);

const storedPreference = createLocalStoragePreference<string>({
  key: "english-world:word-table-columns",
  defaultValue: JSON.stringify(WORD_TABLE_DEFAULT_COLUMNS),
  isValid: (value): value is string => {
    if (!value.startsWith("[") || !value.endsWith("]")) return false;
    try {
      const parsed: unknown = JSON.parse(value);
      if (!Array.isArray(parsed) || parsed.length === 0) return false;
      return parsed.every(
        (key) => typeof key === "string" && COLUMN_KEY_SET.has(key),
      );
    } catch {
      return false;
    }
  },
});

const normalizeColumns = (keys: string[]): WordTableColumnKey[] => {
  const unique = new Set(keys);
  return WORD_TABLE_COLUMN_ORDER.filter((key) => unique.has(key));
};

export const wordTableColumnsPreference = {
  read(storage?: Pick<Storage, "getItem">): WordTableColumnKey[] {
    try {
      const parsed: unknown = JSON.parse(storedPreference.read(storage));
      return Array.isArray(parsed)
        ? normalizeColumns(parsed.filter((key) => typeof key === "string"))
        : WORD_TABLE_DEFAULT_COLUMNS;
    } catch {
      return WORD_TABLE_DEFAULT_COLUMNS;
    }
  },
  write(
    value: WordTableColumnKey[],
    storage?: Pick<Storage, "setItem">,
  ): void {
    storedPreference.write(JSON.stringify(normalizeColumns(value)), storage);
  },
};
