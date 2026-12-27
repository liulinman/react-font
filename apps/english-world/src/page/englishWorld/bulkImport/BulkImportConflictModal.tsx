import { useMemo, useState } from "react";
import { Checkbox, Modal, Tag, Typography } from "antd";
import type {
  ImportUpdateField,
  ReviewedImportUpdate,
} from "@/server/word/word.type";
import {
  type ImportConflict,
  getImportDifferences,
  reviewedValues,
  updateLabels,
} from "./bulkImportReview";
import "./bulkImportReview.css";

const { Text } = Typography;

type BulkImportConflictModalProps = {
  confirming: boolean;
  conflict: ImportConflict | null;
  onCancel: () => void;
  onContinue: (updates?: ReviewedImportUpdate[]) => void;
};

function WordListPreview({ label, words }: { label: string; words: string[] }) {
  if (words.length === 0) return null;

  return (
    <div className="bulk-import-conflict-group">
      <Text strong>{label}</Text>
      <div className="bulk-import-conflict-words">
        {words.slice(0, 10).map((word) => (
          <Tag key={word}>{word}</Tag>
        ))}
        {words.length > 10 && (
          <Text type="secondary">等 {words.length} 个</Text>
        )}
      </div>
    </div>
  );
}

export function BulkImportConflictModal(props: BulkImportConflictModalProps) {
  if (!props.conflict) return null;
  return <ConflictDialog {...props} conflict={props.conflict} />;
}

function ConflictDialog({
  confirming,
  conflict,
  onCancel,
  onContinue,
}: BulkImportConflictModalProps & { conflict: ImportConflict }) {
  const [selected, setSelected] = useState<Record<number, ImportUpdateField[]>>(
    {},
  );
  const rows = useMemo(() => getImportDifferences(conflict), [conflict]);
  const reviewing = conflict.existingEntries !== undefined;
  const updates = rows.flatMap(({ original }) => {
    const fields = selected[original.id];
    return fields?.length ? [reviewedValues(original, fields)] : [];
  });
  const changeCount = updates.reduce(
    (count, item) => count + item.fields.length,
    0,
  );

  return (
    <Modal
      cancelButtonProps={{ disabled: confirming }}
      cancelText="返回检查"
      centered
      closable={!confirming}
      maskClosable={!confirming}
      keyboard={!confirming}
      okButtonProps={{
        disabled: reviewing && !conflict.importable && !changeCount,
      }}
      okText={reviewing ? "确认导入" : "继续导入"}
      confirmLoading={confirming}
      onCancel={onCancel}
      onOk={() => onContinue(reviewing ? updates : undefined)}
      open
      title={
        reviewing
          ? rows.length
            ? "核对已有词条的变更"
            : "确认新增词条"
          : "发现已有或重复词条，是否继续？"
      }
      width={reviewing ? 740 : 520}
    >
      <div className="bulk-import-conflict-content">
        {reviewing ? (
          <>
            <div>
              <strong aria-live="polite">
                新增 {conflict.importable} 个 · 已有 {conflict.skippedExisting}{" "}
                个 · 更新 {updates.length} 个词的 {changeCount} 项
              </strong>
              <p>
                {rows.length
                  ? "勾选要更新的字段。左侧是原值，右侧是新值。未勾选的内容保持原样。"
                  : "词库中没有同名词。确认后将新增这些词条。"}
              </p>
            </div>
            <div className="bulk-review-rows">
              {rows.map(({ original, changes }) => (
                <section key={original.id}>
                  <strong>{original.englishWord}</strong>
                  {!changes.length && (
                    <Text type="secondary"> 没有可更新的内容</Text>
                  )}
                  {changes.map(({ field, before, after }) => (
                    <Checkbox
                      className="bulk-review-change"
                      aria-label={
                        original.englishWord + " " + updateLabels[field]
                      }
                      aria-describedby={"review-" + original.id + "-" + field}
                      key={field}
                      disabled={confirming}
                      checked={selected[original.id]?.includes(field) ?? false}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setSelected((current) => {
                          const fields = current[original.id] ?? [];
                          return {
                            ...current,
                            [original.id]: checked
                              ? [...fields, field]
                              : fields.filter((key) => key !== field),
                          };
                        });
                      }}
                    >
                      <span
                        className="bulk-review-values"
                        id={"review-" + original.id + "-" + field}
                      >
                        <span>{updateLabels[field]}</span>
                        <span className="bulk-review-before">
                          {before || "（空）"}
                        </span>
                        <span aria-hidden="true">→</span>
                        <span>{after}</span>
                      </span>
                    </Checkbox>
                  ))}
                </section>
              ))}
            </div>
          </>
        ) : (
          <>
            <Text>
              词库中已存在 {conflict.skippedExisting} 个，本次输入重复{" "}
              {conflict.skippedDuplicate} 个。继续后将新增 {conflict.importable}{" "}
              个词条，被跳过的词不会覆盖原内容。
            </Text>
            <WordListPreview
              label="词库中已存在"
              words={conflict.existingWords}
            />
          </>
        )}
        <WordListPreview
          label={
            reviewing
              ? "本次输入重复 " +
                conflict.skippedDuplicate +
                " 个，仅取首次输入"
              : "本次输入重复"
          }
          words={conflict.duplicateWords}
        />
      </div>
    </Modal>
  );
}
