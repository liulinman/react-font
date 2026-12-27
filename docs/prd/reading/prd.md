# 阅读练习 PRD 入口

> 2026-12-26 个人学习 Web 的现行入口、选词与复习交互见[导航修订 AC-15 至 AC-24](../settings/features/desktop-learning-nav/prd.md)。旧名称仅用于对应历史版本。

## 正式功能目录（与索引同步）

> **个人学习 Web · 2026-12-23**　个人版分别提供自主练习、雅思考试和好题收藏。教师发题、接收人、课堂和管理端流程保留其原有角色范围，不作为个人版菜单或必经步骤。个人学习站覆盖电脑及 iPad 浏览器，管理端仍按电脑范围。手机与原生应用条款仅作历史参考。

### 主要功能

- [已发布阅读练习追加接收人](features/add-recipients/prd.md)（`reading/add-recipients`）
- [阅读练习完成情况与成绩分析](features/analytics/prd.md)（`reading/analytics`）
- [统一阅读工作区与体验整改](features/unified-workspace/prd.md)（`reading/unified-workspace`）
- [学生练习列表移除与恢复](features/personal-removal/prd.md)（`reading/personal-removal`）
- [阅读练习句子填空](features/sentence-completion/prd.md)（`reading/sentence-completion`）
- [AI 检查并修复与问题定位](features/ai-review-repair/prd.md)（`reading/ai-review-repair`）
- [收到练习使用雅思工作区](features/received-ielts-workspace/prd.md)（`reading/received-ielts-workspace`）
- [管理员永久删除阅读练习](features/permanent-deletion/prd.md)（`reading/permanent-deletion`）
- [Web材料自动处理与集中审核](features/automatic-review/prd.md)（`reading/automatic-review`）
- [Web新建练习界面](features/creation-ui/prd.md)（`reading/creation-ui`）

### 跨模块关联

- [Chrome 阅读查词、网页引用、段落练习与好题收藏](../vocabulary/features/browser-reading-extension/prd.md)（`vocabulary/browser-reading-extension`，0.4.0 用户确认，Web 复习入口为「阅读练习 → 好题收藏」）
- [教师端课堂与阅读作业](../classroom/features/teacher-classroom/prd.md)（`classroom/teacher-classroom`，草案）
- [个人学习 Web 功能与导航（电脑和 iPad）](../settings/features/desktop-learning-nav/prd.md)（`settings/desktop-learning-nav`）

模块 ID：`reading`。范围：管理员导入、编辑、审核、发布、接收人、学生作答、解析和成绩分析。

## 当前需求来源

- [已发布阅读练习追加接收人](features/add-recipients/prd.md)（需求命名空间：`reading/add-recipients`）。
- [阅读练习完成情况与成绩分析](features/analytics/prd.md)（需求命名空间：`reading/analytics`）。

- [学生练习列表移除与恢复](features/personal-removal/prd.md)（`reading/personal-removal`，2026-10-20 用户确认）。

- [阅读练习句子填空](features/sentence-completion/prd.md)（`reading/sentence-completion`，2026-10-21 用户截图确认）。

- [AI 检查并修复与问题定位](features/ai-review-repair/prd.md)（`reading/ai-review-repair`，2026-10-21 用户批准）。

- [收到练习使用雅思工作区](features/received-ielts-workspace/prd.md)（`reading/received-ielts-workspace`，2026-10-21 用户截图要求替换）。

- [管理员永久删除](features/permanent-deletion/prd.md)（`reading/permanent-deletion`，2026-10-22 用户批准）。

- [Web材料自动处理与集中审核](features/automatic-review/prd.md)（`reading/automatic-review`，2026-10-22 用户确认仅Web端）。

- [Web新建练习界面](features/creation-ui/prd.md)（`reading/creation-ui`，2026-10-22 用户批准）。

## 设计参考

下列设计作为补充线索，不代表已经形成完整 PRD：

- [2026-10-12-shared-ai-reading-practice-design.md](../../superpowers/specs/2026-10-12-shared-ai-reading-practice-design.md)

## 本次用户确认的补充

- 2026-12-22 [阅读工作区](features/unified-workspace/prd.md)分开个人练习、单篇考试和好题收藏，保留已收藏内容和旧链接。

- [统一阅读工作区与体验整改](features/unified-workspace/prd.md)（`reading/unified-workspace`，2026-10-20 用户确认）。
- 2026-11-11 用户确认电脑端「阅读练习」改用侧栏并列子菜单，见同功能 AC-11、AC-12。

## 覆盖边界与维护

当前状态：已有局部 PRD，模块整体需求尚未确认完整。
模块范围清单只是分类，不新增验收要求，不代表功能已完成或测试已通过。执行测试时必须盘点各来源的全部适用条款、验收标准和决策补充，缺失需求单独报告。
不同功能 PRD 相互补充；只有明确的修订声明才能覆盖旧条款，不能单纯以日期新旧替代。
设备范围见本页开头。历史条款中的业务规则与数据保护继续有效。跨模块用例引用同一需求来源，执行时去重。
新需求在本入口补充或加入 `features/<feature>/prd.md` 并登记上级 `index.json`；不得在交付或历史目录继续维护另一份正文。

## 2026-11-03 审核阻断恢复补充

[Web材料自动处理与集中审核](features/automatic-review/prd.md)新增FR09–12/AC09–11：同源判断题契约、原稿文字核实、重检去重和明确处理出口。

[返回全部模块](../README.md)
