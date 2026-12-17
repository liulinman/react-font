import { lazy, Suspense } from "react";
import { Navigate, useLocation, useParams } from "react-router-dom";
import { CLASSROOM_ENABLED } from "@font/ui/features";
import { useAuth } from "@/contexts/AuthContext";
import { ReadingWorkspace } from "./ReadingWorkspace";
import "./readingPractice.css";

const Reader = CLASSROOM_ENABLED
  ? lazy(() => import("./ReadingPracticeReader").then(({ ReadingPracticeReader }) => ({ default: ReadingPracticeReader })))
  : null;
const Result = CLASSROOM_ENABLED
  ? lazy(() => import("./ReadingPracticeResult").then(({ ReadingPracticeResult }) => ({ default: ReadingPracticeResult })))
  : null;

export default function ReadingPracticePage() {
  const { user } = useAuth();
  const { id } = useParams();
  const { pathname } = useLocation();
  const basePath = pathname.startsWith("/mobile/") ? "/mobile/reading-practices" : "/englishWorld/reading-practices";
  if (!user) return null;
  if (!id) return <ReadingWorkspace key={user.id} basePath={basePath} />;

  // Old assignment IDs are unrelated to personal task IDs. Never forward one as taskId.
  const Page = pathname.endsWith("/result") ? Result : Reader;
  if (!Page) return <Navigate replace to={basePath} />;
  if (!/^\d+$/.test(id) || Number(id) < 1) return <p role="alert">练习编号无效</p>;
  return (
    <Suspense fallback={<p role="status">正在加载阅读练习…</p>}>
      <Page key={`${user.id}:${id}`} practiceId={Number(id)} userId={user.id} basePath={basePath} />
    </Suspense>
  );
}
