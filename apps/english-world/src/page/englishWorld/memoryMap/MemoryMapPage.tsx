import { useEffect, useRef, useState } from "react";
import { Button } from "antd";
import { ArrowLeftOutlined, ReloadOutlined } from "@ant-design/icons";
import { Link, useNavigate } from "react-router-dom";
import request from "@font/api";
import { memoryMapOverview, memoryMapWordDetail } from "../server/learning";
import { BritishPronunciationButton } from "../component/BritishPronunciationButton";
import { LearningSetupDrawer } from "../learning/setup/LearningSetupDrawer";
import type { LearningWord, MemoryMapOverview } from "../types/learning";
import { getLevelLabel } from "../utils/wordLabels";
import { WordJourneyPanel } from "./WordJourneyPanel";
import "./MemoryMapPage.css";

type MemoryExample = {
  sentence: string;
  translation: string;
};

const naturalExamplesByWord: Record<string, MemoryExample[]> = {
  attorney: [
    {
      sentence: "The attorney reviewed the contract before we signed it.",
      translation: "签合同前，律师先审阅了这份合同。",
    },
    {
      sentence: "She called her attorney before answering any questions.",
      translation: "回答任何问题前，她先给律师打了电话。",
    },
  ],
  anthropic: [
    {
      sentence:
        "The researchers studied how anthropic activity changed the river.",
      translation: "研究人员研究了人类活动如何改变这条河流。",
    },
    {
      sentence: "The report focused on anthropic effects on the local climate.",
      translation: "这份报告关注人类活动对当地气候的影响。",
    },
  ],
  chore: [
    {
      sentence: "Doing laundry is my least favorite chore on weekends.",
      translation: "洗衣服是我周末最不喜欢做的家务。",
    },
    {
      sentence:
        "Taking out the trash is a simple chore, but I always forget it.",
      translation: "倒垃圾是件简单的家务，但我总是忘记。",
    },
  ],
  debt: [
    {
      sentence: "He worked extra hours to pay off his student debt.",
      translation: "他加班工作来还清学生贷款。",
    },
    {
      sentence: "The company reduced its debt after a strong sales year.",
      translation: "销售表现强劲的一年后，公司减少了债务。",
    },
  ],
  explode: [
    {
      sentence: "The crowd seemed ready to explode with excitement.",
      translation: "人群兴奋得像要爆发一样。",
    },
    {
      sentence: "The number of messages exploded after the announcement.",
      translation: "公告发布后，消息数量激增。",
    },
  ],
  flush: [
    {
      sentence: "Please flush the glass with clean water before using it.",
      translation: "使用前，请用清水冲洗这个杯子。",
    },
    {
      sentence: "A quick flush cleared the dust from the pipe.",
      translation: "快速冲洗一下就把管道里的灰尘清掉了。",
    },
  ],
  fragile: [
    {
      sentence: "The box says the glasses inside are fragile.",
      translation: "盒子上写着里面的玻璃杯易碎。",
    },
    {
      sentence: "Their agreement was fragile and needed careful handling.",
      translation: "他们的协议很脆弱，需要谨慎处理。",
    },
  ],
  "knock over": [
    {
      sentence: "Be careful not to knock over the coffee on your desk.",
      translation: "小心别把桌上的咖啡碰倒。",
    },
    {
      sentence: "The strong wind knocked over several signs outside the store.",
      translation: "强风把店外的几个牌子吹倒了。",
    },
  ],
  negative: [
    {
      sentence: "Try not to let one negative comment ruin your day.",
      translation: "别让一句负面评价毁掉你一整天的心情。",
    },
    {
      sentence: "The test result was negative, so she felt relieved.",
      translation: "检测结果为阴性，所以她松了一口气。",
    },
  ],
  phrase: [
    {
      sentence: "I wrote down the phrase so I could use it later.",
      translation: "我把这个短语记下来，方便以后使用。",
    },
    {
      sentence: "That phrase sounds natural in everyday conversation.",
      translation: "那个短语在日常对话里听起来很自然。",
    },
  ],
  recession: [
    {
      sentence: "Many companies slowed hiring during the recession.",
      translation: "经济衰退期间，许多公司放慢了招聘速度。",
    },
    {
      sentence: "Families became more careful with money during the recession.",
      translation: "经济衰退期间，许多家庭花钱更谨慎了。",
    },
  ],
  recover: [
    {
      sentence: "She took a few days off to recover from the flu.",
      translation: "她休息了几天来从流感中恢复过来。",
    },
    {
      sentence: "The team recovered quickly after losing the first game.",
      translation: "输掉第一场后，团队很快恢复了状态。",
    },
  ],
  resilient: [
    {
      sentence: "She stayed resilient even after the project failed.",
      translation: "即使项目失败了，她依然保持韧性。",
    },
    {
      sentence: "A resilient system can keep working when one part fails.",
      translation: "有韧性的系统在某个部分失败时仍能继续运行。",
    },
  ],
  telepathic: [
    {
      sentence: "The twins joked that their timing felt almost telepathic.",
      translation: "这对双胞胎开玩笑说，他们的默契几乎像心灵感应。",
    },
    {
      sentence: "He guessed what I wanted with almost telepathic accuracy.",
      translation: "他几乎像有心灵感应一样准确猜到了我想要什么。",
    },
  ],
  vehicle: [
    {
      sentence: "The delivery vehicle stopped outside our building.",
      translation: "送货车辆停在了我们楼外。",
    },
    {
      sentence: "The app became a vehicle for sharing local news.",
      translation: "这个应用成了分享本地新闻的媒介。",
    },
  ],
  vibe: [
    {
      sentence:
        "The small cafe had a relaxed vibe, so we stayed there for hours.",
      translation: "这家小咖啡馆氛围很放松，所以我们在那里待了好几个小时。",
    },
    {
      sentence: "The meeting had a strange vibe after everyone went quiet.",
      translation: "大家都安静下来后，会议的气氛变得有点奇怪。",
    },
  ],
};

