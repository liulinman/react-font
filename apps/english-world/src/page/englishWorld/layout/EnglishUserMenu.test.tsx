import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { EnglishUserMenu } from "./EnglishUserMenu";

const account = vi.hoisted(() => ({
  username: "tester",
  displayName: "" as string | null,
  avatar: undefined as string | null | undefined,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: account, logout: vi.fn() }),
}));

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
});

afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function menu() {
  return (
    <MemoryRouter>
      <EnglishUserMenu />
    </MemoryRouter>
  );
}

it.each([null, undefined, "", "   "])(
  "uses the username initial for a missing or empty avatar (%s)",
  (avatar) => {
    account.avatar = avatar;
    account.displayName = " ";
    render(menu());
    const trigger = screen.getByRole("button", { name: "用户菜单：tester" });
    expect(trigger.querySelector("img")).toBeNull();
    expect(trigger.querySelector(".english-world-user-avatar")).toHaveTextContent("T");
  },
);

it("shows the nickname initial if an image fails and accepts a replacement", () => {
  account.avatar = "/missing.png";
  account.displayName = " 林晨 ";
  const { rerender } = render(menu());
  const trigger = screen.getByRole("button", { name: "用户菜单：林晨" });
  fireEvent.error(trigger.querySelector("img")!);
  expect(trigger.querySelector("img")).toBeNull();
  expect(trigger.querySelector(".english-world-user-avatar")).toHaveTextContent("林");

  account.avatar = "/updated.png";
  rerender(menu());
  expect(trigger.querySelector("img")).toHaveAttribute("src", "/updated.png");
});
