import { expect, it, vi } from "vitest";
import { getReadingNavKey } from "../navigation";
import { getEnglishWorldSectionLabel } from "./englishWorldContext";

vi.mock("@font/ui/features", () => ({ CLASSROOM_ENABLED: true }));

it("labels the assigned reading workspace for a teaching build", () => {
  const section = getReadingNavKey(new URLSearchParams());
  expect(section).toBe("readingAssigned");
  expect(getEnglishWorldSectionLabel(section)).toBe("老师发的题");
});