function WordExamples({ word }: { word: LearningWord }) {
  const [index, setIndex] = useState<number>();
  const [showTranslation, setShowTranslation] = useState(false);
  const examples = naturalExamplesByWord[word.word.trim().toLowerCase()];
  if (!Array.isArray(examples) || !examples.length) return null;
  const example = index === undefined ? undefined : examples[index];

  return (
    <section className="ew-map-examples" aria-label="参考例句">
      <div className="ew-map-row">
        <h3>参考例句</h3>
        <Button type="link" onClick={() => {
          setIndex(index === undefined ? 0 : (index + 1) % examples.length);
          setShowTranslation(false);
        }}>
          {example ? "换一句" : "查看例句"}
        </Button>
      </div>
      {example && (
        <>
          <div className="ew-map-row">
            <p lang="en">{example.sentence}</p>
            <BritishPronunciationButton ariaLabel="播放例句发音" word={example.sentence} />
          </div>
          {showTranslation
            ? <p>{example.translation}</p>
            : <Button type="link" onClick={() => setShowTranslation(true)}>查看翻译</Button>}
        </>
      )}
    </section>
  );
}

function MemoryMetrics({ overview }: { overview: MemoryMapOverview }) {
  const total = overview.levels.reduce((sum, item) => sum + item.count, 0);
  const mastered = overview.levels
    .filter((item) => item.level >= 2)
    .reduce((sum, item) => sum + item.count, 0);
  const { recentSessions, recentAccuracy } = overview.streakLikeStats;
  return (
    <dl className="ew-map-metrics">
      <div><dt>词库总量</dt><dd>{total.toLocaleString("zh-CN")}</dd></div>
      <div><dt>低掌握词</dt><dd>{(total - mastered).toLocaleString("zh-CN")}</dd></div>
      <div><dt>熟练及以上</dt><dd>{total ? `${Math.round((mastered / total) * 100)}%` : "—"}</dd></div>
      <div><dt>近 7 天正确率</dt><dd>{recentSessions ? `${recentAccuracy}%` : "—"}</dd></div>
    </dl>
  );
}

