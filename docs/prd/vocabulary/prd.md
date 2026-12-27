# 词库与导入 PRD 入口

> 2026-12-26 个人学习 Web 的现行入口、选词与复习交互见[导航修订 AC-15 至 AC-24](../settings/features/desktop-learning-nav/prd.md)。旧名称仅用于对应历史版本。

## 正式功能目录（与索引同步）

> **个人学习 Web · 2026-12-23**　个人版保留词库、查词、导入、下载、统计和选词练习。制作手册已移除。批量导入和插件单条收词的重复处理规则不同。个人学习站覆盖电脑及 iPad 浏览器，管理端仍按电脑范围。手机与原生应用条款仅作历史参考。

### 主要功能

- [单词 MCP 与授权管理](features/mcp-access/prd.md)（`vocabulary/mcp-access`）
- [桌面词典式词库与文档式知识笔记](features/dictionary-workspace/prd.md)（`vocabulary/dictionary-workspace`）
- [Chrome 阅读查词、网页引用、段落练习与好题收藏](features/browser-reading-extension/prd.md)（`vocabulary/browser-reading-extension`，关联阅读练习。0.4.2 区分账号授权和站点开关。0.4.1 优化跨句推断和出题复核，使用 Flash 普通模式，放宽判断题的引用要求，目标 IELTS 阅读 6.5–7）
- [单词复习资料下载](features/word-review-download/prd.md)（`vocabulary/word-review-download`）
- [个人词库批量导入](features/bulk-import/prd.md)（`vocabulary/bulk-import`，现状核对稿）
- [词库覆盖与学习数据统计](features/word-statistics/prd.md)（`vocabulary/word-statistics`，现状核对稿）

### 跨模块关联

- [薄弱词语境修复闭环](../review/features/weak-word-repair/prd.md)（`review/weak-word-repair`，只维护一份正文）
- [可解释词汇掌握轨迹](../review/features/word-journey/prd.md)（`review/word-journey`，只维护一份正文）
- [长笔记编辑与独立知识笔记](../notes/features/knowledge-notes/prd.md)（`notes/knowledge-notes`，只维护一份正文）
- [单词与知识速读复习册](../word-books/features/word-book/prd.md)（`word-books/word-book`，个人 Web 历史范围）
- [统一阅读工作区与体验整改](../reading/features/unified-workspace/prd.md)（`reading/unified-workspace`，只维护一份正文）
- [笔记统一阅读展示](../notes/features/readable-notes/prd.md)（`notes/readable-notes`，只维护一份正文）
- [AI 词条校验、场景听力与语音服务管理](../review/features/ai-listening/prd.md)（`review/ai-listening`，只维护一份正文）
- [雅思听力题型与模拟练习](../review/features/ielts-listening/prd.md)（`review/ielts-listening`，AI 原创、六题型与单部分/全套模拟；已授权研发，个人学习 Web 适用 iPad 修订，发布状态另查交付记录）
- [个人学习 Web 功能与导航（电脑和 iPad）](../settings/features/desktop-learning-nav/prd.md)（`settings/desktop-learning-nav`）
- [精读词库浮动卡片](../intensive-reading/features/word-card/prd.md)（`intensive-reading/word-card`，个人 Web 历史范围）
- [个人选词记忆与听写](../review/features/learning-session/prd.md)（`review/learning-session`，现状核对稿）

模块 ID：`vocabulary`。范围：词条查询、编辑、筛选、批量操作、AI 词条和导入。

## 当前需求来源

已有词库、查词插件、下载与授权等功能正文。批量导入和统计为现状核对稿，模块基线仍待补齐。不得根据页面或已有测试推定完整需求。

## 跨模块需求

- [薄弱词语境修复闭环](../review/features/weak-word-repair/prd.md)，主要归属 `review`；选择本模块时也需检查相关验收项。
- [可解释词汇掌握轨迹](../review/features/word-journey/prd.md)，主要归属 `review`；选择本模块时也需检查相关验收项。
- [长笔记编辑与独立知识笔记](../notes/features/knowledge-notes/prd.md)，主要归属 `notes`；选择本模块时也需检查相关验收项。
- [单词与知识速读复习册](../word-books/features/word-book/prd.md)，主要归属 `word-books`。个人 Web 仅核对入口移除、历史数据与权限保护。

## 设计参考

下列设计作为补充线索，不代表已经形成完整 PRD：

- [2026-07-16-word-library-query-pagination-consistency-design.md](../../superpowers/specs/2026-07-16-word-library-query-pagination-consistency-design.md)
- [2026-07-28-bulk-import-shared-source-upload-design.md](../../superpowers/specs/2026-07-28-bulk-import-shared-source-upload-design.md)

## 本次用户确认的补充

- [统一阅读工作区与体验整改](../reading/features/unified-workspace/prd.md)（`reading/unified-workspace`，2026-10-20 用户确认）。

- [AI 词条校验、场景听力与语音服务管理](../review/features/ai-listening/prd.md)（`review/ai-listening`，2026-10-22 用户确认；含管理员双服务管理、桌面与移动学习）。

## 覆盖边界与维护

当前状态：已有局部 PRD，模块整体需求尚未确认完整。
模块范围清单只是分类，不新增验收要求，不代表功能已完成或测试已通过。执行测试时必须盘点各来源的全部适用条款、验收标准和决策补充，缺失需求单独报告。
不同功能 PRD 相互补充；只有明确的修订声明才能覆盖旧条款，不能单纯以日期新旧替代。
设备范围见本页开头。历史条款中的业务规则与数据保护继续有效。跨模块用例引用同一需求来源，执行时去重。
新需求在本入口补充或加入 `features/<feature>/prd.md` 并登记上级 `index.json`；不得在交付或历史目录继续维护另一份正文。

- [单词 MCP 与授权管理](../vocabulary/features/mcp-access/prd.md)（`vocabulary/mcp-access`，2026-10-26，含权限、预览确认及幂等）。

- [桌面词典式词库与文档式知识笔记](../vocabulary/features/dictionary-workspace/prd.md)（2026-10-27 用户确认；仅桌面呈现修订）。

[返回全部模块](../README.md)
