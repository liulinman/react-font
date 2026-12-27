import { ArrowRightOutlined } from "@ant-design/icons";
import { Link } from "react-router-dom";
import type { DailyCoachSummary, MemoryMapOverview } from "../types/learning";
import { getLevelLabel } from "../utils/wordLabels";

type LearningSnapshotProps = {
  summary: DailyCoachSummary;
  memory?: MemoryMapOverview | null;
};

export function LearningSnapshot({ summary, memory }: LearningSnapshotProps) {
  const attempts = memory?.streakLikeStats.recentSessions;
  const metrics = [
    { label: "词库总量", value: summary.totalWords.toLocaleString("zh-CN") },
    { label: "今日新增", value: summary.todayNewWords.toLocaleString("zh-CN") },
    {
      label: "近 7 天正确率",
      value: attempts === 0 || (!attempts && !summary.reciteAccuracy)
        ? "—"
        : `${summary.reciteAccuracy}%`,
    },
  ];
  const levels = summary.levelDistribution.length
    ? summary.levelDistribution
    : memory?.levels ?? [];
  const total = levels.reduce((count, item) => count + item.count, 0);

  return (
    <section className="ew-today-panel ew-today-snapshot" aria-label="学习概览">
      <h2>学习概览</h2>
      <dl>
        {metrics.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {total > 0 && (
        <div className="ew-today-distribution">
          <h3>掌握程度</h3>
          <div className="ew-today-bar" aria-hidden>
            {levels.map(({ level, count }) => (
              <span key={level} data-level={level} style={{ flexGrow: count }} />
            ))}
          </div>
          <ul>
            {levels.map(({ level, count }) => (
              <li key={level}>
                <i data-level={level} aria-hidden />
                <span>{getLevelLabel(level).label}</span>
                <strong>{count.toLocaleString("zh-CN")}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
      {memory === null && <p role="status">单词复习进度暂不可用</p>}
      <Link to="/englishWorld/memory-map">查看单词复习进度<ArrowRightOutlined aria-hidden /></Link>
    </section>
  );
}
