import "@testing-library/jest-dom/vitest";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { IeltsQuestions } from "./IeltsQuestions";
import type { Group } from "./types";
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function Editable({
  group,
  change,
  focus,
}: {
  group: Group;
  change?: (id: number, value: string) => void;
  focus?: (id: number) => void;
}) {
  const [active, setActive] = useState(group.questions[0].id);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  return (
    <IeltsQuestions
      group={group}
      active={active}
      disabled={false}
      onActive={(id) => {
        setActive(id);
        focus?.(id);
      }}
      answers={answers}
      onChange={(id, value) => {
        setAnswers((previous) => ({ ...previous, [id]: value }));
        change?.(id, value);
      }}
    />
  );
}

describe("IELTS question sheet", () => {
  it("keeps note context and numbered accessible inputs", () => {
    const change = vi.fn();
    render(
      <IeltsQuestions
        group={{
          kind: "completion",
          title: "Furniture",
          instruction: "ONE WORD ONLY",
          questions: [{ id: 1, prompt: "Shape", before: "Table:", after: "shape" }],
        }}
        answers={{}}
        onChange={change}
        active={1}
        onActive={() => {}}
        disabled={false}
      />,
    );
    expect(screen.getByText("ONE WORD ONLY")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("第1题 Shape"), {
      target: { value: "round" },
    });
    expect(change).toHaveBeenCalledWith(1, "round");
    expect(screen.getByText("shape")).toBeInTheDocument();
  });
  it("grows with typed text and exposes a wrapped copy only when the column is still too narrow", () => {
    render(<Editable group={{
      kind: "completion",
      format: "table",
      title: "Early writing surfaces",
      instruction: "NO MORE THAN THREE WORDS",
      questions: [{ id: 32, prompt: "Surface", before: "On", after: "in ancient China" }],
    }} />);
    const input = screen.getByRole("textbox", { name: "第32题 Surface" });
    const initialSize = Number(input.getAttribute("size"));
    Object.defineProperty(input, "clientWidth", { value: 180 });
    Object.defineProperty(input, "scrollWidth", { configurable: true, value: 201 });
    fireEvent.change(input, { target: { value: "traditional bamboo slips" } });
    expect(Number(input.getAttribute("size"))).toBeGreaterThan(initialSize);
    expect(screen.getByText("traditional bamboo slips")).toBeVisible();
    expect(input).toHaveValue("traditional bamboo slips");
    Object.defineProperty(input, "scrollWidth", { value: 180 });
    fireEvent.change(input, { target: { value: "bamboo slips" } });
    expect(screen.queryByText("bamboo slips")).toBeNull();
    expect(input).toHaveValue("bamboo slips");
  });
  it("offers letter choices next to a map with a non-drag interaction", () => {
    render(
      <IeltsQuestions
        group={{
          kind: "map",
          title: "Park",
          instruction: "Choose a letter",
          options: [
            { id: "A", text: "A" },
            { id: "B", text: "B" },
          ],
          map: {
            nodes: [
              { id: "A", x: 10, y: 20 },
              { id: "B", x: 70, y: 30 },
            ],
            landmarks: [{ label: "Entrance", x: 40, y: 90 }],
            paths: [],
          },
          questions: [{ id: 1, prompt: "Library" }],
        }}
        answers={{ "1": "A" }}
        onChange={() => {}}
        active={1}
        onActive={() => {}}
        disabled={false}
      />,
    );
    expect(screen.getByRole("img", { name: "Park 地图" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "第1题 Library" })).toHaveValue("A");
  });
});

