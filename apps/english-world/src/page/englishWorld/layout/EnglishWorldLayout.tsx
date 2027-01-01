import { WritingFocusContext } from "@/writing/WritingFocus";
import "../EnglishWorld.css";
import "@/theme/desktopStudy.css";
import { LeftOutlined } from "@ant-design/icons";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useNotifications } from "@/notifications/NotificationContext";
import { useLocation, useNavigate } from "react-router-dom";
import { getReadingNavKey } from "../navigation";
import { EnglishHeader } from "../component/EnglishHeader";
import { EnglishWorldContextBar } from "./EnglishWorldContextBar";

import { PwaUpdatePrompt } from "../../englishWorldMobile/pwa/PwaUpdateContext";

export const SIDEBAR_COLLAPSED_STORAGE_KEY = "english-world-sidebar-collapsed";

const railQuery = "(min-width: 901px) and (max-width: 1180px)";

function listenToRailChange(onChange: () => void) {
  const media = window.matchMedia?.(railQuery);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}

function getInitialSidebarCollapsed(): boolean | undefined {
  try {
    const value = window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
    if (value === "true" || value === "false") return value === "true";
  } catch {
    // A private browser may block preference storage.
  }
}

type EnglishWorldLayoutProps = {
  activeKey: string;
  children: ReactNode;
  suspended?: boolean;
  onNavClick?: (key: string) => void;
};

export function EnglishWorldLayout({
  activeKey,
  children,
  onNavClick,
  suspended = false,
}: EnglishWorldLayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarPreference, setSidebarPreference] = useState(getInitialSidebarCollapsed);
  const compactScreen = useSyncExternalStore(
    listenToRailChange,
    () => window.matchMedia?.(railQuery).matches ?? false,
  );
  const sidebarCollapsed = sidebarPreference ?? compactScreen;
  const [navigationPath, setNavigationPath] = useState<string>();
  const readingDetail =
    /^\/englishWorld\/reading-practices\/\d+(?:\/result)?\/?$/.test(
      location.pathname,
    );
  const section = activeKey === "readingPractices"
    ? getReadingNavKey(new URLSearchParams(location.search))
    : activeKey;
  const readingFocus = readingDetail && navigationPath !== location.pathname;
  const listeningFocus =
    activeKey === "ieltsListening" && !!new URLSearchParams(location.search).get("attempt");
  const { setFocused } = useNotifications();
  const [writingFocus, setWritingFocus] = useState(false);
  const writingExam = (activeKey === "ieltsWriting" || activeKey === "journal") && writingFocus;
  const focused = suspended || readingFocus || listeningFocus || writingExam;
  const workspace = writingExam ? "english-world-writing" : listeningFocus ? "english-world-listening" : "english-world";
  useEffect(() => {
    setFocused(focused);
    return () => setFocused(false);
  }, [focused, setFocused]);

  const openedFromMobile =
    new URLSearchParams(location.search).get("source") === "mobile";

  const handleCollapsedChange = (collapsed: boolean) => {
    setSidebarPreference(collapsed);
    try {
      window.localStorage.setItem(
        SIDEBAR_COLLAPSED_STORAGE_KEY,
        String(collapsed),
      );
    } catch {
      // Keep the in-memory preference when local storage is unavailable.
    }
  };

  return (
    <div
      style={suspended ? { display: "none" } : undefined}
      className={`english-world-shell${
        sidebarCollapsed ? " english-world-shell-collapsed" : ""
      }${readingFocus ? " english-world-reading-focus" : ""}`}
    >
      {!focused && (
        <EnglishHeader
          activeKey={activeKey}
          collapsed={sidebarCollapsed}
          onCollapsedChange={handleCollapsedChange}
          onNavClick={onNavClick}
        />
      )}
      <div className={workspace + "-workspace"}>
        {!focused && <EnglishWorldContextBar activeKey={section} />}
        {readingDetail && (
          <button
            className="reading-navigation-toggle"
            onClick={() =>
              setNavigationPath(readingFocus ? location.pathname : undefined)
            }
          >
            {readingFocus ? "显示导航" : "专注阅读"}
          </button>
        )}
        <main data-section={section} className={workspace + "-main"}>
          <WritingFocusContext.Provider value={setWritingFocus}>{children}</WritingFocusContext.Provider>
        </main>
      </div>
      {!suspended && !writingExam && <PwaUpdatePrompt optionalProvider />}
      {openedFromMobile && !listeningFocus && !writingExam ? (
        <button
          type="button"
          className="english-world-mobile-return"
          onClick={() => navigate("/englishWorldMobile?view=more")}
        >
          <LeftOutlined aria-hidden="true" />
          返回移动版
        </button>
      ) : null}
    </div>
  );
}
