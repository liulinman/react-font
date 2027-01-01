import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";
import {
  journalApi,
  JournalError,
  type Draft,
  type Entry,
  type Summary,
} from "./journalApi";

import {
  confirmsRemoval,
  confirmsSave,
  sameDraft,
  sameVersion,
} from "./journalVersions";

type JournalState = {
  historyStatus: "loading" | "loaded" | "failed";
  opened: boolean;
  failedDay?: string;
  unconfirmed?: Draft;
  saved: Entry;
  draft: Draft;
  entries: Record<string, Summary>;
  error:
    | ""
    | "storage"
    | "conflict"
    | "load"
    | "delete"
    | "empty"
    | "length"
    | "invalid";
  comparison?: Entry;
  saving: boolean;
  moving: boolean;
  locked: boolean;
  connected: boolean;
  uploading: boolean;
  editorGeneration: number;
};

function changed({ saved, draft, unconfirmed }: JournalState) {
  if (unconfirmed) return true;
  if (
    !saved.exists &&
    !draft.title &&
    !draft.body.trim() &&
    !draft.assets?.length
  )
    return false;
  return !sameDraft(saved, draft);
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
  mobile = false,
) {
  const api = useMemo(() => journalApi(userId), [userId]);
  const [state, setState] = useState<JournalState>({
    saved: { date: initialDay, title: "", body: "", version: 0, exists: false },
    entries: {},
    historyStatus: "loading",
    opened: false,
    draft: { title: "", body: "" },
    error: "",
    moving: true,
    saving: false,
    locked: false,
    connected: navigator.onLine,
    uploading: false,
    editorGeneration: 0,
  });

  // The next operation must see the latest keystroke and acknowledged version,
  // even when React batches the save and navigation updates together.
  const current = useRef(state);
  const pending = useRef<Promise<boolean> | null>(null);
  // The directory can arrive after the user has edited or deleted this day.
  // Fold only the summaries received during this request into its result.
  const historyRead = useRef<Map<string, Summary | null> | null>(null);
  const patch = useCallback((next: Partial<JournalState>) => {
    const entry = next.comparison ?? next.saved;
    if (entry) {
      const { date, title, version, exists } = entry;
      historyRead.current?.set(date, exists ? { date, title, version } : null);
      next.entries = withSummary(current.current.entries, entry);
    }
    current.current = { ...current.current, ...next };
    setState(current.current);
  }, []);
  const setUploading = useCallback(
    (uploading: boolean) => patch({ uploading }),
    [patch],
  );
  const generation = useRef(0);
  const identityLocked = useRef(false);
  const cancelLoad = useCallback(() => {
    generation.current++;
    historyRead.current = null;
  }, []);
  const hide = useCallback(() => {
    cancelLoad();
    patch({ locked: true, moving: false, uploading: false });
  }, [cancelLoad, patch]);
  const lock = useCallback(() => {
    // Returning to the tab alone cannot resolve a rejected identity.
    identityLocked.current = true;
    hide();
  }, [hide]);
  const readHistory = useCallback(async () => {
    const updates = new Map<string, Summary | null>();
    historyRead.current = updates;
    patch({ historyStatus: "loading" });
    try {
      const { entries } = await api.list();
      if (historyRead.current !== updates) return;
      const merged: Record<string, Summary> = {};
      for (const { date, title, version } of entries) {
        if (
          typeof title !== "string" ||
          typeof date !== "string" ||
          !Number.isSafeInteger(version)
        )
          throw new JournalError(502);
        merged[date] = { date, title, version };
      }
      for (const [date, entry] of updates) {
        if (!entry) delete merged[date];
        else if (!merged[date] || entry.version >= merged[date].version)
          merged[date] = entry;
      }
      patch({ entries: merged, historyStatus: "loaded" });
    } catch (error) {
      if (historyRead.current !== updates) return;
      if (error instanceof JournalError && error.status === 401) lock();
      else patch({ historyStatus: "failed" });
    } finally {
      if (historyRead.current === updates) historyRead.current = null;
    }
  }, [api, lock, patch]);

  const conflict = useCallback(
    (comparison?: Entry) => {
      patch({ error: "conflict", comparison, connected: !!comparison });
    },
    [patch],
  );

  const save = useCallback((): Promise<boolean> => {
    if (pending.current) return pending.current;
    const s = current.current;
    if (s.locked || s.error === "conflict") return Promise.resolve(false);
    if (!changed(s)) return Promise.resolve(true);
    if (s.error === "load") return Promise.resolve(false);
    const id = generation.current;
    const active = () => generation.current === id && !current.current.locked;
    const acknowledge = (saved: Entry, sent: Draft) => {
      // A receipt acknowledges the snapshot that was sent, not later typing.
      patch({
        saved,
        unconfirmed: undefined,
        ...(sameDraft(current.current.draft, sent) ? { draft: saved } : {}),
        connected: true,
        error: "",
      });
    };
    const write = async (base: Entry, uncertain?: Draft): Promise<boolean> => {
      try {
        const saved = await api.save(base, s.draft);
        if (!confirmsSave(base, s.draft, saved)) throw new JournalError(502);
        acknowledge(saved, s.draft);
        return true;
      } catch (error) {
        if (!(error instanceof JournalError && error.status === 409))
          throw error;
        if (!active()) return false;
        let latest: Entry;
        try {
          latest = await api.get(base.date);
        } catch (readError) {
          if (!active()) return false;
          if (readError instanceof JournalError && readError.status === 401)
            lock();
          else conflict();
          return false;
        }
        if (!active()) return false;
        if (!uncertain || !confirmsSave(base, uncertain, latest)) {
          conflict(latest);
          return false;
        }
        // The timed-out PUT won between our GET and the retry. Only that
        // exact next version allows one more write. Never rebase a second time.
        acknowledge(latest, uncertain);
        return sameDraft(latest, s.draft) || write(latest);
      }
    };
    const persist = async () => {
      let base = s.saved;
      let sent = false;
      try {
        // Resolve an uncertain PUT before sending another version. Never infer
        // a successful save from a list title or a matching word count.
        if (s.unconfirmed) {
          const latest = await api.get(base.date);
          if (!active()) return false;
          if (confirmsSave(base, s.unconfirmed, latest)) {
            acknowledge(latest, s.unconfirmed);
            if (sameDraft(latest, s.draft)) return true;
            base = latest;
          } else if (!sameVersion(base, latest)) {
            conflict(latest);
            return false;
          }
          // Reading the old version doesn't rule out a delayed PUT. Even
          // undoing to the original text must claim the next version first.
        }
        if (!s.draft.body.trim() || s.draft.body.length > 20000) {
          patch({ error: !s.draft.body.trim() ? "empty" : "length" });
          return false;
        }
        sent = true;
        return await write(base, base === s.saved ? s.unconfirmed : undefined);
      } catch (reason) {
        const code = reason instanceof JournalError ? reason.status : 0;
        if (code === 401) {
          lock();
        } else if (sent && [400, 413, 422].includes(code)) {
          patch({ error: "invalid" });
        } else {
          patch({
            error: "storage",
            connected: false,
            ...(sent ? { unconfirmed: s.draft } : {}),
          });
        }
        return false;
      }
    };
    patch({ saving: true, error: "" });
    pending.current = persist().finally(() => {
      pending.current = null;
      patch({ saving: false });
    });
    return pending.current;
  }, [api, conflict, lock, patch]);

  const load = useCallback(
    async (date: string, verify = false) => {
      if (current.current.locked && !verify) return false;
      const id = ++generation.current;
      patch({ moving: true });
      try {
        if (pending.current) await pending.current;
        if (generation.current !== id) return false;
        const entry = api.get(date);
        void readHistory();
        const saved = await entry;
        if (generation.current !== id) return false;
        const s = current.current;
        identityLocked.current = false;
        if (verify && changed(s)) {
          if (s.unconfirmed && confirmsSave(s.saved, s.unconfirmed, saved)) {
            patch({
              saved,
              locked: false,
              connected: true,
              unconfirmed: undefined,
              ...(sameDraft(s.draft, saved) ? { draft: saved } : {}),
              error: "",
              comparison: undefined,
            });
          } else {
            const mismatch = !sameVersion(s.saved, saved);
            patch({
              locked: false,
              connected: true,
              ...(mismatch
                ? { comparison: saved, error: "conflict" }
                : {
                    saved,
                    // An unchanged GET can't settle an outstanding write.
                    comparison: undefined,
                    error:
                      s.error === "load" || s.error === "conflict"
                        ? ""
                        : s.error,
                  }),
            });
          }
        } else {
          patch({
            saved,
            draft: saved,
            comparison: undefined,
            unconfirmed: undefined,
            failedDay: undefined,
            opened: true,
            error: "",
            locked: false,
            connected: true,
          });
        }
        return true;
      } catch (reason) {
        if (generation.current !== id) return false;
        if (reason instanceof JournalError && reason.status === 401) lock();
        else if (
          verify &&
          (current.current.error === "conflict" || changed(current.current))
        )
          patch({ connected: false });
        else patch({ failedDay: date, error: "load", connected: false });
        return false;
      } finally {
        if (generation.current === id) patch({ moving: false });
      }
    },
    [api, lock, patch, readHistory],
  );

  const verify = useCallback(
    () => load(current.current.saved.date, true),
    [load],
  );

  const flush = useCallback(async () => {
    // A request may already be in flight. Drain it and then persist any input
    // made since it started before allowing a change of date or route.
    if (pending.current && !(await pending.current)) return false;
    return save();
  }, [save]);

  const move = useCallback(
    async (date?: string) => {
      const s = current.current;
      if (s.locked || s.moving || s.uploading) return false;
      const id = generation.current;
      patch({ moving: true });
      const flushed = await flush();
      if (id !== generation.current || current.current.locked) return false;
      if (!flushed) {
        patch({ moving: false });
        return false;
      }
      return date ? load(date) : true;
    },
    [flush, load, patch],
  );

  async function remove() {
    const s = current.current;
    if (
      !s.saved.exists ||
      s.uploading ||
      s.saving ||
      s.moving ||
      s.locked ||
      s.error === "conflict"
    )
      return;
    const id = generation.current;
    patch({ moving: true });
    try {
      let saved: Entry;
      try {
        saved = await api.remove(s.saved);
        if (!confirmsRemoval(s.saved, saved)) throw new JournalError(502);
      } catch (error) {
        if (generation.current !== id) return;
        if (error instanceof JournalError && error.status === 401) throw error;
        // A dropped response can hide a successful DELETE. Read the same day
        // but never repeat the delete against a newly created replacement.
        saved = await api.get(s.saved.date);
        if (generation.current !== id) return;
        if (!confirmsRemoval(s.saved, saved)) {
          if (sameVersion(s.saved, saved))
            patch({ error: "delete", connected: true });
          else conflict(saved);
          return;
        }
      }
      if (generation.current !== id) return;
      patch({
        saved,
        editorGeneration: s.editorGeneration + 1,
        draft: { title: "", body: "" },
        unconfirmed: undefined,
        connected: true,
        error: "",
      });
    } catch (reason) {
      if (generation.current !== id) return;
      if (reason instanceof JournalError && reason.status === 401) lock();
      else patch({ error: "delete", connected: false });
    } finally {
      if (generation.current === id) patch({ moving: false });
    }
  }

  function continueDay() {
    const s = current.current;
    if (!s.opened || s.error !== "load" || s.locked || s.moving) return;
    patch({ error: "", failedDay: undefined });
  }

  function discard() {
    const s = current.current;
    if (s.locked || s.saving || s.moving || s.uploading) return;
    const saved = s.comparison || s.saved;
    patch({
      saved,
      draft: saved,
      unconfirmed: undefined,
      editorGeneration: s.editorGeneration + 1,
      comparison: undefined,
      error: "",
    });
  }

  function edit(changes: Partial<Draft>) {
    const s = current.current;
    if (s.moving || s.locked || s.error === "load") return;
    patch({
      draft: { ...s.draft, ...changes },
      error: s.error === "conflict" ? s.error : "",
    });
  }

  useEffect(() => {
    void load(initialDay);
    // Browser back/forward cache and account changes in another tab must not
    // reveal a previous user's text. Keep unsynced input in memory only.
    function resume() {
      const s = current.current;
      if (s.locked && !s.moving && !identityLocked.current && !document.hidden)
        void verify();
    }
    function visibility() {
      if (document.hidden) hide();
      else resume();
    }
    function offline() {
      patch({ connected: false });
    }
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", resume);
    return () => {
      cancelLoad();
      window.removeEventListener("offline", offline);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [cancelLoad, hide, initialDay, load, patch, verify]);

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

  // The mobile system Back gesture should dismiss the top sheet first.
  // Use the existing blocker; React Router allows only one per router.
  const suggestion = useCallback(
    () => mobile && document.querySelector<HTMLDialogElement>(
      "dialog[data-journal-suggestion][open], dialog[data-journal-proofread][open]",
    ),
    [mobile],
  );
  const blocker = useBlocker(useCallback(
    () => !!suggestion() || dirty || state.saving || state.uploading,
    [suggestion, dirty, state.saving, state.uploading],
  ));
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    const sheet = suggestion();
    if (sheet) {
      sheet.dispatchEvent(new Event("cancel", { cancelable: true }));
      blocker.reset();
      return;
    }
    void move().then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker, move, suggestion]);

  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      const s = current.current;
      if (changed(s) || s.saving || s.uploading) {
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
    api,
    lock,
    setUploading,
    save,
    edit,
    move,
    remove,
    discard,
    continueDay,
    readHistory,
    verify,
  };
}