describe("IELTS answer rules", () => {
  const options = [
    { id: "A", text: "Art" },
    { id: "B", text: "Biology" },
    { id: "C", text: "Chemistry" },
  ];
  const questions = [
    { id: 1, prompt: "First" },
    { id: 2, prompt: "Second" },
  ];
  const props = { answers: { "1": "A" }, onChange: vi.fn(), active: 1, onActive: vi.fn(), disabled: false };
  it("renders a single prompt and fills distinct answer slots, with room to change a full selection", async () => {
    const user = userEvent.setup();
    const change = vi.fn(),
      focus = vi.fn();
    render(
      <Editable
        change={change}
        focus={focus}
        group={{
          kind: "multiple",
          title: "Courses",
          instruction: "Choose TWO letters",
          options,
          questions: [
            { id: 23, prompt: "Which courses?" },
            { id: 24, prompt: "Which courses?" },
          ],
        }}
      />,
    );
    expect(screen.getByText("Questions 23–24")).toBeVisible();
    expect(screen.getByText("Which courses?")).toBeVisible();
    const [a, b, c] = screen.getAllByRole("checkbox");
    expect(screen.getByRole("status")).toHaveTextContent("0/2");
    await user.click(b);
    expect(screen.getByRole("status")).toHaveTextContent("1/2");
    await user.click(c);
    expect(a).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Deselect one to change · 2/2");
    expect(document.getElementById("ielts-answer-23")).toBe(b);
    await user.click(a);
    expect(change).toHaveBeenCalledTimes(2);
    await user.click(b);
    expect(a).toBeEnabled();
    await user.click(a);
    expect(a).toBeChecked();
    expect(c).toBeChecked();
    expect(change.mock.calls).toEqual([
      [23, "B"],
      [24, "C"],
      [23, ""],
      [23, "A"],
    ]);
    expect(focus.mock.calls.every(([id]) => id === 23)).toBe(true);
  });
  it("selects, replaces and clears a single answer by mouse and keyboard", async () => {
    const user = userEvent.setup();
    render(
      <Editable
        group={{
          kind: "single",
          title: "Course",
          instruction: "Choose one",
          options,
          questions: [questions[0]],
        }}
      />,
    );
    const [a, b] = screen.getAllByRole("radio");
    await user.click(a);
    expect(a).toBeChecked();
    await user.click(b);
    expect(b).toBeChecked();
    expect(a).not.toBeChecked();
    expect(document.getElementById("ielts-answer-1")).toBe(b);
    await user.click(b);
    expect(b).not.toBeChecked();
    await user.keyboard("{ArrowLeft}");
    expect(a).toBeChecked();
    await user.keyboard("{Delete}");
    expect(a).not.toBeChecked();
  });
  it("shares a section heading but leaves independent single-choice groups", () => {
    const group = { kind: "single", title: "Course", instruction: "Choose one", options };
    render(
      <>
        <IeltsQuestions {...props} singleRange={[1, 2]} group={{ ...group, questions: [questions[0]] }} />
        <IeltsQuestions {...props} hideHeading group={{ ...group, questions: [questions[1]] }} />
      </>,
    );
    expect(screen.getByText("Questions 1–2")).toBeVisible();
    expect(screen.getByText("Choose one")).toBeVisible();
    expect(screen.getAllByRole("radiogroup")).toHaveLength(2);
    expect(screen.getAllByRole("radio")).toHaveLength(6);
  });
  it("warns about non-reusable matching without changing the candidate answers", () => {
    render(
      <IeltsQuestions
        {...props}
        answers={{ "1": "A", "2": "A" }}
        group={{
          kind: "matching",
          reusable: false,
          title: "Matching",
          instruction: "Choose",
          options,
          questions,
        }}
      />,
    );
    const first = screen.getByRole("combobox", { name: "第1题 First" });
    const second = screen.getByRole("combobox", { name: "第2题 Second" });
    expect(first.querySelector('option[value="A"]')).not.toBeDisabled();
    expect(second.querySelector('option[value="A"]')).not.toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("本组各选项不可重复使用，请检查重复答案。");
    fireEvent.change(first, { target: { value: "B" } });
    expect(props.onChange).toHaveBeenCalledWith(1, "B");
    fireEvent.change(first, { target: { value: "" } });
    expect(props.onChange).toHaveBeenCalledWith(1, "");
  });
  it("allows reusable short options in a matrix, including clearing one row", async () => {
    const user = userEvent.setup();
    render(
      <Editable
        group={{
          kind: "matching",
          reusable: true,
          title: "Reusable",
          instruction: "Choose",
          options,
          questions,
        }}
      />,
    );
    expect(screen.getByRole("table", { name: "Reusable" })).toBeVisible();
    expect(screen.getByText(/more than once/)).toBeVisible();
    const first = screen.getByRole("radio", { name: "第1题 First A Art" });
    const second = screen.getByRole("radio", { name: "第2题 Second A Art" });
    await user.click(first);
    await user.click(second);
    expect(first).toBeChecked();
    expect(second).toBeChecked();
    await user.keyboard("{Backspace}");
    expect(first).toBeChecked();
    expect(second).not.toBeChecked();
  });
  it("keeps a single shared option bank beside long matching questions", () => {
    const text = "Responsibility for the survey results";
    render(
      <IeltsQuestions
        {...props}
        group={{
          kind: "matching",
          reusable: true,
          title: "Reusable",
          instruction: "Choose",
          options: [...options, { id: "D", text }],
          questions,
        }}
      />,
    );
    expect(screen.getByRole("list")).toHaveTextContent(text);
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
  it("keeps text-map positions stable through zoom and allows multiword text and clearing", () => {
    render(
      <IeltsQuestions
        {...props}
        group={{
          kind: "map",
          title: "Text map",
          instruction: "NO MORE THAN TWO WORDS",
          questions: [{ id: 1, prompt: "Place" }],
          map: {
            nodes: [{ id: "1", x: 20, y: 30 }],
            paths: [],
            landmarks: [{ label: "North", x: 50, y: 5 }],
          },
        }}
      />,
    );
    const input = screen.getByLabelText("第1题 Place");
    fireEvent.change(input, { target: { value: "sports hall" } });
    expect(props.onChange).toHaveBeenCalledWith(1, "sports hall");
    const svg = screen.getByRole("img");
    const marker = svg.querySelector("[data-map-node]")!;
    expect(marker.querySelector("rect")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "放大地图" }));
    expect(svg).toHaveStyle({ width: "125%" });
    expect(marker).toHaveAttribute("transform", "translate(20 30)");
    fireEvent.click(screen.getByRole("button", { name: "复位" }));
    expect(svg).toHaveStyle({ width: "100%" });
    expect(marker).toHaveAttribute("transform", "translate(20 30)");
    fireEvent.change(input, { target: { value: "" } });
    expect(props.onChange).toHaveBeenCalledWith(1, "");
  });
  it("can pin a diagram without duplicating the answer fields or instructions", () => {
    const group = {
      kind: "map",
      title: "Park",
      instruction: "Choose a letter",
      options,
      questions,
      map: {
        nodes: [{ id: "A", x: 15, y: 18 }],
        landmarks: [{ label: "Noticeboard", x: 5, y: 18 }],
        paths: [{ from: { x: 5, y: 18 }, to: { x: 15, y: 18 } }],
      },
    };
    render(
      <>
        <IeltsQuestions {...props} group={group} mapSlot="diagram" />
        <IeltsQuestions {...props} group={group} mapSlot="answers" />
      </>,
    );
    expect(screen.getByText("Choose a letter")).toBeVisible();
    expect(screen.getByText("Locations")).toBeVisible();
    expect(screen.getByRole("img")).toHaveTextContent("Noticeboard");
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
  });
});

