import { Button } from "antd";
import type { LearningPlanPreviewV1 } from "../contracts/learning-session";

function formatDuration(seconds: number) {
  const safeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  if (minutes === 0) return `预计 ${remainingSeconds} 秒`;
  if (remainingSeconds === 0) return `预计 ${minutes} 分钟`;
  return `预计 ${minutes} 分 ${remainingSeconds} 秒`;
}

export interface LearningPreviewPanelProps {
  preview?: LearningPlanPreviewV1;
  loading: boolean;
  mixedListening: boolean;
  error?: string;
  onExcludeWord(wordId: number, name: string): void;
  onChangeMode?: () => void;
  onRetry(): void;
}

function unavailableReason(word: LearningPlanPreviewV1["words"][number]) {
  if (word.reason === "LEARNING_CONTENT_UNAVAILABLE") {
    return "缺少单词或释义，请先在词库补全。";
  }
  if (word.audioEligibility === "ineligible") return "暂无可用发音。";
  return "暂时无法用所选方式练习。";
}

export function LearningPreviewPanel({
  preview,
  loading,
  mixedListening,
  error,
  onExcludeWord,
  onChangeMode,
  onRetry,
}: LearningPreviewPanelProps) {
  if (loading) return <p role="status">正在准备练习…</p>;
  if (error) {
    return <p role="alert">{error}<Button type="link" onClick={onRetry}>重新预览</Button></p>;
  }
  if (!preview) return <p>请选择至少一种练习方式。</p>;

  const unavailable = preview.words.filter(
    (word) => word.adaptationStatus === "unadapted",
  );
  const remaining = preview.wordCount - unavailable.length;
  const missingAudio = mixedListening
    ? preview.words.filter((word) =>
        word.adaptationStatus === "adapted" && word.audioEligibility === "ineligible",
      ).length
    : 0;
  const canChangeMode = onChangeMode && unavailable.some(
    (word) => word.reason !== "LEARNING_CONTENT_UNAVAILABLE",
  );

  return (
    <section aria-label="学习计划预览" className="learning-preview-panel">
      {unavailable.length > 0 ? (
        <div className="learning-preview-warning" role="alert">
          <p>{remaining > 0
            ? "跳过只对本轮生效，不会删除词库中的单词。"
            : "当前没有可练习的词，可取消并重新选词。"}</p>
          {unavailable.map((word) => {
            const name = word.word?.trim() || `本轮第 ${word.sourceOrder + 1} 个词`;
            return (
              <div key={word.wordId} className="learning-unavailable-word">
                <span><strong>{name}</strong> {unavailableReason(word)}</span>
                {remaining > 0 && (
                  <Button
                    aria-label={unavailable.length === 1
                      ? `跳过 ${name}，练剩下 ${remaining} 个词`
                      : `跳过 ${name}`}
                    onClick={() => onExcludeWord(word.wordId, name)}
                  >
                    {unavailable.length === 1 ? `跳过此词，练剩下 ${remaining} 个词` : "跳过此词"}
                  </Button>
                )}
              </div>
            );
          })}
          {canChangeMode && <Button type="link" onClick={onChangeMode}>换种练法</Button>}
        </div>
      ) : (
        <>
          <p><strong>{formatDuration(preview.estimatedSeconds)}</strong> · 共 {preview.wordCount} 个词</p>
          {missingAudio === 0 && (
            <p className="learning-preview-ready" role="status">✓ 全部词条已通过预览</p>
          )}
        </>
      )}
      {missingAudio > 0 && (
        <p className="learning-preview-warning" role="status">
          {missingAudio === preview.wordCount
            ? `${missingAudio} 个词都暂无可用发音，本轮不含听写，其他练习照常进行。`
            : `${missingAudio} 个词暂无可用发音，仅跳过对应的听写，其他练习照常进行。`}
        </p>
      )}
    </section>
  );
}
