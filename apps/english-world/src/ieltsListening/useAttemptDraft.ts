import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Attempt } from "./types";

type Options = {
  attempt: Attempt | null;
  update: (event: string, extra?: Record<string, unknown>) => Promise<Attempt>;
  onFreeze: () => void;
  onSubmitted: () => void;
};

type Snapshot = Pick<Attempt, "answers" | "flags">;
const saveDelay = 650;
const labels = {
  saved: "已保存",
  dirty: "尚未保存",
  saving: "保存中…",
  failed: "尚未保存",
  pending: "待交卷",
  submitting: "正在交卷…",
  submitted: "成绩已保存",
};
type Draft = {
  id: string;
  revision: number;
  base: Snapshot;
  value: Snapshot;
  // A lost save response can leave either base or sent on the server.
  sent?: Snapshot;
  saveAt?: number;
  phase: keyof typeof labels;
  error?: string;
  conflict?: boolean;
};
const frozen = (d: Draft) =>
  d.phase === "pending" || d.phase === "submitting" || d.phase === "submitted";
const key = (id: string) => `freewing:ielts:${id}`;

function persist(d: Draft) {
  try {
    if (d.phase === "saved" || d.phase === "submitted") {
      sessionStorage.removeItem(key(d.id));
    } else {
      sessionStorage.setItem(
        key(d.id),
        JSON.stringify({
          ...d.value,
          frozen: frozen(d),
          revision: d.revision,
          base: d.base,
          sent: d.sent,
        }),
      );
    }
    return true;
  } catch {
    return false;
  }
}

function matches(server: Snapshot, other?: Snapshot) {
  return (
    !!other &&
    JSON.stringify(server.answers) === JSON.stringify(other.answers) &&
    JSON.stringify(server.flags) === JSON.stringify(other.flags)
  );
}

function restore(a: Attempt): Draft {
  const base = { answers: a.answers, flags: a.flags };
  const clean: Draft = {
    id: a.id,
    revision: a.revision,
    base,
    value: base,
    phase: a.result ? "submitted" : "saved",
  };
  if (a.result || a.status === "ready") return clean;
  try {
    const local = JSON.parse(sessionStorage.getItem(key(a.id)) || "null");
    if (!local) return clean;
    const ids = new Set(
      a.material.sections.flatMap((section) =>
        section.groups.flatMap((group) => group.questions.map((q) => q.id)),
      ),
    );
    if (
      !local.answers ||
      typeof local.answers !== "object" ||
      Array.isArray(local.answers) ||
      !Object.entries(local.answers).every(
        ([id, v]) =>
          ids.has(Number(id)) && String(Number(id)) === id && typeof v === "string" && v.length <= 200,
      ) ||
      !Array.isArray(local.flags) ||
      !local.flags.every((id: number) => ids.has(id)) ||
      typeof local.frozen !== "boolean" ||
      !Number.isInteger(local.revision)
    )
      return clean;
    const value = { answers: local.answers, flags: local.flags };
    if (!local.frozen && matches(base, value)) return clean;

    // Playback and interruption also advance revision. Restore only if the server
    // still has the known answers or accepted our last in-flight save.
    if (a.revision < local.revision || !(matches(base, local.base) || matches(base, local.sent))) {
      return { ...clean, error: "其他页面已更新作答，已恢复服务器上的答案和标记，请核对。" };
    }
    return { ...clean, value, phase: local.frozen ? "pending" : "dirty" };
  } catch {
    return clean;
  }
}

