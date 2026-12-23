export const providerNames = { deepseek: "DeepSeek", doubao: "豆包语音" };
export function timeLabel(value: string) {
  return new Date(value).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export const voices = [
  { value: "en_female_zendaya_p1_uranus_bigtts", label: "Zendaya · 英文女声" },
  { value: "ICL_uranus_en_male_michael_tob", label: "Michael 2.0 · 英文男声" },
];
export const voiceName = (id: string) =>
  voices.find((item) => item.value === id)?.label.split(" · ")[0] || id;
