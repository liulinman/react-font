import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, Checkbox, Dropdown, Empty, Image, Spin } from "antd";
import type { WordList } from "@/server/word/word.type";
import { NoteContent } from "@/components/notes/NoteContent";
import { BritishPronunciationButton } from "./BritishPronunciationButton";
import { WordLevelQuickEdit } from "./WordLevelQuickEdit";
import { WordKnowledgeLinks } from "./WordNoteDisplay";
import {
  getLevelLabel,
  getPartSpeechLabel,
  getTypeLabel,
} from "../utils/wordLabels";
import {
  getContextLabReferenceLabel,
  isExternalReference,
  parseContextLabReference,
  type ParsedContextLabReference,
} from "../utils/contextLabReference";
import { BrowserSourceLink, BrowserWordSources } from "./BrowserWordSources";
import {
  DeleteOutlined,
  EditOutlined,
  EllipsisOutlined,
  FileTextOutlined,
  LinkOutlined,
  PictureOutlined,
  PlusOutlined,
  ExportOutlined,
} from "@ant-design/icons";
import "./wordDictionary.css";
type Props = {
  filtered?: boolean;
  selectionActions?: ReactNode;
  words: WordList[];
  loading: boolean;
  selectedIds: number[];
  onSelect: (ids: number[]) => void;
  onEdit: (word: WordList, note: boolean) => void;
  onDelete: (id: number) => void;
  onLevel: (word: WordList, level: number) => void;
  updatingIds: number[];
  onReference?: (ref: ParsedContextLabReference, word: WordList) => void;
  onAdd?: () => void;
};
export function WordDictionary({
  filtered,
  selectionActions,
  words,
  loading,
  selectedIds,
  onSelect,
  onEdit,
  onDelete,
  onLevel,
  updatingIds,
  onReference,
  onAdd,
}: Props) {
  const [activeId, setActiveId] = useState<number | null>(null);
  const content = useRef<HTMLElement>(null);
  const active = words.find((w) => w.id === activeId) ?? words[0];
  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [active?.id]);
  const selectedOnPage = words.filter((word) =>
    selectedIds.includes(word.id),
  ).length;
  const ref = active && parseContextLabReference(active.englishReference);
  const date = (value?: string) =>
    value ? new Date(value).toLocaleString() : "未记录";
  return (
    <Spin spinning={loading}>
      <div className="word-dictionary" aria-label="词典式词库">
        <aside className="word-dictionary-index" aria-label="词条索引">
          <header>
            {selectedOnPage && selectionActions ? (
              <div className="word-dictionary-selected">
                <strong>已选 {selectedOnPage}</strong>
                {selectionActions}
              </div>
            ) : (
              <strong>{filtered ? "筛选结果" : "全部词条"}</strong>
            )}
            <Checkbox
              aria-label="全选当前页"
              disabled={!words.length}
              indeterminate={
                selectedOnPage > 0 && selectedOnPage < words.length
              }
              checked={!!words.length && selectedOnPage === words.length}
              onChange={(e) =>
                onSelect(
                  e.target.checked
                    ? [...new Set([...selectedIds, ...words.map((w) => w.id)])]
                    : selectedIds.filter(
                        (id) => !words.some((w) => w.id === id),
                      ),
                )
              }
            >
              本页全选
            </Checkbox>
          </header>
          {words.length ? (
            words.map((w) => (
              <div
                key={w.id}
                className={`word-dictionary-row${w.id === active?.id ? " is-active" : ""}`}
              >
                <Checkbox
                  aria-label={`选择 ${w.englishWord}`}
                  checked={selectedIds.includes(w.id)}
                  onChange={(e) =>
                    onSelect(
                      e.target.checked
                        ? [...selectedIds, w.id]
                        : selectedIds.filter((id) => id !== w.id),
                    )
                  }
                />
                <button
                  aria-label={`查看 ${w.englishWord}`}
                  aria-current={w.id === active?.id ? "true" : undefined}
                  onClick={() => setActiveId(w.id)}
                >
                  <span>
                    <strong>{w.englishWord}</strong>
                    <small data-level={w.englishLevel}>
                      {getLevelLabel(w.englishLevel).label}
                    </small>
                  </span>
                  <p title={w.englishChinese || undefined}>
                    {w.englishChinese || "未填写释义"}
                  </p>
                </button>
              </div>
            ))
          ) : (
            <Empty description="没有找到词条">
              <Button onClick={onAdd}>添加单词</Button>
            </Empty>
          )}
        </aside>
        <section
          className="word-dictionary-detail"
          ref={content}
          aria-label="词条完整内容"
        >
          {active ? (
            <article key={active.id}>
              <header className="word-dictionary-head">
                <div className="word-dictionary-title">
                  <h2>{active.englishWord}</h2>
                  <BritishPronunciationButton
                    wordId={active.id}
                    word={active.englishWord}
                  />
                </div>
                <div className="word-dictionary-edit">
                  <Button
                    type="text"
                    icon={<EditOutlined />}
                    aria-label="编辑词条"
                    onClick={() => onEdit(active, false)}
                  >
                    编辑词条
                  </Button>
                  <Dropdown
                    trigger={["click"]}
                    menu={{
                      items: [
                        {
                          key: "delete",
                          danger: true,
                          label: "删除词条",
                          icon: <DeleteOutlined />,
                        },
                      ],
                      onClick: () => onDelete(active.id),
                    }}
                  >
                    <Button
                      type="text"
                      aria-label="更多词条操作"
                      icon={<EllipsisOutlined />}
                    />
                  </Dropdown>
                </div>
              </header>
              <div className="word-dictionary-pronunciation">
                <span>{active.englishPhonetic || "未添加音标"}</span>
                <span>{getTypeLabel(active.englishType).label}</span>
                <a
                  href={`https://www.baidu.com/s?wd=${encodeURIComponent(active.englishWord)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  外部查询 <ExportOutlined />
                </a>
              </div>
              <div className="word-dictionary-meaning">
                <span>
                  {active.englishPartSpeech
                    ?.map((p) => getPartSpeechLabel(p).label)
                    .join(" / ") || "未分类"}
                </span>
                <strong>{active.englishChinese || "未填写释义"}</strong>
              </div>
              <div className="word-dictionary-level">
                <span>掌握程度</span>
                <WordLevelQuickEdit
                  word={active.englishWord}
                  value={active.englishLevel}
                  loading={updatingIds.includes(active.id)}
                  onChange={(level) => onLevel(active, level)}
                />
              </div>
              {active.englishNote && (
                <section className="word-dictionary-note">
                  <header>
                    <h3>
                      <FileTextOutlined />
                      笔记
                    </h3>
                    <Button
                      type="text"
                      icon={<EditOutlined />}
                      aria-label="编辑笔记"
                      onClick={() => onEdit(active, true)}
                    >
                      编辑笔记
                    </Button>
                  </header>
                  <NoteContent text={active.englishNote} />
                </section>
              )}
              <div className="word-dictionary-additions">
                {!active.englishNote && (
                  <Button
                    type="text"
                    icon={<PlusOutlined />}
                    onClick={() => onEdit(active, true)}
                  >
                    记笔记
                  </Button>
                )}
                <WordKnowledgeLinks
                  wordId={active.id}
                  hasNote={!!active.englishNote}
                />
                {!active.englishImg && (
                  <Button
                    type="text"
                    icon={<PictureOutlined />}
                    onClick={() => onEdit(active, false)}
                  >
                    添加图片
                  </Button>
                )}
              </div>
              {active.englishImg && (
                <section className="word-dictionary-image">
                  <h3>
                    <PictureOutlined />
                    词条图片
                  </h3>
                  <Image
                    src={active.englishImg}
                    alt={`${active.englishWord} 图片`}
                    width={160}
                  />
                </section>
              )}
              <BrowserWordSources wordId={active.id} />
              <section className="word-dictionary-source">
                <h3>
                  <LinkOutlined />
                  来源与记录
                </h3>
                <dl>
                  <dt>引用</dt>
                  <dd>
                    {ref ? (
                      <Button
                        type="link"
                        onClick={() => onReference?.(ref, active)}
                      >
                        {getContextLabReferenceLabel(ref)}
                      </Button>
                    ) : active.englishReference ? (
                      isExternalReference(active.englishReference) ? (
                        <a
                          href={active.englishReference}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {active.englishReference}
                        </a>
                      ) : (
                        active.englishReference
                      )
                    ) : (
                      "未填写"
                    )}
                  </dd>
                  <dt>来源链接</dt>
                  <dd>
                    <BrowserSourceLink url={active.sourceUrl} />
                  </dd>
                  <dt>添加时间</dt>
                  <dd>{date(active.englishCreateTime)}</dd>
                  <dt>更新时间</dt>
                  <dd>{date(active.englishUpdateTime)}</dd>
                  <dt>覆盖次数</dt>
                  <dd>{active.englishOverwriteCount ?? 0} 次</dd>
                  <dt>词条编号</dt>
                  <dd>{active.id}</dd>
                </dl>
              </section>
            </article>
          ) : (
            <p>选择词条后在这里阅读完整内容。</p>
          )}
        </section>
      </div>
    </Spin>
  );
}