export function useAttemptDraft(options: Options) {
  const { attempt } = options;
  const id = attempt?.id;
  const deadline = attempt?.deadline;
  const submitted = !!attempt?.result;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [clock, setClock] = useState<{ id: string; deadline: number; seconds: number }>();
  const handlers = useRef(options);
  const current = useRef<Draft | null>(null);
  const reconnects = useRef(0);
  useLayoutEffect(() => {
    handlers.current = options;
  });

  const commit = useCallback((next: Draft | null) => {
    if (next && !persist(next) && !next.error && next.phase !== "submitted" && next.phase !== "saved") {
      next = { ...next, error: "浏览器无法保存本地草稿，保存成功前请勿刷新或离开。" };
    }
    current.current = next;
    setDraft(next);
  }, []);

  useLayoutEffect(() => {
    const a = handlers.current.attempt;
    commit(a ? restore(a) : null);
    return () => {
      current.current = null;
    };
  }, [id, submitted, commit]);

  const send = useCallback(
    async function transmit(event: "save" | "submit"): Promise<void> {
      const d = current.current;
      const { attempt: a, update, onFreeze } = handlers.current;
      if (
        !d ||
        d.id !== id ||
        !a ||
        a.result ||
        a.status === "ready" ||
        d.conflict ||
        d.phase === "submitted" ||
        d.phase === "submitting"
      )
        return;
      if (event === "save") {
        if (d.phase !== "dirty" && d.phase !== "failed") return;
        if (a.deadline != null && Date.now() >= a.deadline) return;
      }
      const value = d.value;
      const priorReconnects = reconnects.current;
      if (event === "submit") {
        commit({ ...d, phase: "submitting", error: undefined });
        if (!frozen(d)) onFreeze();
      } else {
        commit({ ...d, phase: "saving", sent: value, error: undefined });
      }

      // Identity, not just the attempt ID, isolates a visit from a later re-open.
      const latest = () => {
        const next = current.current;
        if (!next || next.id !== id || next.phase === "submitted") return;
        if (event === "save" ? next.sent === value : next.value === value) return next;
      };
      try {
        const response = await update(event, value);
        const next = latest();
        if (!next) return;
        if (response.id !== id || (event === "submit" && !response.result)) {
          throw new Error("未收到结果，请重试");
        }
        if (response.result) {
          commit({ ...next, phase: "submitted", error: undefined });
          handlers.current.onSubmitted();
        } else {
          const saved = next.value === value;
          commit({
            ...next,
            revision: response.revision,
            base: value,
            sent: undefined,
            phase: frozen(next) ? next.phase : saved ? "saved" : "dirty",
            error: frozen(next) ? next.error : undefined,
          });
        }
      } catch (error) {
        const next = latest();
        if (!next) return;
        const message = error instanceof Error ? error.message : "网络连接失败，请重试";
        const conflict = message.includes("记录已更新");
        // A rejected revision cannot have changed the record. The preceding
        // save whose response was lost may still be the server's latest copy.
        const sent = event === "save" && conflict ? d.sent : next.sent;
        if (event === "save" && frozen(next)) {
          if (conflict) commit({ ...next, sent });
          return;
        }
        if (event === "save" && next.value !== value && !conflict) {
          commit({ ...next, phase: "dirty" });
          return;
        }
        commit({
          ...next,
          sent,
          phase: event === "submit" ? "pending" : "failed",
          error: message,
          conflict,
        });
        // "online" can arrive while fetch is still rejecting the offline request.
        if (!conflict && reconnects.current !== priorReconnects) await transmit(event);
      }
    },
    [id, commit],
  );

  const submit = useCallback(() => send("submit"), [send]);
  const retrySave = useCallback(() => send("save"), [send]);

  useEffect(() => {
    if (draft?.id !== id || draft?.phase !== "dirty") return;
    const delay = draft.saveAt == null ? saveDelay : Math.max(0, draft.saveAt - Date.now());
    const timer = window.setTimeout(() => void retrySave(), delay);
    return () => window.clearTimeout(timer);
  }, [draft?.id, draft?.phase, draft?.saveAt, id, retrySave]);

  useEffect(() => {
    if (!id || submitted) return;
    const online = () => {
      reconnects.current++;
      if (current.current?.phase === "pending") void submit();
      else void retrySave();
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [id, submitted, submit, retrySave]);

  useEffect(() => {
    if (!id || submitted || deadline == null) return;
    let timer: number;
    const tick = () => {
      const ms = Math.max(0, deadline - Date.now());
      setClock({ id, deadline, seconds: Math.ceil(ms / 1000) });
      if (ms === 0) void submit();
      else timer = window.setTimeout(tick, ms % 1000 || 1000);
    };
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [id, submitted, deadline, submit]);

  function edit(change: (previous: Snapshot) => Snapshot) {
    const d = current.current;
    const a = handlers.current.attempt;
    if (
      !d ||
      d.id !== id ||
      !a ||
      a.result ||
      a.status === "ready" ||
      frozen(d) ||
      d.conflict ||
      (a.deadline != null && Date.now() >= a.deadline)
    )
      return;
    // Keep at most one save queued. A slow response must not push the next
    // save out another 650ms or obscure which snapshot might have reached the server.
    commit({
      ...d,
      value: change(d.value),
      saveAt: Date.now() + saveDelay,
      phase: d.phase === "saving" ? "saving" : "dirty",
      error: undefined,
    });
  }

  const active = draft?.id === id ? draft : null;
  return {
    answers: active?.value.answers ?? attempt?.answers ?? {},
    flags: active?.value.flags ?? attempt?.flags ?? [],
    change: (question: number, value: string) =>
      edit(({ answers, flags }) => ({
        answers: { ...answers, [question]: value },
        flags,
      })),
    toggleFlag: (question: number) =>
      edit(({ answers, flags }) => ({
        answers,
        flags: flags.includes(question) ? flags.filter((n) => n !== question) : [...flags, question],
      })),
    saved: active?.phase === "saved" || active?.phase === "submitted",
    saveStatus: active && attempt?.status !== "ready" ? labels[active.phase] : "",
    draftError: active?.error || "",
    versionConflict: !!active?.conflict,
    canRetrySave: active?.phase === "failed" && !active.conflict,
    submissionFrozen: submitted || !!(active && frozen(active)),
    submitting: active?.phase === "submitting",
    remaining:
      !submitted && clock && clock.id === id && clock.deadline === deadline ? clock.seconds : null,
    submit,
    retrySave,
  };
}
