import { useMemo } from "react";
import { Button, Empty, Image, Space, Table, Tag, Tooltip, Typography } from "antd";
import type { TableProps } from "antd";
import {
  BookOutlined,
  DeleteFilled,
  EditFilled,
  RightOutlined,
} from "@ant-design/icons";
import moment from "moment";
import type { WordList } from "@/server/word/word.type";
import { BritishPronunciationButton } from "./BritishPronunciationButton";
import { BrowserSourceLink } from "./BrowserWordSources";
import { WordExpandedNote } from "./WordNoteDisplay";
import { WordLevelQuickEdit } from "./WordLevelQuickEdit";
import { hasDisplayNote } from "../utils/wordNote";
import {
  getPartSpeechLabel,
  getTypeLabel,
} from "../utils/wordLabels";
import {
  getContextLabReferenceLabel,
  isExternalReference,
  parseContextLabReference,
  type ParsedContextLabReference,
} from "../utils/contextLabReference";
import {
  type WordTableColumnKey,
  WORD_TABLE_COLUMN_ORDER,
} from "../utils/wordTableColumnsPreference";

const { Paragraph } = Typography;

export const WORD_TABLE_SCROLL_Y = 620;
/** 勾选列 + 展开列的固定宽度，用于计算横向滚动宽度。 */
export const WORD_TABLE_FIXED_COLUMNS_WIDTH = 96;
export const WORD_TABLE_ACTION_WIDTH = 112;

const WORD_TABLE_COLUMN_WIDTHS: Record<WordTableColumnKey, number> = {
  index: 72,
  englishWord: 170,
  englishPhonetic: 140,
  englishPartSpeech: 190,
  englishChinese: 280,
  englishLevel: 130,
  englishImg: 100,
  englishType: 92,
  englishReference: 180,
  sourceUrl: 112,
  englishCreateTime: 132,
  englishUpdateTime: 132,
};

/** 将换行符转换为可视段落，用于释义/笔记的 Tooltip。 */
const formatNote = (text?: string) => {
  if (!text) return null;
  return (
    <div style={{ maxHeight: "400px", maxWidth: "800px", overflow: "auto" }}>
      {text.split("\n").map((item, index) => (
        <span key={index}>
          {item}
          <br />
        </span>
      ))}
    </div>
  );
};

const shouldShowTooltip = (text?: string, limit = 12) => {
  if (!text) return false;
  return text.length > limit;
};

type WordTableColumnHandlers = {
  visibleColumns: WordTableColumnKey[];
  page: number;
  pageSize: number;
  onEdit: (word: WordList, note?: boolean) => void;
  onDelete: (id: number) => void;
  onLevel: (word: WordList, level: number) => void;
  updatingIds: number[];
  onReference?: (
    reference: ParsedContextLabReference,
    word: WordList,
  ) => void;
};

