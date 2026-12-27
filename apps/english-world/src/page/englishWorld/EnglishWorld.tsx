import { useAuth } from "@/contexts/AuthContext";
import type { ListeningLibrarySelection } from "@/aiListening/AiListeningPage";
import { listeningWordPrefill } from "@/ieltsListening/wordHandoff";
import { WordReviewDownload } from "./wordReview/WordReviewDownload";
import zhCN from "antd/locale/zh_CN";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Button,
  Checkbox,
  DatePicker,
  Dropdown,
  Empty,
  Form,
  Image,
  Input,
  InputNumber,
  message,
  Modal,
  Pagination,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { EditAddModal } from "./component/EditAddModal";
import { BrowserSourceLink } from "./component/BrowserWordSources";
import request, { useMutation } from "@font/api";
import {
  wordAdd,
  wordDel,
  wordExist,
  wordFilter,
  wordUpdate,
  wordUpdateLevel,
} from "@/server/word/word";
import { WordList } from "@/server/word/word.type";
import { WordDictionary } from "./component/WordDictionary";
import { EnglishStats } from "./component/EnglishStats";
import { LearningCockpitPage } from "./cockpit/LearningCockpitPage";
import { MemoryMapPage } from "./memoryMap/MemoryMapPage";
import { ContextLabPage } from "./contextLab/ContextLabPage";
import { WordAgentTab } from "./component/WordAgentTab";
import {
  contextLabCreateTask,
  contextLabDetail,
  contextLabTranslateArticle,
} from "./server/learning";
import type { ContextLabTask } from "./types/learning";
import {
  DEFAULT_CONTEXT_LAB_MODEL_PROVIDER,
  DEFAULT_IELTS_BAND,
  IELTS_BAND_MAX,
  IELTS_BAND_MIN,
  IELTS_BAND_STEP,
  normalizeIeltsBand,
} from "./contextLab/contextLabPlanning";
import {
  AppstoreOutlined,
  BarsOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  DownOutlined,
  FilterOutlined,
  SearchOutlined,
  ReloadOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  MoreOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  NodeIndexOutlined,
  ReadOutlined,
  SettingOutlined,
  TranslationOutlined,
} from "@ant-design/icons";
import { useLocation, useNavigate } from "react-router-dom";
import { useWordList } from "./hooks/useWordList";
import { normalizeDesktopWordFilters } from "./utils/wordFilters";
import { getLegacyPathFromHash, getNavFromLocation } from "./navigation";
import {
  LearningSetupDrawer,
  MAX_LEARNING_WORDS,
  type LearningWordScope,
} from "./learning/setup/LearningSetupDrawer";
import {
  getLevelLabel,
  getPartSpeechLabel,
  getTypeLabel,
} from "./utils/wordLabels";
import { BritishPronunciationButton } from "./component/BritishPronunciationButton";
import { WordLevelQuickEdit } from "./component/WordLevelQuickEdit";
import { WordCardNote } from "./component/WordNoteDisplay";
import { WordTable, WORD_TABLE_COLUMN_LABELS, WORD_TABLE_COLUMN_ORDER } from "./component/WordTable";
import type { WordTableColumnKey } from "./utils/wordTableColumnsPreference";
import {
  wordTableColumnsPreference,
  WORD_TABLE_DEFAULT_COLUMNS,
} from "./utils/wordTableColumnsPreference";
import { EnglishWorldLayout } from "./layout/EnglishWorldLayout";
import {
  type WordLibraryView,
  wordLibraryViewPreference,
} from "./utils/wordLibraryViewPreference";
import {
  getContextLabReferenceLabel,
  isExternalReference,
  type ParsedContextLabReference,
  parseContextLabReference,
} from "./utils/contextLabReference";
import {
  buildArticleTranslationBlocks,
} from "./contextLab/articleTranslation";
import "./EnglishWorld.css";
const { RangePicker } = DatePicker;
const { Text, Title } = Typography;
const WORD_LEVEL_VALUES = [0, 1, 2, 3] as const;

