import { useState } from "react";
import { Link } from "react-router-dom";
import { IeltsDiagram } from "./IeltsDiagram";
import type { Attempt, Group, Question, Result } from "./types";
import "./IeltsReviewAnswers.css";

type Mark = Result["items"][number];
type ReviewRow = { question: Question; mark: Mark };
type Props = {
  attempt: Attempt;
  result: Result;
  busy: boolean;
  onReflect: (questionId: number, cause: string) => void;
};

// Older submissions repeat the evidence verbatim at the end of the explanation.
function explanation({ evidence, explanation }: Mark) {
  const quote = `录音依据：“${evidence}”。`;
  return explanation?.endsWith(quote) ? explanation.slice(0, -quote.length).trim() : explanation;
}

function OriginalQuestion({ question, group }: { question: Question; group: Group }) {
  const { category, stage, before, after, prompt } = question;
  const completion = ["completion", "sentence"].includes(group.kind);
  const table = group.format === "table";
  // A form may use a shorter printed label than its full question.
  const showPrompt =
    table || (before != null && !before.toLowerCase().includes(prompt.toLowerCase()));
  return (
    <div className="ielts-review-question" lang="en">
      {(stage || category) && <small>{stage || category}</small>}
      {completion ? (
        <>
          {showPrompt && <b>{prompt}</b>}
          <div>
            {before ?? (table ? "" : prompt)} <span className="ielts-review-gap">_____</span>{" "}
            {after}
          </div>
        </>
      ) : (
        <b>{prompt}</b>
      )}
      {group.kind === "single" && <Options group={group} />}
    </div>
  );
}

function Options({ group }: { group: Group }) {
  return (
    <div className="ielts-review-options" lang="en">
      {group.options?.map(({ id, text }) => (
        <div key={id}>
          {group.kind !== "completion" && <b>{id}</b>}
          <span>{text}</span>
        </div>
      ))}
    </div>
  );
}

