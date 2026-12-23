import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckCircleOutlined,
  CloudUploadOutlined,
  LinkOutlined,
  FileSearchOutlined,
  RobotOutlined,
} from "@ant-design/icons";
import request from "@font/api";
import {
  wordBulkImportPreview,
  wordImportMissing,
  wordImportMissingPreview,
} from "@/server/word/word";
import type {
  BulkImportPreviewItem,
  BulkImportWordItem,
  BulkImportWordsPreviewResult,
  BulkImportWordsResult,
  ImportMissingWordsPreviewResult,
  ImportMissingWordsResult,
  WordList,
} from "@/server/word/word.type";
import {
  getLevelLabel,
  getPartSpeechLabel,
  getTypeLabel,
} from "../utils/wordLabels";
import { BulkImportPreviewModal } from "./BulkImportPreviewModal";
import { BulkImportConflictModal } from "./BulkImportConflictModal";
import {
  getBulkImportMessage,
  getBulkImportStatus,
  getLevelOptions,
  toBulkImportWordPayload,
} from "./bulkImportPreview";
import {
  BulkImportSourceField,
} from "./BulkImportSourceField";
import {
  isValidImportSourceUrl,
  type SharedImportSource,
} from "./bulkImportSource";

const { Text, Title } = Typography;
const { TextArea } = Input;

const SAMPLE_TEXT = [
  "mitigate 缓解",
  "resilient",
  "climate change",
  "sustainable development, biodiversity, habitat loss",
].join("\n");

const STATUS_LABELS: Record<BulkImportWordItem["status"], string> = {
  inserted: "已导入",
  updated: "已覆盖",
  existing: "已存在",
  duplicate: "重复",
};

const STATUS_COLORS: Record<BulkImportWordItem["status"], string> = {
  inserted: "green",
  updated: "blue",
  existing: "gold",
  duplicate: "default",
};

function getItemKey(item: BulkImportWordItem) {
  return `${item.englishWord}-${item.status}`;
}