function splitContextLabArticleParagraphs(article: string) {
  return article
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function parseContextLabArticleContent(article: string) {
  const blocks = splitContextLabArticleParagraphs(article);
  if (blocks.length >= 4) {
    return {
      topic: blocks[0],
      paragraphs: blocks.slice(1),
    };
  }
  return {
    topic: undefined,
    paragraphs: blocks,
  };
}

const NARROW_WORD_LIBRARY = "(max-width: 620px)";

const EnglishWorld: React.FC = () => {
  const { user } = useAuth();
  const [narrowWordLibrary, setNarrowWordLibrary] = useState(
    () => window.matchMedia?.(NARROW_WORD_LIBRARY).matches ?? false,
  );

  useEffect(() => {
    const query = window.matchMedia?.(NARROW_WORD_LIBRARY);
    if (!query) return;
    const syncViewport = () => setNarrowWordLibrary(query.matches);
    query.addEventListener?.("change", syncViewport);
    syncViewport();
    return () => query.removeEventListener?.("change", syncViewport);
  }, []);

  const [form] = Form.useForm();
  const [reviewSource, setReviewSource] = useState<{
    ids: number[];
    filters: Record<string, unknown>;
  }>();
  const [type, setType] = useState<"edit" | "add">("add");
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [focusWordNote, setFocusWordNote] = useState(false);
  const [wordRecord, setWordRecord] = useState<WordList>();
  const [listeningPrefill,setListeningPrefill]=useState<ReturnType<typeof listeningWordPrefill>>(null);
  const [libraryView, setLibraryView] = useState<WordLibraryView>(
    wordLibraryViewPreference.read,
  );
  const [tableColumns, setTableColumns] = useState<WordTableColumnKey[]>(
    () => wordTableColumnsPreference.read(),
  );
  const showWordCards = narrowWordLibrary || libraryView === "card";
  const showDictionary = !showWordCards && libraryView === "dictionary";
  const [cardBatchEnabled, setCardBatchMode] = useState(false);
  const cardBatchMode = showWordCards && cardBatchEnabled;
  const [useCurrentFilterScope, setUseCurrentFilterScope] = useState(false);
  const [learningScope, setLearningScope] = useState<LearningWordScope | null>(
    null,
  );
  const [resolvingLearningScope, setResolvingLearningScope] = useState(false);
  const [levelUpdatingIds, setLevelUpdatingIds] = useState<number[]>([]);
  const [batchLevelUpdating, setBatchLevelUpdating] = useState(false);
  const [batchContextModalOpen, setBatchContextModalOpen] = useState(false);
  const [batchContextCreating, setBatchContextCreating] = useState(false);
  const [batchContextIeltsBand, setBatchContextIeltsBand] = useState<
    number | null
  >(DEFAULT_IELTS_BAND);
  const batchContextCreateInFlightRef = useRef(false);
  const batchContextCreateOperationRef = useRef(0);
  const [sourcePreviewOpen, setSourcePreviewOpen] = useState(false);
  const [sourcePreviewFullscreen, setSourcePreviewFullscreen] = useState(false);
  const [sourcePreviewLoading, setSourcePreviewLoading] = useState(false);
  const [sourcePreviewReference, setSourcePreviewReference] =
    useState<ParsedContextLabReference | null>(null);
  const [sourcePreviewRecord, setSourcePreviewRecord] =
    useState<WordList | null>(null);
  const [sourcePreviewTask, setSourcePreviewTask] =
    useState<ContextLabTask | null>(null);
  const [sourcePreviewError, setSourcePreviewError] = useState("");
  const [sourcePreviewTranslations, setSourcePreviewTranslations] = useState<
    string[] | null
  >(null);
  const [sourcePreviewTranslationVisible, setSourcePreviewTranslationVisible] =
    useState(false);
  const [sourcePreviewTranslationLoading, setSourcePreviewTranslationLoading] =
    useState(false);
  const { mutateAsync: mutateWordAdd, isPending: buttonPending } =
    useMutation(wordAdd);
  const location = useLocation();
  const navigate = useNavigate();
  const locationKeyRef = useRef(location.key);
  const locationGenerationRef = useRef(0);
  useLayoutEffect(() => {
    if (locationKeyRef.current !== location.key) {
      locationKeyRef.current = location.key;
      locationGenerationRef.current += 1;
    }
  }, [location.key]);
  const activeNav = getNavFromLocation(
    location.pathname,
    location.hash || "",
  );
  const libraryWordQuery =
    new URLSearchParams(location.search).get("englishWord")?.trim() ?? "";
  const {
    wordList,
    selectedWords: selectedCardRecords,
    setSelectedWords,
    loadFailed,
    loading,
    page,
    pageSize,
    totalNum,
    getCurrentFilters,
    getLastSuccessfulFilters,
    search,
    reset,
    refresh,
    changePage,
    updateWordLevels,
  } = useWordList(10, activeNav === "words");

  const [reviewSelectionOpen, setReviewSelectionOpen] = useState(false);
  const [levelChange, setLevelChange] = useState<{
    level: number;
    words: WordList[];
  }>();
  const selectedCardIds = selectedCardRecords.map(({ id }) => id);
  const selectedSet = new Set(selectedCardIds);
  const selectedOnPage = wordList.filter(({ id }) => selectedSet.has(id));

  const scopeVersion = useRef(0);
  useLayoutEffect(() => {
    scopeVersion.current += 1;
  }, [useCurrentFilterScope, wordList, location.key]);

  useEffect(() => {
    if (location.pathname !== "/englishWorld") {
      return;
    }

    const legacyPath = getLegacyPathFromHash(location.hash || "");
    if (legacyPath) {
      navigate(legacyPath, { replace: true });
    }
  }, [location.hash, location.pathname, navigate]);

  useEffect(() => {
    if (activeNav !== "words" || !libraryWordQuery) {
      return;
    }

    form.resetFields();
    form.setFieldValue("englishWord", libraryWordQuery);
    void search({ englishWord: libraryWordQuery });
  }, [activeNav, form, libraryWordQuery, search]);

  const handleNavClick = () => {};
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  const filterFields = [
    {
      key: "englishWord",
      node: (
        <Form.Item label="英文" name="englishWord">
          <Input placeholder="搜索单词或短语" allowClear />
        </Form.Item>
      ),
    },
    {
      key: "englishChinese",
      node: (
        <Form.Item label="中文" name="englishChinese">
          <Input placeholder="搜索中文释义" allowClear />
        </Form.Item>
      ),
    },
    {
      key: "englishType",
      node: (
        <Form.Item label="类型" name="englishType">
          <Select
            placeholder="请选择类型"
            allowClear
            options={[
              { label: "单词", value: 0 },
              { label: "短语", value: 1 },
              { label: "句子", value: 2 },
            ]}
          />
        </Form.Item>
      ),
    },
    {
      key: "time",
      node: (
        <Form.Item label="时间范围" name="time">
          <RangePicker
            allowClear
            placeholder={["开始时间", "结束时间"]}
            style={{ width: "100%" }}
          />
        </Form.Item>
      ),
    },
    {
      key: "englishPhonetic",
      node: (
        <Form.Item label="音标" name="englishPhonetic">
          <Input placeholder="搜索音标" allowClear />
        </Form.Item>
      ),
    },
    {
      key: "englishLevel",
      node: (
        <Form.Item label="掌握程度" name="englishLevel">
          <Select
            placeholder="请选择掌握程度"
            allowClear
            options={[
              { label: "不会", value: 0 },
              { label: "一般", value: 1 },
              { label: "熟练", value: 2 },
              { label: "精通", value: 3 },
            ]}
          />
        </Form.Item>
      ),
    },
  ];

  // 已生效筛选的回显：无需展开「更多筛选」即可看到并移除当前条件
  const activeFilterTags = (() => {
    const values = getLastSuccessfulFilters();
    const tags: { key: string; label: string; content: string }[] = [];
    if (values.englishWord) {
      tags.push({
        key: "englishWord",
        label: "英文",
        content: String(values.englishWord),
      });
    }
    if (values.englishChinese) {
      tags.push({
        key: "englishChinese",
        label: "中文",
        content: String(values.englishChinese),
      });
    }
    if (values.englishType !== undefined && values.englishType !== null) {
      tags.push({
        key: "englishType",
        label: "类型",
        content: getTypeLabel(values.englishType as number).label,
      });
    }
    if (values.englishPhonetic) {
      tags.push({
        key: "englishPhonetic",
        label: "音标",
        content: String(values.englishPhonetic),
      });
    }
    if (values.englishLevel !== undefined && values.englishLevel !== null) {
      tags.push({
        key: "englishLevel",
        label: "掌握程度",
        content: getLevelLabel(values.englishLevel as number).label,
      });
    }
    if (
      typeof values.startTime === "string" &&
      typeof values.endTime === "string"
    ) {
      tags.push({
        key: "time",
        label: "时间",
        content: `${values.startTime.slice(0, 10)} ~ ${values.endTime.slice(0, 10)}`,
      });
    }
    return tags;
  })();

  const handleRemoveFilterTag = (key: string) => {
    form.setFieldValue(key, undefined);
    void handleSearch();
  };

  // 删除操作
  const handleDelete = async (id: number) => {
    Modal.confirm({
      title: "确认删除",
      okText: "确认",
      cancelText: "取消",
      onOk: async () => {
        const res = await request<boolean>(wordDel({ id }));
        if (res) {
          setSelectedWords((words) => words.filter((word) => word.id !== id));
          message.success("删除成功");
          await refresh();
        } else {
          message.error("删除失败");
        }
      },
    });
  };

  // 编辑操作
  const handleEdit = (record: WordList, noteOnly = false) => {
    setFocusWordNote(noteOnly);
    setWordRecord(record);
    handleType("edit");
    setIsModalVisible(true);
  };

  const closeSourcePreview = () => {
    setSourcePreviewOpen(false);
    setSourcePreviewFullscreen(false);
    setSourcePreviewTranslations(null);
    setSourcePreviewTranslationVisible(false);
  };

  const handleOpenContextLabReference = async (
    reference: ParsedContextLabReference,
    record?: WordList,
  ) => {
    setSourcePreviewReference(reference);
    setSourcePreviewRecord(record ?? null);
    setSourcePreviewTask(null);
    setSourcePreviewError("");
    setSourcePreviewTranslations(null);
    setSourcePreviewTranslationVisible(false);
    setSourcePreviewFullscreen(false);
    setSourcePreviewOpen(true);
    setSourcePreviewLoading(true);
    try {
      const task = await request<ContextLabTask>({
        ...contextLabDetail({ taskId: reference.taskId }),
        config: { suppressErrorMessage: true },
      });
      setSourcePreviewTask(task);
    } catch {
      setSourcePreviewError(
        "这个引用对应的练习包已经删除或不可访问，来源文章无法继续打开。",
      );
    } finally {
      setSourcePreviewLoading(false);
    }
  };

  const handleToggleSourcePreviewTranslation = async () => {
    const article = sourcePreviewTask?.article?.trim();
    if (!article || sourcePreviewTranslationLoading) return;
    if (sourcePreviewTranslations) {
      setSourcePreviewTranslationVisible((visible) => !visible);
      return;
    }

    setSourcePreviewTranslationLoading(true);
    try {
      const response = await request(
        contextLabTranslateArticle({
          article,
          modelProvider: DEFAULT_CONTEXT_LAB_MODEL_PROVIDER,
        }),
      );
      setSourcePreviewTranslations(response.translations ?? []);
      setSourcePreviewTranslationVisible(true);
    } catch (error: unknown) {
      message.error(error instanceof Error ? error.message : "文章翻译失败");
    } finally {
      setSourcePreviewTranslationLoading(false);
    }
  };

  const handleStartContextLabPractice = () => {
    if (!sourcePreviewReference) return;
    closeSourcePreview();
    navigate(sourcePreviewReference.href);
  };

  const handleEditSourcePreviewRecord = () => {
    if (!sourcePreviewRecord) return;
    closeSourcePreview();
    handleEdit(sourcePreviewRecord);
  };

  // 文字输入防抖，点选的筛选条件直接生效。提交或重置时取消排队的查询。
  const wordSearchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [searchPending, setSearchPending] = useState(false);
  const cancelWordSearchTimer = () => clearTimeout(wordSearchTimerRef.current);
  useEffect(() => cancelWordSearchTimer, []);

  const handleSearch = async () => {
    cancelWordSearchTimer();
    setSearchPending(false);
    setUseCurrentFilterScope(false);
    await search(normalizeDesktopWordFilters(form.getFieldsValue(true)));
  };

  const scheduleWordSearch = (changed: Record<string, unknown>) => {
    cancelWordSearchTimer();
    if (["englishType", "englishLevel", "time"].some((key) => key in changed)) {
      void handleSearch();
      return;
    }
    setSearchPending(true);
    setUseCurrentFilterScope(false);
    wordSearchTimerRef.current = setTimeout(() => void handleSearch(), 400);
  };

  const handleReset = async () => {
    cancelWordSearchTimer();
    setSearchPending(false);
    setUseCurrentFilterScope(false);
    form.resetFields();
    await reset();
  };

  // 提交编辑
  const handleModalOk = async (values: WordList, type: "edit" | "add") => {
    if (type === "edit") {
      // 开始真正的更新操作
      const res = await request<boolean>(wordUpdate(values));
      if (res) {
        setSelectedWords((words) =>
          words.map((word) =>
            word.id === values.id
              ? { id: word.id, englishWord: values.englishWord }
              : word,
          ),
        );
        message.success("更新成功");
        setIsModalVisible(false);
        await refresh();
      } else {
        message.error("更新失败");
      }
    }

    if (type === "add") {
      const { englishWord } = values;

      const res = await request<boolean>(wordExist({ englishWord }));

      if (res) {
        Modal.info({
          title: "添加失败",
          content: "单词已经存在！",
        });
        return;
      } else {
        // 开始真正的插入操作
        const res = await mutateWordAdd(values);
        if (res) {
          message.success("添加成功");
          setIsModalVisible(false);
          await search(getCurrentFilters());
        } else {
          message.error("添加失败");
        }
      }
    }
  };

  // 关闭编辑模态框
  const handleModalCancel = () => {
    setIsModalVisible(false);
  };

  const handleAdd = () => {
    setListeningPrefill(listeningWordPrefill(location.search));
    setFocusWordNote(false);
    handleType("add");
    setIsModalVisible(true);
  };

  const handleType = (type: "add" | "edit") => {
    setType(type);
  };

  const handleWordSelection = (ids: number[]) => {
    setUseCurrentFilterScope(false);
    setSelectedWords((current) => {
      const available = new Map(current.map((word) => [word.id, word]));
      for (const { id, englishWord } of wordList) {
        available.set(id, { id, englishWord });
      }
      return Array.from(new Set(ids)).flatMap((id) => available.get(id) ?? []);
    });
  };

  const handlePageChange = (page: number, pageSize: number) => {
    changePage(page, pageSize);
    document
      .querySelector(".word-dictionary-page")
      ?.scrollIntoView({ block: "start" });
  };

  const handleLibraryViewChange = (view: WordLibraryView) => {
    setUseCurrentFilterScope(false);
    setLibraryView(view);
    wordLibraryViewPreference.write(view);
    setCardBatchMode(false);
  };

  const handleToggleTableColumn = (
    key: WordTableColumnKey,
    visible: boolean,
  ) => {
    setTableColumns((current) => {
      const next = visible
        ? [...current, key]
        : current.filter((column) => column !== key);
      wordTableColumnsPreference.write(next);
      return next;
    });
  };

  const handleResetTableColumns = () => {
    setTableColumns([...WORD_TABLE_DEFAULT_COLUMNS]);
    wordTableColumnsPreference.write(WORD_TABLE_DEFAULT_COLUMNS);
  };

  const handleToggleCardBatchMode = () => {
    setCardBatchMode((current) => !current);
  };

  const handleSelectCard = (id: number, checked: boolean) => {
    handleWordSelection(
      checked
        ? [...selectedCardIds, id]
        : selectedCardIds.filter((currentId) => currentId !== id),
    );
  };

  const allCurrentPageCardsSelected =
    wordList.length > 0 && selectedOnPage.length === wordList.length;

  const handleSelectCurrentPage = () => {
    const pageIds = new Set(wordList.map((word) => word.id));
    handleWordSelection(
      allCurrentPageCardsSelected
        ? selectedCardIds.filter((id) => !pageIds.has(id))
        : [...selectedCardIds, ...pageIds],
    );
  };

  const openListening = () => {
    if (!user || !selectedCardIds.length || selectedCardIds.length > 10) return;
    const listeningSelection: ListeningLibrarySelection = {
      userId: user.id,
      names: Object.fromEntries(selectedCardRecords.map(({ id, englishWord }) => [id, englishWord])),
    };
    navigate(`/englishWorld/ai-listening?wordIds=${selectedCardIds.join(",")}`, {
      state: { listeningSelection },
    });
  };

  const masteryFilterLabel = () => {
    const level = getCurrentFilters().englishLevel;
    return typeof level === "number"
      ? `掌握程度：${getLevelLabel(level).label}`
      : "不限掌握程度";
  };

  const handleStartMemory = async () => {
    const requestedCount =
      selectedCardIds.length > 0
        ? selectedCardIds.length
        : useCurrentFilterScope
          ? totalNum
          : 0;
    if (requestedCount > MAX_LEARNING_WORDS) return;

    if (selectedCardIds.length > 0) {
      setLearningScope({
        kind: "selection",
        wordIds: [...selectedCardIds],
        count: selectedCardIds.length,
        masteryFilterLabel: selectedCardRecords.map((word) => word.englishWord).join("、"),
      });
      return;
    }
    if (!useCurrentFilterScope || totalNum <= 0 || resolvingLearningScope)
      return;

    const version = scopeVersion.current;
    setResolvingLearningScope(true);
    try {
      const result = await request<{
        list: WordList[];
        total: number;
        totalPages: number;
      }>(
        wordFilter({
          ...getCurrentFilters(),
          page: 1,
          pageSize: totalNum,
        }),
      );
      if (version !== scopeVersion.current) return;
      const wordIds = Array.from(new Set(result.list.map((word) => word.id)));
      if (wordIds.length !== result.total || result.total !== totalNum) {
        message.warning("筛选结果已变化，请重新查询后再练习");
        setUseCurrentFilterScope(false);
        return;
      }
      setLearningScope({
        kind: "current_filter",
        wordIds,
        count: wordIds.length,
        masteryFilterLabel: `当前筛选（${masteryFilterLabel()}）`,
      });
    } catch {
      if (version === scopeVersion.current)
        message.error("读取当前筛选结果失败，请重试");
    } finally {
      setResolvingLearningScope(false);
    }
  };

  const requestedLearningCount =
    selectedCardIds.length > 0
      ? selectedCardIds.length
      : useCurrentFilterScope
        ? totalNum
        : 0;
  const learningScopeTooLarge = requestedLearningCount > MAX_LEARNING_WORDS;

  const handleOpenBatchContextLab = () => {
    if (batchLevelUpdating) return;
    if (selectedCardRecords.length > 20) {
      message.warning("每次最多选择 20 个词，请减少选择");
      return;
    }
    if (selectedCardRecords.length < 3) return;

    setBatchContextIeltsBand(DEFAULT_IELTS_BAND);
    setBatchContextModalOpen(true);
  };

  const handleCreateBatchContextLab = async () => {
    if (
      batchContextCreateInFlightRef.current ||
      batchLevelUpdating ||
      selectedCardRecords.length < 3 ||
      selectedCardRecords.length > 20
    ) {
      return;
    }

    batchContextCreateInFlightRef.current = true;
    const operationToken = ++batchContextCreateOperationRef.current;
    const ownerLocationGeneration = locationGenerationRef.current;
    setBatchContextCreating(true);
    try {
      const task = await request<ContextLabTask>(
        contextLabCreateTask({
          sourceType: "custom",
          words: selectedCardRecords.map((record) => record.englishWord),
          ieltsBand: normalizeIeltsBand(batchContextIeltsBand),
          modelProvider: DEFAULT_CONTEXT_LAB_MODEL_PROVIDER,
        }),
      );
      if (
        operationToken !== batchContextCreateOperationRef.current ||
        ownerLocationGeneration !== locationGenerationRef.current
      ) {
        return;
      }
      setBatchContextModalOpen(false);
      setSelectedWords([]);
      message.success("语境练习任务已提交");
      navigate(
        `/englishWorld/context-lab?source=word-library&taskId=${task.taskId}`,
      );
    } catch (error: unknown) {
      if (
        operationToken === batchContextCreateOperationRef.current &&
        ownerLocationGeneration === locationGenerationRef.current
      ) {
        message.error(error instanceof Error ? error.message : "任务提交失败");
      }
    } finally {
      batchContextCreateInFlightRef.current = false;
      setBatchContextCreating(false);
    }
  };

  const handleQuickLevelChange = async (
    record: WordList,
    englishLevel: number,
  ) => {
    const previousLevel = record.englishLevel ?? 0;
    if (
      previousLevel === englishLevel ||
      levelUpdatingIds.includes(record.id)
    ) {
      return;
    }

    updateWordLevels([{ id: record.id, englishLevel }]);
    setLevelUpdatingIds((current) => [...current, record.id]);
    try {
      const success = await request<boolean>({
        ...wordUpdateLevel({ id: record.id, englishLevel }),
        config: { suppressErrorMessage: true },
      });
      if (!success) {
        throw new Error("level update failed");
      }
      await refresh();
      message.success({
        content: `${record.englishWord} 已设为${getLevelLabel(englishLevel).label}`,
        key: `word-level-${record.id}`,
        duration: 1.2,
      });
    } catch {
      updateWordLevels([{ id: record.id, englishLevel: previousLevel }]);
      message.error({
        content: "掌握程度修改失败，已恢复原状态",
        key: `word-level-${record.id}`,
      });
    } finally {
      setLevelUpdatingIds((current) =>
        current.filter((id) => id !== record.id),
      );
    }
  };

  const requestBatchLevelChange = (level: number) => {
    if (!selectedOnPage.length || loading || searchPending || batchLevelUpdating) return;
    setLevelChange({ level, words: selectedOnPage });
  };

  const handleBatchLevelChange = async () => {
    if (!levelChange || batchLevelUpdating) return;
    const { words: selectedRecords, level: englishLevel } = levelChange;
    setLevelChange(undefined);

    const previousLevels = new Map(
      selectedRecords.map((word) => [word.id, word.englishLevel ?? 0]),
    );
    const targetIds = selectedRecords.map((word) => word.id);

    updateWordLevels(
      selectedRecords.map((word) => ({ id: word.id, englishLevel })),
    );
    setBatchLevelUpdating(true);
    setLevelUpdatingIds((current) =>
      Array.from(new Set([...current, ...targetIds])),
    );

    const results = await Promise.allSettled(
      selectedRecords.map(async (record) => {
        const success = await request<boolean>({
          ...wordUpdateLevel({ id: record.id, englishLevel }),
          config: { suppressErrorMessage: true },
        });
        if (!success) throw new Error("level update failed");
        return record.id;
      }),
    );
    const failedIds = results.flatMap((result, index) =>
      result.status === "rejected" ? [selectedRecords[index].id] : [],
    );

    if (failedIds.length > 0) {
      updateWordLevels(
        failedIds.map((id) => ({
          id,
          englishLevel: previousLevels.get(id) ?? 0,
        })),
      );
      message.warning(
        failedIds.length === selectedRecords.length
          ? "批量修改失败，已恢复原状态"
          : `${selectedRecords.length - failedIds.length} 项修改成功，${failedIds.length} 项失败`,
      );
    } else {
      message.success(
        `${selectedRecords.length} 项已设为${getLevelLabel(englishLevel).label}`,
      );
    }

    await refresh();

    setLevelUpdatingIds((current) =>
      current.filter((id) => !targetIds.includes(id)),
    );
    setBatchLevelUpdating(false);
  };

  const renderSourcePreviewText = (text: string) => {
    const keyword = sourcePreviewReference?.word?.trim();
    if (!keyword) return text;

    const lowerText = text.toLocaleLowerCase();
    const lowerKeyword = keyword.toLocaleLowerCase();
    const segments: Array<{ text: string; highlight: boolean }> = [];
    let cursor = 0;
    let index = lowerText.indexOf(lowerKeyword);

    while (index >= 0) {
      if (index > cursor) {
        segments.push({ text: text.slice(cursor, index), highlight: false });
      }
      segments.push({
        text: text.slice(index, index + keyword.length),
        highlight: true,
      });
      cursor = index + keyword.length;
      index = lowerText.indexOf(lowerKeyword, cursor);
    }

    if (cursor < text.length) {
      segments.push({ text: text.slice(cursor), highlight: false });
    }

    return segments.map((segment, index) =>
      segment.highlight ? (
        <mark
          className="context-lab-article-highlight"
          key={`${segment.text}-${index}`}
        >
          {segment.text}
        </mark>
      ) : (
        segment.text
      ),
    );
  };

  const renderSourcePreviewArticle = () => {
    if (!sourcePreviewTask?.article) return null;
    const articleContent = parseContextLabArticleContent(
      sourcePreviewTask.article,
    );
    const translatedBlocks = sourcePreviewTranslations
      ? buildArticleTranslationBlocks(
          sourcePreviewTask.article,
          sourcePreviewTranslations,
        )
      : [];
    const translatedTopic = articleContent.topic
      ? translatedBlocks[0]?.chinese
      : undefined;
    const translatedParagraphOffset = articleContent.topic ? 1 : 0;

    return (
      <section aria-label="文章阅读区" className="context-lab-reading-pane">
        <div className="context-lab-article">
          <div className="context-lab-article-topic-wrap">
            <Text className="learning-cockpit-label">雅思阅读</Text>
            {articleContent.topic && (
              <>
                <Text className="context-lab-topic-label">文章主题</Text>
                <span aria-hidden="true" className="context-lab-topic-divider">
                  /
                </span>
                <h4 className="context-lab-article-topic">
                  {renderSourcePreviewText(articleContent.topic)}
                </h4>
                {sourcePreviewTranslationVisible && translatedTopic && (
                  <div className="context-lab-article-translation context-lab-article-topic-translation">
                    {translatedTopic}
                  </div>
                )}
              </>
            )}
          </div>
          {articleContent.paragraphs.map((paragraph, index) => (
            <div
              className="context-lab-article-paragraph-group"
              key={`${paragraph}-${index}`}
            >
              <p className="context-lab-article-paragraph">
                {renderSourcePreviewText(paragraph)}
              </p>
              {sourcePreviewTranslationVisible &&
                translatedBlocks[index + translatedParagraphOffset]
                  ?.chinese && (
                  <p className="context-lab-article-translation">
                    {
                      translatedBlocks[index + translatedParagraphOffset]
                        .chinese
                    }
                  </p>
                )}
            </div>
          ))}
        </div>
        <div className="learning-cockpit-word-strip">
          {sourcePreviewTask.words.map((word) => (
            <Tag key={word} color="blue">
              {word}
            </Tag>
          ))}
        </div>
      </section>
    );
  };

  const renderWordCard = (record: WordList) => {
    const typeInfo = getTypeLabel(record.englishType);
    const partSpeechList = record.englishPartSpeech ?? [];
    const partSpeechLabels = partSpeechList
      .slice(0, 4)
      .map((partSpeech) => getPartSpeechLabel(partSpeech).label);
    const classification = [typeInfo.label, ...partSpeechLabels].join(" · ");
    const cardSelected = selectedSet.has(record.id);
    const contextLabReference = parseContextLabReference(
      record.englishReference,
    );

    return (
      <article
        className={`word-card${cardSelected ? " word-card-selected" : ""}`}
        key={record.id}
      >
        <div className="word-card-title-row">
          {cardBatchMode && (
            <Checkbox
              aria-label={`选择 ${record.englishWord}`}
              checked={cardSelected}
              disabled={batchLevelUpdating}
              onChange={(event) =>
                handleSelectCard(record.id, event.target.checked)
              }
            />
          )}
          <div className="word-card-copy">
            <span className="word-title-cell">
              <a
                href={`https://www.baidu.com/s?wd=${encodeURIComponent(
                  record.englishWord,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="word-link"
                onClick={(event) => event.stopPropagation()}
              >
                {record.englishWord}
              </a>
              <BritishPronunciationButton
                wordId={record.id}
                word={record.englishWord}
              />
            </span>
            <span className="word-phonetic">
              {record.englishPhonetic || "-"}
            </span>
          </div>
          <Dropdown
            disabled={cardBatchMode}
            menu={{
              items: [
                { key: "edit", label: "编辑" },
                { key: "query", label: "百度查询" },
                { key: "knowledge", label: "关联知识笔记" },
                { type: "divider" },
                { key: "delete", label: "删除", danger: true },
              ],
              onClick: ({ key, domEvent }) => {
                domEvent.stopPropagation();
                if (key === "edit") {
                  handleEdit(record);
                } else if (key === "knowledge") {
                  navigate(`/englishWorld/knowledge-notes?wordId=${record.id}`);
                } else if (key === "query") {
                  window.open(
                    `https://www.baidu.com/s?wd=${encodeURIComponent(
                      record.englishWord,
                    )}`,
                    "_blank",
                    "noopener,noreferrer",
                  );
                } else if (key === "delete") {
                  handleDelete(record.id);
                }
              },
            }}
            trigger={["click"]}
          >
            <Button
              aria-label={`${record.englishWord} 更多操作`}
              className="word-card-more-button"
              disabled={cardBatchMode}
              icon={<MoreOutlined />}
              type="text"
              onClick={(event) => event.stopPropagation()}
            />
          </Dropdown>
        </div>

        <div className="word-card-meaning-row">
          <p className="word-card-meaning">{record.englishChinese || "-"}</p>
          {record.englishImg && (
            <Image
              src={record.englishImg}
              width={52}
              height={52}
              alt={`${record.englishWord} 图片`}
              className="word-card-image"
            />
          )}
        </div>

        <div className="word-card-status-row">
          <WordLevelQuickEdit
            word={record.englishWord}
            value={record.englishLevel}
            loading={levelUpdatingIds.includes(record.id)}
            disabled={cardBatchMode}
            onChange={(level) => void handleQuickLevelChange(record, level)}
          />
          <span className="word-card-classification">
            {classification}
            {partSpeechList.length > 4
              ? ` · +${partSpeechList.length - 4}`
              : ""}
          </span>
        </div>

        <WordCardNote
          note={record.englishNote}
          wordId={record.id}
          word={record.englishWord}
        />

        {narrowWordLibrary && record.sourceUrl && (
          <div className="word-card-source">
            <BrowserSourceLink url={record.sourceUrl} />
          </div>
        )}

        {record.englishReference && (
          <div className="word-card-meta">
            {contextLabReference ? (
              <button
                type="button"
                className="word-reference-link word-reference-link-internal"
                onClick={(event) => {
                  event.stopPropagation();
                  void handleOpenContextLabReference(
                    contextLabReference,
                    record,
                  );
                }}
              >
                {getContextLabReferenceLabel(contextLabReference)}
              </button>
            ) : record.englishReference ? (
              isExternalReference(record.englishReference) ? (
                <a
                  className="word-reference-link"
                  href={record.englishReference}
                  rel="noreferrer"
                  target="_blank"
                  onClick={(event) => event.stopPropagation()}
                >
                  查看来源
                </a>
              ) : (
                <span>有引用</span>
              )
            ) : null}
          </div>
        )}
      </article>
    );
  };

  const filtered = activeFilterTags.length > 0;
  const emptyState = !loading && (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        loadFailed ? "词库加载失败" : filtered ? "没有符合筛选条件的词条" : "添加第一个单词，之后就能练听写"
      }
    >
      {loadFailed ? (
        <Button onClick={() => void refresh()}>重试</Button>
      ) : filtered ? (
        <Button onClick={() => void handleReset()}>清空筛选</Button>
      ) : (
        <Button type="primary" onClick={handleAdd}>添加第一个单词</Button>
      )}
    </Empty>
  );

  return (
    <EnglishWorldLayout activeKey={activeNav} onNavClick={handleNavClick}>
      {activeNav === "cockpit" ? (
        <LearningCockpitPage />
      ) : activeNav === "contextLab" ? (
        <ContextLabPage />
      ) : activeNav === "memoryMap" ? (
        <MemoryMapPage />
      ) : activeNav === "aiWord" ? (
        <WordAgentTab />
      ) : activeNav === "stats" ? (
        <EnglishStats />
      ) : (
        <div
          className={`english-world-stack word-dictionary-page${showDictionary ? " is-dictionary" : ""}`}
        >
          <header className="english-world-page-header word-library-heading">
            <div className="word-library-count">
              <h1>我的单词</h1>
              <span>{totalNum.toLocaleString("zh-CN")} 个词条</span>
            </div>
            <div className="english-world-page-actions">
              <Button
                type="text"
                icon={<TranslationOutlined />}
                aria-label="AI 查词"
                onClick={() => navigate("/englishWorld/ai-word")}
              >
                AI 查词
              </Button>
              <Button
                type="text"
                icon={<NodeIndexOutlined />}
                aria-label="单词复习进度"
                onClick={() => navigate("/englishWorld/memory-map")}
              >
                单词复习进度
              </Button>
              {!narrowWordLibrary && (
                <Button
                  type="text"
                  aria-label="下载单词"
                  icon={<DownloadOutlined />}
                  disabled={loading}
                  onClick={() =>
                    setReviewSource({
                      ids: selectedCardIds,
                      filters: getLastSuccessfulFilters(),
                    })
                  }
                >
                  下载单词
                </Button>
              )}
              <span className="word-library-divider" aria-hidden />
              <Tooltip
                title={
                  !requestedLearningCount
                    ? "勾选词条后，可听写或练习其他模式"
                    : undefined
                }
              >
                <span>
                  <Button
                    aria-label="听写与练习"
                    disabled={
                      loading ||
                      searchPending ||
                      learningScopeTooLarge ||
                      requestedLearningCount === 0
                    }
                    loading={useCurrentFilterScope && resolvingLearningScope}
                    type={requestedLearningCount ? "primary" : "default"}
                    icon={<PlayCircleOutlined />}
                    onClick={() => void handleStartMemory()}
                  >
                    听写与练习
                    {requestedLearningCount > 0 && (
                      <span>（{requestedLearningCount}）</span>
                    )}
                  </Button>
                </span>
              </Tooltip>
              <Button
                onClick={handleAdd}
                loading={buttonPending}
                icon={<PlusOutlined />}
                type={requestedLearningCount ? "default" : "primary"}
              >
                添加单词
              </Button>
            </div>
          </header>
          {learningScopeTooLarge ? (
            <p className="word-library-limit" role="alert">
              一次最多 20 个单词，请缩小选择或筛选范围。
            </p>
          ) : null}
          <div className="word-library-body">
            <section
              className="english-world-filter-panel"
              aria-label="词库筛选"
            >
              <Form
                form={form}
                className="english-world-filter-form english-world-filter-form-compact"
                layout="vertical"
                onValuesChange={scheduleWordSearch}
                onFinish={() => void handleSearch()}
                colon={false}
              >
                <div className="english-world-filter-grid">
                  <div className="english-world-search-row">
                    {filterFields.slice(0, 2).map((field) => (
                      <div key={field.key}>{field.node}</div>
                    ))}
                    <div className="english-world-filter-actions">
                      <Button
                        htmlType="submit"
                        type="text"
                        aria-label="查询"
                        title="查询"
                        icon={<SearchOutlined />}
                        loading={loading}
                      />
                      <Button
                        aria-expanded={filtersExpanded}
                        aria-controls="word-extra-filters"
                        icon={<FilterOutlined />}
                        onClick={() => setFiltersExpanded((value) => !value)}
                      >
                        {filtersExpanded ? "收起筛选" : "更多筛选"}
                      </Button>
                      {(filtersExpanded || activeFilterTags.length > 0) && (
                        <Button
                          type="text"
                          aria-label="重置"
                          title="重置"
                          icon={<ReloadOutlined />}
                          onClick={() => void handleReset()}
                        />
                      )}
                    </div>
                    <div className="english-world-table-tools">
                      {!narrowWordLibrary && (
                        <Segmented<WordLibraryView>
                          value={libraryView}
                          onChange={handleLibraryViewChange}
                          options={[
                            {
                              label: "词典",
                              value: "dictionary",
                              icon: <ReadOutlined />,
                            },
                            {
                              label: "表格",
                              value: "table",
                              icon: <BarsOutlined />,
                            },
                            {
                              label: "卡片",
                              value: "card",
                              icon: <AppstoreOutlined />,
                            },
                          ]}
                        />
                      )}
                      {libraryView === "table" && !narrowWordLibrary && (
                        <Dropdown
                          trigger={["click"]}
                          menu={{
                            selectable: true,
                            multiple: true,
                            selectedKeys: tableColumns,
                            items: [
                              ...WORD_TABLE_COLUMN_ORDER.map((key) => ({
                                key,
                                label: WORD_TABLE_COLUMN_LABELS[key],
                              })),
                              { type: "divider" as const },
                              { key: "reset", label: "恢复默认" },
                            ],
                            onClick: ({ key, domEvent }) => {
                              domEvent.stopPropagation();
                              if (key === "reset") {
                                handleResetTableColumns();
                                return;
                              }
                              const columnKey = key as WordTableColumnKey;
                              handleToggleTableColumn(
                                columnKey,
                                !tableColumns.includes(columnKey),
                              );
                            },
                          }}
                        >
                          <Button
                            icon={<SettingOutlined />}
                            aria-label="列设置"
                          >
                            列设置
                          </Button>
                        </Dropdown>
                      )}
                      {showWordCards && (
                        <Button
                          type={cardBatchMode ? "primary" : "default"}
                          onClick={handleToggleCardBatchMode}
                        >
                          {cardBatchMode ? "退出批量" : "批量管理"}
                        </Button>
                      )}
                    </div>
                  </div>
                  {filtersExpanded && (
                    <div
                      id="word-extra-filters"
                      className="english-world-extra-filters"
                    >
                      {filterFields.slice(2).map((field) => (
                        <div key={field.key}>{field.node}</div>
                      ))}
                      <Checkbox
                        checked={useCurrentFilterScope}
                        disabled={
                          loading ||
                          searchPending ||
                          totalNum === 0 ||
                          selectedCardIds.length > 0
                        }
                        onChange={(event) =>
                          setUseCurrentFilterScope(event.target.checked)
                        }
                      >
                        用全部筛选结果练习（{totalNum} 个词）
                      </Checkbox>
                    </div>
                  )}
                </div>
              </Form>
              {(activeFilterTags.length > 0 || useCurrentFilterScope) && (
                <div
                  className="english-world-filter-tags"
                  aria-label="已应用筛选"
                >
                  {useCurrentFilterScope && (
                    <Tag
                      closable
                      onClose={() => setUseCurrentFilterScope(false)}
                    >
                      练习范围：当前筛选结果
                    </Tag>
                  )}
                  {activeFilterTags.map((tag) => (
                    <Tag
                      key={tag.key}
                      closable
                      onClose={() => handleRemoveFilterTag(tag.key)}
                    >
                      {tag.label}：{tag.content}
                    </Tag>
                  ))}
                </div>
              )}
            </section>

            {selectedCardIds.length ? (
              <div className="word-selection-summary">
                <strong role="status">已选 {selectedCardIds.length} 个词</strong>
                <span>本页 {selectedOnPage.length} 个</span>
                <Button type="link" aria-label="查看已选词" onClick={() => setReviewSelectionOpen(true)}>
                  查看
                </Button>
                <Button type="text" aria-label="清空选择" onClick={() => handleWordSelection([])}>
                  清空
                </Button>
              </div>
            ) : !useCurrentFilterScope && wordList.length > 0 ? (
              <div className="word-selection-summary">
                {showWordCards && !cardBatchMode && "打开「批量管理」，"}
                勾选 1–20 个词，开始听写或其他练习
              </div>
            ) : null}
            <section className="english-world-table-panel">
              {!showDictionary &&
                (cardBatchMode || (!showWordCards && selectedCardIds.length > 0)) && (
                  <div className="word-card-batch-toolbar">
                    <div className="word-card-batch-summary">
                      <Button
                        disabled={batchLevelUpdating || wordList.length === 0}
                        onClick={handleSelectCurrentPage}
                      >
                        {allCurrentPageCardsSelected
                          ? "取消本页全选"
                          : "全选当前页"}
                      </Button>
                    </div>
                    <div className="word-card-batch-actions">
                      <Button
                        disabled={
                          selectedCardIds.length < 1 ||
                          selectedCardIds.length > 10
                        }
                        onClick={openListening}
                      >
                        选词听力填空（1～10词）
                      </Button>
                      <Tooltip
                        title={
                          selectedCardRecords.length < 3
                            ? "至少选择 3 个词"
                            : undefined
                        }
                      >
                        <span>
                          <Button
                            aria-label="生成语境题"
                            disabled={
                              selectedCardRecords.length < 3 ||
                              batchLevelUpdating ||
                              batchContextCreating
                            }
                            icon={<ExperimentOutlined aria-hidden="true" />}
                            onClick={handleOpenBatchContextLab}
                          >
                            生成语境题
                          </Button>
                        </span>
                      </Tooltip>
                      <span>本页已选 {selectedOnPage.length} 个词设为</span>
                      {WORD_LEVEL_VALUES.map((level) => {
                        const info = getLevelLabel(level);
                        return (
                          <Button
                            aria-label={`批量设为${info.label}`}
                            disabled={!selectedOnPage.length || loading || searchPending}
                            key={level}
                            loading={batchLevelUpdating}
                            onClick={() => requestBatchLevelChange(level)}
                          >
                            {info.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                )}

              {!showWordCards ? (
                libraryView === "table" ? (
                  <div
                    className="english-world-table-wrap"
                    aria-label="词库表格视图"
                  >
                    <WordTable
                      words={wordList}
                      loading={loading}
                      selectedIds={selectedCardIds}
                      onSelect={handleWordSelection}
                      onEdit={handleEdit}
                      onDelete={handleDelete}
                      onLevel={(word, level) =>
                        void handleQuickLevelChange(word, level)
                      }
                      updatingIds={levelUpdatingIds}
                      onReference={(ref, word) =>
                        void handleOpenContextLabReference(ref, word)
                      }
                      emptyState={emptyState}
                      page={page}
                      pageSize={pageSize}
                      totalNum={totalNum}
                      onPageChange={handlePageChange}
                      visibleColumns={tableColumns}
                    />
                  </div>
                ) : (
                  <div
                    className="english-world-table-wrap"
                    aria-label="词库列表视图"
                  >
                    <WordDictionary
                      key={page}
                      filtered={filtered}
                      words={wordList}
                      loading={loading}
                      selectedIds={selectedCardIds}
                      onSelect={handleWordSelection}
                      onEdit={handleEdit}
                      onDelete={handleDelete}
                      onLevel={(word, level) =>
                        void handleQuickLevelChange(word, level)
                      }
                      updatingIds={levelUpdatingIds}
                      onReference={(ref, word) =>
                        void handleOpenContextLabReference(ref, word)
                      }
                      emptyState={emptyState}
                      selectionActions={
                        <Dropdown
                          trigger={["click"]}
                          menu={{
                            items: [
                              {
                                key: "listening",
                                label: "选词听力填空（1～10 词）",
                                disabled: selectedCardIds.length > 10,
                                onClick: openListening,
                              },
                              {
                                key: "context",
                                label: "生成语境题（3～20 词）",
                                disabled:
                                  selectedCardRecords.length < 3 ||
                                  selectedCardRecords.length > 20 ||
                                  batchContextCreating,
                                onClick: handleOpenBatchContextLab,
                              },
                              {
                                key: "level",
                                label: `设置本页已选 ${selectedOnPage.length} 个词的掌握程度`,
                                disabled:
                                  !selectedOnPage.length || loading || searchPending,
                                children: WORD_LEVEL_VALUES.map((level) => ({
                                  key: String(level),
                                  label: getLevelLabel(level).label,
                                  onClick: () =>
                                    requestBatchLevelChange(level),
                                })),
                              },
                              { type: "divider" },
                              {
                                key: "clear",
                                label: "清空选择",
                                onClick: () => handleWordSelection([]),
                              },
                            ],
                          }}
                        >
                          <Button
                            type="link"
                            size="small"
                            loading={batchLevelUpdating}
                          >
                            批量操作 <DownOutlined />
                          </Button>
                        </Dropdown>
                      }
                    />
                    <Pagination
                      locale={zhCN.Pagination}
                      current={page}
                      total={totalNum}
                      pageSize={pageSize}
                      pageSizeOptions={["10", "20", "50", "100", "200", "500"]}
                      showSizeChanger
                      showQuickJumper
                      showTotal={(total, [first, last]) =>
                        total
                          ? `第 ${first}–${last} 条，共 ${total.toLocaleString("zh-CN")} 条`
                          : "暂无词条"
                      }
                      onChange={handlePageChange}
                    />
                  </div>
                )
              ) : (
                <div
                  className="english-world-card-view"
                  aria-label={
                    narrowWordLibrary ? "词库列表视图" : "词库卡片视图"
                  }
                >
                  <Spin spinning={loading} tip="正在加载词条…">
                    <div aria-busy={loading}>
                      {wordList.length > 0 ? (
                        <div className="english-world-card-grid">
                          {wordList.map(renderWordCard)}
                        </div>
                      ) : (
                        emptyState
                      )}
                    </div>
                  </Spin>
                  {loading && (
                    <p role="status" aria-live="polite">
                      正在加载词条…
                    </p>
                  )}
                  <Pagination
                    current={page}
                    total={totalNum}
                    pageSize={pageSize}
                    pageSizeOptions={["10", "20", "50", "100", "200", "500"]}
                    showSizeChanger
                    showQuickJumper={!narrowWordLibrary}
                    simple={narrowWordLibrary}
                    showTotal={(total: number) => `共 ${total} 条数据`}
                    onChange={handlePageChange}
                  />
                </div>
              )}
            </section>
          </div>
          {learningScope ? (
            <LearningSetupDrawer
              open
              scope={learningScope}
              onClose={() => setLearningScope(null)}
            />
          ) : null}
          <Modal
            open={reviewSelectionOpen && selectedCardIds.length > 0}
            onCancel={() => setReviewSelectionOpen(false)}
            title={`已选 ${selectedCardIds.length} 个词`}
            footer={
              <Button type="primary" aria-label="完成" onClick={() => setReviewSelectionOpen(false)}>
                完成
              </Button>
            }
          >
            <p>移除只影响本次选择，词库中的单词会保留。</p>
            <div className="word-selection-list">
              {selectedCardRecords.map(({ id, englishWord }) => (
                <Button
                  aria-label={`移除 ${englishWord}`}
                  key={id}
                  onClick={({ currentTarget }) => {
                    const next =
                      currentTarget.nextElementSibling ??
                      currentTarget.previousElementSibling;
                    if (next instanceof HTMLElement) next.focus();
                    handleSelectCard(id, false);
                    if (selectedCardIds.length === 1) {
                      setReviewSelectionOpen(false);
                    }
                  }}
                >
                  <span>{englishWord}</span>
                  <span aria-hidden="true">×</span>
                </Button>
              ))}
            </div>
          </Modal>
          <Modal
            open={!!levelChange}
            onCancel={() => setLevelChange(undefined)}
            onOk={() => void handleBatchLevelChange()}
            okText="确认修改"
            cancelText="取消"
            title={levelChange && `将本页已选的 ${levelChange.words.length} 个词设为「${getLevelLabel(levelChange.level).label}」？`}
          >
            <p>仅修改以下单词的掌握程度，其他页已选的词保持不变。</p>
            <div className="word-selection-list">
              {levelChange?.words.map(({ id, englishWord }) => (
                <Tag key={id}>{englishWord}</Tag>
              ))}
            </div>
          </Modal>
          <EditAddModal
            isModalVisible={isModalVisible}
            focusNote={focusWordNote}
            currentRecord={wordRecord}
            addInitialValues={type === "add" ? listeningPrefill : null}
            type={type}
            onOk={handleModalOk}
            onCancel={handleModalCancel}
          />
          <Modal
            cancelButtonProps={{ disabled: batchContextCreating }}
            cancelText="取消"
            closable={!batchContextCreating}
            confirmLoading={batchContextCreating}
            destroyOnHidden={false}
            keyboard={!batchContextCreating}
            maskClosable={!batchContextCreating}
            okButtonProps={{ "aria-label": "开始生成" }}
            okText="开始生成"
            open={batchContextModalOpen}
            title="生成语境练习"
            transitionName=""
            onCancel={() => setBatchContextModalOpen(false)}
            onOk={() => void handleCreateBatchContextLab()}
          >
            <Space
              className="word-batch-context-lab-modal"
              direction="vertical"
              size={16}
            >
              <div className="word-batch-context-lab-header">
                <Text strong>所选单词</Text>
                <Text type="secondary">
                  已选 {selectedCardRecords.length}/20
                </Text>
              </div>
              <div className="word-batch-context-lab-words">
                {selectedCardRecords.map((word) => (
                  <Tag color="blue" key={word.id}>
                    {word.englishWord}
                  </Tag>
                ))}
              </div>
              <Space direction="vertical" size={6}>
                <Text>目标难度（雅思参考）</Text>
                <InputNumber
                  aria-label="目标难度（雅思参考）"
                  max={IELTS_BAND_MAX}
                  min={IELTS_BAND_MIN}
                  step={IELTS_BAND_STEP}
                  value={batchContextIeltsBand}
                  onBlur={() =>
                    setBatchContextIeltsBand(
                      normalizeIeltsBand(batchContextIeltsBand),
                    )
                  }
                  onChange={(value) => setBatchContextIeltsBand(value)}
                />
              </Space>
            </Space>
          </Modal>
          <Modal
            className={`context-lab-source-modal${
              sourcePreviewFullscreen
                ? " context-lab-source-modal-fullscreen"
                : ""
            }`}
            destroyOnHidden={false}
            footer={[
              <Button key="close" onClick={closeSourcePreview}>
                关闭
              </Button>,
              sourcePreviewError && sourcePreviewRecord ? (
                <Button key="edit" onClick={handleEditSourcePreviewRecord}>
                  编辑词条
                </Button>
              ) : (
                <Button
                  key="practice"
                  type="primary"
                  disabled={sourcePreviewLoading || !sourcePreviewTask}
                  icon={<PlayCircleOutlined aria-hidden="true" />}
                  onClick={handleStartContextLabPractice}
                >
                  开始练习
                </Button>
              ),
            ]}
            open={sourcePreviewOpen}
            title={
              <div className="context-lab-source-modal-title">
                <span>单词来源文章</span>
                <Button
                  aria-label={sourcePreviewFullscreen ? "退出满屏" : "占满屏幕"}
                  icon={
                    sourcePreviewFullscreen ? (
                      <FullscreenExitOutlined />
                    ) : (
                      <FullscreenOutlined />
                    )
                  }
                  size="small"
                  type="text"
                  onClick={() => setSourcePreviewFullscreen((value) => !value)}
                >
                  {sourcePreviewFullscreen ? "退出满屏" : "占满屏幕"}
                </Button>
              </div>
            }
            width={sourcePreviewFullscreen ? "100vw" : "min(980px, 92vw)"}
            onCancel={closeSourcePreview}
          >
            <div className="context-lab-source-preview">
              <div className="context-lab-source-preview-head">
                <div>
                  <Text className="learning-cockpit-label">Word Source</Text>
                  <Title level={4}>
                    {sourcePreviewReference?.word
                      ? `定位：${sourcePreviewReference.word}`
                      : "来源定位"}
                  </Title>
                </div>
                <Space align="end" direction="vertical" size={8}>
                  <Text type="secondary">
                    这里只查看单词出现的原文，需要做题时再开始练习。
                  </Text>
                  <Button
                    icon={<TranslationOutlined aria-hidden="true" />}
                    loading={sourcePreviewTranslationLoading}
                    disabled={!sourcePreviewTask || sourcePreviewLoading}
                    onClick={handleToggleSourcePreviewTranslation}
                  >
                    {sourcePreviewTranslationVisible ? "隐藏译文" : "翻译全文"}
                  </Button>
                </Space>
              </div>
              {sourcePreviewLoading ? (
                <div className="context-lab-history-empty">
                  <Spin />
                  <Text type="secondary">正在读取来源文章...</Text>
                </div>
              ) : sourcePreviewError ? (
                <Empty
                  description={
                    <span>
                      来源引用已失效。原练习包可能已被删除，当前单词仍可保留；如需处理，可以编辑词条清空或更新引用。
                    </span>
                  }
                />
              ) : (
                renderSourcePreviewArticle()
              )}
            </div>
          </Modal>
        </div>
      )}
      {reviewSource && activeNav === "words" && !narrowWordLibrary && (
        <WordReviewDownload
          {...reviewSource}
          onClose={() => setReviewSource(undefined)}
        />
      )}
    </EnglishWorldLayout>
  );
};

export default EnglishWorld;
