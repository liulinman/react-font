import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { IeltsDiagram } from "./IeltsDiagram";
import type { Group, Question } from "./types";
import "./IeltsQuestions.css";

type Props = {
  group: Group;
  answers: Record<string, string>;
  onChange: (id: number, value: string) => void;
  active: number;
  onActive: (id: number) => void;
  disabled: boolean;
  mapSlot?: "diagram" | "answers";
  singleRange?: [number, number];
  hideHeading?: boolean;
};
type Option = NonNullable<Group["options"]>[number];

function hasWordBank(group: Group) {
  return group.kind === "completion" && group.format === "flow" && !!group.options?.length;
}

function row(q: Question, active: number) {
  return {
    id: `ielts-question-${q.id}`,
    className: `ielts-answer-row${q.id === active ? " is-active" : ""}`,
  };
}

function instruction(text: string) {
  return text
    .split(/(\b[A-Z][A-Z /–-]*[A-Z]\b|\bmore than once\b|\bonly once\b)/g)
    .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

function Radio({ question, option, ...props }: Props & { question: Question; option: Option }) {
  const { answers, onActive, onChange, group, disabled } = props;
  const { id, prompt } = question;
  const checked = answers[id] === option.id;
  const target = answers[id] || group.options?.[0]?.id;
  return (
    <input
      type="radio"
      name={`ielts-choice-${id}`}
      id={option.id === target ? `ielts-answer-${id}` : undefined}
      value={option.id}
      aria-label={`第${id}题 ${prompt} ${option.id} ${option.text}`}
      checked={checked}
      disabled={disabled}
      onFocus={() => onActive(id)}
      onChange={() => onChange(id, option.id)}
      onClick={() => {
        if (checked) onChange(id, "");
      }}
      onKeyDown={(event) => {
        if (checked && (event.key === "Backspace" || event.key === "Delete")) {
          event.preventDefault();
          onChange(id, "");
        }
      }}
    />
  );
}

function OptionLabel({ option }: { option: Option }) {
  return (
    <span>
      <b>{option.id}</b>
      {option.text !== option.id && `  ${option.text}`}
    </span>
  );
}

function ChoiceQuestions(props: Props) {
  const { group, active, answers, disabled, onActive, onChange } = props;
  const { options = [], questions } = group;
  if (group.kind === "single")
    return questions.map((q) => (
      <div key={q.id} {...row(q, active)} role="radiogroup" aria-label={q.prompt}>
        <p className="ielts-stem">
          <b className="ielts-q-number">{q.id}</b>
          {q.prompt}
        </p>
        {options.map((option) => (
          <label className="ielts-option" key={option.id}>
            <Radio {...props} question={q} option={option} />
            <OptionLabel option={option} />
          </label>
        ))}
      </div>
    ));

  // The server scores one unordered set, but persists each selected letter in
  // its own numbered slot. Removing a choice must preserve the other slots.
  const first = questions[0];
  const free = questions.find((q) => !answers[q.id]);
  const target = questions.map((q) => answers[q.id]).find(Boolean) || options[0]?.id;
  return (
    <div {...row(first, active)} role="group" aria-label={first.prompt}>
      <p className="ielts-stem">
        <span>{instruction(first.prompt)}</span>
      </p>
      {options.map((option) => {
        const slot = questions.find((q) => answers[q.id] === option.id);
        return (
          <label className="ielts-option" key={option.id}>
            <input
              type="checkbox"
              id={option.id === target ? `ielts-answer-${first.id}` : undefined}
              value={option.id}
              checked={!!slot}
              disabled={disabled || (!free && !slot)}
              onFocus={() => onActive(first.id)}
              onChange={() => {
                if (slot) onChange(slot.id, "");
                else if (free) onChange(free.id, option.id);
              }}
            />
            <OptionLabel option={option} />
          </label>
        );
      })}
    </div>
  );
}

function MatchingQuestions(props: Props) {
  const { group, active, answers } = props;
  const { options = [], questions, reusable, title } = group;
  const selected = questions.map((q) => answers[q.id]).filter(Boolean);
  const duplicate = !reusable && new Set(selected).size < selected.length;
  const matrix = reusable && options.length <= 4 && options.every((o) => o.text.length <= 16);
  if (matrix)
    return (
      <table className="ielts-matrix" aria-label={title}>
        <thead>
          <tr>
            <th scope="col">{title}</th>
            {options.map((option) => (
              <th scope="col" key={option.id}>
                <OptionLabel option={option} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {questions.map((q) => (
            <tr key={q.id} {...row(q, active)}>
              <th scope="row">
                <b className="ielts-q-number">{q.id}</b> {q.prompt}
              </th>
              {options.map((option) => (
                <td key={option.id}>
                  <label>
                    <Radio {...props} question={q} option={option} />
                  </label>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  return (
    <div className="ielts-pairing">
      <div className="ielts-options">
        <h4>{title}</h4>
        <ul>
          {options.map((option) => (
            <li key={option.id}>
              <OptionLabel option={option} />
            </li>
          ))}
        </ul>
      </div>
      <div>
        {duplicate && (
          <p className="ielts-duplicate" role="status">
            本组各选项不可重复使用，请检查重复答案。
          </p>
        )}
        {questions.map((q) => (
          <AnswerLine key={q.id} {...props} question={q} />
        ))}
      </div>
    </div>
  );
}

// A long response can still outgrow a table cell, especially at 125% text.
// Keep the editable single-line value intact and wrap a copy only when clipped.
function TextAnswer(props: ComponentProps<"input">) {
  const input = useRef<HTMLInputElement>(null);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const field = input.current!;
    const measure = () => setClipped(!!field.value && field.scrollWidth > field.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(field);
    return () => observer.disconnect();
  }, [props.value]);
  return (
    <>
      <input {...props} ref={input} />
      {clipped && <span className="ielts-full-answer" aria-hidden="true">{props.value}</span>}
    </>
  );
}

function Field({
  question: q,
  group,
  answers,
  onChange,
  onActive,
  disabled,
}: Props & { question: Question }) {
  const shared = {
    id: `ielts-answer-${q.id}`,
    "aria-label": `第${q.id}题 ${q.prompt}`,
    value: answers[q.id] || "",
    disabled,
    onFocus: () => onActive(q.id),
  };
  const wordBank = hasWordBank(group);
  if (group.options?.length && (wordBank || ["matching", "map"].includes(group.kind)))
    return (
      <select {...shared} onChange={(event) => onChange(q.id, event.target.value)}>
        <option value="">{wordBank ? q.id : "—"}</option>
        {group.options.map((o) => {
          const label = wordBank ? o.text : o.id === o.text ? o.id : `${o.id} · ${o.text}`;
          return (
            <option key={o.id} value={wordBank ? o.text : o.id} aria-label={label}>
              {group.kind === "matching" ? o.id : label}
            </option>
          );
        })}
      </select>
    );
  return (
    <TextAnswer
      {...shared}
      type="text"
      size={Math.max(12, shared.value.length + 1)}
      placeholder={String(q.id)}
      maxLength={200}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      onChange={(event) => onChange(q.id, event.target.value)}
    />
  );
}

function AnswerLine({ question: q, ...props }: Props & { question: Question }) {
  return (
    <div {...row(q, props.active)}>
      <label className="ielts-answer-line">
        <span>
          <b className="ielts-q-number">{q.id}</b>
          {q.prompt}
        </span>
        <Field {...props} question={q} />
      </label>
    </div>
  );
}

function InlineGap({ question: q, ...props }: Props & { question: Question }) {
  return (
    <label>
      {q.before ?? q.prompt} <Field {...props} question={q} />
      {q.after && (
        <span>
          {/^[.,?!;:]/.test(q.after) ? "" : " "}
          {q.after}
        </span>
      )}
    </label>
  );
}

// Only adjacent headings belong together. Reordering them would break the
// correspondence between the recording and the numbered questions.
function consecutive(questions: Question[], key: "stage" | "category") {
  const batches: { name?: string; questions: Question[] }[] = [];
  for (const q of questions) {
    const previous = batches.at(-1);
    if (previous && previous.name === q[key] && (key === "category" || previous.name))
      previous.questions.push(q);
    else batches.push({ name: q[key], questions: [q] });
  }
  return batches;
}

function CompletionQuestions(props: Props) {
  const { group, active } = props;
  const { questions, title, format } = group;
  if (format === "table") {
    const categories = questions.some((q) => q.category);
    return (
      <table className="ielts-completion-table" aria-label={title}>
        <thead>
          <tr>
            {categories && <th scope="col">Category</th>}
            <th scope="col">Item</th>
            <th scope="col">Details</th>
          </tr>
        </thead>
        <tbody>
          {questions.map((q) => (
            <tr key={q.id} {...row(q, active)}>
              {categories && <th scope="row">{q.category}</th>}
              <td>{q.prompt}</td>
              <td>
                <InlineGap {...props} question={{ ...q, before: q.before ?? "" }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (format === "flow")
    return (
      <ol className="ielts-flow-stages" aria-label={`${title} 阶段`}>
        {consecutive(questions, "stage").map((stage) => (
          <li
            key={stage.questions[0].id}
            className={stage.questions.length === 1 ? "ielts-inline-step" : undefined}
          >
            {stage.name && <h5>{stage.name}</h5>}
            {stage.questions.map((q) => (
              <div key={q.id} {...row(q, active)}>
                <InlineGap {...props} question={q} />
              </div>
            ))}
          </li>
        ))}
      </ol>
    );
  if (format === "note")
    return consecutive(questions, "category").map((batch) => (
      <div key={batch.questions[0].id}>
        {batch.name && <h5>{batch.name}</h5>}
        <ul className="ielts-notes">
          {batch.questions.map((q) => (
            <li key={q.id} {...row(q, active)}>
              <InlineGap {...props} question={q} />
            </li>
          ))}
        </ul>
      </div>
    ));
  return questions.map((q) => (
    <div key={q.id} {...row(q, active)}>
      <InlineGap {...props} question={q} />
    </div>
  ));
}

// Completion answers are graded as words. The bank contains only public text.
function WordBank({ group, answers, active, onChange, onActive, disabled }: Props) {
  const target =
    group.questions.find((q) => q.id === active) ??
    group.questions.find((q) => !answers[q.id]) ??
    group.questions[0];
  return (
    <div className="ielts-options ielts-words">
      {group.options?.map((option) => (
        <button
          type="button"
          key={option.id}
          disabled={disabled}
          aria-pressed={answers[target.id] === option.text}
          className={group.questions.some((q) => answers[q.id] === option.text) ? "is-used" : undefined}
          onClick={() => {
            onActive(target.id);
            onChange(target.id, answers[target.id] === option.text ? "" : option.text);
            document.getElementById(`ielts-answer-${target.id}`)?.focus();
          }}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}

export function IeltsQuestions(props: Props) {
  const { group, mapSlot, hideHeading, singleRange } = props;
  const { title, kind, format, questions, reusable, map } = group;
  if (!questions.length) return null;
  const [start, end] = singleRange ?? [questions[0].id, questions.at(-1)!.id];
  const range = start === end ? start : `${start}–${end}`;
  const hasBank = hasWordBank(group);
  const selected = questions.filter((q) => props.answers[q.id]).length;

  const heading = (
    <div className="ielts-group-heading">
      <div className="ielts-question-range">
        <h3>
          {start === end ? "Question" : "Questions"} {range}
        </h3>
        {kind === "multiple" && (
          <span className="ielts-choice-count" role="status">
            {selected === questions.length && "Deselect one to change · "}
            {selected}/{questions.length}
          </span>
        )}
      </div>
      {group.instruction !== questions[0].prompt && (
        <p className="ielts-instruction">
          {instruction(group.instruction)}
          {kind === "matching" &&
            !/\bonce\b|repeat|reus/i.test(group.instruction) &&
            (reusable ? " You may use each option more than once." : " Use each option only once.")}
        </p>
      )}
      {["completion", "sentence"].includes(kind) && <h4>{title}</h4>}
    </div>
  );

  const content = () => {
    if (kind === "single" || kind === "multiple") return <ChoiceQuestions {...props} />;
    if (kind === "matching") return <MatchingQuestions {...props} />;
    if (kind === "map" || kind === "short")
      return questions.map((q) => <AnswerLine key={q.id} {...props} question={q} />);
    return <CompletionQuestions {...props} />;
  };
  const answers = (
    <div className={`ielts-answer-list${hasBank ? " with-bank" : ""}`}>
      {kind === "map" && (
        <h3>
          Locations <span>· {range}</span>
        </h3>
      )}
      {hasBank ? (
        <>
          <div>{content()}</div>
          <WordBank {...props} />
        </>
      ) : (
        content()
      )}
    </div>
  );
  return (
    <section
      aria-label={title}
      className={`ielts-group ielts-format-${format || kind}${hideHeading ? " ielts-continuation" : ""}`}
    >
      {map ? (
        <div className={mapSlot ? undefined : "ielts-map-layout"}>
          {mapSlot !== "answers" && (
            <div>
              {heading}
              <IeltsDiagram map={map} title={title} />
            </div>
          )}
          {mapSlot !== "diagram" && answers}
        </div>
      ) : (
        <>
          {!hideHeading && heading}
          {answers}
        </>
      )}
    </section>
  );
}