describe("structured completion formats", () => {
  const props = {
    answers: { "1": "sample" },
    onChange: vi.fn(),
    active: 1,
    onActive: vi.fn(),
    disabled: false,
  };
  const questions = [
    {
      id: 1,
      prompt: "Equipment",
      before: "Collect",
      after: "for sampling",
      category: "Field work",
      stage: "Preparation",
    },
    { id: 2, prompt: "Location", category: "Field work", stage: "Preparation" },
    { id: 3, prompt: "Result", category: "Analysis", stage: "Evaluation" },
  ];
  it("renders category, task and response table cells with accessible answers", () => {
    render(
      <IeltsQuestions
        {...props}
        group={{
          kind: "completion",
          format: "table",
          title: "Research",
          instruction: "ONE WORD",
          questions,
        }}
      />,
    );
    const table = screen.getByRole("table", { name: "Research" });
    expect(table.querySelectorAll("thead th")).toHaveLength(3);
    expect(table.querySelectorAll('tbody th[scope="row"]')).toHaveLength(3);
    expect(table.querySelectorAll("tbody tr")).toHaveLength(3);
    expect(screen.getAllByText("Field work")).toHaveLength(2);
    const input = screen.getByRole("textbox", { name: "第1题 Equipment" });
    expect(input).toHaveValue("sample");
    fireEvent.focus(input);
    expect(props.onActive).toHaveBeenCalledWith(1);
    fireEvent.change(input, { target: { value: "kit" } });
    expect(props.onChange).toHaveBeenCalledWith(1, "kit");
    expect(screen.getByText("for sampling")).toBeInTheDocument();
  });
  it("groups ordered flow questions by the actual stage and preserves unique ids", () => {
    const { container, rerender } = render(
      <IeltsQuestions
        {...props}
        group={{ kind: "completion", format: "flow", title: "Method", instruction: "ONE WORD", questions }}
      />,
    );
    const stages = screen.getByRole("list", { name: "Method 阶段" });
    expect(stages.children).toHaveLength(2);
    expect(stages.children[0]).toHaveTextContent("Preparation");
    expect(stages.children[0].querySelectorAll("input")).toHaveLength(2);
    expect(stages.children[1]).toHaveTextContent("Evaluation");
    const ids = Array.from(container.querySelectorAll("[id]")).map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    rerender(
      <IeltsQuestions
        {...props}
        disabled
        group={{ kind: "completion", format: "flow", title: "Method", instruction: "ONE WORD", questions }}
      />,
    );
    expect(screen.getAllByRole("textbox").every((input) => input.hasAttribute("disabled"))).toBe(true);
  });
  it.each(["table", "flow", "form", "note", "summary"])(
    "keeps %s questions editable without grouping metadata",
    (format) => {
      render(
        <IeltsQuestions
          {...props}
          group={{
            kind: "completion",
            format,
            title: "Legacy",
            instruction: "ONE WORD",
            questions: [{ id: 1, prompt: "Name" }],
          }}
        />,
      );
      expect(screen.getByLabelText("第1题 Name")).toHaveValue("sample");
      if (format === "table") expect(screen.getByRole("table")).toHaveTextContent("Name");
      else expect(screen.queryByRole("table")).not.toBeInTheDocument();
    },
  );
});

