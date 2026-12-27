import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { EnglishHeader } from "@/page/englishWorld/component/EnglishHeader";
import { practiceActionPath } from "./api";
import { ReadingWorkspace, LegacyReadingEntry } from "./ReadingWorkspace";
vi.mock("@/page/englishWorld/contextLab/ContextLabPage", () => ({
  ContextLabPage: ({ readingMode }: { readingMode: string }) => <p>工作区模式：{readingMode}</p>,
}));
afterEach(cleanup);
function Location() { const location = useLocation(); return <output>{location.search}</output>; }
function DesktopReading() {
  return <><EnglishHeader activeKey="readingPractices" /><ReadingWorkspace basePath="/englishWorld/reading-practices" /><Location /></>;
}
it("opens personal practice by default and switches to and from the IELTS exam", async () => {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={["/englishWorld/reading-practices"]}><DesktopReading /></MemoryRouter>);
  expect(screen.queryByRole("link", { name: "老师发的题" })).not.toBeInTheDocument();
  const personal = screen.getByRole("link", { name: "阅读出题与练习" });
  const exam = screen.getByRole("link", { name: "雅思单篇计时" });
  expect(exam.parentElement).toBe(personal.parentElement);
  expect(personal).toHaveAttribute("aria-current", "page");
  expect(await screen.findByText("工作区模式：practice")).toBeInTheDocument();
  await user.click(exam);
  expect(await screen.findByText("工作区模式：exam")).toBeInTheDocument();
  expect(exam).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("status")).toHaveTextContent("mode=exam");
  await user.click(personal);
  expect(await screen.findByText("工作区模式：practice")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("source=personal");
});

it("opens personal practice even when a bookmark specifies the retired source", async () => {
  render(<MemoryRouter initialEntries={["/englishWorld/reading-practices?source=assigned"]}><DesktopReading /></MemoryRouter>);
  expect(await screen.findByText("工作区模式：practice")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "阅读出题与练习" })).toBeInTheDocument();
  expect(screen.queryByText("收到的练习")).not.toBeInTheDocument();
});

it("restores personal practice and its selected sidebar item from an existing source link", async () => {
  render(<MemoryRouter initialEntries={["/englishWorld/reading-practices?mode=practice&source=word-library&taskId=12"]}><DesktopReading /></MemoryRouter>);
  expect(screen.getByRole("link", { name: "阅读出题与练习" })).toHaveAttribute("aria-current", "page");
  expect(await screen.findByText("工作区模式：practice")).toBeInTheDocument();
});

it("moves ordinary legacy entries into the shared workspace without losing source links", async () => {
  render(<MemoryRouter initialEntries={["/englishWorld/context-lab?source=word-library&taskId=12&word=apple"]}><LegacyReadingEntry /><Location /></MemoryRouter>);
  expect(await screen.findByRole("status")).toHaveTextContent("mode=practice");
  expect(screen.getByRole("status")).toHaveTextContent("source=word-library");
  expect(screen.getByRole("status")).toHaveTextContent("taskId=12");
});
it("does not link to retired assignments from historical notifications", () => {
  const action = { type: "reading_practice", practiceId: 7 };
  expect(practiceActionPath(action, false)).toBeNull();
  expect(practiceActionPath(action, true)).toBeNull();
});

it("keeps micro recovery entries in their existing flow", async () => {
  render(<MemoryRouter initialEntries={["/englishWorld/context-lab?mode=micro&source=recite-result"]}><LegacyReadingEntry /><Location /></MemoryRouter>);
  expect(await screen.findByText("工作区模式：")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("mode=micro");
});
