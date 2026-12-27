import {
  ArrowLeftOutlined, BellOutlined, BookOutlined, CheckCircleOutlined,
  CheckOutlined, CloseOutlined, GlobalOutlined, NotificationOutlined,
  ReadOutlined, ReloadOutlined, SettingOutlined, TranslationOutlined,
} from "@ant-design/icons";
import { Badge, Button, Drawer, Spin } from "antd";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { practiceActionPath } from "@/readingPractice/api";
import type { NotificationCategory, NotificationItem } from "@/server/notification/notification.type";
import { useNotifications } from "./NotificationContext";
import "./NotificationBell.css";

const categories = {
  ielts_daily: [ReadOutlined, "雅思"],
  exam_vocabulary: [TranslationOutlined, "高频词"],
  recent_event: [GlobalOutlined, "事件表达"],
  announcement: [NotificationOutlined, "公告"],
  system: [SettingOutlined, "系统"],
  reading_practice: [BookOutlined, "阅读练习"],
  custom: [BellOutlined, "消息"],
} as const satisfies Record<NotificationCategory, readonly [typeof BellOutlined, string]>;

const periods = ["今天", "昨天", "更早"] as const;
const localDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function messageDate(item: NotificationItem) {
  const value = item.publishedAt || item.createTime;
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

function groupMessages(items: NotificationItem[], unreadOnly: boolean, day: number) {
  const today = new Date(day);
  const yesterday = new Date(day);
  yesterday.setDate(today.getDate() - 1);
  const groups = periods.map(label => ({ label, rows: [] as { item: NotificationItem; time: string }[] }));
  for (const item of items) {
    if (unreadOnly && item.readAt) continue;
    const date = messageDate(item);
    const published = date && localDay(date).getTime();
    const index = published === day ? 0 : published === yesterday.getTime() ? 1 : 2;
    const year = date && date.getFullYear() !== today.getFullYear() ? date.getFullYear() + "年" : "";
    const time = !date ? "" : index < 2 ? clock.format(date) : year + (date.getMonth() + 1) + "月" + date.getDate() + "日";
    groups[index].rows.push({ item, time });
  }
  return groups.filter(group => group.rows.length);
}

function CategoryIcon({ item }: { item: NotificationItem }) {
  const [Icon, label] = categories[item.category] ?? categories.custom;
  return (
    <span className="inbox-symbol" data-category={item.category} role="img" aria-label={label}>
      <Icon aria-hidden />
      {!item.readAt && <span className="inbox-dot" aria-hidden />}
    </span>
  );
}

function MessageDetail({ item, close }: { item: NotificationItem; close: () => void }) {
  const date = messageDate(item);
  const path = practiceActionPath(item.action, window.location.pathname.startsWith("/mobile"));
  return (
    <article className="inbox-detail">
      <div className="inbox-byline">
        <CategoryIcon item={item} />
        <span>{categories[item.category]?.[1] ?? "消息"}</span>
        {date && <time dateTime={date.toISOString()}>{date.toLocaleDateString("zh-CN", { dateStyle: "long" })} {clock.format(date)}</time>}
      </div>
      <h2>{item.title}</h2>
      <div className="inbox-detail-body">{item.body}</div>
      {path && <a className="english-world-practice-link" href={path} onClick={close}>开始练习 →</a>}
    </article>
  );
}

type Receipt = number | "all";

function InboxPanel() {
  const { items, unreadCount, countKnown, loading, loadingMore, loadError, hasMore, refresh, loadMore, markRead, markAllRead, closeCenter } = useNotifications();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [saving, setSaving] = useState<Receipt[]>([]);
  const [failedReads, setFailedReads] = useState<Receipt[]>([]);
  const scroll = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const unreadFilter = useRef<HTMLButtonElement>(null);
  const position = useRef<{ id: number; top: number; index: number } | null>(null);
  const autoPages = useRef(0);
  const item = items.find(entry => entry.id === selected);
  const today = localDay(new Date()).getTime();
  const groups = useMemo(() => groupMessages(items, unreadOnly, today), [items, unreadOnly, today]);
  const visible = groups.reduce((total, group) => total + group.rows.length, 0);
  const more = hasMore && (!unreadOnly || !countKnown || visible < unreadCount);
  const pending = loading || loadingMore;
  const inDetail = selected !== null;

  // The unread badge covers all pages. Search ahead, but keep manual paging for a sparse mailbox.
  useEffect(() => {
    if (!unreadOnly || inDetail || !more || pending || loadError || visible >= 20 || autoPages.current >= 4) return;
    autoPages.current++;
    void loadMore();
  }, [inDetail, unreadOnly, more, pending, loadError, loadMore, visible, items]);

  useLayoutEffect(() => {
    const pane = scroll.current;
    if (!pane) return;
    if (inDetail) {
      pane.scrollTop = 0;
      back.current?.focus({ preventScroll: true });
      return;
    }
    const saved = position.current;
    if (!saved) return;
    position.current = null;
    pane.scrollTop = saved.top;
    const rows = Array.from(pane.querySelectorAll<HTMLButtonElement>("[data-message-id]"));
    const target = rows.find(row => row.dataset.messageId === String(saved.id))
      ?? rows[Math.min(saved.index, rows.length - 1)] ?? unreadFilter.current;
    target?.focus({ preventScroll: true });
  }, [inDetail]);

  function changeScope(value: boolean) {
    if (value === unreadOnly) return;
    autoPages.current = 0;
    if (scroll.current) scroll.current.scrollTop = 0;
    setUnreadOnly(value);
  }

  async function saveRead(id: Receipt) {
    if (saving.includes(id)) return;
    setFailedReads(current => current.filter(key => key !== id));
    setSaving(current => [...current, id]);
    try {
      if (id === "all") {
        await markAllRead();
        setFailedReads([]);
      } else await markRead(id);
    } catch {
      setFailedReads(current => [...current, id]);
    } finally {
      setSaving(current => current.filter(key => key !== id));
    }
  }

  function open(entry: NotificationItem, row: HTMLButtonElement) {
    const pane = scroll.current;
    if (pane) {
      const rows = Array.from(pane.querySelectorAll("[data-message-id]"));
      position.current = { id: entry.id, top: pane.scrollTop, index: rows.indexOf(row) };
    }
    setSelected(entry.id);
    if (!entry.readAt) void saveRead(entry.id);
  }

  const failedRead = failedReads.find(key => {
    if (inDetail && selected !== key) return false;
    return key === "all" ? unreadCount > 0 : items.some(entry => entry.id === key && !entry.readAt);
  });
  return (
    <div className="inbox">
      <div className="inbox-head">
        {inDetail ? (
          <button type="button" className="inbox-action" ref={back} onClick={() => setSelected(null)}>
            <ArrowLeftOutlined aria-hidden />返回列表
          </button>
        ) : (
          <>
            <h2>消息通知</h2>
            {unreadCount > 0 && (
              <button type="button" className="inbox-action" disabled={saving.length > 0} onClick={() => void saveRead("all")}>
                <CheckOutlined aria-hidden />{saving.includes("all") ? "正在标记…" : "全部已读"}
              </button>
            )}
          </>
        )}
        <button type="button" className="inbox-close" aria-label="关闭消息通知" onClick={closeCenter}><CloseOutlined /></button>
      </div>
      {!inDetail && (items.length > 0 || hasMore || unreadOnly) && (
        <div className="inbox-scopes" role="group" aria-label="消息范围">
          <button type="button" aria-pressed={!unreadOnly} onClick={() => changeScope(false)}>全部消息</button>
          <button type="button" aria-pressed={unreadOnly} ref={unreadFilter} onClick={() => changeScope(true)}>
            未读{unreadCount > 0 && <span>{unreadCount}</span>}
          </button>
        </div>
      )}
      {failedRead !== undefined && (
        <div className="inbox-error" role="alert">
          {failedRead === "all" ? "未能全部标为已读" : "未能标为已读"}
          <button type="button" disabled={saving.length > 0} onClick={() => void saveRead(failedRead)}>{failedRead === "all" ? "重试全部已读" : "重试标为已读"}</button>
        </div>
      )}
      <div ref={scroll} className="inbox-scroll" tabIndex={inDetail ? 0 : -1}>
        {inDetail ? (
          item ? <MessageDetail item={item} close={closeCenter} /> : <p role="status">这条消息已撤回。</p>
        ) : (
          <>
            {groups.map(group => (
              <section key={group.label}>
                <h3>{group.label}</h3>
                {group.rows.map(({ item: entry, time }) => (
                  <button type="button" key={entry.id} data-message-id={entry.id}
                    className="english-world-notification-item-button"
                    onClick={event => open(entry, event.currentTarget)}>
                    <CategoryIcon item={entry} />
                    <span className="inbox-text">
                      <span className="inbox-row-head">
                        <span className="inbox-subject">
                          {!entry.readAt && <span className="inbox-sr">未读，</span>}
                          {entry.priority === "urgent" && <strong>紧急</strong>}
                          {entry.title}
                        </span>
                        {time && <time>{time}</time>}
                      </span>
                      <span className="english-world-notification-item-body">{entry.body.trim().replace(/\s+/g, " ")}</span>
                    </span>
                  </button>
                ))}
              </section>
            ))}
            {pending ? (
              <div className="inbox-bottom" role="status"><Spin size="small" /> 正在加载消息…</div>
            ) : loadError ? (
              <div className="inbox-bottom" role="alert">消息加载失败
                <button type="button" onClick={() => void (loadError === "more" ? loadMore() : refresh())}><ReloadOutlined />重新加载</button>
              </div>
            ) : more ? (
              <div className="inbox-bottom"><button type="button" onClick={() => void loadMore()}>加载更多{unreadOnly ? "未读消息" : ""}</button></div>
            ) : !visible && (
              <div className="inbox-empty" role="status">
                {unreadOnly ? <CheckCircleOutlined /> : <BellOutlined />}
                <h3>{unreadOnly ? "没有未读消息" : "暂无消息"}</h3>
                <p>{unreadOnly ? "所有消息都已读完。" : "收到新通知后会显示在这里。"}</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function NotificationBell() {
  const { unreadCount, centerOpen, openCenter, closeCenter } = useNotifications();
  return (
    <>
      <Badge count={unreadCount} size="small" overflowCount={99}>
        <Button type="text" aria-label={unreadCount > 0 ? "通知，" + unreadCount + " 条未读" : "通知"}
          className="english-world-notification-button" icon={<BellOutlined />}
          aria-haspopup="dialog" aria-expanded={centerOpen} onClick={openCenter} />
      </Badge>
      <Drawer aria-label="通知中心" className="english-world-notification-drawer"
        closable={false} width="min(456px, 100vw)" open={centerOpen} onClose={closeCenter} destroyOnHidden>
        <InboxPanel />
      </Drawer>
    </>
  );
}
