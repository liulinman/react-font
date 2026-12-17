import { createLocalStoragePreference } from "../../../shared/storage/localStoragePreference";

export type WordLibraryView = "dictionary" | "table" | "card";

/**
 * 存储里可能还留有旧版写入的 "list"（当时的列表视图即现在的词典视图）。
 */
type StoredWordLibraryView = WordLibraryView | "list";

const storedPreference = createLocalStoragePreference<StoredWordLibraryView>({
  key: "english-world:word-library-view",
  defaultValue: "dictionary",
  isValid: (value): value is StoredWordLibraryView =>
    value === "dictionary" ||
    value === "table" ||
    value === "card" ||
    value === "list",
});

export const wordLibraryViewPreference = {
  read(storage?: Pick<Storage, "getItem">): WordLibraryView {
    const stored = storedPreference.read(storage);
    return stored === "list" ? "dictionary" : stored;
  },
  write(value: WordLibraryView, storage?: Pick<Storage, "setItem">): void {
    storedPreference.write(value, storage);
  },
};
