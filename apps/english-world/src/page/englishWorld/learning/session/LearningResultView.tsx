import { useState } from "react";
import { Button } from "antd";
import { Link } from "react-router-dom";
import type {
  LearningSessionDetailV1,
  LearningWordOutcome,
} from "../contracts/learning-session";
import { MODE_LABELS } from "../shared/modeLabels";
import { LearningSetupDrawer } from "../setup/LearningSetupDrawer";

const OUTCOME_LABELS: Record<LearningWordOutcome, string> = {
  independentCorrect: "独立答对",
  hintedCorrect: "提示后答对",
  needsWork: "仍需加强",
  pending: "待处理",
};

function formatElapsed(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return minutes > 0
    ? `${minutes} 分 ${remainingSeconds} 秒`
    : `${remainingSeconds} 秒`;
}

function formatReviewAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "时间待同步";
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Shanghai",
    hour12: false,
  }).format(date);
}

function ResultHeader() {
  return (
    <header className="learning-session-header">
      <h1>学习结果</h1>
      <Link className="learning-return" to="/englishWorld/words">返回词库</Link>
    </header>
  );
}

export function LearningResultView({ snapshot }: { snapshot: LearningSessionDetailV1 }) {
  const [retryOpen, setRetryOpen] = useState(false);
  const result = snapshot.result;
  if (!result) {
    const correct = snapshot.submittedResults.filter(
      (attempt) => attempt.outcome === "correct",
    ).length;
    const incorrect = snapshot.submittedResults.filter(
      (attempt) => attempt.outcome === "incorrect",
    ).length;
    const skipped = snapshot.submittedResults.filter(
      (attempt) => attempt.outcome === "skipped",
    ).length;

    return (
      <section aria-label="学习结果" className="learning-result-view">
        <ResultHeader />
        <section aria-label="作答结果">
          <h2>作答结果</h2>
          <p>{snapshot.submittedResults.length} 次作答</p>
          <ul>
            <li>答对 {correct} 次</li>
            <li>答错 {incorrect} 次</li>
            <li>跳过 {skipped} 次</li>
          </ul>
        </section>
        <p role="status">
          单词完成数、提示使用和等级变化暂无统计，等待服务端汇总。
        </p>
      </section>
    );
  }

  const retryWords = result.words.filter(
    ({ outcome }) => outcome === "hintedCorrect" || outcome === "needsWork",
  );

  return (
    <section aria-label="学习结果" className="learning-result-view">
      <ResultHeader />
      <div className="learning-result-overview">
        <span>已完成 {result.completedWords} 个词</span>
        <span>用时 {formatElapsed(result.elapsedSeconds)}</span>
        <span>等级变化 {result.levelChanges} 个词</span>
      </div>
      <div className="learning-result-metrics">
        <article>
          <strong>{result.independentCorrect}</strong>
          <span>独立答对</span>
        </article>
        <article>
          <strong>{result.hintedCorrect}</strong>
          <span>提示后答对</span>
        </article>
        <article>
          <strong>{result.needsWork}</strong>
          <span>仍需加强</span>
        </article>
        <article>
          <strong>{result.pending}</strong>
          <span>待处理</span>
        </article>
      </div>
      {retryWords.length > 0 && (
        <div className="learning-result-summary">
          <p>再练一遍「提示后答对」和「仍需加强」的词</p>
          <Button type="primary" onClick={() => setRetryOpen(true)}>
            再练这 {retryWords.length} 个词
          </Button>
        </div>
      )}
      {retryOpen && retryWords.length > 0 && (
        <LearningSetupDrawer
          open
          scope={{
            kind: "retry",
            wordIds: retryWords.map(({ wordId }) => wordId),
            count: retryWords.length,
            masteryFilterLabel: retryWords.map(({ word }) => word).join("、"),
          }}
          onClose={() => setRetryOpen(false)}
        />
      )}
      {result.words.length > 0 ? (
        <ul className="learning-result-words">
          {result.words.map((word) => (
            <li key={word.wordId}>
              <div className="learning-result-word">
                <strong>{word.word}</strong>
                {word.outcome && (
                  <span className="learning-result-outcome" data-outcome={word.outcome}>
                    {OUTCOME_LABELS[word.outcome]}
                  </span>
                )}
              </div>
              {word.outcome === "pending" ? (
                <span className="learning-result-awaiting">等待本轮作答结果</span>
              ) : (
                <div className="learning-result-word-detail">
                  <span>
                    掌握度 {word.originalLevel} → {word.systemLevel}
                    {word.manualLevel === null
                      ? ""
                      : `（用户调整为 ${word.manualLevel}）`}
                  </span>
                  <span>
                    下次复习{" "}
                    <time dateTime={word.nextReviewAt}>
                      {formatReviewAt(word.nextReviewAt)}
                    </time>
                  </span>
                  <span>推荐方式：{MODE_LABELS[word.recommendedMode]}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
