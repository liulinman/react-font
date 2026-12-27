import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";
import {
  journalApi,
  JournalError,
  type Draft,
  type Entry,
  type Summary,
} from "./journalApi";

type JournalState = {
  saved: Entry;
  draft: Draft;
  entries: Record<string, Summary>;
  error: "" | "storage" | "conflict" | "load" | "delete" | "empty";
  comparison?: Entry;
  saving: boolean;
  moving: boolean;
  locked: boolean;
  connected: boolean;
};

function changed({ saved, draft }: JournalState) {
  return saved.title !== draft.title || saved.body !== draft.body;
}

function withSummary(entries: JournalState["entries"], entry: Entry) {
  const { date, title, version } = entry;
  const next = { ...entries };
  if (entry.exists) next[date] = { date, title, version };
  else delete next[date];
  return next;
}

export function useJournal(
  userId: number,
  initialDay: string,
  confirming: boolean,
) {
  const api = useMemo(() => journalApi(userId), [userId]);
  const [state, setState] = useState<JournalState>({
    saved: { date: initialDay, title: "", body: "", version: 0, exists: false },
    entries: {},
    draft: { title: "", body: "" },
    error: "",
    moving: true,
    saving: false,
    locked: false,
    connected: navigator.onLine,
  });

  // The next operation must see the latest keystroke and acknowledged version,
  // even when React batches the save and navigation updates together.
  const current = useRef(state);
  const pending = useRef<Promise<boolean> | null>(null);
  const patch = useCallback((next: Partial<JournalState>) => {
    current.current = { ...current.current, ...next };
    setState(current.current);
  }, []);
  const generation = useRef(0);
  const failed = useCallback(
    async (error: unknown, action: "storage" | "delete" | "load") => {
      if (error instanceof JournalError && error.status === 401) {
        patch({ locked: true });
      } else if (error instanceof JournalError && error.status === 409) {
        const saved = current.current.saved;
        patch({ error: "conflict", comparison: undefined });
        try {
          const comparison = await api.get(saved.date);
          if (saved === current.current.saved) {
            patch({
              comparison,
              connected: true,
              entries: withSummary(current.current.entries, comparison),
            });
          }
        } catch (reason) {
          if (reason instanceof JournalError && reason.status === 401)
            patch({ locked: true });
        }
      } else {
        patch({ error: action, connected: false });
      }
    },
    [api, patch],
  );

  const save = useCallback((): Promise<boolean> => {
    if (pending.current) return pending.current;
    const s = current.current;
    if (s.locked || s.error === "conflict") return Promise.resolve(false);
    if (!changed(s)) return Promise.resolve(true);
    if (!s.draft.body.trim()) {
      patch({ error: "empty" });
      return Promise.resolve(false);
    }
    patch({ saving: true, error: "" });
    pending.current = api
      .save(s.saved, s.draft)
      .then((saved) => {
        // Never replace an in-progress draft with a previous request's text.
        patch({
          saved,
          connected: true,
          entries: withSummary(current.current.entries, saved),
        });
        return true;
      })
      .catch(async (reason) => {
        await failed(reason, "storage");
        return false;
      })
      .finally(() => {
        pending.current = null;
        patch({ saving: false });
      });
    return pending.current;
  }, [api, failed, patch]);

  const load = useCallback(
    async (date: string, verify = false) => {
      const id = ++generation.current;
      patch({ moving: true });
      try {
        if (pending.current) await pending.current;
        if (generation.current !== id) return;
        const [saved, { entries }] = await Promise.all([
          api.get(date),
          api.list(),
        ]);
        if (generation.current !== id) return;
        const history = withSummary(
          Object.fromEntries(entries.map((entry) => [entry.date, entry])),
          saved,
        );
        const s = current.current;
        if (verify && changed(s)) {
          const conflict = saved.version !== s.saved.version;
          patch({
            locked: false,
            connected: true,
            entries: history,
            comparison: conflict ? saved : undefined,
            error: conflict ? "conflict" : s.error === "load" ? "" : s.error,
          });
        } else {
          patch({
            saved,
            draft: { title: saved.title, body: saved.body },
            entries: history,
            comparison: undefined,
            error: "",
            locked: false,
            connected: true,
          });
        }
      } catch (reason) {
        if (generation.current === id) await failed(reason, "load");
      } finally {
        if (generation.current === id) patch({ moving: false });
      }
    },
    [api, failed, patch],
  );

  const flush = useCallback(async () => {
    // A request may already be in flight. Drain it and then persist any input
    // made since it started before allowing a change of date or route.
    if (pending.current && !(await pending.current)) return false;
    return save();
  }, [save]);

  const move = useCallback(
    async (date?: string) => {
      if (current.current.moving) return false;
      patch({ moving: true });
      if (!(await flush())) {
        patch({ moving: false });
        return false;
      }
      if (date) await load(date);
      return true;
    },
    [flush, load, patch],
  );

  async function remove() {
    const s = current.current;
    if (
      !s.saved.exists ||
      s.saving ||
      s.moving ||
      s.locked ||
      s.error === "conflict"
    )
      return;
    patch({ moving: true });
    try {
      const saved = await api.remove(s.saved);
      patch({
        saved,
        draft: { title: "", body: "" },
        entries: withSummary(s.entries, saved),
        connected: true,
        error: "",
      });
    } catch (reason) {
      await failed(reason, "delete");
    } finally {
      patch({ moving: false });
    }
  }

  function discard() {
    const s = current.current;
    if (s.locked || s.saving || s.moving) return;
    const saved = s.comparison || s.saved;
    patch({
      saved,
      draft: { title: saved.title, body: saved.body },
      comparison: undefined,
      error: "",
    });
  }

  function edit(field: keyof Draft, value: string) {
    const s = current.current;
    if (s.moving || s.locked || s.error === "load") return;
    patch({
      draft: { ...s.draft, [field]: value },
      error: s.error === "conflict" ? s.error : "",
    });
  }

  useEffect(() => {
    void load(initialDay);
    // Browser back/forward cache and account changes in another tab must not
    // reveal a previous user's text. Keep unsynced input in memory only.
    function cancelLoad() {
      generation.current++;
    }
    function hide() {
      cancelLoad();
      patch({ locked: true, moving: false });
    }
    function verify() {
      if (current.current.locked && !document.hidden)
        void load(current.current.saved.date, true);
    }
    function visibility() {
      if (document.hidden) hide();
      else verify();
    }
    function offline() {
      patch({ connected: false });
    }
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", verify);
    return () => {
      cancelLoad();
      window.removeEventListener("offline", offline);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", verify);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [initialDay, load, patch]);

  const dirty = changed(state);
  useEffect(() => {
    if (
      confirming ||
      !dirty ||
      state.locked ||
      state.moving ||
      state.saving ||
      state.error ||
      (!state.saved.exists && !state.draft.body.trim())
    )
      return;
    const timer = setTimeout(save, 800);
    return () => clearTimeout(timer);
  }, [confirming, dirty, save, state]);

  const blocker = useBlocker(dirty || state.saving);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    void move().then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker, move]);

  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      const s = current.current;
      if (changed(s) || s.saving) {
        if (!s.locked && !s.moving) void save();
        event.preventDefault();
        event.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [save]);

  return {
    ...state,
    dirty,
    save,
    edit,
    move,
    remove,
    discard,
    reload: () => load(state.saved.date),
    verify: () => load(state.saved.date, true),
  };
}
