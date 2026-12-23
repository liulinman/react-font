import { brand } from "@/brand";
import {
  BarChartOutlined, BookOutlined, CalendarOutlined, ClockCircleOutlined,
  CloudUploadOutlined, CustomerServiceOutlined, FileTextOutlined,
  LineChartOutlined, MenuFoldOutlined, MenuOutlined, MenuUnfoldOutlined,
  QuestionCircleOutlined, ReadOutlined, SoundOutlined, StarOutlined,
} from "@ant-design/icons";
import { Drawer, Tooltip } from "antd";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { getPathForNav, getReadingNavKey, normalizeActiveKey, READING_NAV } from "../navigation";

type Destination = { key: string; label: string; icon: ReactNode };
const groups: { title: string; items: Destination[] }[] = [
  { title: "", items: [
    { key: "cockpit", label: "今天", icon: <CalendarOutlined /> },
  ] },
  { title: "词库", items: [
    { key: "words", label: "词库列表", icon: <BookOutlined /> },
    { key: "bulkImport", label: "批量导入", icon: <CloudUploadOutlined /> },
    { key: "overwriteStats", label: "覆盖统计", icon: <LineChartOutlined /> },
  ] },
  { title: "阅读练习", items: [
    { key: "readingPersonal", label: READING_NAV.readingPersonal.label, icon: <ReadOutlined /> },
    { key: "readingExam", label: READING_NAV.readingExam.label, icon: <ClockCircleOutlined /> },
    { key: "readingFavorites", label: READING_NAV.readingFavorites.label, icon: <StarOutlined /> },
  ] },
  { title: "听力练习", items: [
    { key: "ieltsListening", label: "雅思听力", icon: <CustomerServiceOutlined /> },
    { key: "aiListening", label: "场景听力", icon: <SoundOutlined /> },
  ] },
  { title: "学习记录", items: [
    { key: "knowledgeNotes", label: "知识笔记", icon: <FileTextOutlined /> },
    { key: "stats", label: "数据统计", icon: <BarChartOutlined /> },
  ] },
];

function getSelectedNavKey(activeKey: string, search: string) {
  const key = normalizeActiveKey(activeKey);
  if (key === "contextLab") return "readingPersonal";
  if (key === "readingPractices") return getReadingNavKey(new URLSearchParams(search));
  return key === "aiWord" || key === "memoryMap" ? "words" : key;
}

type EnglishHeaderProps = {
  activeKey?: string;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  onNavClick?: (key: string) => void;
};

export const EnglishHeader = ({
  activeKey = "cockpit",
  collapsed = false,
  onCollapsedChange,
  onNavClick,
}: EnglishHeaderProps) => {
  const location = useLocation();
  const selected = getSelectedNavKey(activeKey, location.search);
  const [drawerLocation, setDrawerLocation] = useState<string>();
  const open = drawerLocation === location.key;
  const close = () => setDrawerLocation(undefined);

  useEffect(() => {
    const narrow = window.matchMedia?.("(max-width: 900px)");
    const handleResize = (event: MediaQueryListEvent) => {
      if (!event.matches) setDrawerLocation(undefined);
    };
    narrow?.addEventListener("change", handleResize);
    return () => narrow?.removeEventListener("change", handleResize);
  }, []);

  const navigation = (compact: boolean) => (
    <nav className="english-world-nav english-world-nav-menu" aria-label="学习导航">
      {groups.map(({ title, items }) => (
        <div key={title} className="ew-nav-group" role="group" aria-label={title || "首页"}>
          {title && <div className="ew-nav-label" aria-hidden="true">{title}</div>}
          {items.map(({ key, icon, label }) => {
            const link = (
              <Link key={key} to={getPathForNav(key)} className="ew-nav-link"
                aria-current={selected === key ? "page" : undefined} aria-label={label}
                onClick={event => {
                  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button !== 0) return;
                  close();
                  onNavClick?.(key);
                }}>
                {icon}<span className="ew-nav-copy">{label}</span>
              </Link>
            );
            return compact ? <Tooltip placement="right" key={key} title={label}>{link}</Tooltip> : link;
          })}
        </div>
      ))}
      <div className="ew-nav-support">
        <a href="/docs/" className="ew-nav-link" aria-label="文档中心" title="文档中心">
          <QuestionCircleOutlined /><span className="ew-nav-copy">文档中心</span>
        </a>
      </div>
    </nav>
  );

  return (
    <aside className={`english-world-header${collapsed ? " english-world-header-collapsed" : ""}`}>
      <div className="english-world-header-inner">
        <button type="button" className="english-world-mobile-nav-toggle"
          aria-label="打开导航" aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setDrawerLocation(location.key)}>
          <MenuOutlined aria-hidden="true" />
        </button>
        <div className="english-world-brand">
          <span className="english-world-brand-mark" aria-hidden="true"><img src={brand.symbol} alt="" /></span>
          <span className="english-world-brand-copy">
            <span className="english-world-brand-title">{brand.name}</span>
          </span>
          <button type="button" className="english-world-sidebar-toggle"
            aria-label={collapsed ? "展开侧栏" : "收起侧栏"} aria-expanded={!collapsed}
            title={collapsed ? "展开侧栏" : "收起侧栏"}
            onClick={() => onCollapsedChange?.(!collapsed)}>
            {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          </button>
        </div>
        {navigation(collapsed)}
      </div>
      <Drawer title="导航" aria-label="导航" placement="left" width="min(320px, 90vw)"
        open={open} onClose={close} rootClassName="english-world-mobile-nav-drawer">
        {navigation(false)}
      </Drawer>
    </aside>
  );
};
