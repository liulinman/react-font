import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { WordTable } from './WordTable';
import { WORD_TABLE_DEFAULT_COLUMNS } from '../utils/wordTableColumnsPreference';
import type { WordList } from '@/server/word/word.type';

vi.mock('./BritishPronunciationButton', () => ({
  BritishPronunciationButton: () => <button>发音</button>,
}));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

afterEach(cleanup);

const words: WordList[] = [
  {
    id: 1,
    englishWord: 'income',
    englishChinese: '收入',
    englishNote: '收入相关笔记',
    englishPhonetic: '/ˈɪnkʌm/',
    englishPartSpeech: [2],
    englishLevel: 1,
    englishType: 0,
  },
  {
    id: 2,
    englishWord: 'profit',
    englishChinese: '利润',
    englishLevel: 2,
  },
];

const renderTable = (overrides: Partial<Parameters<typeof WordTable>[0]> = {}) => {
  const handlers = {
    onSelect: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onLevel: vi.fn(),
    onPageChange: vi.fn(),
    emptyState: <div>暂无匹配词条</div>,
    onReference: vi.fn(),
  };
  const props = {
    words,
    loading: false,
    selectedIds: [],
    ...handlers,
    onEdit: handlers.onEdit,
    updatingIds: [],
    page: 1,
    pageSize: 10,
    totalNum: words.length,
    visibleColumns: [...WORD_TABLE_DEFAULT_COLUMNS],
    ...overrides,
  };
  render(
    <MemoryRouter>
      <WordTable {...props} />
    </MemoryRouter>,
  );
  return { props, handlers };
};

describe('WordTable', () => {
  it('renders the default lean columns and hides the optional ones', () => {
    renderTable();
    const header = (label: string) => screen.getByRole('columnheader', { name: label });
    expect(header('单词')).toBeVisible();
    expect(header('音标')).toBeVisible();
    expect(header('词性')).toBeVisible();
    expect(header('中文释义')).toBeVisible();
    expect(header('掌握程度')).toBeVisible();
    expect(screen.queryByRole('columnheader', { name: '序号' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '图片' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '来源链接' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '创建时间' })).not.toBeInTheDocument();
  });

  it('shows optional columns only when configured', () => {
    renderTable({
      visibleColumns: [...WORD_TABLE_DEFAULT_COLUMNS, 'index', 'sourceUrl'],
    });
    expect(screen.getByRole('columnheader', { name: '序号' })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: '来源链接' })).toBeVisible();
  });

  it('wires the three icon actions for a row', () => {
    const { handlers } = renderTable();
    fireEvent.click(screen.getByRole('button', { name: '编辑 income' }));
    expect(handlers.onEdit).toHaveBeenCalledWith(words[0]);
    fireEvent.click(screen.getByRole('button', { name: '删除 income' }));
    expect(handlers.onDelete).toHaveBeenCalledWith(1);
    expect(
      screen.getByRole('link', { name: '查看 income 的知识笔记' }),
    ).toHaveAttribute('href', '/englishWorld/knowledge-notes?wordId=1');
  });

  it('updates mastery inline without opening the edit modal', async () => {
    const { handlers } = renderTable();
    fireEvent.click(screen.getByRole('button', { name: /一般/ }));
    fireEvent.click(await screen.findByText('精通'));
    expect(handlers.onLevel).toHaveBeenCalledWith(words[0], 3);
    expect(handlers.onEdit).not.toHaveBeenCalled();
  });

  it('reports row selection through the shared handler', () => {
    const { props } = renderTable();
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[1]);
    expect(props.onSelect).toHaveBeenCalled();
  });

  it('expands a note-bearing row into its note panel', () => {
    renderTable();
    fireEvent.click(
      screen.getByRole('button', { name: '展开 income 的笔记' }),
    );
    expect(screen.getByText('income · 我的笔记')).toBeVisible();
    expect(screen.getByText('收入相关笔记')).toBeVisible();
  });

  it('renders the shared empty state for the current query', () => {
    renderTable({ words: [], totalNum: 0 });
    expect(screen.getByText('暂无匹配词条')).toBeVisible();
  });

  it('keeps off-page words when checking a visible row', () => {
    const { props } = renderTable({ selectedIds: [222] });
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    expect(props.onSelect).toHaveBeenCalledWith([222, words[0].id]);
  });

  it('switches to virtual rendering for large pages', () => {
    renderTable({ pageSize: 50 });
    // 虚拟模式下 antd 会渲染虚拟滚动容器
    expect(document.querySelector('.ant-table-tbody-virtual')).not.toBeNull();
  });

  it('keeps page scrolling for small pages', () => {
    renderTable({ pageSize: 10 });
    expect(document.querySelector('.ant-table-tbody-virtual')).toBeNull();
  });
});
