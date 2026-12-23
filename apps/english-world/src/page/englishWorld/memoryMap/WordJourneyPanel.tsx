import { CheckCircleFilled, HistoryOutlined, WarningOutlined } from "@ant-design/icons";
import type { ReactNode } from "react";
import type { WordJourney } from "../types/learning";

export function WordJourneyPanel({ journey, children }: {
  journey?: WordJourney;
  children: ReactNode;
}) {
  const available = journey && journey.stage !== "unavailable";
  return (
    <section aria-label="词汇掌握轨迹" className="ew-map-journey">
      <div className="ew-map-stage">
        <div className="ew-map-row">
          <h3>{journey?.label || "证据暂不可用"}</h3>
          {available && <span>{journey.suggestedTiming}</span>}
        </div>
        <p>{journey?.reason || "暂时无法读取学习记录，你仍可以继续复习。"}</p>
        {children}
      </div>
      {available && (
        <div className="ew-map-history">
          <h3><HistoryOutlined aria-hidden />最近学习记录</h3>
          {journey.evidence.length ? (
            <ol>
              {journey.evidence.slice(0, 5).map((item, index) => {
                const passed = item.type === "recall_correct" || item.type === "context_passed";
                return (
                  <li key={`${item.type}-${item.occurredAt}-${index}`}>
                    {passed ? <CheckCircleFilled aria-hidden /> : <WarningOutlined aria-hidden />}
                    <div>
                      <div className="ew-map-row">
                        <strong>{item.title}</strong>
                        <time dateTime={item.occurredAt}>{formatEvidenceTime(item.occurredAt)}</time>
                      </div>
                      <p>{item.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p>暂无学习记录。</p>
          )}
        </div>
      )}
    </section>
  );
}

function formatEvidenceTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "时间未知";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}
