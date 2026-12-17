import { CLASSROOM_ENABLED } from "@font/ui/features";
import { lazy, Suspense } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { StarFilled } from "@ant-design/icons";
import { getReadingNavKey, READING_NAV } from "@/page/englishWorld/navigation";

const ReadingPracticeList = CLASSROOM_ENABLED
  ? lazy(() => import("./ReadingPracticeList").then(({ ReadingPracticeList }) => ({ default: ReadingPracticeList })))
  : null;
const PersonalReading = lazy(() => import("@/page/englishWorld/contextLab/ContextLabPage").then(({ ContextLabPage }) => ({ default: ContextLabPage })));
const Favorites = lazy(() => import("./favorites/ReadingFavorites"));

export function ReadingWorkspace({ basePath }: { basePath: string }) {
  const [params, setParams] = useSearchParams();
  const mode = params.get("mode") === "exam" ? "exam" : "practice";
  const desktop = !basePath.startsWith("/mobile/");
  const section = getReadingNavKey(params);
  const personal = section !== "readingAssigned";
  const canReview = desktop && personal && mode === "practice";
  const personalPath = basePath + READING_NAV.readingPersonal.search;
  if (canReview && params.get("view") === "favorites") {
    return (
      <Suspense fallback={<p role="status">正在加载好题收藏…</p>}>
        <Favorites personalPath={personalPath} />
      </Suspense>
    );
  }
  const showSources = CLASSROOM_ENABLED && mode === "practice";
  const description = mode === "exam"
    ? "单篇限时模拟：左右分栏阅读与答题、倒计时、标记与交卷。当前材料为单篇训练，不是完整雅思套卷。"
    : personal
      ? "选词或粘贴文章出题，也可以从下方的历史记录继续练习。"
      : "完成收到的文章练习，在学习记录中回顾成绩与错题。";
  const content = (
    <Suspense fallback={<p role="status">正在加载阅读工作区…</p>}>
      {!personal && ReadingPracticeList
        ? <ReadingPracticeList basePath={basePath} embedded />
        : <PersonalReading key={mode} readingMode={mode} />}
    </Suspense>
  );

  const select = (nextMode: "exam" | "practice", source = CLASSROOM_ENABLED ? "assigned" : "personal") => {
    const next = new URLSearchParams(params);
    next.set("mode", nextMode);
    next.set("source", source);
    next.delete("taskId");
    setParams(next);
  };
  if (desktop) return <section className="reading-workspace" aria-labelledby="reading-section-title">
    <header className="reading-workspace-heading">
      <div className="reading-workspace-title">
        <h1 id="reading-section-title">{READING_NAV[section]?.label}</h1>
        {canReview && <Link to={personalPath + "&view=favorites"}>
          <StarFilled aria-hidden="true" /> 好题收藏
        </Link>}
      </div>
      <p>{description}</p>
    </header>
    {content}
  </section>;

  return <section className="reading-workspace" aria-label="阅读练习工作区">
    <header className="reading-workspace-heading">
      <h1>阅读练习</h1>
      <p>考试时专注作答，练习时按自己的节奏学习。</p>
    </header>
    <div className="reading-mode-tabs" role="tablist" aria-label="阅读模式">
      <button id="reading-exam-tab" role="tab" aria-selected={mode === "exam"} aria-controls="reading-workspace-panel" onClick={() => select("exam", "personal")}>雅思考试</button>
      <button id="reading-practice-tab" role="tab" aria-selected={mode === "practice"} aria-controls="reading-workspace-panel" onClick={() => select("practice")}>自主练习</button>
    </div>
    <div id="reading-workspace-panel" role="tabpanel" aria-labelledby={mode === "exam" ? "reading-exam-tab" : "reading-practice-tab"}>
      {showSources && <div className="reading-source-tabs" role="tablist" aria-label="练习来源">
        <button id="reading-assigned-tab" role="tab" aria-selected={!personal} aria-controls="reading-source-panel" onClick={() => select("practice")}>收到的练习</button>
        <button id="reading-personal-tab" role="tab" aria-selected={personal} aria-controls="reading-source-panel" onClick={() => select("practice", "personal")}>自己出题</button>
      </div>}
      <p className="reading-mode-description">{description}</p>
      <div id="reading-source-panel" role={showSources ? "tabpanel" : undefined} aria-labelledby={showSources ? personal ? "reading-personal-tab" : "reading-assigned-tab" : undefined}>
        {content}
      </div>
    </div>
  </section>;
}

// Preserve focused recovery/source links; ordinary legacy entries join the workspace.
export function LegacyReadingEntry() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  if (params.get("mode") === "micro") return <Suspense fallback={<p role="status">正在加载…</p>}><PersonalReading /></Suspense>;
  params.set("mode", "practice");
  if (!params.has("source")) params.set("source", "personal");
  return <Navigate replace to={`/englishWorld/reading-practices?${params.toString()}`} />;
}
