import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import request from '@font/api';
import { BrowserReadingConnect } from '../page/englishWorld/BrowserReadingConnect';

vi.mock('@font/api', () => ({ default: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true, loading: false }),
}));

const legacy = {
  redirect: 'https://ibpanaiimdbfnndkcfepjfdaopgfcdnn.chromiumapp.org/english-world',
  challenge: 'c'.repeat(43),
  state: 's'.repeat(43),
};

function visit(params: Record<string, string>) {
  const path = '/englishWorld/browser-reading/connect?' + new URLSearchParams(params);
  render(<MemoryRouter initialEntries={[path]}><BrowserReadingConnect /></MemoryRouter>);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it.each([false, true])('issues only the permissions shown to the user (practice=%s)', async practice => {
  const data = practice ? { ...legacy, scope: 'paragraph-practice' } : legacy;
  visit(data);
  expect(Boolean(screen.queryByText('段落练习与好题收藏'))).toBe(practice);
  if (practice) {
    screen.getByText(/只有点「练这段」/);
    screen.getByText(/原文链接不会随题发送给 AI/);
  }
  expect(request).not.toHaveBeenCalled();
  // A wrong state must be rejected instead of navigating to a callback.
  vi.mocked(request).mockResolvedValueOnce({ redirect: legacy.redirect + '?state=bad' });
  fireEvent.click(screen.getByRole('button', {
    name: practice ? '允许查词、收词和段落练习' : '允许查词和收词',
  }));
  await screen.findByRole('alert');
  expect(request).toHaveBeenCalledWith(expect.objectContaining({
    method: 'POST', url: '/browser-reading/authorize', data,
  }));
});

it.each([['scope', 'other'], ['redirect', 'https://example.test/redirect']])(
  'does not authorize an unrecognized callback or scope %o',
  (field, value) => {
    visit({ ...legacy, [field]: value });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('扩展授权地址无效');
    expect(request).not.toHaveBeenCalled();
  },
);
