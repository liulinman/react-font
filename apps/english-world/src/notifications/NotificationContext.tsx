import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { getApiBaseUrl } from "@font/api";
import { Button, notification } from "antd";
import { useAuth } from "@/contexts/AuthContext";
import { isNativeApp } from "@/native/runtime";
import {
  createNotificationInbox,
  emptyInbox,
  type InboxSnapshot,
} from "./notificationInbox";
import type { NotificationItem } from "@/server/notification/notification.type";

type SseEvent =
  | { type: "notification"; data: NotificationItem }
  | { type: "notification-withdrawn"; data: { id: number } }
  | { type: "unread-count"; data: { count: number } }
  | { type: "account-banned"; data: { reason?: string } }
  | { type: "account-deleted"; data: { username: string } }
  | { type: "connected"; data: { userId: number } }
  | { type: "heartbeat"; data: { time: number } };

type FocusSource = "layout" | "exam";

type NotificationContextValue = InboxSnapshot & {
  loadMore: () => Promise<void>;
  setFocused: (focused: boolean, source?: FocusSource) => void;
  openCenter: () => void;
  closeCenter: () => void;
  refresh: () => Promise<void>;
  markRead: (id: number) => Promise<void>;
  markAllRead: () => Promise<void>;
};

const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined,
);

const fallbackNotificationContext: NotificationContextValue = {
  ...emptyInbox,
  loadMore: async () => undefined,
  setFocused: () => undefined,
  openCenter: () => undefined,
  closeCenter: () => undefined,
  refresh: async () => undefined,
  markRead: async () => undefined,
  markAllRead: async () => undefined,
};

export function useNotifications() {
  const context = useContext(NotificationContext);
  return context ?? fallbackNotificationContext;
}

