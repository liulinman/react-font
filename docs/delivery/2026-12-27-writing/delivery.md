# Web 写作开发记录

2026-12-27 · 两仓工作树均在 `mvp1.0`，尚未推送或发布。[原始范围](request.md) · [交互设计](../../design/writing/ielts-writing/design.md) · [业务需求](../../prd/writing/prd.md) · [实现约定](../../../specs/013-writing/spec.md) · [覆盖明细](traceability.json)

## 进入页面

从个人学习侧栏「写作」进入雅思写作或英文日记。雅思支持学术类小作文、大作文和两篇模拟。网站小作文生成分组柱状图。自带题可上传或粘贴题图，或提供完整数据表。只有图片可以开考，文字模型需另有可读数据才能批改。网站出题会发送所选题型和可选主题，批改另行授权，默认仅保存原稿。

| 任务 | 浏览器实测截图 |
|---|---|
| 看题与开考 | [电脑准备](evidence/prepare-full-desktop.png) · [平板预览](evidence/prepare-tablet.png) |
| 计时与写作 | [横屏](evidence/exam-landscape.png) · [竖屏](evidence/exam-portrait.png) |
| 复盘与隐私 | [四项反馈](evidence/feedback-landscape.png) · [切换账号后](evidence/account-changed.png) |
| 按日期记事 | [电脑日记](evidence/journal-desktop.png) · [平板日记](evidence/journal-tablet.png) |

截图中的题目、批改和个人内容来自合成测试。图表截图里保留了触发失败的测试主题，以检查换题失败后旧图是否可用。

## 关键保护

- 同一账号至多一份未交卷练习。提前交卷、自动收卷和迟到的保存共同核对服务器截止时刻及版本。离线时请保留页面。未同步文字只在当前页内存里，强制关闭不能保证恢复。
- 切回页面核对当前账号，暂时登录失效会遮蔽草稿，原账号可重验。确认已切换账号后清除旧页内容。撤回 AI 授权须等服务器确认，若断网直到到时仍未成功，仍按最后确认的授权收卷。
- 评分只接收相应作文及必要题材，记录原文证据与改法。对缺项、伪造引用及文字里的异常分数提示拒绝采纳。重写会新建独立副本。日记一日一篇，删除后保留版本标记，清空内容。
- 估分算法与数字展示默认关闭的条件已写入[配置说明](../../../apps/docs/content/reference/configuration.md#writing-review)。当前先提供四项试用反馈。缺少人工判分样本时，不以自动化样例替代校准。

## 验证

| 层次 | 实际结果 |
|---|---|
| Web | 定向 Vitest 72 项通过。生产构建和 PWA 清单验证通过。ESLint 零错误，路由文件原有 Fast Refresh 提示仍在 |
| 服务端 | 写作与请求体 Jest 36 项、离线校准分析工具 2 项通过。Nest 构建及私有 PRD 站生成通过 |
| 隔离接口 | 真实账号会话、本地 HTTP、MySQL 及工作进程。核心与写作共 12 项通过，包含冲突、到期、越权、部分失败重试和加权取整。外部供应商仅用本地替身 |
| 公开文档 | 25 篇检查和构建通过。Playwright 校对了 React 状态、幂等、配置和更新记录四个页面。正式 PRD 目录同步和 98 份正文检查通过 |
| 触控模拟 | Chromium 从 820 × 1180 触控选题和输入，切换为 1180 × 450 受限高度，交卷按钮仍可触达。Esc 取消后输入保留，切换账号时隐藏原稿。[本次记录](evidence/browser-touch.json) |

交叉审查发现登录失效、撤回授权及反馈正文透露数字分数三个缺口，均补保护与回归测试。构建保留了项目已有的依赖数据版本及大包提示。浏览器测试不代表实体 iPad 及外部模型质量已验收。

## 发布准备

如后续授权上线，先在目标库执行后端的 `migrations/create-writing.sql` 与 `migrations/create-writing-journal.sql`，再启用后端和 Web。沿用现有用户、DeepSeek 配置和额度。保持 `WRITING_SCORE_CALIBRATED=false`，待授权的人工分项和重复评分通过校准后再评估开启。工具见后端 `scripts/writing-calibration.md`。回滚旧服务时保留两张新增表，避免丢失学习记录。本次未接触线上数据。

## 浏览器验收与后续核验

| 本地记录 | Cloud | 执行结果与复核 |
|---|---|---|
| [首轮分析](../../../test-results/prd/2026-12-27T09-54-11-382Z-86f46d9b/analysis.md) | [100](https://cloud.cypress.io/projects/hajrxe/runs/100) | 2/5。平板选题时发生页面热重载。作文与日记短时异常未稳定触发手动重试 |
| [第二轮分析](../../../test-results/prd/2026-12-27T09-56-28-372Z-10d87b6c/analysis.md) | [101](https://cloud.cypress.io/projects/hajrxe/runs/101) | 5/5。冻结页面文件，延长网络故障至警告可见，保留保存与回读断言。视频与截图已上传，Test Replay 因低速中断 |
| [最终 HTML](../../../test-results/prd/2026-12-27T10-00-41-594Z-02865174/report.html) · [最终分析](../../../test-results/prd/2026-12-27T10-00-41-594Z-02865174/analysis.md) | [102](https://cloud.cypress.io/projects/hajrxe/runs/102) | 7/7。再验损坏图片、附件隔离及删除、跨账号日记和旧版本。全部 9 份媒体上传完成 |

PRD 运行器记录 41 条中 21 条有已通过的浏览器绑定，20 条仍待完整证据，0 条执行失败，因覆盖未齐返回 2。部分待核验项有单元或集成证据，例如到期并发、撤回授权、数字门槛、跨午夜和登录重验。它们未计入浏览器通过数。人工复核覆盖 10 个场景的对应关系，详见[场景与用例映射](traceability.json)，不据此宣称全量验收通过。

每轮结果、分析与文件摘要在 [交付清单](delivery.json) 中。原始报告保存在本机测试目录，未单独备份到长期存储。前后端均含未提交的新增文件，工作树摘要与 Git 基线分开记录。
