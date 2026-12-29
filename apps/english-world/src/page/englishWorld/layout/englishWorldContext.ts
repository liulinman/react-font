import { brand } from "@/brand";
import { READING_NAV } from "../navigation";

const PRIMARY_LABELS: Record<string, string> = {
  cockpit: "今日复习",
  ieltsWriting: "雅思写作",
  journal: "英文日记",
  ieltsListening: "雅思听力",
  aiListening: "选词听力填空",
  readingAssigned: READING_NAV.readingAssigned?.label ?? brand.name,
  readingPersonal: READING_NAV.readingPersonal.label,
  readingExam: READING_NAV.readingExam.label,
  readingFavorites: "好题收藏",
  readingPractices: "阅读练习",
  knowledgeNotes: "知识笔记",
  words: "我的单词",
  recite: "单词复习",
  stats: "词库统计",
  aiWord: "AI 查词",
  bulkImport: "批量导入",
  overwriteStats: "重复更新次数",
  memoryMap: "单词复习进度",
  contextLab: "语境练习",
  ieltsCore: "单词复习",
  setting: "设置",
};

export function getEnglishWorldSectionLabel(activeKey: string) {
  return PRIMARY_LABELS[activeKey] ?? brand.name;
}

export function formatEnglishWorldDate(date: Date) {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    weekday: "long",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${value("month")} 月 ${value("day")} 日 · ${value("weekday")}`;
}
