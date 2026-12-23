# 登录与权限 PRD 入口

## 正式功能目录（与索引同步）

> **个人学习 Web · 2026-12-23**　注册和登录的图形验证码、账号安全及找回密码分别按账号需求核对。个人学习站覆盖电脑及 iPad 浏览器，管理端仍按电脑范围。手机与原生应用条款仅作历史参考。

### 主要功能

- [桌面注册登录与账号安全重构](features/account-access/prd.md)（`auth/account-access`）

### 跨模块关联

- [统一阅读工作区与体验整改](../reading/features/unified-workspace/prd.md)（`reading/unified-workspace`，只维护一份正文）
- [单词 MCP 与授权管理](../vocabulary/features/mcp-access/prd.md)（`vocabulary/mcp-access`，只维护一份正文）
- [Freewing品牌名称与Logo统一](../settings/features/freewing-brand/prd.md)（`settings/freewing-brand`，只维护一份正文）
- [知识笔记 MCP 与确认归档](../notes/features/mcp-notes/prd.md)（`notes/mcp-notes`，授权能力及本人数据访问关联；正文只维护一份）。
- [教师端课堂与阅读作业](../classroom/features/teacher-classroom/prd.md)（`classroom/teacher-classroom`，草案）
- [个人学习 Web 功能与导航（电脑和 iPad）](../settings/features/desktop-learning-nav/prd.md)（`settings/desktop-learning-nav`）

模块 ID：`auth`。范围：登录、退出、会话和访问控制。

## 当前需求来源

已有以下功能级正式 PRD；尚无确认完整的模块基线，不得根据页面或测试推定模块需求完整。

## 本次用户确认的补充

- [统一阅读工作区与体验整改](../reading/features/unified-workspace/prd.md)（`reading/unified-workspace`，2026-10-20 用户确认）。

## 覆盖边界与维护

当前状态：已有局部正式 PRD，模块整体基线仍待补齐。
模块范围清单只是分类，不新增验收要求，不代表功能已完成或测试已通过。执行测试时必须盘点各来源的全部适用条款、验收标准和决策补充，缺失需求单独报告。
不同功能 PRD 相互补充；只有明确的修订声明才能覆盖旧条款，不能单纯以日期新旧替代。
设备范围见本页开头。历史条款中的业务规则与数据保护继续有效。跨模块用例引用同一需求来源，执行时去重。
新需求在本入口补充或加入 `features/<feature>/prd.md` 并登记上级 `index.json`；不得在交付或历史目录继续维护另一份正文。

- [单词 MCP 与授权管理](../vocabulary/features/mcp-access/prd.md)（`vocabulary/mcp-access`，2026-10-26，含权限、预览确认及幂等）。

## 本轮功能需求

- [桌面注册登录与账号安全重构](features/account-access/prd.md)：2026-11-26 修订后，使用用户名、密码和图形验证码直接注册，邮件验证码仅用于找回已绑定邮箱的账号。

[返回全部模块](../README.md)
