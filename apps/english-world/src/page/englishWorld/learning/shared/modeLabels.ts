import type { LearningMode } from "../contracts/activity-contract";

export const MODE_LABELS: Record<LearningMode, string> = {
  root_family: "词根词族",
  micro_scene: "微场景",
  confusion: "易混辨析",
  listening: "听音记忆",
  output: "主动输出",
};

export const MODE_ORDER: LearningMode[] = [
  "root_family",
  "micro_scene",
  "confusion",
  "listening",
  "output",
];
