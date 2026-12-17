import { useCallback, useEffect, useRef, useState } from "react";
import request from "@font/api";
import { useAuth } from "@/contexts/AuthContext";
import { getCurrentUser } from "@/server/user/user";
import { changeFavorite, listFavorites, type Summary } from "./api";

type Session = { ids: string[]; index: number; review: boolean };

function errorText(error: unknown) {
  if (error && typeof error === "object") {
    const { code, message } = error as { code?: unknown; message?: unknown };
    if (code !== "CORS_ERROR" && typeof message === "string" && /[\u4e00-\u9fff]/.test(message)) return message;
  }
  return "请求失败，请检查网络后重试。";
}

// The parent workspace is keyed by account. Never persist snapshots or solutions
// in browser storage or in the shared request cache.
export function useFavorites() {
  const { user } = useAuth();
  const userId = user?.id;
  const [session, setSession] = useState<Session | null>(null);
  const [items, setItems] = useState<Summary[] | null>(null);
  const [removed, setRemoved] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const listing = useRef<AbortController | undefined>(undefined);
  const writing = useRef<AbortController | undefined>(undefined);

  const invalidate = useCallback(() => {
    listing.current?.abort();
    writing.current?.abort();
    setBlocked(true);
    setSession(null);
    setItems(null);
    setRemoved(null);
  }, []);

  const onError = useCallback((error: unknown) => {
    const e = error as { code?: number; statusCode?: number; status?: number } | null;
    if ([e?.code, e?.statusCode, e?.status].some(code => [4001, 4003, 401, 403].includes(Number(code)))) {
      invalidate();
      return;
    }
    return errorText(error);
  }, [invalidate]);

  const refresh = useCallback(() => {
    if (blocked || !userId) return;
    listing.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    listing.current = controller;
    async function load() {
      // The cookie may change in another tab even before this workspace mounts.
      const current = await request({ ...getCurrentUser(), config: { signal, suppressErrorMessage: true } });
      if (signal.aborted) return;
      if (current.id !== userId) return invalidate();
      if (writing.current) return;
      return listFavorites(signal);
    }
    void load().then(result => {
      if (!result || signal.aborted) return;
      setItems(result.items);
      setRemoved(old => old && result.items.some(item => item.id === old.id) ? null : old);
      setSession(old => old && !result.items.some(item => item.id === old.ids[old.index]) ? null : old);
      setError("");
    }).catch(e => {
      if (!signal.aborted) setError(onError(e) ?? "");
    });
  }, [userId, blocked, onError, invalidate]);

  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      listing.current?.abort();
      writing.current?.abort();
    };
  }, [refresh]);

  async function change(item: Summary, data: { saved: boolean } | { mastered: boolean }) {
    if (writing.current || blocked) return;
    listing.current?.abort();
    const controller = new AbortController();
    writing.current = controller;
    setSaving(true);
    setError("");
    try {
      const state = await changeFavorite(item.id, data, controller.signal);
      if (controller.signal.aborted) return;
      const updated = { ...item, mastered: state.mastered };
      if (!state.saved) {
        setItems(old => old && old.filter(entry => entry.id !== item.id));
        setSession(null);
        setRemoved(updated);
      } else if ("saved" in data) {
        setRemoved(null);
        setItems(old => [updated, ...(old ?? []).filter(entry => entry.id !== item.id)]
          .sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.id.localeCompare(b.id)));
      } else {
        setItems(old => old && old.map(entry => entry.id === item.id ? updated : entry));
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(onError(e) ?? "");
    } finally {
      writing.current = undefined;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  function updateCount(id: string, count: number) {
    listing.current?.abort();
    setItems(old => old && old.map(entry => entry.id === id ? { ...entry, attemptCount: count } : entry));
  }

  return { items, session, setSession, error, blocked: blocked || !userId, saving, removed, change, refresh, updateCount, onError, dismissUndo: () => setRemoved(null) };
}
