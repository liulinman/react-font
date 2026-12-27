import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";
import { EnglishHeader } from "./EnglishHeader";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { username: "tester" },
    logout: vi.fn(),
  }),
}));

function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="location">
      {location.pathname}
      {location.hash}
    </div>
  );
}

afterEach(cleanup);

describe("EnglishHeader ToC navigation", () => {

  it("renders learning child destinations, without removed word review, without implementation copy", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishHeader activeKey="words" />
      </MemoryRouter>,
    );

    const navigation = container.querySelector(".english-world-nav");
    expect(navigation).toBeInTheDocument();
    expect(screen.getByText("Freewing")).toBeInTheDocument();
    expect(container.querySelector(".english-world-brand-mark img")).toHaveAttribute("src", "/brand/freewing-symbol.png");

    expect(within(navigation as HTMLElement).getByText("今日复习")).toBeInTheDocument();
    expect(within(navigation as HTMLElement).getByText("词库")).toBeInTheDocument();
    expect(within(navigation as HTMLElement).getByText("我的单词")).toBeInTheDocument();
    expect(within(navigation as HTMLElement).getByText("批量导入")).toBeInTheDocument();
    expect(within(navigation as HTMLElement).getByText("单词复习进度")).toBeInTheDocument();
    expect(within(navigation as HTMLElement).getByText("学习记录")).toBeInTheDocument();
    expect(within(navigation as HTMLElement).getByText("词库统计")).toBeInTheDocument();
    expect(within(navigation as HTMLElement).getByText("选词听力填空")).toBeInTheDocument();
    expect(within(navigation as HTMLElement).queryByText("文章精读")).not.toBeInTheDocument();
    expect(within(navigation as HTMLElement).getByText("阅读")).toBeInTheDocument();
    expect(within(navigation as HTMLElement).queryByText("复习手册")).not.toBeInTheDocument();
    expect(within(navigation as HTMLElement).queryByText("单词复习")).not.toBeInTheDocument();
    expect(within(navigation as HTMLElement).queryByText("雅思核心复习")).not.toBeInTheDocument();
    expect(within(navigation as HTMLElement).queryByText("系统设置")).not.toBeInTheDocument();
    expect(screen.queryByText("字段保留版")).not.toBeInTheDocument();
  });

  it("uses real paths for primary navigation instead of hash routes", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/englishWorld/recite"]}>
        <EnglishHeader activeKey="recite" />
        <LocationProbe />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("我的单词"));

    expect(screen.getByTestId("location")).toHaveTextContent(
      "/englishWorld/words",
    );
  });

  it("keeps primary navigation active and directly clickable", async () => {
    const user = userEvent.setup();
    const onNavClick = vi.fn();

    render(
      <MemoryRouter initialEntries={["/englishWorld/stats"]}>
        <EnglishHeader activeKey="stats" onNavClick={onNavClick} />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(screen.getByText("词库统计").closest("a")).toHaveAttribute(
      "aria-current", "page",
    );
    await user.click(screen.getByText("选词听力填空"));

    expect(screen.getByTestId("location")).toHaveTextContent(
      "/englishWorld/ai-listening",
    );
    expect(onNavClick).toHaveBeenCalledWith("aiListening");
  });

  it("opens bulk import from the vocabulary submenu", async () => {
    const user = userEvent.setup();
    const onNavClick = vi.fn();

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishHeader activeKey="words" onNavClick={onNavClick} />
        <LocationProbe />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("批量导入"));

    expect(screen.getByTestId("location")).toHaveTextContent(
      "/englishWorld/bulk-import",
    );
    expect(onNavClick).toHaveBeenCalledWith("bulkImport");
  });

  it("opens word progress from the vocabulary submenu", async () => {
    const user = userEvent.setup();
    const onNavClick = vi.fn();

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishHeader activeKey="words" onNavClick={onNavClick} />
        <LocationProbe />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("单词复习进度"));

    expect(screen.getByTestId("location")).toHaveTextContent(
      "/englishWorld/memory-map",
    );
    expect(onNavClick).toHaveBeenCalledWith("memoryMap");
  });


  it("keeps contextual word tools highlighted under the vocabulary primary item", () => {
    render(
      <MemoryRouter initialEntries={["/englishWorld/ai-word"]}>
        <EnglishHeader activeKey="aiWord" />
      </MemoryRouter>,
    );

    expect(within(screen.getByRole("group", { name: "词库" })).getAllByRole("link")).toHaveLength(3);
    expect(screen.getByText("我的单词").closest("a")).toHaveAttribute(
      "aria-current", "page",
    );
  });

  it("exposes a controlled desktop sidebar toggle without losing navigation labels", async () => {
    const user = userEvent.setup();
    const onCollapsedChange = vi.fn();
    const { container, rerender } = render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishHeader
          activeKey="words"
          collapsed={false}
          onCollapsedChange={onCollapsedChange}
        />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "收起侧栏" }));
    expect(onCollapsedChange).toHaveBeenCalledWith(true);

    rerender(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishHeader
          activeKey="words"
          collapsed
          onCollapsedChange={onCollapsedChange}
        />
      </MemoryRouter>,
    );

    expect(container.querySelector(".english-world-header-collapsed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "展开侧栏" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今日复习" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "我的单词" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "好题收藏" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "词库统计" })).toBeInTheDocument();
  });
});

it("opens developer documentation from help in a new tab", async () => {
  render(<MemoryRouter><EnglishHeader /></MemoryRouter>);
  await userEvent.click(screen.getByRole("button", { name: "帮助" }));
  expect(await screen.findByRole("link", { name: "开发文档 ↗" })).toHaveAttribute("href", "/docs/");
});


it("keeps a direct link to saved questions even when collapsed", async () => {
  const user = userEvent.setup();
  const path = "/englishWorld/reading-practices?mode=practice&source=personal&view=favorites";
  render(<MemoryRouter initialEntries={[path]}><EnglishHeader activeKey="readingPractices" collapsed /></MemoryRouter>);
  const links = within(screen.getByRole("group", { name: "阅读" })).getAllByRole("link");
  expect(links.map(link => link.getAttribute("aria-label"))).toEqual(["阅读出题与练习", "雅思单篇计时", "好题收藏"]);
  expect(links[2]).toHaveAttribute("href", path);
  expect(links[2]).toHaveAttribute("aria-current", "page");
  await user.click(screen.getByRole("button", { name: "打开导航" }));
  const drawer = within(await screen.findByRole("dialog"));
  await user.click(drawer.getByRole("link", { name: "雅思单篇计时" }));
  expect(links[1]).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("button", { name: "打开导航" })).toHaveAttribute("aria-expanded", "false");
});