describe("structured completion keyboard controls", () => {
  it.each(["table", "flow"])(
    "supports tab, typing and clearing in %s without losing focus",
    async (format) => {
      function Sheet() {
        const [answers, setAnswers] = useState<Record<string, string>>({});
        return (
          <IeltsQuestions
            group={{
              kind: "completion",
              format,
              title: "Research",
              instruction: "ONE WORD",
              questions: [
                { id: 1, prompt: "Equipment", category: "Collection", stage: "Prepare" },
                { id: 2, prompt: "Result", category: "Analysis", stage: "Evaluate" },
              ],
            }}
            answers={answers}
            onChange={(id, value) => setAnswers((current) => ({ ...current, [id]: value }))}
            active={1}
            onActive={() => {}}
            disabled={false}
          />
        );
      }
      const user = userEvent.setup();
      render(<Sheet />);
      await user.tab();
      const first = screen.getByLabelText("第1题 Equipment");
      expect(first).toHaveFocus();
      await user.keyboard("sample kit");
      expect(first).toHaveValue("sample kit");
      await user.clear(first);
      expect(first).toHaveValue("");
      await user.tab();
      expect(screen.getByLabelText("第2题 Result")).toHaveFocus();
    },
  );
});

it("uses the literal words from the public bank, respects the active gap and supports clearing", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  render(
    <Editable
      change={change}
      group={{
        kind: "completion",
        format: "flow",
        title: "Process",
        instruction: "Choose one word",
        options: [
          { id: "A", text: "rollers" },
          { id: "B", text: "ink" },
        ],
        questions: [
          { id: 31, stage: "Sorting", prompt: "Sort by" },
          { id: 32, stage: "Drying", prompt: "Feed through" },
        ],
      }}
    />,
  );
  const [first, second] = screen.getAllByRole("combobox");
  const rollers = screen.getByRole("button", { name: "rollers" });
  await user.click(second);
  await user.click(rollers);
  expect(second).toHaveValue("rollers");
  expect(second).toHaveFocus();
  expect(first).toHaveValue("");
  await user.click(rollers);
  expect(second).toHaveValue("");
  await user.selectOptions(first, "ink");
  expect(change.mock.calls).toEqual([
    [32, "rollers"],
    [32, ""],
    [31, "ink"],
  ]);
});

it.each(["table", "flow"])("preserves labeled answers and disabled behavior in structured %s", (format) => {
  const onChange = vi.fn();
  const options =
    format === "flow"
      ? [
          { id: "A", text: "Manual" },
          { id: "B", text: "Automatic" },
        ]
      : undefined;
  const props = {
    group: {
      kind: "completion",
      format,
      title: "Method",
      instruction: "Choose",
      options,
      questions: [{ id: 1, prompt: "Method", category: "Research", stage: "Prepare" }],
    },
    answers: { "1": "Manual" },
    onChange,
    active: 1,
    onActive: vi.fn(),
    disabled: false,
  };
  const { rerender } = render(<IeltsQuestions {...props} />);
  const select = screen.getByLabelText("第1题 Method");
  expect(select).toHaveValue("Manual");
  fireEvent.change(select, { target: { value: "" } });
  expect(onChange).toHaveBeenCalledWith(1, "");
  rerender(<IeltsQuestions {...props} disabled />);
  expect(select).toBeDisabled();
  if (options) expect(screen.getByRole("button", { name: "Manual" })).toBeDisabled();
  else expect(screen.queryByRole("button")).not.toBeInTheDocument();
});