export function BulkImportPage() {
  const [rawText, setRawText] = useState("");
  const [defaultLevel, setDefaultLevel] = useState(0);
  const [maxItems, setMaxItems] = useState(120);
  const [useAi, setUseAi] = useState(true);
  const [sharedSource, setSharedSource] = useState<SharedImportSource>({
    mode: "none",
    url: "",
  });
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [preview, setPreview] = useState<BulkImportWordsPreviewResult | null>(
    null,
  );
  const [previewWords, setPreviewWords] = useState<BulkImportPreviewItem[]>([]);
  const [conflict, setConflict] =
    useState<ImportMissingWordsPreviewResult | null>(null);
  const [result, setResult] = useState<BulkImportWordsResult | null>(null);
  const levelOptions = useMemo(() => getLevelOptions(), []);
  const trimmedText = rawText.trim();

  const columns = useMemo<ColumnsType<BulkImportWordItem>>(
    () => [
      {
        title: "词条",
        key: "englishWord",
        width: 220,
        render: (_, item) => (
          <div className="bulk-import-word-cell">
            <strong>{item.englishWord}</strong>
            {item.englishPhonetic && (
              <Text type="secondary">{item.englishPhonetic}</Text>
            )}
          </div>
        ),
      },
      {
        title: "释义",
        dataIndex: "englishChinese",
        key: "englishChinese",
        width: 220,
        render: (value) => value || <Text type="secondary">待补充</Text>,
      },
      {
        title: "分类",
        key: "classify",
        width: 180,
        render: (_, item) => {
          const type = getTypeLabel(item.englishType);
          const level = getLevelLabel(item.englishLevel);

          return (
            <Space wrap size={[6, 4]}>
              <Tag color={type.color}>{type.label}</Tag>
              <Tag color={level.color}>{level.label}</Tag>
            </Space>
          );
        },
      },
      {
        title: "词性",
        key: "partSpeech",
        width: 190,
        render: (_, item) => {
          const partSpeech = item.englishPartSpeech?.length
            ? item.englishPartSpeech
            : [9];

          return (
            <Space wrap size={[6, 4]}>
              {partSpeech.map((value) => {
                const label = getPartSpeechLabel(value);
                return (
                  <Tag color={label.color} key={`${item.englishWord}-${value}`}>
                    {label.label}
                  </Tag>
                );
              })}
            </Space>
          );
        },
      },
      {
        title: "备注",
        dataIndex: "englishNote",
        key: "englishNote",
        ellipsis: true,
        render: (value) => value || <Text type="secondary">-</Text>,
      },
      {
        title: "状态",
        key: "status",
        fixed: "right",
        width: 96,
        render: (_, item) => (
          <Tag color={STATUS_COLORS[item.status]}>
            {STATUS_LABELS[item.status]}
          </Tag>
        ),
      },
    ],
    [],
  );

  const handlePreview = async () => {
    if (!trimmedText) {
      message.warning("请先粘贴需要导入的单词内容");
      return;
    }
    const sourceUrl = sharedSource.url.trim();
    if (
      sharedSource.mode === "url" &&
      (!sourceUrl || !isValidImportSourceUrl(sourceUrl))
    ) {
      message.warning("请填写有效的网页来源链接");
      return;
    }
    if (sharedSource.mode === "file" && !sourceUrl) {
      message.warning("请先上传来源文件");
      return;
    }

    setLoading(true);
    try {
      const response = await request<BulkImportWordsPreviewResult>(
        wordBulkImportPreview({
          rawText: trimmedText,
          defaultLevel,
          maxItems,
          useAi,
        }),
      );
      setPreview(response);
      setPreviewWords(
        response.items.map((item) => ({
          ...item,
          ...(sourceUrl
            ? { englishReference: sourceUrl }
            : {}),
        })),
      );
      setConflict(null);
      setOverwriteExisting(false);
      if (response.items.length > 0) {
        setPreviewOpen(true);
      } else {
        message.info("没有从文本中识别到可导入的英文词条");
      }
    } catch (error: unknown) {
      message.error(error instanceof Error ? error.message : "解析预览失败");
    } finally {
      setLoading(false);
    }
  };

  const importPreviewWords = async (
    words: Array<Omit<WordList, "id">>,
  ) => {
    const response = await request<ImportMissingWordsResult>(
      wordImportMissing({
        overwriteExisting,
        words,
      }),
    );
    const messageText = getBulkImportMessage(response);
    setResult({
      ...response,
      receivedTextLength: preview?.receivedTextLength ?? trimmedText.length,
      extracted: preview?.extracted ?? previewWords.length,
      aiEnhanced: preview?.aiEnhanced ?? false,
      items: previewWords.map((item) => ({
        ...item,
        status: getBulkImportStatus(item, response),
      })),
      message: messageText,
    });
    setPreviewOpen(false);
    setConflict(null);
    if (
      sharedSource.mode === "file" &&
      (response.inserted > 0 || (response.updated ?? 0) > 0)
    ) {
      setSharedSource({ mode: "file", url: "" });
    }
    message.success(messageText);
  };

  const getImportWords = () =>
    previewWords.map((item) => ({
      ...toBulkImportWordPayload(item, defaultLevel),
      ...(sharedSource.url.trim()
        ? { englishReference: sharedSource.url.trim() }
        : {}),
    }));

  const handleSharedSourceChange = (source: SharedImportSource) => {
    setSharedSource(source);
    setPreviewWords((currentWords) =>
      currentWords.map((item) => {
        if (source.url.trim()) {
          return {
            ...item,
            englishReference: source.url.trim(),
          };
        }
        const remaining = { ...item };
        delete remaining.englishReference;
        return remaining;
      }),
    );
  };

  const handleConfirmImport = async () => {
    if (previewWords.length === 0) {
      message.warning("没有可导入的预览词条");
      return;
    }

    setConfirming(true);
    try {
      const words = getImportWords();
      if (!overwriteExisting) {
        const check = await request<ImportMissingWordsPreviewResult>(
          wordImportMissingPreview({ words }),
        );
        if (check.skippedExisting > 0 || check.skippedDuplicate > 0) {
          setConflict(check);
          return;
        }
      }

      await importPreviewWords(words);
    } catch (error: unknown) {
      message.error(error instanceof Error ? error.message : "确认导入失败");
    } finally {
      setConfirming(false);
    }
  };

  const handleContinueImport = async () => {
    setConfirming(true);
    try {
      await importPreviewWords(getImportWords());
    } catch (error: unknown) {
      message.error(error instanceof Error ? error.message : "确认导入失败");
    } finally {
      setConfirming(false);
    }
  };

  const handleUseSample = () => {
    setRawText(SAMPLE_TEXT);
  };

  return (
    <div className="bulk-import-page">
      <section className="learning-cockpit-hero bulk-import-hero">
        <div className="learning-cockpit-hero-copy">
          <Title level={1}>批量导入</Title>
          <Text>
            先预览词条，再确认导入。重复的单词可选择跳过或更新。
          </Text>
        </div>
      </section>

      <div className="bulk-import-grid">
        <section className="learning-cockpit-card bulk-import-input-card">
          <div className="learning-cockpit-card-heading">
            <div>
              <Title level={3}>粘贴词表</Title>
            </div>
            <span className="learning-cockpit-card-icon">
              <FileSearchOutlined />
            </span>
          </div>

          <TextArea
            className="bulk-import-textarea"
            value={rawText}
            onChange={(event) => setRawText(event.target.value)}
            placeholder="支持换行、逗号、序号、英文 + 中文释义混合粘贴"
            autoSize={{ minRows: 11, maxRows: 16 }}
          />

          <div className="bulk-import-controls">
            <label className="bulk-import-field">
              <span>默认掌握程度</span>
              <Select
                value={defaultLevel}
                options={levelOptions}
                onChange={setDefaultLevel}
              />
            </label>
            <label className="bulk-import-field">
              <span>本次最多导入</span>
              <InputNumber
                min={1}
                max={300}
                value={maxItems}
                onChange={(value) => setMaxItems(Number(value) || 120)}
              />
            </label>
            <label className="bulk-import-switch">
              <Switch checked={useAi} onChange={setUseAi} />
              <span>
                <RobotOutlined /> AI 补全字段
              </span>
            </label>
          </div>

          <BulkImportSourceField
            value={sharedSource}
            onChange={handleSharedSourceChange}
          />

          <Space wrap className="bulk-import-actions">
            <Button
              type="primary"
              icon={<CloudUploadOutlined />}
              loading={loading}
              onClick={handlePreview}
            >
              解析预览
            </Button>
            <Button onClick={handleUseSample}>填入示例</Button>
          </Space>
        </section>

        <section className="learning-cockpit-card bulk-import-result-card">
          <div className="learning-cockpit-card-heading">
            <div>
              <Title level={3}>导入结果</Title>
            </div>
            {result?.aiEnhanced && (
              <Tag color="blue" icon={<RobotOutlined />}>
                AI 已补全
              </Tag>
            )}
          </div>

          {result ? (
            <>
              <div className="bulk-import-summary">
                <div>
                  <Text type="secondary">识别词条</Text>
                  <strong>{result.extracted}</strong>
                </div>
                <div>
                  <Text type="secondary">新增</Text>
                  <strong>{result.inserted}</strong>
                </div>
                <div>
                  <Text type="secondary">覆盖</Text>
                  <strong>{result.updated ?? 0}</strong>
                </div>
                <div>
                  <Text type="secondary">已存在</Text>
                  <strong>{result.skippedExisting}</strong>
                </div>
                <div>
                  <Text type="secondary">重复</Text>
                  <strong>{result.skippedDuplicate}</strong>
                </div>
              </div>

              <Alert
                className="bulk-import-alert"
                type={result.inserted > 0 ? "success" : "info"}
                showIcon
                icon={<CheckCircleOutlined />}
                message={result.message}
              />

              <Table
                className="bulk-import-table"
                rowKey={getItemKey}
                columns={columns}
                dataSource={result.items}
                pagination={{
                  pageSize: 10,
                  showSizeChanger: true,
                  locale: { items_per_page: "条/页" },
                }}
                scroll={{ x: 980 }}
              />
            </>
          ) : (
            <div className="bulk-import-empty">
              <p>确认导入后，可在这里查看新增、更新和跳过的词条。</p>
              <h3>粘贴格式示例</h3>
              <div className="bulk-import-format" lang="en">
                <p>hillslope <span lang="zh">山坡</span></p>
                <p>upslope <span lang="zh">向上坡方向</span></p>
                <p>downslope <span lang="zh">向下坡方向</span></p>
              </div>
              <p>每行一个单词或短语，已有中文释义也可以一起粘贴。</p>
            </div>
          )}
        </section>
      </div>

      <BulkImportPreviewModal
        aiEnhanced={preview?.aiEnhanced}
        aiFallbackReason={preview?.aiFallbackReason}
        confirming={confirming}
        defaultLevel={defaultLevel}
        description={
          sharedSource.url ? (
            <div className="bulk-import-shared-source-preview">
              <LinkOutlined />
              <Text type="secondary">统一来源</Text>
              <a
                href={sharedSource.url}
                rel="noreferrer"
                target="_blank"
              >
                {sharedSource.name || sharedSource.url}
              </a>
            </div>
          ) : undefined
        }
        onCancel={() => {
          setPreviewOpen(false);
          setConflict(null);
        }}
        onConfirm={handleConfirmImport}
        onOverwriteExistingChange={setOverwriteExisting}
        onWordsChange={setPreviewWords}
        open={previewOpen}
        overwriteExisting={overwriteExisting}
        words={previewWords}
      />
      <BulkImportConflictModal
        confirming={confirming}
        conflict={conflict}
        onCancel={() => setConflict(null)}
        onContinue={handleContinueImport}
      />
    </div>
  );
}
