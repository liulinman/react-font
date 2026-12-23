import { useCallback, useEffect, useRef, useState } from "react";
import request from "@font/api";
import { wordFilter } from "@/server/word/word";
import type { FilterWordList, WordList } from "@/server/word/word.type";

type ListData = {
  list: WordList[];
  total: number;
  totalPages: number;
};

type WordLevelUpdate = {
  id: number;
  englishLevel: number;
};

type WordQueryState = {
  page: number;
  pageSize: number;
  filters: Record<string, unknown>;
  revision: number;
};

export function applyWordLevelUpdates(
  words: WordList[],
  updates: WordLevelUpdate[],
) {
  const levelById = new Map(
    updates.map(({ id, englishLevel }) => [id, englishLevel]),
  );

  return words.map((word) => {
    const englishLevel = levelById.get(word.id);
    return englishLevel === undefined ? word : { ...word, englishLevel };
  });
}

export function useWordList(initialPageSize = 10, enabled = true) {
  const [wordList, setWordList] = useState<WordList[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [totalNum, setTotalNum] = useState(0);
  const [queryState, setQueryState] = useState<WordQueryState>({
    page: 1,
    pageSize: initialPageSize,
    filters: {},
    revision: 0,
  });
  const requestSequenceRef = useRef(0);
  const pageCacheRef = useRef(new Map<string, { data: ListData; expires: number }>());
  const [successfulFilters, setSuccessfulFilters] = useState<Record<string, unknown>>({});
  const { page, pageSize, filters, revision } = queryState;

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const controller = new AbortController();
    const cacheKey = JSON.stringify({ filters, page, pageSize, revision });
    const requestSequence = requestSequenceRef.current + 1;
    requestSequenceRef.current = requestSequence;

    const loadWordData = async () => {
      const cached = pageCacheRef.current.get(cacheKey);
      setLoading(!cached || cached.expires <= Date.now());
      try {
        const res = cached && cached.expires > Date.now() ? cached.data : await request<ListData>({
          ...wordFilter({
            ...filters,
            page,
            pageSize,
          } as FilterWordList),
          config: { signal: controller.signal },
        });
        if (!active || requestSequence !== requestSequenceRef.current) return;

        const lastPage = Math.max(1, Math.ceil(res.total / pageSize));
        setSuccessfulFilters(filters);
        setTotalNum(res.total);
        if (page > lastPage) {
          setQueryState((current) =>
            current.page === page && current.pageSize === pageSize
              ? { ...current, page: lastPage }
              : current,
          );
          return;
        }
        // Keep a small, short-lived cache; mutations invalidate it below.
        pageCacheRef.current.delete(cacheKey);
        pageCacheRef.current.set(cacheKey, { data: res, expires: cached && cached.expires > Date.now() ? cached.expires : Date.now() + 30_000 });
        if (pageCacheRef.current.size > 3) {
          const oldest = pageCacheRef.current.keys().next().value;
          if (oldest !== undefined) pageCacheRef.current.delete(oldest);
        }
        // 新增、删除、编辑和翻页都可能让已选词条离开当前页。
        const visibleIds = new Set(res.list.map((word) => word.id));
        setSelectedIds((ids) =>
          ids.every((id) => visibleIds.has(id)) ? ids : ids.filter((id) => visibleIds.has(id)),
        );
        setWordList(res.list);
      } catch (error) {
        if (!active || requestSequence !== requestSequenceRef.current) return;
        console.error("加载数据失败:", error);
        setSelectedIds([]);
        setWordList([]);
        setTotalNum(0);
      } finally {
        if (active && requestSequence === requestSequenceRef.current) {
          setLoading(false);
        }
      }
    };

    void loadWordData();

    return () => {
      active = false;
      controller.abort();
    };
  }, [enabled, filters, page, pageSize, revision]);

  const search = useCallback(async (filters: Record<string, unknown>) => {
    pageCacheRef.current.clear();
    setQueryState((current) => ({
      ...current,
      page: 1,
      filters,
      revision: current.revision + 1,
    }));
  }, []);

  const reset = async () => {
    pageCacheRef.current.clear();
    setQueryState((current) => ({
      page: 1,
      pageSize: initialPageSize,
      filters: {},
      revision: current.revision + 1,
    }));
  };

  const refresh = async () => {
    pageCacheRef.current.clear();
    setQueryState((current) => ({
      ...current,
      revision: current.revision + 1,
    }));
  };

  const changePage = (nextPage: number, nextPageSize: number) => {
    setQueryState((current) => {
      const pageSizeChanged = current.pageSize !== nextPageSize;
      const page = pageSizeChanged ? 1 : nextPage;
      if (current.page === page && current.pageSize === nextPageSize) {
        return current;
      }
      return { ...current, page, pageSize: nextPageSize };
    });
  };

  const updateWordLevels = useCallback((updates: WordLevelUpdate[]) => {
    pageCacheRef.current.clear();
    setWordList((current) => applyWordLevelUpdates(current, updates));
  }, []);

  const getCurrentFilters = () => filters;

  return {
    wordList,
    selectedIds,
    setSelectedIds,
    loading,
    page,
    pageSize,
    totalNum,
    getCurrentFilters,
    getLastSuccessfulFilters: () => successfulFilters,
    search,
    reset,
    refresh,
    changePage,
    updateWordLevels,
  };
}