const liveKey = "english-world-live-notification";
const urgentKey = "english-world-live-urgent";
const signedOutInbox = createNotificationInbox();

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, logout, checkAuth } = useAuth();
  const accountId = isAuthenticated ? (user?.id ?? 0) : null;
  const inbox = useMemo(
    () => (accountId === null ? signedOutInbox : createNotificationInbox()),
    [accountId],
  );
  const snapshot = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot);
  const focusSources = useRef(new Set<FocusSource>());
  const logoutRef = useRef(logout);
  useEffect(() => {
    logoutRef.current = logout;
  }, [logout]);
  const retryTimerRef = useRef<number | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const retryCountRef = useRef(0);
  const accountRevocationHandledRef = useRef(false);
  const liveNotificationBurstRef = useRef({ count: 0, lastAt: 0 });

  const setFocused = useCallback(
    (focused: boolean, source: FocusSource = "layout") => {
      const sources = focusSources.current;
      if (!focused) {
        sources.delete(source);
        return;
      }
      sources.add(source);
      if (sources.size === 1) {
        liveNotificationBurstRef.current = { count: 0, lastAt: 0 };
        notification.destroy?.(liveKey);
      }
    },
    [],
  );

  const closeEventSource = useCallback(() => {
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
  }, []);

  const handleAccountRevocation = useCallback(
    async ({
      message,
      description,
    }: {
      message: string;
      description: string;
    }) => {
      if (accountRevocationHandledRef.current) return;
      accountRevocationHandledRef.current = true;
      closeEventSource();
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      notification.error({ message, description, placement: "topRight" });
      try {
        await logoutRef.current();
      } catch {
        // Redirect remains mandatory when logout cannot complete.
      } finally {
        window.location.assign("/login");
      }
    },
    [closeEventSource],
  );

  const handleEvent = useCallback(
    async (event: SseEvent) => {
      if (event.type === "notification") {
        if (!inbox.receive(event.data)) return;
        const urgent = event.data.priority === "urgent";
        const focused = focusSources.current.size > 0;
        if (focused && !urgent) return;
        const now = Date.now();
        const burst = liveNotificationBurstRef.current;
        if (!urgent) {
          burst.count = now - burst.lastAt <= 10000 ? burst.count + 1 : 1;
          burst.lastAt = now;
        }
        notification.open({
          key: urgent ? urgentKey : liveKey,
          message: event.data.title,
          description:
            !urgent && burst.count > 1 ? (
              <div className="english-world-live-notification-content">
                <span>{event.data.body}</span>
                <span className="english-world-live-notification-summary">
                  另有 {burst.count - 1} 条通知
                </span>
              </div>
            ) : (
              event.data.body
            ),
          placement: "topRight",
          className: `english-world-live-notification english-world-live-notification-${event.data.priority}`,
          duration:
            event.data.priority === "urgent"
              ? 0
              : event.data.priority === "important"
                ? 8
                : 4.5,
          role: event.data.priority === "urgent" ? "alert" : "status",
          actions: !focused && (
            <Button type="link" size="small" onClick={inbox.openCenter}>
              查看通知
            </Button>
          ),
        });
      } else if (event.type === "unread-count") {
        inbox.setCount(event.data.count);
      } else if (event.type === "notification-withdrawn") {
        inbox.withdraw(event.data.id);
      } else if (event.type === "account-banned") {
        await handleAccountRevocation({
          message: "账号已被封禁",
          description: event.data.reason || "请联系管理员",
        });
      } else if (event.type === "account-deleted") {
        await handleAccountRevocation({
          message: "账号已被删除",
          description: "账号永久删除后无法恢复",
        });
      }
    },
    [handleAccountRevocation, inbox],
  );

  const connect = useCallback(
    function reconnect() {
      if (!isAuthenticated || typeof EventSource === "undefined") return;
      closeEventSource();
      const source = new EventSource(
        `${getApiBaseUrl()}/notifications/events`,
        {
          withCredentials: true,
        },
      );
      eventSourceRef.current = source;
      source.onmessage = (messageEvent) => {
        if (eventSourceRef.current !== source) return;
        retryCountRef.current = 0;
        try {
          void handleEvent(JSON.parse(messageEvent.data) as SseEvent);
        } catch (error) {
          console.warn("Notification event parse failed", error);
        }
      };
      source.onerror = () => {
        if (eventSourceRef.current !== source) return;
        closeEventSource();
        retryCountRef.current += 1;
        const delay = Math.min(30000, 1000 * 2 ** retryCountRef.current);
        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(reconnect, delay);
      };
    },
    [closeEventSource, handleEvent, isAuthenticated],
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    accountRevocationHandledRef.current = false;
    retryCountRef.current = 0;
    liveNotificationBurstRef.current = { count: 0, lastAt: 0 };
    if (isNativeApp()) {
      // Browser EventSource cannot use URLSession's cookie jar. Native polling
      // uses the same authenticated HTTP transport as the rest of the app.
      let refreshing = false;
      const refreshNative = async () => {
        if (refreshing || document.visibilityState === "hidden") return;
        refreshing = true;
        try {
          await inbox.poll();
        } catch (error) {
          if ((error as { code?: number } | null)?.code === 4001) {
            await checkAuth();
          }
          // Transient network failures retry on the next tick.
        } finally {
          refreshing = false;
        }
      };
      void refreshNative();
      const timer = window.setInterval(() => void refreshNative(), 30000);
      document.addEventListener("visibilitychange", refreshNative);
      return () => {
        inbox.cancel();
        window.clearInterval(timer);
        document.removeEventListener("visibilitychange", refreshNative);
      };
    }
    void inbox.refresh();
    connect();
    return () => {
      inbox.cancel();
      notification.destroy?.(liveKey);
      notification.destroy?.(urgentKey);
      closeEventSource();
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    };
  }, [checkAuth, closeEventSource, connect, inbox, isAuthenticated]);

  const value = useMemo(
    () =>
      isAuthenticated
        ? {
            ...snapshot,
            openCenter: inbox.openCenter,
            closeCenter: inbox.closeCenter,
            refresh: inbox.refresh,
            loadMore: inbox.loadMore,
            markRead: inbox.markRead,
            markAllRead: inbox.markAllRead,
            setFocused,
          }
        : fallbackNotificationContext,
    [inbox, isAuthenticated, setFocused, snapshot],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
