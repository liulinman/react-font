import React, { useState, useRef, useEffect } from 'react';
import {
  ReadOutlined,
  LeftOutlined,
  EditOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ArrowLeftOutlined,
  FileTextOutlined,
  LoadingOutlined,
  ArrowRightOutlined,
  FileSearchOutlined,
} from '@ant-design/icons';
import { modes, taskIds, TaskPicker, Tabs, wordCount, Modal, Topic, timeText, IconBtn } from './ui';
import { Consent } from './setup';
export function Exam({ run, patch, leave, remaining, submit, expand, saved }) {
  const { task, mode, qs, answers, rewrite } = run,
    q = qs[task];
  const [dialog, setDialog] = useState(null),
    [showQ, setShowQ] = useState(false);
  const [original, setOriginal] = useState(false);
  const [advice, setAdvice] = useState(run.criterion || 0);
  const annotated = rewrite && run.showFeedback && q.essay && q.essay === run.previous[task].trim();
  const selected = annotated ? q.feedback[advice] : null;
  function findSentence() {
    const el = box.current;
    const begin = answers[task].indexOf(selected.quote);
    if (begin < 0) return;
    setShowQ(false);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(begin, begin + selected.quote.length);
      const mirror = document.createElement('div'),
        style = getComputedStyle(el);
      Object.assign(mirror.style, {
        position: 'absolute',
        visibility: 'hidden',
        font: style.font,
        lineHeight: style.lineHeight,
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        width: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 'px',
      });
      mirror.textContent = el.value.slice(0, begin);
      document.body.append(mirror);
      el.scrollTop = Math.max(0, mirror.offsetHeight - el.clientHeight * 0.33);
      mirror.remove();
    });
  }
  const box = useRef(null);
  const setText = (v) => patch({ answers: { ...answers, [task]: v } });
  const fill = () => {
    setText(q.essay);
    setDialog(null);
    box.current?.focus();
  };
  const left = remaining <= 300;
  const count = wordCount(answers[task]),
    min = modes[task].min;
  return (
    <main id="workspace" tabIndex="-1" className="exam">
      <header className="exam-header">
        <button className="btn quiet" onClick={leave}>
          <ArrowLeftOutlined />
          <span>退出{rewrite ? '修改' : '练习'}</span>
        </button>
        <h1>
          {rewrite ? '修改重写' : '雅思写作'} <span>· {modes[mode].label}</span>
        </h1>
        <span className="spacer" />
        {!rewrite && (
          <span className={'clock' + (left ? ' late' : '')} aria-label={'剩余时间 ' + timeText(remaining)}>
            <ClockCircleOutlined />
            {timeText(remaining)}
          </span>
        )}
        <button className="btn primary" onClick={() => setDialog('send')}>
          {rewrite ? '保存修订' : '交卷'}
        </button>
      </header>
      <div className="exam-grid">
        <section className={'source-pane' + (showQ ? ' opened' : '')}>
          <header className="row">
            {mode === 3 ? (
              <TaskPicker
                value={task}
                onChange={(t) => {
                  patch({ task: t });
                  setOriginal(false);
                  setAdvice(0);
                }}
              />
            ) : (
              <h2>
                {modes[task].type} · {modes[task].label}
              </h2>
            )}
            {rewrite && (
              <button className="btn quiet" onClick={() => setOriginal(!original)}>
                {original ? '查看题目' : '对照原稿'}
              </button>
            )}
            <button className="btn quiet mobile-only" onClick={() => setShowQ(false)}>
              返回写作 <ArrowRightOutlined />
            </button>
          </header>
          <div className="pane-scroll" key={task}>
            {selected && (
              <section className="revision-note">
                <header className="row">
                  <h3>批改建议</h3>
                  <div className="inline">
                    <IconBtn label="上一条建议" onClick={() => setAdvice((advice + 3) % 4)}>
                      <LeftOutlined />
                    </IconBtn>
                    <small>{advice + 1} / 4</small>
                    <IconBtn label="下一条建议" onClick={() => setAdvice((advice + 1) % 4)}>
                      <ArrowRightOutlined />
                    </IconBtn>
                  </div>
                </header>
                <button
                  className="locate"
                  disabled={!answers[task].includes(selected.quote)}
                  onClick={findSentence}
                  title="在修订稿中选择原句"
                  lang="en"
                >
                  “{selected.quote}”
                </button>
                <p>{selected.why}</p>
                <h4>建议改写</h4>
                <p className="rewrite" lang="en">
                  {selected.rewrite}
                </p>
                <button
                  className="btn quiet"
                  disabled={!answers[task].includes(selected.quote)}
                  onClick={findSentence}
                >
                  {answers[task].includes(selected.quote) ? '在修订稿中选中原句' : '原句已改动'}
                </button>
              </section>
            )}
            {original ? (
              <div className="question" lang="en">
                {run.previous[task] || '原稿为空'}
              </div>
            ) : (
              <>
                <Topic q={q} expand={expand} />
                <p className="instruction">Write at least {min} words.</p>
              </>
            )}
          </div>
        </section>
        <section className={'answer-pane' + (showQ ? ' hidden-small' : '')}>
          <header className="row">
            <button className="btn quiet mobile-only" onClick={() => setShowQ(true)}>
              <ReadOutlined />
              {rewrite ? '对照' : '看题'}
            </button>
            {mode === 3 ? (
              <TaskPicker
                value={task}
                onChange={(t) => {
                  patch({ task: t });
                  setOriginal(false);
                  setAdvice(0);
                }}
              />
            ) : (
              <h2>我的{rewrite ? '修订稿' : '作文'}</h2>
            )}
            {q.essay && !rewrite && (
              <button
                className="btn quiet"
                onClick={() => (answers[task].trim() ? setDialog('fill') : fill())}
              >
                <FileTextOutlined />
                <span>
                  填入示例<span className="wide-only">作文</span>
                </span>
              </button>
            )}
          </header>
          <textarea
            key={task}
            ref={box}
            className="essay"
            name="answer"
            aria-label={'Task ' + task + ' 作文正文'}
            lang="en"
            placeholder="Start writing here…"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            onChange={(e) => setText(e.target.value)}
            value={answers[task]}
          />
          <footer className="row editor-footer">
            <span role="status" className={saved ? 'muted' : 'error'}>
              {saved ? (
                <>
                  <CheckCircleOutlined /> 已存本机
                </>
              ) : (
                '本机空间不足，请复制保留'
              )}
            </span>
            <span className="muted">
              <b>{count}</b> 词 <span className="separator">·</span>{' '}
              {count >= min ? '已达要求' : '还差 ' + (min - count) + ' 词'}
            </span>
          </footer>
        </section>
      </div>
      {dialog && (
        <Modal
          title={dialog === 'send' ? (rewrite ? '保存修订稿？' : '确认交卷？') : '填入示例作文？'}
          close={() => setDialog(null)}
          actions={
            <>
              <button className="btn" onClick={() => setDialog(null)}>
                继续写作
              </button>
              <button className="btn primary" onClick={dialog === 'send' ? submit : fill}>
                {dialog === 'send'
                  ? rewrite
                    ? '确认保存'
                    : run.ai
                      ? '交卷并查看反馈'
                      : '确认交卷'
                  : '替换为示例'}
              </button>
            </>
          }
        >
          {dialog === 'fill' ? (
            <p>当前这篇作文将被示例内容替换，已输入的文字会丢失。</p>
          ) : (
            <>
              {taskIds(mode).map((t) => (
                <p key={t} className="row confirm-count">
                  <strong>
                    Task {t} · {modes[t].label}
                  </strong>
                  <span>
                    {wordCount(answers[t])} / {modes[t].min} 词
                    {wordCount(answers[t]) < modes[t].min ? '（未达要求）' : '（已达要求）'}
                  </span>
                </p>
              ))}
              <p className="muted">
                {rewrite
                  ? '另存一个新版本，限时原稿保持不变。'
                  : '交卷后原稿将锁定，可以在报告中另开修订稿。'}
              </p>
              <Consent value={run.ai} onChange={(v) => patch({ ai: v })} />
              {run.ai && <p className="muted">只有原型内的示例作文带有分数。自写内容仅演示提交流程。</p>}
            </>
          )}
        </Modal>
      )}
    </main>
  );
}
function Annotations({ text, feedback, current, choose }) {
  const mark = useRef(null);
  useEffect(() => {
    if (current == null || !mark.current) return;
    const pane = mark.current.closest('.pane-scroll');
    const dy = mark.current.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    if (dy < 24 || dy > pane.clientHeight - 100) pane.scrollTop += dy - 70;
  }, [current, text]);
  const ranges = feedback
    .map((x, id) => ({ ...x, id, index: text.indexOf(x.quote) }))
    .filter((x) => x.index >= 0)
    .sort((a, b) => a.index - b.index);
  let prev = 0;
  return (
    <article className="original" lang="en">
      {ranges.map(({ id, index, quote }) => {
        const before = text.slice(prev, index);
        prev = index + quote.length;
        return (
          <React.Fragment key={id}>
            {before}
            <button
              ref={id === current ? mark : null}
              type="button"
              aria-pressed={current === id}
              className="quote"
              onClick={() => {
                choose(id);
                if (matchMedia('(max-width:740px)').matches)
                  requestAnimationFrame(() =>
                    document.querySelector('.comment')?.scrollIntoView({ block: 'center' }),
                  );
              }}
            >
              {quote}
            </button>
          </React.Fragment>
        );
      })}
      {text.slice(prev)}
    </article>
  );
}
export function Report({ r, back, review, restart, example, expand, remove }) {
  const [task, setTask] = useState(taskIds(r.mode)[0]),
    [current, setCurrent] = useState(0),
    [view, setView] = useState('answer');
  const [wide, setWide] = useState('feedback');
  const text = r.answers[task] || '',
    q = r.qs[task],
    sample = r.status === 'ready' && !!q.essay && text.trim() === q.essay.trim(),
    parts = q.feedback || [],
    part = parts[current],
    labels = [task === 1 ? '任务完成度' : '任务回应度', '连贯与衔接', '词汇资源', '语法多样性与准确性'];
  const loading = r.status === 'pending';
  function focus(i) {
    setCurrent(i);
    setView('answer');
  }
  return (
    <>
      <header className="row heading report-head">
        <div className="inline">
          <IconBtn label="返回雅思写作" onClick={back}>
            <ArrowLeftOutlined />
          </IconBtn>
          <h1>{sample ? '写作批改' : loading ? '正在准备反馈' : '作文记录'}</h1>
          {r.mode === 3 && (
            <TaskPicker
              value={task}
              onChange={(t) => {
                setTask(t);
                setCurrent(0);
                setView('answer');
              }}
            />
          )}
        </div>
        <button className="btn primary" onClick={() => restart(r, task, current)}>
          <EditOutlined />
          修改重写
        </button>
      </header>
      {r.timeout && (
        <p className="notice" role="status">
          时间到，已自动交卷。可以查看截止时保存的原稿。
        </p>
      )}
      <div className="mobile-only report-switch">
        <Tabs
          label="对照查看"
          value={wide}
          onChange={setWide}
          items={[
            ['answer', '我的作文'],
            ['feedback', sample ? '批改反馈' : '提交状态'],
          ]}
        />
      </div>
      <section className="panel report">
        <div className={'report-paper ' + (wide === 'feedback' ? 'hidden-small' : '')}>
          <header className="row">
            <Tabs
              label="查看内容"
              value={view}
              onChange={setView}
              items={[
                ['answer', r.rewrite ? '修订稿' : '原稿'],
                ['question', '题目'],
                ...(r.previous ? [['before', '上个版本']] : []),
              ]}
            />
            <small>
              {modes[task].type} · {wordCount(text)} 词
            </small>
          </header>
          <div className="pane-scroll" key={view + task}>
            {view === 'question' ? (
              <Topic q={q} expand={expand} />
            ) : view === 'before' ? (
              <div className="original" lang="en">
                {r.previous[task] || '未作答'}
              </div>
            ) : text.trim() ? (
              <Annotations
                text={text}
                feedback={sample ? parts : []}
                current={current}
                choose={(n) => {
                  focus(n);
                  setWide('feedback');
                }}
              />
            ) : (
              <p className="empty">这篇没有作答，可通过「修改重写」补写。</p>
            )}
          </div>
        </div>
        <section className={'feedback ' + (wide === 'answer' ? 'hidden-small' : '')}>
          {sample ? (
            <>
              <div className="score-head">
                <div>
                  <div className="eyeline">AI 练习估分 · 示例</div>
                  <strong className="band">6.5</strong>
                  <span> / 9</span>
                </div>
                <div className="priority">
                  <b>优先修改</b>
                  <p>{q.priority}</p>
                </div>
              </div>
              {r.mode === 3 && (
                <p className="muted">
                  {r.sample ? '整套示例估分 6.5，两篇按 1∶2 加权。' : '仅当前篇有示例反馈，不计算整套分数。'}
                </p>
              )}
              <div className="criteria" role="group" aria-label="评分维度">
                {parts.map((x, i) => (
                  <button key={i} aria-pressed={current === i} onClick={() => focus(i)}>
                    <span>{labels[i]}</span>
                    <span className="track">
                      <i style={{ width: (x.score / 9) * 100 + '%' }} />
                    </span>
                    <b>{x.score.toFixed(1)}</b>
                  </button>
                ))}
              </div>
              <div className="comment" key={current} aria-live="polite">
                <h3>{labels[current]}</h3>
                <button
                  className="locate"
                  onClick={() => {
                    setView('answer');
                    setWide('answer');
                    requestAnimationFrame(() =>
                      document
                        .querySelector('.quote[aria-pressed=true]')
                        ?.scrollIntoView({ block: 'center' }),
                    );
                  }}
                  title="在原稿中定位"
                  lang="en"
                >
                  “{part.quote}”
                </button>
                <p>{part.why}</p>
                <h4>建议改写</h4>
                <div lang="en" className="rewrite">
                  {part.rewrite}
                </div>
              </div>
              <small className="disclaimer">预设批改示例，仅供体验，不代表官方成绩。</small>
            </>
          ) : (
            <div className="no-score" role="status">
              {loading ? <LoadingOutlined /> : <FileSearchOutlined />}
              <h2>
                {loading
                  ? '正在整理批改示例…'
                  : r.status === 'failed'
                    ? '暂未取得估分'
                    : r.status === 'ready'
                      ? '原稿已保留'
                      : '已保存到本机'}
              </h2>
              <p>
                {loading
                  ? '你可以离开页面，稍后从练习记录查看。'
                  : r.status === 'failed'
                    ? '模拟评分服务暂时不可用。可以重试，不用重新交卷。'
                    : r.status === 'ready'
                      ? '原型不会把你的作文发给 AI，也不会为自写内容编造分数。可以打开示例了解完整批改流程。'
                      : '你可以继续修改，或体验申请估分。只有预设示例提供分项反馈。'}
              </p>
              {!loading && (
                <div className="actions">
                  {r.status !== 'ready' && text.trim() && (
                    <button className="btn" onClick={() => review(r)}>
                      {r.status === 'failed' ? '重新申请' : '申请估分'}
                    </button>
                  )}
                  <button className="btn quiet" onClick={() => example(task)}>
                    查看批改示例 <ArrowRightOutlined />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </section>
      <div className="row report-foot">
        <button className="btn quiet" onClick={back}>
          <LeftOutlined />
          返回练习
        </button>
        {!r.id.startsWith('eg') && (
          <button className="btn quiet" onClick={() => remove(r)}>
            删除记录
          </button>
        )}
      </div>
    </>
  );
}
