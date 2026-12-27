import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeftOutlined, CheckCircleOutlined, CloseOutlined, RedoOutlined, SearchOutlined, StarFilled,
} from "@ant-design/icons";
import type { Summary } from "./api";
import { FavoriteQuestion } from "./FavoriteQuestion";
import { SourceLink } from "./SourceLink";
import { useFavorites } from "./useFavorites";
import "./favorites.css";

type Filter = "全部" | "待复习" | "已掌握";

const savedDate = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric" });

export default function ReadingFavorites({ personalPath }: { personalPath: string }) {
  const { items, session, setSession, error, blocked, saving, removed, change, refresh, updateCount, onError, dismissUndo } = useFavorites();
  const [filter, setFilter] = useState<Filter>("全部");
  const [query, setQuery] = useState("");
  const active = items?.find(item => item.id === session?.ids[session.index]);
  const backTo = useRef<string | null>(null);

  useEffect(() => {
    if (!session && backTo.current) {
      (document.getElementById(backTo.current) ?? document.getElementById("rf-title"))?.focus();
      backTo.current = null;
    }
  }, [session]);

  if (blocked) return <p role="alert">登录状态已变化，请<a href="/login">重新登录</a>后查看收藏。</p>;

  const all = items ?? [];
  const mastered = all.filter(item => item.mastered).length;
  const counts = { 全部: all.length, 待复习: all.length - mastered, 已掌握: mastered };
  const term = query.trim().toLowerCase();
  const visible = all.filter(item =>
    (filter === "全部" || item.mastered === (filter === "已掌握")) &&
    (!term || [item.stem, ...item.sentences].join(" ").toLowerCase().includes(term))
  );

  function open(questions: Summary[], review = false) {
    backTo.current = "rf-stem-" + questions[0].id;
    setSession({ ids: questions.map(item => item.id), index: 0, review });
    dismissUndo();
  }

  const pending = visible.filter(item => !item.mastered);
  const round = pending.length ? pending : visible;

  const next = session ? session.ids.findIndex((id, index) =>
    index > session.index && all.some(item => item.id === id)
  ) : -1;

  return (
    <section className="reading-workspace reading-favorites" aria-label="好题收藏">
      {error && (
        <div className="rf-alert" role="alert">
          {error}
          <button type="button" onClick={refresh}>重新加载列表</button>
        </div>
      )}
      {session && active ? (
        <FavoriteQuestion
          key={active.id}
          item={active}
          initialReview={session.review}
          onError={onError}
          onCount={updateCount}
          onBack={() => setSession(null)}
          onChange={change}
          saving={saving}
          round={session.ids.length > 1 ? {
            progress: `本轮复习 ${session.index + 1} / ${session.ids.length}`,
            last: next < 0,
            advance: () => setSession(next < 0 ? null : { ...session, index: next }),
          } : null}
        />
      ) : (
        <>
          <div className="rf-heading">
            <div>
              <h1 id="rf-title" tabIndex={-1}><StarFilled aria-hidden="true" /> 好题收藏</h1>
              <p className="rf-source">复习从网页插件收藏的段落题</p>
            </div>
            {visible.length > 0 && <button type="button" className="rf-button primary" disabled={saving} onClick={() => open(round)}>
              <RedoOutlined aria-hidden="true" /> {pending.length ? `复习待练 ${round.length} 题` : `重做当前 ${round.length} 题`}
            </button>}
          </div>
          {removed && (
            <div className="rf-undo" role="status">
              已取消收藏，作答记录保留
              <button type="button" disabled={saving} onClick={() => void change(removed, { saved: true })}>撤销</button>
              <button type="button" aria-label="关闭提示" disabled={saving} onClick={dismissUndo}><CloseOutlined /></button>
            </div>
          )}
          {items === null ? !error && <p role="status">正在读取收藏…</p> : (
            <div className="rf-panel">
              <div className="rf-filterbar">
                <div role="group" aria-label="掌握情况" className="rf-filters">
                  {(["全部", "待复习", "已掌握"] as const).map(label => (
                    <button type="button" key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>
                      {label} <span>{counts[label]}</span>
                    </button>
                  ))}
                </div>
                <label className="rf-search">
                  <SearchOutlined aria-hidden="true" />
                  <input type="search" aria-label="搜索题目或原文" placeholder="搜索题目或原文"
                    autoComplete="off" value={query} onChange={event => setQuery(event.target.value)} />
                </label>
              </div>
              {visible.length > 0 ? (
                <ul className="rf-list" aria-label="收藏题目">
                  {visible.map(item => (
                    <li key={item.id}>
                      <button type="button" className="rf-star" aria-label={`取消收藏 ${item.stem}`} title="取消收藏，保留作答记录"
                        disabled={saving} onClick={() => void change(item, { saved: false })}>
                        <StarFilled />
                      </button>
                      <div>
                        <div className="rf-meta">
                          <span className={`rf-type ${item.type}`}>{item.type === "single" ? "单选题" : "判断题"}</span>
                          {item.mastered && <span className="rf-correct"><CheckCircleOutlined /> 已掌握</span>}
                        </div>
                        <button type="button" className="rf-stem" id={"rf-stem-" + item.id} lang="en" disabled={saving} onClick={() => open([item])}>
                          {item.stem}
                        </button>
                        <div className="rf-meta">
                          <time dateTime={item.savedAt}>{savedDate.format(new Date(item.savedAt))} 收藏</time>
                          <span>已作答 {item.attemptCount} 次</span>
                          <SourceLink url={item.url} />
                        </div>
                      </div>
                      <div className="rf-actions">
                        <button type="button" className="rf-button" disabled={saving} onClick={() => open([item])}>重做原题</button>
                        <button type="button" className="rf-button plain" disabled={saving} onClick={() => open([item], true)}>看解析</button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rf-empty">
                  <StarFilled aria-hidden="true" />
                  {all.length ? (
                    <>
                      <h2>{term ? "没有匹配的收藏题" : filter === "待复习" ? "待复习的题都已掌握" : "还没有标记掌握的题"}</h2>
                      <button type="button" className="rf-button" onClick={() => { setFilter("全部"); setQuery(""); }}>查看全部</button>
                    </>
                  ) : (
                    <>
                      <h2>还没有收藏的题目</h2>
                      <p>在电脑上收藏段落题，回到这里就能用电脑或 iPad 复习。</p>
                      <details className="rf-howto">
                        <summary>查看电脑 Chrome 插件用法</summary>
                        <ol>
                          <li>在电脑 Chrome 打开英文文章，使用网页端同一账号连接「English World 阅读查词」。</li>
                          <li>开启「本站段落练习」，把鼠标移到英文段落末尾，点击「练这段」。</li>
                          <li>答完后，点题目旁的星标。回到本页刷新，即可重做或查看原文。</li>
                        </ol>
                      </details>
                      <Link to={personalPath}><ArrowLeftOutlined /> 返回阅读出题与练习</Link>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          {visible.length > 0 && <p className="rf-tip">「阅读原文」会在新标签页打开文章，原题与作答留在当前页。</p>}
        </>
      )}
    </section>
  );
}
