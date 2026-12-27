import type { Task, Question, Summary } from "./types";
import { useEffect, useRef, useContext } from "react";
import { PrivacyContext } from "./api";
import { CloseOutlined, ExpandOutlined, RightOutlined, DeleteOutlined } from "@ant-design/icons";
import { modes, stamp } from "./model";
export function IconBtn({
  label,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button className="icon-btn" type="button" title={label} aria-label={label} {...props}>
      {children}
    </button>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
  actions,
}: {
  title: string;
  close?: () => void;
  children: React.ReactNode;
  wide?: boolean;
  actions?: React.ReactNode;
}) {
  const concealed = useContext(PrivacyContext);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (concealed) return;
    const el = ref.current!;
    if (el.showModal) el.showModal();
    else el.setAttribute("open", "");
    return () => el.close?.();
  }, [concealed]);
  return (
    <dialog
      ref={ref}
      className={wide ? "wide" : ""}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close?.();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const b = e.currentTarget.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
            close?.();
        }
      }}
    >
      <header className="row">
        <h2>{title}</h2>
        {close && (
          <IconBtn label="关闭" onClick={close}>
            <CloseOutlined />
          </IconBtn>
        )}
      </header>
      <div className="dialog-content">{children}</div>
      {actions && <footer className="actions">{actions}</footer>}
    </dialog>
  );
}
export function Tabs<T extends string | number>({
  items,
  value,
  onChange,
  label,
  styleName = "",
}: {
  items: [T, string][];
  value: T;
  onChange: (id: T) => void;
  label: string;
  styleName?: string;
}) {
  return (
    <div className={"switcher " + styleName} role="group" aria-label={label}>
      {items.map(([id, name]) => (
        <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
export function TaskPicker({ value, onChange }: { value: Task; onChange: (id: Task) => void }) {
  return (
    <Tabs
      label="切换作文"
      items={[
        [1, "Task 1"],
        [2, "Task 2"],
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
export function Chart({ chart }: { chart: NonNullable<Question["chart"]> }) {
  const { series, labels, unit, title } = chart;
  const limit = Math.max(10, Math.ceil(Math.max(...series.flatMap((x) => x.values)) / 20) * 20);
  return (
    <figure className="graph" aria-label={title} lang="en">
      <figcaption>{title}</figcaption>
      <div className="keys">
        {series.map((s, i) => (
          <span key={i}>
            <i className={"fill" + i} />
            {s.name}
          </span>
        ))}
      </div>
      <div className="plot">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="gridline" style={{ bottom: i * 25 + "%" }}>
            <span>
              {(limit * i) / 4}
              {unit}
            </span>
          </div>
        ))}
        {labels.map((label, j) => (
          <div key={label} className="bars">
            {series.map((s, i) => (
              <div
                key={i}
                className={"bar fill" + i}
                aria-label={[label, s.name, s.values[j] + unit].join(" ")}
                style={{ height: (s.values[j] / limit) * 100 + "%" }}
              >
                <b>{s.values[j]}</b>
              </div>
            ))}
            <span>{label}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}
export function Topic({ q, expand }: { q: Question; expand?: (q: Question) => void }) {
  return (
    <div className="topic">
      <small className="origin">{q.source === "own" ? "我的题目" : "原创练习"}</small>
      <div className="question" lang="en">
        {q.prompt}
      </div>
      {(q.chart || q.img || q.table) && (
        <div className="figureblock">
          {q.chart ? (
            <Chart chart={q.chart} />
          ) : q.img ? (
            <img className="attachment" alt="自带小作文题图" src={q.img} />
          ) : (
            <pre className="data-table">{q.table}</pre>
          )}
          {q.img && q.table && (
            <details>
              <summary>查看数据或图意说明</summary>
              <pre className="data-table">{q.table}</pre>
            </details>
          )}
          {expand && (
            <IconBtn label="放大题图" onClick={() => expand(q)}>
              <ExpandOutlined />
            </IconBtn>
          )}
        </div>
      )}
    </div>
  );
}
export function History({
  rows,
  open,
  remove,
  all,
  showAll,
}: {
  rows: Summary[];
  open: (r: Summary) => void;
  remove: (r: Summary) => void;
  all: boolean;
  showAll: () => void;
}) {
  return (
    <section className="records">
      <header className="row">
        <h2>{all ? "全部记录" : "最近练习"}</h2>
        {!all && (
          <button className="btn quiet" onClick={showAll}>
            全部记录 <RightOutlined />
          </button>
        )}
      </header>
      <div className="panel">
        {!rows.length && <p className="empty">交卷后，就能在这里回看原稿和反馈。</p>}
        {rows.slice(0, all ? rows.length : 2).map((r) => {
          const { Icon, label } = modes[r.mode];
          return (
            <div className="history-row" key={r.id}>
              <button className="record" onClick={() => open(r)}>
                <span className="record-symbol">
                  <Icon />
                </span>
                <span className="record-name">
                  <strong>{r.title}</strong>
                  <small>
                    {label} · {stamp(r.submitted ?? r.started)}
                    {r.rewrite ? " · 修订稿" : ""}
                  </small>
                </span>
                <span className="record-score">
                  {r.score != null ? (
                    <>
                      <b>{r.score.toFixed(1)}</b> 分
                    </>
                  ) : r.status === "failed" ? (
                    "评分失败"
                  ) : r.status === "pending" ? (
                    "评分中"
                  ) : r.status === "ready" ? (
                    "已批改"
                  ) : (
                    "已保存"
                  )}
                </span>
                <span className="record-next">{r.status === "ready" ? "查看批改" : "查看原稿"}</span>
                <RightOutlined />
              </button>
              {all && (
                <IconBtn
                  disabled={r.status === "pending"}
                  label={"删除记录 " + r.title}
                  onClick={() => remove(r)}
                >
                  <DeleteOutlined />
                </IconBtn>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
