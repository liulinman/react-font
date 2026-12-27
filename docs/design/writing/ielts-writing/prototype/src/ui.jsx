import { useEffect, useRef } from 'react';
import {
  CloseOutlined,
  ExpandOutlined,
  ReadOutlined,
  EditOutlined,
  BarChartOutlined,
  RightOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
export const modes = {
  1: { label: '小作文', type: 'Task 1', time: 20, min: 150, Icon: BarChartOutlined },
  2: { label: '大作文', type: 'Task 2', time: 40, min: 250, Icon: EditOutlined },
  3: { label: '完整模拟', type: 'Task 1 + 2', time: 60, Icon: ReadOutlined },
};
export const taskIds = (mode) => (mode === 3 ? [1, 2] : [mode]);
export const wordCount = (text) => (text?.match(/[a-zA-Z0-9]+(?:[’'\-][a-zA-Z0-9]+)*/g) || []).length;
export const stamp = (time) =>
  new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(time);
export const timeText = (s) => [Math.floor(s / 60), s % 60].map((i) => String(i).padStart(2, '0')).join(':');
export function IconBtn({ label, children, ...props }) {
  return (
    <button className="icon-btn" type="button" title={label} aria-label={label} {...props}>
      {children}
    </button>
  );
}
export function Modal({ title, close, children, wide = false, actions }) {
  const ref = useRef();
  useEffect(() => {
    let el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const b = e.target.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close();
        }
      }}
    >
      <header className="row">
        <h2>{title}</h2>
        <IconBtn label="关闭" onClick={close}>
          <CloseOutlined />
        </IconBtn>
      </header>
      <div className="dialog-content">{children}</div>
      {actions && <footer className="actions">{actions}</footer>}
    </dialog>
  );
}
export function Tabs({ items, value, onChange, label, styleName = '' }) {
  return (
    <div className={'switcher ' + styleName} role="group" aria-label={label}>
      {items.map(([id, name]) => (
        <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
export function TaskPicker({ value, onChange }) {
  return (
    <Tabs
      label="切换作文"
      items={[
        [1, 'Task 1'],
        [2, 'Task 2'],
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
export function Chart({ chart }) {
  const { series, labels, unit, title } = chart;
  const limit = Math.max(10, Math.ceil(Math.max(...series.flatMap((x) => x.values)) / 20) * 20);
  return (
    <figure className="graph" aria-label={title} lang="en">
      <figcaption>{title}</figcaption>
      <div className="keys">
        {series.map((s, i) => (
          <span key={i}>
            <i className={'fill' + i} />
            {s.name}
          </span>
        ))}
      </div>
      <div className="plot">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="gridline" style={{ bottom: i * 25 + '%' }}>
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
                className={'bar fill' + i}
                aria-label={[label, s.name, s.values[j] + unit].join(' ')}
                style={{ height: (s.values[j] / limit) * 100 + '%' }}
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
export function Topic({ q, expand }) {
  return (
    <div className="topic">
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
export function History({ rows, open, remove, all, showAll }) {
  return (
    <section className="records">
      <header className="row">
        <h2>{all ? '全部记录' : '最近练习'}</h2>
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
                    {label} · {stamp(r.created)}
                    {r.id.startsWith('eg') ? ' · 示例' : r.sample ? ' · 示例稿' : ''}
                    {r.rewrite ? ' · 修订稿' : ''}
                  </small>
                </span>
                <span className="record-score">
                  {r.sample ? (
                    <>
                      <b>{r.score.toFixed(1)}</b> 分
                    </>
                  ) : r.status === 'failed' ? (
                    '评分失败'
                  ) : r.status === 'pending' ? (
                    '评分中'
                  ) : (
                    '已保存'
                  )}
                </span>
                <span className="record-next">{r.sample ? '查看批改' : '查看原稿'}</span>
                <RightOutlined />
              </button>
              {all && (
                <IconBtn label={'删除记录 ' + r.title} onClick={() => remove(r)}>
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
