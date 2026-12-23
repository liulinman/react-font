import { brand } from "@/brand";
const PRIMARY_LABELS: Record<string, string> = {
  cockpit: "今天",
  ieltsListening: "雅思听力",
  aiListening: "场景听力",
  readingPersonal: "自主练习",
  readingExam: "雅思考试",
  readingFavorites: "好题收藏",
  readingPractices: "阅读练习",
  knowledgeNotes: "知识笔记",
  words: "词库",
  recite: "单词复习",
  stats: "数据统计",
  aiWord: "AI 查词",
  bulkImport: "批量导入",
  overwriteStats: "覆盖统计",
  memoryMap: "记忆地图",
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