export const buildWordTableColumns = ({
  visibleColumns,
  page,
  pageSize,
  onEdit,
  onDelete,
  onLevel,
  updatingIds,
  onReference,
}: WordTableColumnHandlers): TableProps<WordList>["columns"] => {
  const isVisible = (key: WordTableColumnKey) =>
    visibleColumns.includes(key);

  const columns: TableProps<WordList>["columns"] = [];

  if (isVisible("index")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.index,
      title: "序号",
      dataIndex: "key",
      key: "index",
      align: "center",
      render: (_text, _record, index) => {
        const serialNumber = (page - 1) * pageSize + index + 1;
        return <span className="word-index">{serialNumber}</span>;
      },
    });
  }

  if (isVisible("englishWord")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishWord,
      title: "单词",
      dataIndex: "englishWord",
      key: "englishWord",
      render: (text: string, record: WordList) => (
        <span className="word-title-stack">
          <span className="word-title-cell">
            <a
              href={`https://www.baidu.com/s?wd=${encodeURIComponent(text)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="word-link"
              onClick={(e) => e.stopPropagation()}
            >
              {text}
            </a>
            <BritishPronunciationButton wordId={record.id} word={text} />
          </span>
          {hasDisplayNote(record.englishNote) && (
            <span className="word-note-indicator">有笔记</span>
          )}
        </span>
      ),
    });
  }

  if (isVisible("englishPhonetic")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishPhonetic,
      title: "音标",
      dataIndex: "englishPhonetic",
      key: "englishPhonetic",
      render: (text: string) => <span className="word-phonetic">{text || "-"}</span>,
    });
  }

  if (isVisible("englishPartSpeech")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishPartSpeech,
      title: "词性",
      dataIndex: "englishPartSpeech",
      key: "englishPartSpeech",
      align: "left",
      render: (partSpeechList?: number[]) => {
        if (!partSpeechList || partSpeechList.length === 0) {
          return <span className="word-muted">-</span>;
        }

        // 最多显示3个，超过的用 +N 表示
        const displayList = partSpeechList.slice(0, 3);
        const remainingCount = partSpeechList.length - 3;

        const allTags = partSpeechList
          .map(
            (partSpeech) => getPartSpeechLabel(partSpeech)?.label || "未知",
          )
          .join("、");

        return (
          <Tooltip title={partSpeechList.length > 3 ? allTags : undefined}>
            <Space size={2} wrap style={{ maxWidth: "100%" }}>
              {displayList.map((partSpeech) => {
                const info = getPartSpeechLabel(partSpeech);
                return (
                  <Tag
                    key={partSpeech}
                    color={info?.color || "default"}
                    style={{ margin: 0, fontSize: "12px" }}
                  >
                    {info?.label || "未知"}
                  </Tag>
                );
              })}
              {remainingCount > 0 && (
                <Tag color="default" style={{ margin: 0, fontSize: "12px" }}>
                  +{remainingCount}
                </Tag>
              )}
            </Space>
          </Tooltip>
        );
      },
    });
  }

  if (isVisible("englishChinese")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishChinese,
      title: "中文释义",
      dataIndex: "englishChinese",
      key: "englishChinese",
      ellipsis: true,
      render: (englishChinese: string) => {
        const paragraph = (
          <Paragraph
            style={{ marginBottom: 0, maxWidth: 260 }}
            ellipsis={{ rows: 2, tooltip: false }}
          >
            {englishChinese || "-"}
          </Paragraph>
        );
        if (shouldShowTooltip(englishChinese, 20)) {
          return (
            <Tooltip placement="topLeft" title={formatNote(englishChinese)}>
              {paragraph}
            </Tooltip>
          );
        }
        return paragraph;
      },
    });
  }

  if (isVisible("englishLevel")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishLevel,
      title: "掌握程度",
      dataIndex: "englishLevel",
      key: "englishLevel",
      align: "center",
      render: (_level: number, record: WordList) => (
        <WordLevelQuickEdit
          word={record.englishWord}
          value={record.englishLevel}
          loading={updatingIds.includes(record.id)}
          onChange={(level) => onLevel(record, level)}
        />
      ),
    });
  }

  if (isVisible("englishImg")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishImg,
      title: "图片",
      dataIndex: "englishImg",
      key: "englishImg",
      align: "center",
      render: (value?: string) =>
        value ? (
          <Image
            src={value}
            width={40}
            height={40}
            style={{ borderRadius: "4px", objectFit: "cover" }}
          />
        ) : (
          <span className="word-muted">-</span>
        ),
    });
  }

  if (isVisible("englishType")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishType,
      title: "类型",
      dataIndex: "englishType",
      key: "englishType",
      align: "center",
      render: (type: number) => {
        const info = getTypeLabel(type);
        return <Tag color={info.color}>{info.label}</Tag>;
      },
    });
  }

  if (isVisible("englishReference")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishReference,
      title: "引用",
      dataIndex: "englishReference",
      key: "englishReference",
      ellipsis: true,
      render: (text: string, record: WordList) => {
        const contextLabReference = parseContextLabReference(text);
        const isUrl = isExternalReference(text);

        return (
          <Tooltip title={text} placement="topLeft">
            {contextLabReference ? (
              <button
                type="button"
                className="word-reference-link word-reference-link-internal"
                onClick={(event) => {
                  event.stopPropagation();
                  onReference?.(contextLabReference, record);
                }}
              >
                {getContextLabReferenceLabel(contextLabReference)}
              </button>
            ) : isUrl ? (
              <a
                href={text}
                target="_blank"
                rel="noopener noreferrer"
                className="word-reference-link"
                onClick={(e) => e.stopPropagation()}
              >
                {text}
              </a>
            ) : (
              <span className="word-reference-text">{text || "-"}</span>
            )}
          </Tooltip>
        );
      },
    });
  }

  if (isVisible("sourceUrl")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.sourceUrl,
      title: "来源链接",
      dataIndex: "sourceUrl",
      key: "sourceUrl",
      render: (url: WordList["sourceUrl"]) => <BrowserSourceLink url={url} />,
    });
  }

  if (isVisible("englishCreateTime")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishCreateTime,
      title: "创建时间",
      dataIndex: "englishCreateTime",
      key: "englishCreateTime",
      render: (utcTime: string) => (
        <span className="word-date">
          {moment(utcTime).local().format("YYYY-MM-DD")}
        </span>
      ),
    });
  }

  if (isVisible("englishUpdateTime")) {
    columns.push({
      width: WORD_TABLE_COLUMN_WIDTHS.englishUpdateTime,
      title: "更新时间",
      dataIndex: "englishUpdateTime",
      key: "englishUpdateTime",
      render: (utcTime: string) => (
        <span className="word-date">
          {moment(utcTime).local().format("YYYY-MM-DD")}
        </span>
      ),
    });
  }

  columns.push({
    width: WORD_TABLE_ACTION_WIDTH,
    title: "操作",
    key: "action",
    fixed: "right",
    align: "center",
    render: (_text, record: WordList) => (
      <span className="word-action-group">
        <Tooltip title="知识笔记">
          <Button
            type="text"
            size="small"
            icon={<BookOutlined />}
            href={`/englishWorld/knowledge-notes?wordId=${record.id}`}
            aria-label={`查看 ${record.englishWord} 的知识笔记`}
            className="word-action-icon-button"
          />
        </Tooltip>
        <Tooltip title="编辑">
          <Button
            type="text"
            size="small"
            icon={<EditFilled />}
            onClick={() => onEdit(record)}
            aria-label={`编辑 ${record.englishWord}`}
            className="word-action-icon-button"
          />
        </Tooltip>
        <Tooltip title="删除">
          <Button
            type="text"
            danger
            size="small"
            icon={<DeleteFilled />}
            onClick={() => onDelete(record.id)}
            aria-label={`删除 ${record.englishWord}`}
            className="word-action-icon-button"
          />
        </Tooltip>
      </span>
    ),
  });

  return columns;
};

type WordTableProps = {
  words: WordList[];
  loading: boolean;
  selectedIds: number[];
  onSelect: (ids: number[]) => void;
  onEdit: (word: WordList, note?: boolean) => void;
  onDelete: (id: number) => void;
  onLevel: (word: WordList, level: number) => void;
  updatingIds: number[];
  onReference?: (
    reference: ParsedContextLabReference,
    word: WordList,
  ) => void;
  onAdd?: () => void;
  page: number;
  pageSize: number;
  totalNum: number;
  onPageChange: (page: number, pageSize: number) => void;
  visibleColumns: WordTableColumnKey[];
};

export function WordTable({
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
  page,
  pageSize,
  totalNum,
  onPageChange,
  visibleColumns,
}: WordTableProps) {
  const columns = useMemo(
    () =>
      buildWordTableColumns({
        visibleColumns,
        page,
        pageSize,
        onEdit,
        onDelete,
        onLevel,
        updatingIds,
        onReference,
      }),
    [visibleColumns, page, pageSize, onEdit, onDelete, onLevel, updatingIds, onReference],
  );

  // 勾选列 + 展开列 + 内容列（操作列已包含在内容列里）
  const scrollX =
    visibleColumns.reduce(
      (width, key) => width + WORD_TABLE_COLUMN_WIDTHS[key],
      WORD_TABLE_ACTION_WIDTH,
    ) + WORD_TABLE_FIXED_COLUMNS_WIDTH;

  // 大页码时启用虚拟滚动，避免一次性渲染上千行
  const virtual = pageSize > 20;

  return (
    <Table<WordList>
      bordered={false}
      size="middle"
      loading={loading}
      columns={columns}
      dataSource={words}
      rowSelection={{
        columnWidth: 48,
        selectedRowKeys: selectedIds,
        onChange: (keys) => onSelect(keys.map((key) => Number(key))),
      }}
      expandable={{
        columnWidth: 48,
        expandRowByClick: false,
        rowExpandable: (record) => hasDisplayNote(record.englishNote),
        expandedRowRender: (record) => (
          <WordExpandedNote
            record={record}
            onEdit={(word) => onEdit(word, true)}
          />
        ),
        expandIcon: ({ expanded, onExpand, record }) =>
          hasDisplayNote(record.englishNote) ? (
            <button
              aria-expanded={expanded}
              aria-label={`${expanded ? "收起" : "展开"} ${record.englishWord} 的笔记`}
              className="word-note-expand-button"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onExpand(record, e);
              }}
            >
              <RightOutlined aria-hidden="true" rotate={expanded ? 90 : 0} />
            </button>
          ) : null,
      }}
      rowKey="id"
      virtual={virtual}
      scroll={{
        x: scrollX,
        ...(virtual ? { y: WORD_TABLE_SCROLL_Y } : {}),
      }}
      pagination={{
        current: page,
        total: totalNum,
        pageSize,
        pageSizeOptions: ["10", "20", "50", "100", "200", "500"],
        showSizeChanger: true,
        showQuickJumper: true,
        showTotal: (total: number) => `共 ${total} 条数据`,
        onChange: onPageChange,
      }}
      locale={{
        emptyText: (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="词库还是空的">
            <Button type="primary" onClick={onAdd}>
              添加第一个单词
            </Button>
          </Empty>
        ),
      }}
    />
  );
}

// 保持规范列顺序可复用（列设置菜单按此顺序渲染）
export { WORD_TABLE_COLUMN_ORDER };

export const WORD_TABLE_COLUMN_LABELS: Record<WordTableColumnKey, string> = {
  index: "序号",
  englishWord: "单词",
  englishPhonetic: "音标",
  englishPartSpeech: "词性",
  englishChinese: "中文释义",
  englishLevel: "掌握程度",
  englishImg: "图片",
  englishType: "类型",
  englishReference: "引用",
  sourceUrl: "来源链接",
  englishCreateTime: "创建时间",
  englishUpdateTime: "更新时间",
};
