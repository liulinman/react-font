import request from "@font/api";
import {
  notificationList,
  notificationMarkAllRead,
  notificationMarkRead,
  notificationUnreadCount,
} from "@/server/notification/notification";
import type { NotificationItem } from "@/server/notification/notification.type";

export type InboxSnapshot = {
  items: NotificationItem[];
  unreadCount: number;
  countKnown: boolean;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  loadError: "initial" | "more" | null;
  centerOpen: boolean;
};

export const emptyInbox: InboxSnapshot = {
  items: [],
  unreadCount: 0,
  countKnown: false,
  loading: false,
  loadingMore: false,
  hasMore: false,
  loadError: null,
  centerOpen: false,
};

// Only changes concurrent with this page can invalidate its snapshot.
type InFlightPage = {
  incoming: Set<number>;
  withdrawn: Set<number>;
  readAllAt?: string;
  read: Map<number, string>;
};

// One instance per signed-in account. SSE, HTTP and read receipts all merge
// against the latest snapshot, even before React has rendered the next frame.
export function createNotificationInbox() {
  let state = emptyInbox;
  let cursor: string | null = null;
  let inFlight: InFlightPage | null = null;
  let countVersion = 0;
  let generation = 0;
  let writes = Promise.resolve();
  let arrivalsDuringReadAll: Set<number> | null = null;
  const listeners = new Set<() => void>();

  function update(change: Partial<InboxSnapshot>) {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  }

  function setCount(unreadCount: number) {
    countVersion++;
    update({ unreadCount, countKnown: true });
  }

  async function refreshCount() {
    const version = ++countVersion;
    try {
      const result = await request({
        ...notificationUnreadCount(),
        config: { suppressErrorMessage: true },
      });
      if (version === countVersion) setCount(result.count);
    } catch (error) {
      if (version === countVersion) update({ countKnown: false });
      throw error;
    }
  }

  async function load(more: boolean) {
    if (inFlight || (more && !cursor)) return;
    const page: InFlightPage = {
      incoming: new Set(),
      withdrawn: new Set(),
      read: new Map(),
    };
    inFlight = page;
    update({ loading: !more, loadingMore: more, loadError: null });
    const seen = new Set(more ? state.items.map((item) => item.id) : []);
    const visited = new Set<string | null>();
    let next = more ? cursor : null;
    try {
      // The server pages through inbox rows, then filters withdrawn notices.
      // A short or even empty page can still have a valid, independent cursor.
      while (true) {
        visited.add(next);
        const result = await request({
          ...notificationList({ limit: 20, ...(next ? { cursor: next } : {}) }),
          config: { suppressErrorMessage: true },
        });
        if (inFlight !== page) return;

        const additions: NotificationItem[] = [];
        for (const item of result.list) {
          if (
            seen.has(item.id) ||
            page.incoming.has(item.id) ||
            page.withdrawn.has(item.id)
          )
            continue;
          seen.add(item.id);
          const receipt = page.read.get(item.id) ?? page.readAllAt;
          additions.push(
            receipt && !item.readAt ? { ...item, readAt: receipt } : item,
          );
        }
        next = result.nextCursor ?? null;
        if (visited.has(next)) next = null;
        if (!additions.length && next && visited.size < 5) continue;

        // Keep SSE deliveries received during a first-page request. A failed
        // request never commits a cursor, so retry cannot skip older messages.
        const retained = more
          ? state.items
          : state.items.filter((item) => page.incoming.has(item.id));
        cursor = next;
        const items = [...retained, ...additions];
        update({
          items,
          hasMore: !!cursor,
          unreadCount: Math.max(
            state.unreadCount,
            items.filter((item) => !item.readAt).length,
          ),
        });
        break;
      }
    } catch (error) {
      if (inFlight === page) update({ loadError: more ? "more" : "initial" });
      throw error;
    } finally {
      if (inFlight === page) {
        inFlight = null;
        update({ loading: false, loadingMore: false });
      }
    }
  }

  async function refresh() {
    if (inFlight) return;
    await Promise.all([load(false), refreshCount()]);
  }

  function receive(item: NotificationItem) {
    if (state.items.some((entry) => entry.id === item.id)) return false;
    inFlight?.incoming.add(item.id);
    arrivalsDuringReadAll?.add(item.id);
    countVersion++;
    update({
      items: [item, ...state.items],
      unreadCount: state.unreadCount + (item.readAt ? 0 : 1),
    });
    return true;
  }

  function withdraw(id: number) {
    inFlight?.withdrawn.add(id);
    const withdrawn = state.items.find((item) => item.id === id);
    update({
      items: state.items.filter((item) => item.id !== id),
      unreadCount:
        withdrawn && !withdrawn.readAt
          ? Math.max(0, state.unreadCount - 1)
          : state.unreadCount,
    });
    // Withdrawals may concern a page we haven't fetched yet.
    void refreshCount().catch(() => undefined);
  }

  // A late response to one read must not replace the count from a later read.
  // Detaching the account invalidates writes that have not left this queue.
  function enqueue(write: () => Promise<void>) {
    const session = generation;
    const pending = writes.then(() => {
      if (session === generation) return write();
    });
    writes = pending.catch(() => undefined);
    return pending;
  }

  function applyReceipt(items: NotificationItem[], count: number) {
    countVersion++;
    update({
      items,
      unreadCount: Math.max(count, items.filter((item) => !item.readAt).length),
      countKnown: true,
    });
  }

  function markRead(id: number) {
    return enqueue(async () => {
      const result = await request(notificationMarkRead({ id }));
      const readAt = new Date().toISOString();
      inFlight?.read.set(id, readAt);
      const items = state.items.map((item) =>
        item.id === id && !item.readAt ? { ...item, readAt } : item,
      );
      applyReceipt(items, result.unreadCount);
    });
  }

  async function markAllRead() {
    if (arrivalsDuringReadAll) return;
    const incoming = new Set<number>();
    arrivalsDuringReadAll = incoming;
    try {
      await enqueue(async () => {
        const result = await request(notificationMarkAllRead());
        const readAt = new Date().toISOString();
        if (inFlight) inFlight.readAllAt = readAt;
        // Don't silently consume announcements that arrived after the click.
        const items = state.items.map((item) =>
          item.readAt || incoming.has(item.id) ? item : { ...item, readAt },
        );
        applyReceipt(items, result.unreadCount);
      });
    } finally {
      arrivalsDuringReadAll = null;
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    cancel() {
      generation++;
      inFlight = null;
      countVersion++;
    },
    openCenter: () => update({ centerOpen: true }),
    closeCenter: () => update({ centerOpen: false }),
    poll: refresh,
    refresh: () => refresh().catch(() => undefined),
    loadMore: () => load(true).catch(() => undefined),
    receive,
    withdraw,
    setCount,
    markRead,
    markAllRead,
  };
}
