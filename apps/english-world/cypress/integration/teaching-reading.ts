// Exercise the current admin review and received IELTS workflows with a real
// assignment. The personal build never exposes either of these entry points.
export function publishReviewedPaper() {
  cy.intercept("POST", "**/api/admin/reading-practices/*/publish").as("publishReviewed");
  cy.contains(".reading-workbench-footer button", "确认并发布", { timeout: 30000 })
    .should("be.enabled").click();
  cy.get("@publishReviewed.all").should("have.length", 0);
  cy.get(".ant-modal:visible").contains("button", "确认发布").click();
  cy.wait("@publishReviewed").then(({ request, response }) => {
    expect(request.body).to.include({ reviewed: true, confirmAll: true });
    expect(request.body.recipients.targetType).to.equal("all");
    expect(response?.body?.data?.status).to.equal("published");
  });
  cy.contains(".reading-workbench-footer button", "创建内容修订版").should("be.visible");
  cy.get(".reading-workbench-footer").contains("button", /^关\s*闭$/).click();
}

export function submitSharedAnswers(id: number, correct: number, count: number) {
  cy.intercept("POST", "**/api/reading-practices/" + id + "/submissions").as("submitShared");
  cy.contains("button", /^交卷$/).click();
  cy.contains("button", "确认交卷").click();
  cy.wait("@submitShared").then(({request, response}) => {
    expect(request.body.answers).to.have.length(count);
    expect(response?.body?.data).to.include({
      practiceId: id, correctCount: correct, total: count,
      score: Math.round(100 * correct / count),
    });
  });
  cy.get(".ielts-exam-status").should("contain", "考试已完成").and("contain", `答对 ${correct}/${count} 题`);
  cy.get(".ielts-exam-feedback").should("have.length", count);
}
