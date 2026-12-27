import { useEffect, useRef, useState } from 'react';
import {
  LoadingOutlined,
  SyncOutlined,
  ArrowRightOutlined,
  CheckCircleFilled,
  ReadOutlined,
  UploadOutlined,
  ClockCircleOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import { modes, taskIds, Topic, TaskPicker, Tabs, IconBtn, History } from './ui';
import { examples } from './examples';

export function Consent({ value, onChange }) {
  return (
    <label className="consent">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>
        交卷后申请 AI 估分<small>原型仅演示批改，题目和作文不会上传。</small>
      </span>
    </label>
  );
}
function Custom({ q, change, err }) {
  const [error, setError] = useState(''),
    ref = useRef(null);
  const add = (file) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 1250000)
      return setError('请选择不超过 1.2 MB 的 PNG、JPG 或 WebP 图片，也可粘贴表格。');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        change({ img: reader.result, table: '' });
        setError('');
      };
      img.onerror = () => setError('无法读取题图，请重新选择。');
      img.src = reader.result;
    };
    reader.onerror = () => setError('读取失败，请重新选择文件。');
    reader.readAsDataURL(file);
  };
  return (
    <div
      className="custom"
      onPaste={(e) => {
        const f = e.clipboardData?.files?.[0];
        if (f && q.id === 1) {
          e.preventDefault();
          add(f);
        }
      }}
    >
      <label>
        英文题目
        <textarea
          autoComplete="off"
          spellCheck={false}
          lang="en"
          name="prompt"
          rows={q.id === 1 ? 4 : 8}
          onChange={(e) => change({ prompt: e.target.value })}
          value={q.prompt}
          placeholder={q.id === 1 ? 'The graph below shows…' : 'Some people believe that…'}
        />
      </label>
      {q.id === 1 && (
        <>
          <div className="row">
            <strong>题图或数据表</strong>
            <input
              ref={ref}
              hidden
              type="file"
              aria-label="选择题图"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                add(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button className="btn quiet" onClick={() => ref.current.click()}>
              <UploadOutlined />
              {q.img ? '替换题图' : '上传题图'}
            </button>
          </div>
          {q.img ? (
            <div className="figureblock">
              <img className="attachment" alt="小作文题图预览" src={q.img} />
              <IconBtn label="移除题图" onClick={() => change({ img: '' })}>
                <CloseOutlined />
              </IconBtn>
            </div>
          ) : (
            <textarea
              name="table"
              aria-label="题图或数据表"
              value={q.table}
              onChange={(e) => change({ table: e.target.value })}
              placeholder="在此粘贴题图或表格数据，或上传图片…"
              rows={3}
            />
          )}
        </>
      )}
      {(error || err) && (
        <p className="error" role="alert">
          {error || err}
        </p>
      )}
    </div>
  );
}
export function Setup({ draft, update, start, history, open, remove, showAll, expand, testFail, clearFail }) {
  const { mode, task, sources, indices, custom, ai } = draft,
    auto = sources[task] === 'auto',
    ids = taskIds(mode);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [genError, setGenError] = useState(false);
  const seq = useRef(0);
  useEffect(
    () => () => {
      seq.current++;
    },
    [],
  );
  const question = (t) => (sources[t] === 'auto' ? examples[t][indices[t]] : custom[t]);
  function pick(patch) {
    seq.current++;
    setBusy(false);
    setError('');
    setGenError(false);
    update(patch);
  }
  function generate() {
    const id = ++seq.current;
    setBusy(true);
    setGenError(false);
    setTimeout(() => {
      if (seq.current !== id) return;
      setBusy(false);
      if (testFail) {
        clearFail();
        setGenError(true);
        return;
      }
      update({ indices: { ...indices, [task]: (indices[task] + 1) % examples[task].length } });
    }, 600);
  }
  function begin() {
    for (const i of ids) {
      const q = question(i);
      if (!q.prompt.trim() || (i === 1 && !q.chart && !q.img && !q.table.trim())) {
        pick({ task: i });
        setError(!q.prompt.trim() ? '请先粘贴英文题目。' : '请补充小作文题图或数据表。');
        requestAnimationFrame(() =>
          document
            .querySelector('.custom textarea[name=' + (!q.prompt.trim() ? 'prompt' : 'table') + ']')
            ?.focus(),
        );
        return;
      }
    }
    const qs = Object.fromEntries(
      ids.map((i) => [
        i,
        { ...question(i), title: question(i).title || question(i).prompt.trim().slice(0, 56) },
      ]),
    );
    start({
      mode,
      task: ids[0],
      qs,
      ai,
      title: mode === 3 ? '学术类完整模拟' : qs[mode].title,
      answers: { 1: '', 2: '' },
    });
  }
  return (
    <>
      <header className="row heading">
        <div className="inline">
          <h1>雅思写作</h1>
          <span className="level">学术类</span>
        </div>
        <button className="btn quiet" onClick={() => open({ id: 'eg' + task })}>
          <ReadOutlined />
          查看批改示例
        </button>
      </header>
      <section className="panel setup">
        <div className="options">
          <h2>选择练习</h2>
          <div className="choices" role="group" aria-label="练习类型">
            {[1, 2, 3].map((i) => {
              const { Icon, type, label, time, min } = modes[i];
              return (
                <button
                  key={i}
                  className="choice"
                  aria-pressed={i === mode}
                  onClick={() => pick({ mode: i, task: i === 3 ? 1 : i })}
                >
                  <Icon />
                  <span>
                    <b>{label}</b> <em>{type}</em>
                    <small>
                      {time} 分钟 <span>·</span> {min ? '至少 ' + min + ' 词' : '两篇共用'}
                    </small>
                  </span>
                  {mode === i ? <CheckCircleFilled /> : <i />}
                </button>
              );
            })}
          </div>
          <h2>题目来源{mode === 3 ? ' · Task ' + task : ''}</h2>
          <Tabs
            value={sources[task]}
            label="题目来源"
            onChange={(v) => pick({ sources: { ...sources, [task]: v } })}
            items={[
              ['auto', '网站出题'],
              ['own', '自带题目'],
            ]}
          />
        </div>
        <div className={'preview' + (!auto ? ' own' : '')}>
          <header className="row">
            {mode === 3 ? (
              <TaskPicker value={task} onChange={(t) => pick({ task: t })} />
            ) : (
              <h2>{auto ? '题目预览' : '粘贴题目'}</h2>
            )}
            {auto && (
              <button className="btn quiet" disabled={busy} onClick={generate}>
                {busy ? <LoadingOutlined /> : <SyncOutlined />}
                {busy ? '出题中…' : genError ? '重试' : '换一题'}
              </button>
            )}
          </header>
          {genError && (
            <p role="alert" className="error">
              暂时无法换题，已保留原题。可以重试或直接开始。
            </p>
          )}
          {auto ? (
            <div
              aria-busy={busy}
              className={'preview-body' + (busy ? ' busy' : '') + (task === 2 ? ' essay-topic' : '')}
            >
              <Topic q={question(task)} expand={expand} />
              {task === 2 && (
                <div className="writing-note" lang="en">
                  Give reasons for your answer and include any relevant examples from your own knowledge or
                  experience.
                </div>
              )}
            </div>
          ) : (
            <Custom
              key={task}
              q={custom[task]}
              err={error}
              change={(patch) => {
                setError('');
                update({ custom: { ...custom, [task]: { ...custom[task], ...patch } } });
              }}
            />
          )}
        </div>
        <footer className="setup-action row">
          <Consent value={ai} onChange={(v) => update({ ai: v })} />
          <div className="inline">
            <span className="muted timer-info">
              <ClockCircleOutlined /> 开始后计时
            </span>
            <button className="btn primary" disabled={busy} onClick={begin}>
              开始写作 <ArrowRightOutlined />
            </button>
          </div>
        </footer>
      </section>
      <History rows={history} open={open} remove={remove} showAll={showAll} />
    </>
  );
}
