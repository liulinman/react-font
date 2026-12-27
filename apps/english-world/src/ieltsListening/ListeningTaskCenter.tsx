import { TaskCountdown } from "./TaskCountdown";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Popover } from "antd";
import {
  CheckCircleFilled,
  CloseOutlined,
  ExclamationCircleFilled,
  ProfileOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useListeningTasks, type ListeningTask } from "./ListeningTasks";
import "./ListeningTaskCenter.css";

const phases = {
  running: "进行中",
  waiting: "等待中",
  failed: "生成失败",
  paused: "已暂停",
  ready: "可作答",
};

function Progress({ material }: Pick<ListeningTask, "material">) {
  const { audioProgress, completedParts, reviewedParts, requestedParts } = material;
  if (audioProgress && audioProgress.total > 0) {
    return (
      <progress
        aria-label="当前部分配音段数"
        value={audioProgress.completed}
        max={audioProgress.total}
      />
    );
  }
  const total = requestedParts.length;
  if (total < 2 || reviewedParts == null) return null;
  const reviewed = reviewedParts === total;
  return (
    <progress
      aria-label={reviewed ? "已配音部分" : "已审核部分"}
      max={total}
      value={reviewed ? completedParts : reviewedParts}
    />
  );
}

export function ListeningTaskCenter({ compact = false }: { compact?: boolean }) {
  const center = useListeningTasks();
  const title = compact ? "任务中心" : "雅思听力生成进度";
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);

  if (!center) return null;
  const { tasks, load, resume, pause, dismiss } = center;
  async function refresh() {
    if (loading) return;
    setLoading(true);
    setLoadError(false);
    try {
      await load();
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  const active = tasks.filter((t) => t.phase === "running" || t.phase === "waiting").length;
  const canPauseAny = tasks.some(
    (t) => (t.phase === "running" || t.phase === "waiting") && t.canPause !== false,
  );
  const failed = tasks.some((t) => t.phase === "failed");
  const ready = tasks.some((t) => t.phase === "ready");
  const summary = active
    ? `，${active} 个进行中`
    : failed
      ? "，有任务失败"
      : ready
        ? "，有材料可作答"
        : "";

  const panel = (
    <section id={id} role="dialog" aria-label={title} className="listening-tasks">
      <header>
        <strong>{title}</strong>
        <button
          type="button"
          disabled={loading}
          onClick={() => void refresh()}
          aria-label="刷新任务"
        >
          <ReloadOutlined spin={loading} />
        </button>
        <button type="button" autoFocus onClick={close} aria-label={`关闭${title}`}>
          <CloseOutlined />
        </button>
      </header>
      {loadError && (
        <p className="listening-tasks-error" role="alert">
          刷新失败，请检查网络后重试。
          <button type="button" onClick={() => void refresh()}>
            重试
          </button>
        </p>
      )}
      {!tasks.length && !loadError && (
        <p className="listening-tasks-empty">{loading ? "正在读取任务…" : "暂无听力生成任务"}</p>
      )}
      {tasks.length > 0 && (
        <ul>
          {tasks.map(({ phase, material, label, mode, until, canPause }) => {
            const working = phase === "running" || phase === "waiting";
            const { id: materialId, generationExhausted } = material;
            const canResume =
              material.canPrepare && !generationExhausted && material.canResume !== false;
            const path = `/englishWorld/ielts-listening?material=${encodeURIComponent(materialId)}&mode=${mode ?? "training"}`;
            return (
              <li key={materialId} data-phase={phase}>
                <div className="listening-tasks-title">
                  <strong>{material.title}</strong>
                  <span>{phases[phase]}</span>
                </div>
                <p>
                  {phase === "ready" ? (
                    <>
                      {mode === "simulation" ? "考试模拟" : "专项训练"} ·{" "}
                      {material.requestedParts.length === 4
                        ? "四部分"
                        : `Part ${material.requestedParts[0]}`}
                    </>
                  ) : (
                    label
                  )}
                  {working && until != null && <TaskCountdown key={until} until={until} />}
                </p>
                {working && <Progress material={material} />}
                <div className="listening-tasks-actions">
                  {working && canPause !== false && (
                    <button type="button" onClick={() => pause(materialId)}>
                      暂停后续生成
                    </button>
                  )}
                  {phase === "ready" && (
                    <button type="button" onClick={() => dismiss(materialId)}>
                      移除提示
                    </button>
                  )}
                  {(phase === "paused" || phase === "failed") && canResume && (
                    <button type="button" onClick={() => resume(material)}>
                      {phase === "failed" ? "重试（可能新增用量）" : "继续生成"}
                    </button>
                  )}
                  {!compact && (
                    <Link to={path} onClick={() => setOpen(false)}>
                      {phase === "ready" ? "去练习" : "查看材料"}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!!tasks.length && (canPauseAny || compact) && (
        <footer>
          {canPauseAny && <div>暂停后，已发出的请求仍会完成。</div>}
          {compact && <div>请返回材料列表后再开始其他练习。</div>}
        </footer>
      )}
    </section>
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void refresh();
      }}
      destroyOnHidden
      trigger="click"
      placement="bottomRight"
      arrow={false}
      styles={{ body: { padding: 0, background: "var(--ew-surface)" } }}
      content={panel}
    >
      <button
        ref={trigger}
        type="button"
        className="listening-tasks-trigger"
        aria-label={`${title}${summary}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={`${title}${summary}`}
      >
        <ProfileOutlined aria-hidden />
        <span className="listening-tasks-caption">{title}</span>
        {active > 0 ? (
          <span className="listening-tasks-count">{active}</span>
        ) : failed ? (
          <ExclamationCircleFilled style={{ color: "var(--ew-danger)" }} />
        ) : ready ? (
          <CheckCircleFilled style={{ color: "var(--ew-success)" }} />
        ) : null}
      </button>
    </Popover>
  );
}
