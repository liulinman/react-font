import type { LearningMode } from "../contracts/activity-contract";

export const MODE_LABELS: Record<LearningMode, string> = {
  root_family: "词根与词族",
  micro_scene: "语境用词",
  confusion: "易混词辨析",
  listening: "单词听写",
  output: "看提示写词",
};

export const MODE_ORDER: LearningMode[] = [
  "listening",
  "root_family",
  "micro_scene",
  "confusion",
  "output",
];
