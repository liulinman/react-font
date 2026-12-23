import type { ComponentProps } from "react";
import { IeltsQuestions } from "./IeltsQuestions";
import { paperRows } from "./sheetLayout";
import type { Group } from "./types";

type PaperProps = Pick<
  ComponentProps<typeof IeltsQuestions>,
  "answers" | "onChange" | "active" | "onActive" | "disabled"
> & { groups: Group[] };

export function IeltsPartPaper({ groups, ...props }: PaperProps) {
  function column(items: Group[]) {
    return items.map((group, i) => {
      let range: [number, number] | undefined;
      let continuation = false;
      if (group.kind === "single") {
        const same = (other?: Group) =>
          other?.kind === "single" && other.instruction === group.instruction;
        continuation = same(items[i - 1]);
        if (!continuation && same(items[i + 1])) {
          let end = i + 1;
          while (same(items[end + 1])) end++;
          range = [group.questions[0].id, items[end].questions.at(-1)!.id];
        }
      }
      return (
        <IeltsQuestions
          group={group}
          key={group.questions[0].id}
          singleRange={range}
          hideHeading={continuation}
          {...props}
        />
      );
    });
  }
  return (
    <div className="ielts-paper" lang="en">
      {paperRows(groups).map(({ left, right, layout }) => (
        <div
          key={left[0].questions[0].id}
          className={`ielts-paper-row layout-${layout}`}
        >
          {layout === "map" ? (
            <>
              <div className="ielts-column ielts-diagram-column">
                <IeltsQuestions group={left[0]} mapSlot="diagram" {...props} />
              </div>
              <div className="ielts-column">
                <IeltsQuestions group={left[0]} mapSlot="answers" {...props} />
                {column(right || [])}
              </div>
            </>
          ) : (
            <>
              <div className="ielts-column">{column(left)}</div>
              {right && <div className="ielts-column">{column(right)}</div>}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
