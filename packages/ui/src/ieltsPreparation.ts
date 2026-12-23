type Preparation = {
  source: string;
  status: string;
  requestedParts: number[];
  reviewedParts?: number;
  completedParts: number;
  audioProgress?: { completed: number; total: number };
};

// A full paper can have all of its text reviewed and still have no playable parts.
export function fullPaperProgress(material: Preparation) {
  const { requestedParts, completedParts, audioProgress } = material;
  const total = requestedParts.length;
  if (total !== 4 || material.status === "ready") return;

  const reviewed = material.reviewedParts ?? 0;
  if (reviewed < total) {
    const stage = material.source === "管理员原创材料" ? "材料审核" : "出题与审核";
    return {
      summary: `已审核 ${reviewed}/${total} 部分`,
      active: `${stage} Part ${requestedParts[reviewed]} / ${total}`,
    };
  }

  const clips = audioProgress ? `，已完成 ${audioProgress.completed}/${audioProgress.total} 段` : "";
  return {
    summary: `整卷审核通过 · 已配音 ${completedParts}/${total} 部分`,
    active: `整卷审核通过 · 配音 Part ${requestedParts[completedParts]} / ${total}${clips}`,
  };
}