function ReviewGroup({
  group,
  rows,
  attempt,
  busy,
  onReflect,
  showInstruction,
}: Omit<Props, "result"> & { group: Group; rows: ReviewRow[]; showInstruction: boolean }) {
  const [selected, setSelected] = useState<number>();
  const focus = (rows.find(({ mark }) => mark.id === selected) || rows[0]).mark;
  const choice =
    group.options?.length && ["single", "multiple", "matching", "map"].includes(group.kind);
  const bank =
    group.kind !== "single" &&
    !!group.options?.length &&
    (!group.map || group.options.some((o) => o.id !== o.text));
  const multiple = group.kind === "multiple";
  const shared = group.map || bank || multiple;
  const correct = choice ? focus.accepted[0] : String(focus.id);
  const incorrect = choice && !focus.correct ? focus.answer?.trim().toUpperCase() : undefined;
  const locate = (id: number) => {
    setSelected(id);
    if (window.matchMedia?.("(max-width: 800px)").matches) {
      document
        .getElementById(`ielts-reference-${group.questions[0].id}`)
        ?.scrollIntoView({ block: "nearest" });
    }
  };

  return (
    <section className="ielts-review-group">
      {showInstruction && (
        <div className="ielts-review-heading" lang="en">
          {group.kind !== "single" && !group.map && <h4>{group.title}</h4>}
          {group.instruction !== group.questions[0].prompt && <div>{group.instruction}</div>}
        </div>
      )}
      <div className={shared ? "ielts-review-pair" : undefined}>
        {shared && (
          <div className="ielts-review-reference" id={`ielts-reference-${group.questions[0].id}`}>
            {group.map && (
              <div className="ielts-group">
                <IeltsDiagram title={group.title} map={group.map} review={{ correct, incorrect }} />
                <div className="ielts-review-legend">
                  <b>第{focus.id}题</b>
                  <span>
                    {choice ? "正确位置" : "题目位置"} {correct}
                  </span>
                  {incorrect && <span>我的选择 {incorrect}</span>}
                </div>
              </div>
            )}
            {multiple && <b lang="en">{group.questions[0].prompt}</b>}
            {bank && <Options group={group} />}
          </div>
        )}
        <ol className="ielts-result-list">
          {rows.map(({ question, mark }) => (
            <li
              key={mark.id}
              value={mark.id}
              className={group.map && mark === focus ? "is-focused" : undefined}
            >
              <div>
                <div className="ielts-review-verdict">
                  <strong>第{mark.id}题</strong>
                  <span className={mark.correct ? "is-correct" : "is-incorrect"}>
                    {mark.correct ? "正确" : mark.answer?.trim() ? "错误" : "未作答"}
                  </span>
                  {!mark.correct && mark.reason !== "未作答" && <small>{mark.reason}</small>}
                  {group.map && (
                    <button
                      type="button"
                      aria-label={`在地图中定位第${mark.id}题`}
                      aria-pressed={mark === focus}
                      onClick={() => locate(mark.id)}
                    >
                      {mark === focus ? "已定位" : "地图定位"}
                    </button>
                  )}
                </div>
                {!multiple && <OriginalQuestion question={question} group={group} />}
                <div className="ielts-review-values">
                  <span>
                    我的答案 <b>{mark.answer?.trim() ? mark.answer : "未作答"}</b>
                  </span>
                  <span>
                    标准答案 <b>{mark.accepted.join(" / ")}</b>
                  </span>
                </div>
              </div>
              <div>
                {mark.evidence ? (
                  <blockquote lang="en">{mark.evidence}</blockquote>
                ) : (
                  <p>录音依据暂不可用</p>
                )}
                <p>中文解释：{explanation(mark) || "暂不可用"}</p>
                <div className="ielts-review-tools">
                  <label>
                    自选错因{" "}
                    <select
                      aria-label={`第${mark.id}题 自选错因`}
                      value={attempt.reflections?.[mark.id] || ""}
                      disabled={busy}
                      onChange={(event) => onReflect(mark.id, event.target.value)}
                    >
                      <option value="">未选择</option>
                      {["听不出", "词不认识", "跟丢", "定位错误"].map((cause) => (
                        <option key={cause} value={cause}>
                          {cause}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!choice &&
                    mark.accepted
                      .filter((word) => /^[a-z][a-z -]*$/i.test(word))
                      .map((word) => (
                        <Link
                          key={word}
                          to={`/englishWorld/words?englishWord=${encodeURIComponent(word)}&listeningAttempt=${attempt.id}`}
                        >
                          在词库查找并收集 {word}
                        </Link>
                      ))}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function IeltsReviewAnswers({ result, ...props }: Props) {
  const [mistakesOnly, setMistakesOnly] = useState(false);
  const marks = new Map(result.items.map((mark) => [mark.id, mark]));
  const mistakes = result.items.filter((mark) => !mark.correct).length;
  const unanswered = result.items.filter((mark) => !mark.answer?.trim()).length;
  const sections = props.attempt.material.sections
    .map(({ part, title, groups }) => ({
      part,
      title,
      groups: groups
        .map((group) => ({
          group,
          rows: group.questions.flatMap((question) => {
            const mark = marks.get(question.id);
            return mark && (!mistakesOnly || !mark.correct) ? [{ question, mark }] : [];
          }),
        }))
        .filter(({ rows }) => rows.length),
    }))
    .filter(({ groups }) => groups.length);
  return (
    <div className="ielts-review-answers" aria-label="答题解析">
      <p>错因由你自行选择，仅用于复盘，不改变首次成绩。</p>
      <nav aria-label="解析导航">
        {sections.map(({ part }) => (
          <button
            key={part}
            type="button"
            onClick={() => document.getElementById(`ielts-review-part-${part}`)?.scrollIntoView()}
          >
            Part {part}
          </button>
        ))}
        <span>
          错题 {mistakes - unanswered} · 未答 {unanswered}
        </span>
        <button
          type="button"
          aria-label="只看错题与未答"
          aria-pressed={mistakesOnly}
          disabled={!mistakes}
          onClick={() => setMistakesOnly(!mistakesOnly)}
        >
          只看错题与未答
        </button>
      </nav>
      {sections.map(({ part, title, groups }) => (
        <section key={part} id={`ielts-review-part-${part}`}>
          <h3 lang="en">
            Part {part} · {title}
          </h3>
          {groups.map(({ group, rows }, i) => {
            const previous = groups[i - 1]?.group;
            const continuation =
              group.kind === "single" &&
              previous?.kind === "single" &&
              group.instruction === previous.instruction;
            return (
              <ReviewGroup
                key={group.questions[0].id}
                {...props}
                group={group}
                rows={rows}
                showInstruction={!continuation}
              />
            );
          })}
        </section>
      ))}
    </div>
  );
}
