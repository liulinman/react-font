import { useState, useRef, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BarChartOutlined,
  BookOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  CloudUploadOutlined,
  CustomerServiceOutlined,
  FileTextOutlined,
  LineChartOutlined,
  MenuFoldOutlined,
  MenuOutlined,
  MenuUnfoldOutlined,
  ReadOutlined,
  SoundOutlined,
  StarOutlined,
  FormOutlined,
  EditOutlined,
  SunOutlined,
  MoonOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ExperimentOutlined,
  DownOutlined,
} from '@ant-design/icons';
import Journal from './Journal';
import { Report, Exam } from './study';
import { Setup } from './setup';
import { modes, taskIds, IconBtn, Modal, Topic, History, timeText } from './ui';
import { examples } from './examples';

const key = 'fw-writing-ielts-demo-v1',
  day = 86400000;
const empty = {
  mode: 1,
  task: 1,
  indices: { 1: 0, 2: 0 },
  sources: { 1: 'auto', 2: 'auto' },
  custom: { 1: { id: 1, prompt: '', table: '' }, 2: { id: 2, prompt: '' } },
  ai: false,
};
const seeds = [2, 1].map((i) => {
  const q = examples[i][0];
  return {
    id: 'eg' + i,
    mode: i,
    title: q.title,
    qs: { [i]: q },
    answers: { [i]: q.essay },
    sample: true,
    status: 'ready',
    score: 6.5,
    created: Date.now() - (i === 1 ? 3 : 1) * day,
  };
});
const seed = { draft: empty, rows: seeds, current: null, dark: false };
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(key)) || seed;
  } catch {
    return seed;
  }
};
const groups = [
  ['', [['今日复习', CalendarOutlined]]],
  [
    '词库',
    [
      ['我的单词', BookOutlined],
      ['批量导入', CloudUploadOutlined],
      ['单词复习进度', LineChartOutlined],
    ],
  ],
  [
    '阅读',
    [
      ['阅读出题与练习', ReadOutlined],
      ['雅思单篇计时', ClockCircleOutlined],
      ['好题收藏', StarOutlined],
    ],
  ],
  [
    '听力',
    [
      ['雅思听力', CustomerServiceOutlined],
      ['选词听力填空', SoundOutlined],
    ],
  ],
  [
    '写作',
    [
      ['雅思写作', FormOutlined, 'setup'],
      ['英文日记', EditOutlined, 'journal'],
    ],
  ],
  [
    '学习记录',
    [
      ['知识笔记', FileTextOutlined],
      ['词库统计', BarChartOutlined],
    ],
  ],
];
function Sidebar({ journal, go, collapsed, toggle, unavailable }) {
  return (
    <>
      <header className="brand">
        <img src={BRAND_ICON} alt="" />
        <strong>Freewing</strong>
      </header>
      <nav aria-label="学习导航">
        {groups.map(([group, items]) => (
          <div key={group} className="nav-group">
            {group && <div className="nav-title">{group}</div>}
            {items.map(([name, I, target]) =>
              target ? (
                <a
                  key={name}
                  title={name}
                  aria-label={name}
                  className="nav-link"
                  aria-current={(target === 'journal') === journal ? 'page' : undefined}
                  href={'#' + target}
                  onClick={(e) => {
                    e.preventDefault();
                    go(target);
                  }}
                >
                  <I />
                  <span>{name}</span>
                </a>
              ) : (
                <button
                  key={name}
                  type="button"
                  className="nav-link"
                  title={name + '（仅演示写作）'}
                  aria-label={name}
                  onClick={unavailable}
                >
                  <I />
                  <span>{name}</span>
                </button>
              ),
            )}
          </div>
        ))}
      </nav>
      <button className="nav-link fold" onClick={toggle} aria-label={collapsed ? '展开导航' : '收起导航'}>
        {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
        <span>收起导航</span>
      </button>
    </>
  );
}
const currentRoute = () => location.hash.slice(1) || 'setup';
function App() {
  const [model, setModel] = useState(read),
    { rows, draft, current, dark } = model;
  const [where, setWhere] = useState(currentRoute),
    [modal, setModal] = useState(null),
    [saved, setSaved] = useState(true),
    [collapsed, setCollapsed] = useState(false),
    [now, tick] = useState(Date.now()),
    [msg, flash] = useState('');
  const [fail, setFail] = useState({}),
    [menu, setMenu] = useState(false);
  const main = useRef(),
    toastTimer = useRef(0);
  const updating = (patch) => setModel((prev) => ({ ...prev, ...patch }));
  const confirm = (title) => {
    flash(title);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => flash(''), 2600);
  };
  const close = () => setModal(null);
  const go = (target, replace = false) => {
    close();
    setMenu(false);
    if (target !== currentRoute()) history[replace ? 'replaceState' : 'pushState'](null, '', '#' + target);
    setWhere(target);
  };
  const reportId = where.startsWith('report/') ? where.slice(7) : null;
  const report = reportId && (rows.find((r) => r.id === reportId) || seeds.find((r) => r.id === reportId));
  const open = (r) => go('report/' + r.id);
  const showExample = (i) => go('report/eg' + i);
  const expand = (q) => setModal({ kind: 'topic', q });
  const remove = (r) => setModal({ kind: 'remove', r });
  const inExam = where === 'exam' && current;
  const remaining = current && !current.rewrite ? Math.max(0, Math.ceil((current.end - now) / 1000)) : 0;
  const journal = where === 'journal';
  const persist = () => {
    try {
      localStorage.setItem(key, JSON.stringify(model));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  };
  useEffect(persist, [model]);
  useEffect(() => {
    const clearOnWidth = () => {
      if (innerWidth > 1000) setMenu(false);
    };
    window.addEventListener('resize', clearOnWidth);
    return () => removeEventListener('resize', clearOnWidth);
  }, []);
  useEffect(() => {
    const fn = (e) => {
      if (!saved) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    addEventListener('beforeunload', fn);
    return () => removeEventListener('beforeunload', fn);
  }, [saved]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  useEffect(() => {
    const readLocation = () => {
      setWhere(currentRoute());
      setMenu(false);
      close();
    };
    addEventListener('hashchange', readLocation);
    addEventListener('popstate', readLocation);
    return () => {
      removeEventListener('hashchange', readLocation);
      removeEventListener('popstate', readLocation);
    };
  }, []);
  useEffect(() => {
    main.current?.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
    document.title =
      (journal ? '英文日记' : inExam ? (current.rewrite ? '修改重写' : '限时写作') : report ? '写作报告' : '雅思写作') + ' · Freewing 原型';
  }, [where]);
  useEffect(() => {
    if (!current && !rows.some((x) => x.status === 'pending')) return;
    const bump = () => tick(Date.now());
    const id = setInterval(bump, 500);
    document.addEventListener('visibilitychange', bump);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', bump);
    };
  }, [!!current, rows]);
  function begin(obj) {
    if (current) {
      setModal({ kind: 'switch', obj });
      return;
    }
    const start = Date.now();
    tick(start);
    updating({
      current: { ...obj, id: 'work' + start, started: start, end: start + modes[obj.mode].time * 60000 },
    });
    go('exam');
  }
  const patch = (changes) => updating({ current: { ...current, ...changes } });
  const restart = (r, task, criterion) =>
    begin({
      title: r.title,
      mode: r.mode,
      task,
      criterion,
      showFeedback: r.status === 'ready',
      qs: r.qs,
      previous: r.answers,
      answers: { ...r.answers },
      rewrite: true,
      ai: false,
    });
  const scoreState = (r) => ({
    status: 'pending',
    readyAt: Date.now() + 950,
    willFail: !!fail.score,
    sample: false,
  });
  function submit(timeout = false) {
    if (!current) return;
    const record = {
      ...current,
      created: Date.now(),
      timeout,
      status: 'saved',
      ...(current.ai && taskIds(current.mode).some((i) => current.answers[i].trim())
        ? scoreState(current)
        : {}),
    };
    if (record.status === 'pending') setFail({ ...fail, score: false });
    updating({ rows: [record, ...rows.filter((r) => r.id !== record.id)], current: null });
    if (inExam) go('report/' + record.id, true);
    else confirm('写作已到时，原稿已保存在练习记录。');
  }
  function review(r) {
    updating({ rows: rows.map((x) => (x.id === r.id ? { ...x, ...scoreState(x) } : x)) });
    setFail({ ...fail, score: false });
  }
  useEffect(() => {
    if (current && !current.rewrite && remaining === 0) {
      submit(true);
      return;
    }
    if (!rows.some((x) => x.status === 'pending' && now >= x.readyAt)) return;
    updating({
      rows: rows.map((r) => {
        if (r.status !== 'pending' || r.readyAt > now) return r;
        const same = taskIds(r.mode).every(
          (t) => r.qs[t].essay && r.answers[t].trim() === r.qs[t].essay.trim(),
        );
        return {
          ...r,
          status: r.willFail ? 'failed' : 'ready',
          sample: !r.willFail && same,
          score: same ? 6.5 : null,
        };
      }),
    });
  }, [now, remaining, rows]);
  const sideProps = {
    journal,
    go,
    collapsed,
    toggle: () => setCollapsed(!collapsed),
    unavailable: () => {
      setMenu(false);
      confirm('此原型只展示「雅思写作」与「英文日记」。');
    },
  };
  return (
    <>
      <a
        className="skip"
        href="#workspace"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('workspace')?.focus();
        }}
      >
        跳到正文
      </a>
      {inExam ? (
        <>
          <Exam
            run={current}
            patch={patch}
            remaining={remaining}
            leave={() => setModal({ kind: 'leave' })}
            submit={() => submit()}
            saved={saved}
            expand={expand}
          />
          {!current.rewrite && (
            <button className="timer-demo" onClick={() => setModal({ kind: 'timeout' })}>
              <ExperimentOutlined />
              模拟到时
            </button>
          )}
        </>
      ) : (
        <div className={'frame' + (collapsed ? ' collapsed' : '')}>
          <aside className="sidebar">
            <Sidebar {...sideProps} />
          </aside>
          <div className="workspace">
            <header className="topbar row">
              <div className="inline crumbs">
                <button className="icon-btn menu" aria-label="打开导航" onClick={() => setMenu(true)}>
                  <MenuOutlined />
                </button>
                <span className="path">写作</span>
                <span className="slash path">/</span>
                <button className={'crumb' + (journal ? '' : ' active')} onClick={() => go('setup')}>
                  雅思写作
                </button>
                <button className={'crumb' + (journal ? ' active' : '')} onClick={() => go('journal')}>
                  英文日记
                </button>
              </div>
              <div className="inline top-actions">
                <button type="button" className="demo-btn" onClick={() => setModal({ kind: 'demo' })}>
                  <ExperimentOutlined />
                  原型演示
                  <DownOutlined />
                </button>
                <IconBtn label={dark ? '切换浅色' : '切换深色'} onClick={() => updating({ dark: !dark })}>
                  {dark ? <SunOutlined /> : <MoonOutlined />}
                </IconBtn>
                <span className="avatar" title="本机示例账号">
                  L
                </span>
              </div>
            </header>
            <main className="main-scroll" ref={main} id="workspace" tabIndex={-1}>
              <div className="content">
                {!saved && (
                  <div className="error notice" role="alert">
                    无法写入本机。请在离开前复制文字，或移除较大的题图后重试。
                    <button className="btn quiet" onClick={persist}>
                      重试
                    </button>
                  </div>
                )}
                {journal ? (
                  <Journal />
                ) : (
                  <>
                    {current && (
                      <div className="resume row">
                        <div>
                          <strong>{current.title}</strong>
                          <small>
                            {current.rewrite ? '修订稿未完成' : '倒计时继续 · 剩余 ' + timeText(remaining)}
                          </small>
                        </div>
                        <div className="actions">
                          <button className="btn quiet" onClick={() => setModal({ kind: 'abandon' })}>
                            放弃
                          </button>
                          <button className="btn primary" onClick={() => go('exam')}>
                            继续写作 <ArrowRightOutlined />
                          </button>
                        </div>
                      </div>
                    )}
                    {where === 'history' ? (
                      <>
                        <header className="inline heading">
                          <IconBtn label="返回雅思写作" onClick={() => go('setup')}>
                            <ArrowLeftOutlined />
                          </IconBtn>
                          <h1>练习记录</h1>
                        </header>
                        <History all rows={rows} open={open} remove={remove} />
                      </>
                    ) : report ? (
                      <Report
                        key={report.id}
                        r={report}
                        review={review}
                        expand={expand}
                        restart={restart}
                        remove={remove}
                        example={showExample}
                        back={() => go('setup')}
                      />
                    ) : (
                      <Setup
                        draft={draft}
                        update={(p) => updating({ draft: { ...draft, ...p } })}
                        start={begin}
                        history={rows}
                        open={open}
                        remove={remove}
                        showAll={() => go('history')}
                        expand={expand}
                        testFail={fail.question}
                        clearFail={() => setFail({ ...fail, question: false })}
                      />
                    )}
                  </>
                )}
              </div>
            </main>
          </div>
        </div>
      )}
      {menu && (
        <Modal title="学习导航" close={() => setMenu(false)}>
          <nav className="menu-list">
            {['雅思写作', '英文日记'].map((v, i) => (
              <button className="nav-link" key={v} onClick={() => go(i ? 'journal' : 'setup')}>
                {i ? <EditOutlined /> : <FormOutlined />}
                {v}
              </button>
            ))}
          </nav>
        </Modal>
      )}
      {modal?.kind === 'topic' && (
        <Modal wide title={modal.q.title} close={close}>
          <Topic q={modal.q} />
        </Modal>
      )}
      {modal?.kind === 'demo' && (
        <Modal
          title="体验写作原型"
          close={close}
          actions={
            <button className="btn primary" onClick={close}>
              完成
            </button>
          }
        >
          <p>题目和评分均为预设示例。输入只存在当前浏览器，不连接线上账号或 AI，请勿填写敏感信息。</p>
          <div className="actions">
            <button className="btn" onClick={() => showExample(1)}>
              小作文批改
            </button>
            <button className="btn" onClick={() => showExample(2)}>
              大作文批改
            </button>
          </div>
          <h3>模拟异常</h3>
          {[
            ['question', '下次换题失败'],
            ['score', '下次估分失败'],
          ].map(([id, text]) => (
            <label className="test-option" key={id}>
              <input
                type="checkbox"
                checked={!!fail[id]}
                onChange={(e) => setFail({ ...fail, [id]: e.target.checked })}
              />
              {text}
            </label>
          ))}
        </Modal>
      )}
      {modal?.kind === 'leave' && (
        <Modal
          title="离开写作区？"
          close={close}
          actions={
            <>
              <button className="btn" onClick={close}>
                继续写作
              </button>
              <button className="btn primary" onClick={() => go('setup')}>
                返回练习页
              </button>
            </>
          }
        >
          <p>
            {saved ? '本次内容已保存在当前浏览器，可从练习页继续。' : '无法保存到本机，建议先复制文字。'}
            {!current?.rewrite && '离开后倒计时仍会继续，到时自动交卷。'}
          </p>
        </Modal>
      )}
      {modal?.kind === 'timeout' && (
        <Modal
          title="模拟倒计时结束？"
          close={close}
          actions={
            <>
              <button className="btn" onClick={close}>
                取消
              </button>
              <button className="btn primary" onClick={() => submit(true)}>
                模拟到时交卷
              </button>
            </>
          }
        >
          <p>原稿将锁定，按本次估分选项处理。</p>
        </Modal>
      )}
      {['switch', 'abandon', 'remove'].includes(modal?.kind) && (
        <Modal
          title={modal.kind === 'remove' ? '删除这条练习记录？' : '放弃当前草稿？'}
          close={close}
          actions={
            <>
              <button className="btn" onClick={close}>
                取消
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  if (modal.kind === 'remove') {
                    updating({ rows: rows.filter((x) => x.id !== modal.r.id) });
                    if (report) go('history');
                  } else if (modal.kind === 'switch') {
                    const obj = modal.obj;
                    const start = Date.now();
                    tick(start);
                    updating({
                      current: {
                        ...obj,
                        id: 'work' + start,
                        started: start,
                        end: start + modes[obj.mode].time * 60000,
                      },
                    });
                    go('exam');
                  } else updating({ current: null });
                  close();
                }}
              >
                {modal.kind === 'remove'
                  ? '确认删除'
                  : modal.kind === 'switch'
                    ? '放弃并开始新练习'
                    : '确认放弃'}
              </button>
            </>
          }
        >
          <p>
            {modal.kind === 'remove'
              ? '这份记录中的题目、正文和批改将从本机移除。其他练习不受影响。'
              : '正在进行的练习会被清除，此操作无法撤销。'}
          </p>
        </Modal>
      )}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById('root')).render(<App />);
