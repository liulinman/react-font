describe("english-world login input layout", () => {
  beforeEach(() => {
    cy.intercept("POST", "/api/user/getCurrentUser", {
      code: 4001,
      message: "未登录",
      data: null,
    });
    cy.intercept("POST", "/api/user/captcha", {
      code: 200,
      data: {
        captchaId: "mock-captcha",
        imageDataUrl:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP/QAAAAASUVORK5CYII=",
        expiresIn: 120,
      },
    });
  });

  for (const [width, height] of [[768, 1024], [820, 1180], [1024, 768]]) {
    it(`keeps the form usable at ${width}×${height}`, () => {
      cy.viewport(width, height);
      cy.visit("/login");
      cy.get(".companion").should("be.visible");
      cy.get(".desktop-login").should(($login) => {
        expect($login[0].scrollWidth).not.to.be.greaterThan(width);
      });
      cy.get(".form-column button, .form-column input").each(($control) => {
        expect($control[0].getBoundingClientRect().height).to.be.at.least(44);
      });
      cy.contains("button", "注册账号").click();
      cy.get('[data-cy="register-submit"]').should(($submit) => {
        expect($submit[0].getBoundingClientRect().bottom).to.be.at.most(height);
      });
      cy.contains("button", "登录账号").click();
      cy.contains("button", "忘记密码？").click();
      cy.contains("button", "返回登录").should("be.visible");
    });
  }

  it("keeps the focused input border visible while typing", () => {
    cy.visit("/login");
    cy.get(".brand-art").should(
      "have.attr",
      "src",
      "/brand/freewing-logo-transparent.png",
    );
    cy.get(".companion").should("be.visible");
    cy.get(".companion").then(($brand) => {
      cy.get(".form-column").then(($form) => {
        expect($brand[0].getBoundingClientRect().right).to.be.lessThan(
          $form[0].getBoundingClientRect().left,
        );
      });
    });
    cy.get('[data-cy="login-username"]').type("tester");

    cy.get('[data-cy="login-username"]').should(($username) => {
      const styles = window.getComputedStyle($username[0]);
      expect(styles.borderStyle).to.equal("solid");
      const probe = $username[0].ownerDocument.createElement("span");
      probe.style.color = styles.getPropertyValue("--ew-accent");
      expect(styles.borderColor).to.equal(probe.style.color);
      expect(styles.backgroundColor).not.to.equal("rgba(0, 0, 0, 0)");
    });

    cy.get('[data-cy="login-username"]').then(($username) => {
      cy.get('[data-cy="login-password"]').then(($password) => {
        const usernameRect = $username[0].getBoundingClientRect();
        const passwordRect = $password[0].getBoundingClientRect();
        expect(passwordRect.top).to.be.greaterThan(usernameRect.bottom);
      });
    });
  });
});
