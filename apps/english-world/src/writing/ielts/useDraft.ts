import { useContext, useEffect, useCallback, useRef, useState } from "react";
import { useBeforeUnload, useBlocker } from "react-router-dom";
import { PrivacyContext, type Draft, useApi, WritingError } from "./api";
import type { Attempt } from "./types";
export function remainingSeconds(end: number | null, serverNow: number, elapsed: number) {
  return end === null ? Infinity : Math.max(0, Math.ceil((end - serverNow - elapsed) / 1000));
}
export function useRemaining(attempt: Attempt) {
  const { serverNow, end } = attempt;
  const [seconds, setSeconds] = useState(() => remainingSeconds(end, serverNow, 0));
  useEffect(() => {
    if (end === null) return;
    const began = Date.now();
    const tick = () => setSeconds(remainingSeconds(end, serverNow, Math.max(0, Date.now() - began)));
    const timer = setInterval(tick, 250);
    window.addEventListener("pageshow", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.removeEventListener("pageshow", tick);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [serverNow, end]);
  return seconds;
}
type Phase = "saved" | "saving" | "failed" | "submitting" | "uncertain" | "conflict" | "gone";

export function useGuard(dirty: boolean) {
  const allowedRef = useRef(false);
  const blocker = useBlocker(
    ({ nextLocation }) => dirty && !allowedRef.current && !nextLocation.pathname.startsWith("/login"),
  );
  useBeforeUnload(
    useCallback(
      (event: BeforeUnloadEvent) => {
        if (dirty && !allowedRef.current) {
          event.preventDefault();
          event.returnValue = "";
        }
      },
      [dirty],
    ),
  );
  return { blocker, allowedRef };
}

export function useDraft(initial: Attempt, complete: (a: Attempt, local: Draft) => void) {
  const api = useApi();
  const concealed = useContext(PrivacyContext);
  const [confirmedAi, setConfirmedAi] = useState(initial.ai);
  const [draft, setDraft] = useState<Draft>({
    task: initial.task,
    answers: initial.answers,
    ai: initial.ai,
  });
  const [phase, setPhase] = useState<Phase>("saved");
  const remaining = useRemaining(initial);
  const expired = remaining === 0;
  const locked =
    expired ||
    phase === "uncertain" ||
    phase === "conflict" ||
    phase === "gone" ||
    phase === "submitting";
  const { blocker, allowedRef } = useGuard(phase !== "saved" || expired);
  const local = useRef(draft),
    saved = useRef(draft),
    version = useRef(initial.version);
  const inFlight = useRef<Promise<boolean> | undefined>(undefined),
    submitting = useRef(false);
  const conflict = useRef(false),
    mounted = useRef(true),
    done = useRef(false);
  const completed = useRef(complete);
  useEffect(() => {
    completed.current = complete;
  }, [complete]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // A response can acknowledge only the exact snapshot it was sent.
  // Keystrokes made in flight remain dirty, and submit waits for that version.
  const persist = useCallback(
    async (submit: boolean, snapshot: Draft) => {
      try {
        const record = await api.write(initial.id, version.current, snapshot, submit);
        if (!mounted.current) return false;
        version.current = record.version;
        if (record.status !== "writing") {
          done.current = true;
          completed.current(record, local.current);
          return false;
        }
        setConfirmedAi(record.ai);
        if (record.ai !== snapshot.ai) {
          setPhase("failed");
          return false;
        }
        saved.current = snapshot;
        if (!submitting.current) setPhase(local.current === snapshot ? "saved" : "saving");
        return true;
      } catch (e) {
        if (e instanceof WritingError && (e.status === 409 || e.status === 404)) {
          conflict.current = true;
          setPhase(e.status === 404 ? "gone" : "conflict");
        } else if (submit) setPhase("uncertain");
        else if (!submitting.current) setPhase("failed");
        return false;
      }
    },
    [api, initial.id],
  );

  const flush = useCallback(
    async function flush(): Promise<boolean> {
      if (submitting.current || conflict.current || done.current) return false;
      if (saved.current === local.current) return true;
      if (!inFlight.current) {
        setPhase("saving");
        inFlight.current = persist(false, local.current).finally(() => {
          inFlight.current = undefined;
        });
      }
      const success = await inFlight.current;
      if (!success || !mounted.current) return false;
      return saved.current === local.current || flush();
    },
    [persist],
  );

  const send = useCallback(async () => {
    if (submitting.current || conflict.current || done.current) return;
    // A normal dirty draft can be submitted directly. A changed AI grant
    // must have a receipt first. At timeout the server settles its own copy.
    if (!expired && saved.current.ai !== local.current.ai) return;
    submitting.current = true;
    setPhase("submitting");
    if (inFlight.current) await inFlight.current;
    if (!conflict.current && !done.current && mounted.current) await persist(true, local.current);
    submitting.current = false;
  }, [persist, expired]);
  function patch(change: Partial<Draft>) {
    if (locked || submitting.current || conflict.current || done.current) return;
    local.current = { ...local.current, ...change };
    setDraft(local.current);
    if (phase !== "failed") setPhase("saving");
    if (change.ai !== undefined) void flush();
  }
  useEffect(() => {
    if (!locked && phase === "saving") {
      const timer = setTimeout(flush, 750);
      return () => clearTimeout(timer);
    }
  }, [phase, draft, locked, flush]);
  useEffect(() => {
    if (expired && phase !== "uncertain" && phase !== "conflict") void send();
  }, [expired, phase, send]);
  useEffect(() => {
    if (concealed) return;
    const retry = () => {
      if (phase === "uncertain") void send();
      else if (!locked) void flush();
    };
    const hiding = () => {
      if (document.hidden && !locked) void flush();
    };
    const timer = setInterval(() => {
      if (!locked) void flush();
    }, 4000);
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", hiding);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", hiding);
    };
  }, [phase, locked, send, flush, concealed]);
  const wasConcealed = useRef(false);
  useEffect(() => {
    if (!concealed && wasConcealed.current) {
      if (phase === "uncertain") void send();
      else if (!locked) void flush();
    }
    wasConcealed.current = concealed;
  }, [concealed, phase, locked, send, flush]);
  return { confirmedAi, draft, phase, remaining, locked, patch, send, flush, blocker, allowedRef };
}