function WordDetails({ word }: { word: LearningWord }) {
  const [reviewOpen, setReviewOpen] = useState(false);
  const navigate = useNavigate();
  const action = word.journey?.nextAction;
  const startRecommendedPractice = () => {
    if (action?.type === "context") {
      const params = new URLSearchParams({ source: "cockpit", words: word.word });
      navigate(`/englishWorld/context-lab?${params.toString()}`);
    } else if (action?.type !== "wait") {
      setReviewOpen(true);
    }
  };

  return (
    <section aria-label="当前词详情" className="ew-map-details">
      <div className="ew-map-row">
        <div className="ew-map-word">
          <h2 lang="en">{word.word}</h2>
          <BritishPronunciationButton wordId={word.id} word={word.word.trim()} size="middle" />
        </div>
        <span className="ew-map-level">词库等级 · {getLevelLabel(word.level).label}</span>
      </div>
      {word.phonetic && <span className="ew-map-phonetic">{word.phonetic}</span>}
      <div className="ew-map-row ew-map-meaning">
        <p>{word.meaning || "暂无释义"}</p>
        <Link to={`/englishWorld/words?${new URLSearchParams({ englishWord: word.word })}`}>
          在词库中查看
        </Link>
      </div>
      <WordJourneyPanel journey={word.journey}>
        <div className="ew-map-actions" role="group" aria-label="行动中心">
          {action?.type !== "wait" && (
            <Button type="primary" onClick={startRecommendedPractice}>
              {action?.label || "复习这个词"}
            </Button>
          )}
          {(action?.type === "context" || action?.type === "wait") && (
            <Button onClick={() => setReviewOpen(true)}>仍要复习这个词</Button>
          )}
        </div>
      </WordJourneyPanel>
      <WordExamples word={word} />
      {reviewOpen && (
        <LearningSetupDrawer
          open
          scope={{
            kind: "selection",
            wordIds: [word.id],
            count: 1,
            masteryFilterLabel: `单词复习进度 · ${word.word}`,
          }}
          onClose={() => setReviewOpen(false)}
        />
      )}
    </section>
  );
}

export function MemoryMapPage() {
  const navigate = useNavigate();
  const detailRequestId = useRef(0);
  const [overview, setOverview] = useState<MemoryMapOverview | null>();
  const [attempt, setAttempt] = useState(0);
  const [selectedWord, setSelectedWord] = useState<LearningWord>();
  const [detailError, setDetailError] = useState(false);

  useEffect(() => {
    let mounted = true;
    void request(memoryMapOverview({ days: 7 }))
      .then((data) => {
        if (!mounted) return;
        setOverview(data);
        setSelectedWord(data.weakWords[0]);
      })
      .catch(() => { if (mounted) setOverview(null); });
    return () => {
      mounted = false;
      detailRequestId.current = 0;
    };
  }, [attempt]);

  const selectWord = async (word: LearningWord) => {
    const requestId = ++detailRequestId.current;
    setSelectedWord(word);
    setDetailError(false);
    try {
      const detail = await request(memoryMapWordDetail({ wordId: word.id }));
      if (requestId === detailRequestId.current) setSelectedWord(detail);
    } catch {
      if (requestId === detailRequestId.current) setDetailError(true);
    }
  };

  return (
    <div className="memory-map-page ew-map">
      <header className="ew-map-row">
        <h1>单词复习进度</h1>
        <Button type="text" icon={<ArrowLeftOutlined aria-hidden />} onClick={() => navigate("/englishWorld/words")}>
          返回我的单词
        </Button>
      </header>
      {overview === undefined ? (
        <p className="ew-map-notice" role="status">正在读取学习记录…</p>
      ) : overview === null ? (
        <div className="ew-map-notice">
          <p role="alert">单词复习进度暂时无法加载，请稍后重试。</p>
          <Button icon={<ReloadOutlined aria-hidden />} onClick={() => {
            setOverview(undefined);
            setAttempt((count) => count + 1);
          }}>重试</Button>
        </div>
      ) : (
        <>
          <MemoryMetrics overview={overview} />
          {selectedWord ? (
            <div className="ew-map-layout">
              <section aria-label="弱词队列" className="ew-map-queue">
                <h2>弱词队列 <span>{overview.weakWords.length}</span></h2>
                <ul>
                  {overview.weakWords.map((word) => (
                    <li key={word.id}>
                      <button
                        type="button"
                        aria-label={`查看 ${word.word} 的掌握轨迹`}
                        aria-pressed={selectedWord.id === word.id}
                        onClick={() => void selectWord(word)}
                      >
                        <strong lang="en">{word.word}</strong>
                        <span>{word.journey?.label || "证据暂不可用"}</span>
                        <small>{word.meaning || "暂无释义"}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              <div>
                {detailError && (
                  <div role="status" className="ew-map-notice">
                    暂时无法刷新，当前显示上次读取的词条。
                    <Button aria-label="重试加载词条" onClick={() => void selectWord(selectedWord)}>重试</Button>
                  </div>
                )}
                <WordDetails key={selectedWord.id} word={selectedWord} />
              </div>
            </div>
          ) : (
            <div className="ew-map-notice">
              <p role="status">
                {overview.levels.some(({ count }) => count > 0)
                  ? "暂无低掌握词，可以去词库自行选词练习。"
                  : "词库还是空的，添加单词后就能在这里查看掌握情况。"}
              </p>
              <Button type="primary" onClick={() => navigate("/englishWorld/words")}>打开词库</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
