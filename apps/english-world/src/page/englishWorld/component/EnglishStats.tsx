import { enumToOptions } from "@font/utils";
import { useMutation } from "@font/api";
import {
  Button,
  Card,
  Empty,
  Segmented,
  Select,
  Spin,
  theme,
} from "antd";
import ReactECharts from "echarts-for-react";
import { EnglishAbsorb, EnglishPartSpeech } from "../enum";
import { englishStats } from "@/server";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { EnglishWorldPageHeader } from "./EnglishWorldPageHeader";
import {
  aggregateDailyStats,
  getDefaultStatsGranularity,
  type StatsGranularity,
} from "./statsTimeline";

// The page can recover in place, so avoid a second global network error.
const requestStudyStats = (data: Parameters<typeof englishStats>[0]) => {
  const request = englishStats(data);
  return {
    ...request,
    config: { ...request.config, suppressErrorMessage: true },
  };
};
type StudyStats = NonNullable<ReturnType<typeof englishStats>["__responseType"]>;

const formatShare = new Intl.NumberFormat("zh-CN", {
  style: "percent",
  maximumFractionDigits: 1,
});

export const EnglishStats = () => {
  const navigate = useNavigate();
  const { token } = theme.useToken();
  const [loading, setLoading] = useState(true);
  const [selectedLevel, setSelectedLevel] = useState<EnglishAbsorb>(
    EnglishAbsorb["一般"]
  );
  const [stats, setStats] = useState<StudyStats>();
  const [statsGranularity, setStatsGranularity] =
    useState<StatsGranularity>("day");
  const [mutedParts, setMutedParts] = useState<string[]>([]);
  const { mutateAsync: mutateEnglishStats } = useMutation(requestStudyStats);
  const aggregatedStats = useMemo(
    () => aggregateDailyStats(stats?.dailyStats ?? [], statsGranularity),
    [stats, statsGranularity],
  );
  const showTimelineZoom = aggregatedStats.length > 14;
  const zoomStart = showTimelineZoom
    ? ((aggregatedStats.length - 14) / aggregatedStats.length) * 100
    : 0;

  const optionBar = {
    animation: false,
    tooltip: {
      trigger: "axis",
      confine: true,
      formatter: (
        params: Array<{ dataIndex: number; marker?: string }>,
      ) => {
        const point = aggregatedStats[params[0]?.dataIndex];
        if (!point) return "";
        return `${point.rangeLabel}<br/>${params[0]?.marker ?? ""}新增单词&nbsp;&nbsp;<strong>${point.count}</strong>`;
      },
    },
    grid: {
      left: 42,
      right: 16,
      top: 28,
      bottom: showTimelineZoom ? 68 : 38,
    },
    dataZoom: showTimelineZoom
      ? [
          {
            type: "slider",
            show: true,
            xAxisIndex: [0],
            start: zoomStart,
            end: 100,
            bottom: 8,
            height: 18,
            showDetail: false,
            borderColor: token.colorBorderSecondary,
            backgroundColor: token.colorFillTertiary,
            fillerColor: token.colorPrimaryBg,
            handleSize: "80%",
            handleStyle: {
              color: token.colorPrimary,
              borderColor: token.colorPrimary,
            },
            moveHandleStyle: {
              color: token.colorPrimary,
            },
          },
          {
            type: "inside",
            xAxisIndex: [0],
            start: zoomStart,
            end: 100,
          },
        ]
      : [],
    xAxis: {
      type: "category",
      data: aggregatedStats.map((item) => item.label),
      axisTick: { show: false },
      axisLine: {
        lineStyle: { color: token.colorBorderSecondary },
      },
      axisLabel: {
        interval: "auto",
        hideOverlap: true,
        margin: 12,
        color: token.colorTextSecondary,
        fontSize: 11,
      },
    },
    yAxis: {
      type: "value",
      name: "词条数",
      minInterval: 1,
      nameTextStyle: {
        color: token.colorTextSecondary,
        align: "left",
      },
      axisLabel: {
        color: token.colorTextSecondary,
      },
      splitLine: {
        lineStyle: { color: token.colorBorderSecondary, opacity: 0.58 },
      },
    },
    series: [
      {
        data: aggregatedStats.map((item) => item.count),
        type: "bar",
        barMaxWidth: 24,
        itemStyle: {
          color: token.colorPrimary,
          borderRadius: [4, 4, 0, 0],
        },
      },
    ],
  };

  const loadStats = useCallback(
    async (level: EnglishAbsorb) => {
      setLoading(true);
      try {
        const result = await mutateEnglishStats({ level });
        setStats(result);
        setStatsGranularity(getDefaultStatsGranularity(result.dailyStats));
        setMutedParts([]);
      } catch {
        setStats(undefined);
      } finally {
        setLoading(false);
      }
    },
    [mutateEnglishStats],
  );

  // 初始化加载数据
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadStats(EnglishAbsorb["一般"]);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadStats]);

  const colors = [
    token.colorPrimary, "#16a085", "#e59b36", "#8b78d8", "#db6270",
    "#379ac4", "#bb6daa", "#82a342", "#8593a7",
  ];
  const counts = new Map<string, number>();
  for (const [key, rawCount] of Object.entries(stats?.partSpeechStatisticalClass ?? {})) {
    const name = EnglishPartSpeech[Number(key)] ?? "未分类";
    const count = Number(rawCount);
    if (Number.isFinite(count) && count > 0) {
      counts.set(name, (counts.get(name) ?? 0) + count);
    }
  }
  const parts = Array.from(counts, ([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .map((part, i) => ({ ...part, color: colors[i % colors.length] }));
  // A word can carry several tags. Shares describe tags, not unique words.
  const tagCount = parts.reduce((sum, part) => sum + part.value, 0);
  const optionPie = {
    animation: false,
    tooltip: { trigger: "item", confine: true, formatter: "{b} · {c}" },
    series: [{
      type: "pie",
      radius: ["64%", "90%"],
      label: { show: false },
      itemStyle: { borderColor: token.colorBgContainer, borderWidth: 2 },
      // Keep arc lengths proportional to the full tag count when dimmed.
      data: parts.map(({ name, value, color }) => ({
        name, value,
        itemStyle: { color, opacity: mutedParts.includes(name) ? 0.14 : 1 },
      })),
    }],
  };
  const levelName = EnglishAbsorb[selectedLevel];
  const summary = [
    { label: "词库总量", value: stats?.totalCount },
    { label: "掌握程度", value: stats?.levelCount, filter: true },
    { label: `${levelName}词条占比`, value: `${stats?.percentage}%` },
  ];

  return (
    <div className="english-stats-page">
      <EnglishWorldPageHeader compact title="词库统计" actions={
        <Button onClick={() => navigate("/englishWorld/overwrite-stats")}>重复更新次数</Button>
      } />

      {loading ? (
        <div className="english-world-state-panel" aria-label="正在加载学习数据">
          <Spin size="large" />
          <span>正在整理学习数据...</span>
        </div>
      ) : !stats ? (
        <div className="english-world-state-panel" role="alert">
          <strong>学习数据加载失败</strong>
          <Button type="primary" size="large" onClick={() => void loadStats(selectedLevel)}>
            重新加载
          </Button>
        </div>
      ) : stats.totalCount === 0 ? (
        <div className="english-world-state-panel english-world-empty-panel">
          <Empty
            description={
              <div className="english-world-empty-copy">
                <strong>还没有学习数据</strong>
                <span>先往词库添加单词，学习趋势会从这里开始积累。</span>
              </div>
            }
          >
            <Button
              type="primary"
              onClick={() => navigate("/englishWorld/words")}
            >
              去词库添加
            </Button>
          </Empty>
        </div>
      ) : (
        <div className="english-stats-content">
          <section className="ew-stats-summary" aria-label="学习概况">
            {summary.map((item) => (
              <Card key={item.label} className="english-stats-summary-card">
                <div className="ew-stat-name">
                  {item.label}
                  {item.filter && (
                    <Select
                      aria-label="掌握程度"
                      style={{ width: 84 }}
                      options={enumToOptions(EnglishAbsorb, [EnglishAbsorb["不会"]])}
                      value={selectedLevel}
                      onChange={(level) => {
                        setSelectedLevel(level);
                        void loadStats(level);
                      }}
                    />
                  )}
                </div>
                <strong className="ew-stat-number">{item.value}</strong>
              </Card>
            ))}
          </section>

          <section className="ew-stats-charts" aria-label="学习趋势与分布">
            <Card
              className="english-stats-chart-card english-stats-timeline-card"
              title="新增单词趋势"
              extra={
                <Segmented<StatsGranularity>
                  className="english-stats-chart-range"
                  aria-label="统计时间粒度"
                  options={[
                    { label: "日", value: "day" },
                    { label: "周", value: "week" },
                    { label: "月", value: "month" },
                  ]}
                  value={statsGranularity}
                  onChange={setStatsGranularity}
                />
              }
            >
              <ReactECharts option={optionBar} notMerge style={{ height: 320 }} />
            </Card>
            <Card className="english-stats-chart-card" title="词性分布">
              {tagCount === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无词性标注" />
              ) : (
                <div className="ew-parts-content">
                  <div className="ew-parts-ring">
                    <ReactECharts option={optionPie} style={{ height: 200, width: "100%" }} />
                    <span><b>{tagCount}</b>次标注</span>
                  </div>
                  <ul className="ew-parts-legend" aria-label="各词性标注次数和占比">
                    {parts.map(({ name, value, color }) => (
                      <li key={name}>
                        <button
                          type="button"
                          aria-pressed={!mutedParts.includes(name)}
                          onClick={() => setMutedParts((hidden) =>
                            hidden.includes(name)
                              ? hidden.filter((part) => part !== name)
                              : [...hidden, name],
                          )}
                        >
                          <i aria-hidden="true" style={{ background: color }} />
                          <span>{name}</span>
                          <b>{value}</b>
                          <span>{formatShare.format(value / tagCount)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </section>
        </div>
      )}
    </div>
  );
};
