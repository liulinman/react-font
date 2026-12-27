import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConfigProvider } from "antd";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { ListeningTaskCenter } from "./ListeningTaskCenter";
import type { ListeningTask } from "./ListeningTasks";

const center = vi.hoisted(() => ({
  tasks: [] as ListeningTask[],
  load: vi.fn().mockResolvedValue(undefined),
  pause: vi.fn(),
  resume: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock("./ListeningTasks", () => ({ useListeningTasks: () => center }));

function task(phase: ListeningTask["phase"], label: string): ListeningTask {
  return {
    material: {
      id: phase,
      title: "材料 " + phase,
      status: phase === "paused" ? "draft" : phase,
      source: "AI原创模拟",
      requestedParts: [1, 2, 3, 4],
      reviewedParts: 3,
      completedParts: 0,
      sections: [],
      canPrepare: true,
    },
    phase,
    label,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function open(tasks: ListeningTask[], compact = false) {
  center.tasks = tasks;
  render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <MemoryRouter>
        <ListeningTaskCenter compact={compact} />
      </MemoryRouter>
    </ConfigProvider>,
  );
  const trigger = screen.getByRole("button", { name: compact ? /^任务中心/ : /^雅思听力生成进度/ });
  fireEvent.click(trigger);
  return trigger;
}

it("opens tasks in progress first, shows actual stage and honours the selected mode", async () => {
  const voice = task("waiting", "等候配音");
  voice.material.audioProgress = { completed: 6, total: 18, retryAfterMs: 40000 };
  voice.until = Date.now() + 40000;
  const done = task("ready", "已完成 40 题");
  done.mode = "simulation";
  const trigger = open([task("running", "出题 Part 4"), voice, done]);
  expect(trigger).toHaveAccessibleName(/2 个进行中/);
  expect(center.load).toHaveBeenCalledTimes(1);
  const panel = await screen.findByRole("dialog");
  const [running, waiting, ready] = within(panel).getAllByRole("listitem");
  expect(running).toHaveTextContent("出题 Part 4");
  expect(within(running).getByRole("progressbar")).toHaveAttribute("value", "3");
  expect(within(waiting).getByRole("progressbar")).toHaveAttribute("max", "18");
  expect(within(waiting).getByRole("progressbar")).toHaveAttribute("value", "6");
  expect(waiting).toHaveTextContent(/约 \d+ 秒后自动继续/);
  fireEvent.click(within(waiting).getByText("暂停后续生成"));
  expect(center.pause).toHaveBeenCalledWith("waiting");
  expect(within(ready).getByRole("link")).toHaveAttribute(
    "href",
    "/englishWorld/ielts-listening?material=ready&mode=simulation",
  );
  fireEvent.click(within(ready).getByText("移除提示"));
  expect(center.dismiss).toHaveBeenCalledWith("ready");
  fireEvent.keyDown(panel, { key: "Escape" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(trigger).toHaveFocus();
});

it("shows the failure but does not offer a retry for exhausted or locked tasks", async () => {
  const failed = task("failed", "次数已达上限");
  failed.material.generationExhausted = true;
  const other = task("running", "仍在准备");
  other.canPause = false;
  const locked = task("paused", "正在保存");
  locked.material.canResume = false;
  open([failed, other, locked]);
  const panel = await screen.findByRole("dialog");
  expect(panel).toHaveTextContent("次数已达上限");
  expect(within(panel).queryByText(/重试|继续生成|暂停后续生成/)).toBeNull();
  expect(center.resume).not.toHaveBeenCalled();
});

it("offers an explicit retry with a usage notice and no navigation during an attempt", async () => {
  const failed = task("failed", "连接中断");
  const paused = task("paused", "等待继续");
  open([failed, paused, task("ready", "已就绪")], true);
  const panel = await screen.findByRole("dialog");
  expect(within(panel).queryByRole("link")).toBeNull();
  expect(panel).toHaveTextContent("返回材料列表");
  fireEvent.click(within(panel).getByText(/重试.*用量/));
  expect(center.resume).toHaveBeenCalledWith(failed.material);
  fireEvent.click(within(panel).getByText("继续生成"));
  expect(center.resume).toHaveBeenCalledWith(paused.material);
});

it("distinguishes an unavailable list from an empty one and allows retry", async () => {
  center.load.mockRejectedValueOnce(new Error("offline"));
  open([]);
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByRole("alert")).toHaveTextContent("刷新失败");
  fireEvent.click(within(panel).getByRole("button", { name: "重试" }));
  await waitFor(() => expect(within(panel).getByText("暂无听力生成任务")).toBeVisible());
  expect(center.load).toHaveBeenCalledTimes(2);
});
