import { describe, expect, it } from "vitest";
import {
  formatEnglishWorldDate,
  getEnglishWorldSectionLabel,
} from "./englishWorldContext";

describe("Freewing desktop context", () => {
  it("maps primary and contextual routes to stable product sections", () => {
    expect(getEnglishWorldSectionLabel("cockpit")).toBe("今日复习");
    expect(getEnglishWorldSectionLabel("words")).toBe("我的单词");
    expect(getEnglishWorldSectionLabel("bulkImport")).toBe("批量导入");
    expect(getEnglishWorldSectionLabel("overwriteStats")).toBe("重复更新次数");
    expect(getEnglishWorldSectionLabel("memoryMap")).toBe("单词复习进度");
    expect(getEnglishWorldSectionLabel("aiWord")).toBe("AI 查词");
    expect(getEnglishWorldSectionLabel("contextLab")).toBe("语境练习");
    expect(getEnglishWorldSectionLabel("ieltsCore")).toBe("单词复习");
    expect(getEnglishWorldSectionLabel("readingPractices")).toBe("阅读练习");
    expect(getEnglishWorldSectionLabel("readingAssigned")).toBe("Freewing");
    expect(getEnglishWorldSectionLabel("readingPersonal")).toBe("阅读出题与练习");
    expect(getEnglishWorldSectionLabel("recite")).toBe("单词复习");
    expect(getEnglishWorldSectionLabel("readingFavorites")).toBe("好题收藏");
    expect(getEnglishWorldSectionLabel("stats")).toBe("词库统计");
    expect(getEnglishWorldSectionLabel("unknown")).toBe("Freewing");
  });

  it("formats the local desktop date in Chinese", () => {
    expect(
      formatEnglishWorldDate(new Date("2026-07-17T08:00:00+08:00")),
    ).toBe("7 月 17 日 · 星期五");
  });
});
