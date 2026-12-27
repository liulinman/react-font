# English World 产品需求唯一入口

> 2026-12-26 个人学习 Web 的现行入口、选词与复习交互见[导航修订 AC-15 至 AC-24](settings/features/desktop-learning-nav/prd.md)。旧名称仅用于对应历史版本。

前端、后端与 AI 测试共同使用本目录中的 PRD。模块索引为 [index.json](index.json)，本目录于 2026-10-28 统一整理。

## 个人学习 Web · 2026-12-23

**先看[个人学习 Web 功能与导航](settings/features/desktop-learning-nav/prd.md)**。这张表按学习任务列出电脑和 iPad 的实际入口、主要操作和对应需求。核对依据为本地 `mvp1.0` 前后端和 12 月 22 日的界面走查，未核验线上版本。

| 学习任务 | 当前入口与边界 |
|---|---|
| 收词和练词 | [词库列表](vocabulary/features/dictionary-workspace/prd.md)保留查词、编辑、下载和选词。可[批量导入](vocabulary/features/bulk-import/prd.md)，从今天、词库或记忆地图进入[记忆与听写](review/features/learning-session/prd.md)。 |
| 阅读和复盘 | [自主练习与雅思考试](reading/features/unified-workspace/prd.md)分别用于生成练习和单篇限时作答。[好题收藏](vocabulary/features/browser-reading-extension/prd.md)独立重做插件收藏的单题，有可用链接时可回到原文章。 |
| 听力 | [场景听力](review/features/ai-listening/prd.md)用词库选词练听力填空。[雅思听力](review/features/ielts-listening/prd.md)按材料训练或模拟。 |
| 整理和回顾 | [知识笔记](notes/features/knowledge-notes/prd.md)保留原文与编辑保护。[覆盖统计和数据统计](vocabulary/features/word-statistics/prd.md)分别反映重复写入和词库积累。 |

个人学习站不提供教师发题、文章精读或复习手册，出题不再使用 GPT-5.6。历史材料、已存题目和其他角色的规则保留。新增的选词记忆、批量导入、统计三份正文是**现状核对稿**。用户已确认的范围、实现细节和待确认问题见[本轮核对记录](maintenance/2026-12-23-personal-web.md)。

## 写作 · 2026-12-27

[写作](writing/prd.md)提供[雅思写作（学术类）](writing/features/ielts-writing/prd.md)和[英文日记](writing/features/daily-journal/prd.md)。雅思写作支持网站出题与自带题目、计时和评分。数字估分在完成样文校准后开放。日记独立保存。

## 模块索引

| ID | 模块 | 当前需求状态 |
|---|---|---|
| `auth` | [登录与权限](auth/prd.md) | 已有局部正式 PRD，模块整体基线待补齐 |
| `vocabulary` | [词库与导入](vocabulary/prd.md) | 已有局部 PRD，待确认模块整体完整性 |
| `review` | [学习与复习](review/prd.md) | 已有局部 PRD，待确认模块整体完整性 |
| `context` | [语境练习](context/prd.md) | 已有局部 PRD，待确认模块整体完整性 |
| `reading` | [阅读练习](reading/prd.md) | 已有局部 PRD，待确认模块整体完整性 |
| `intensive-reading` | [精读](intensive-reading/prd.md) | 个人学习 Web 已移除，旧链接转自主练习，历史条款保留 |
| `writing` | [写作](writing/prd.md) | 学术类雅思写作、试用反馈和独立日记 |
| `notes` | [知识笔记](notes/prd.md) | 已有局部 PRD，待确认模块整体完整性 |
| `word-books` | [复习册](word-books/prd.md) | 个人学习 Web 已移除，旧链接转词库，历史条款保留 |
| `notifications` | [通知与公告](notifications/prd.md) | 已有局部 PRD，待确认模块整体完整性 |
| `settings` | [设置与站点](settings/prd.md) | 已有局部正式 PRD，模块整体基线待补齐 |
| `classroom` | [教师端与课堂](classroom/prd.md) | 首期草案，待确认 |

## 其他跨模块需求与历史范围

- [教师端课堂与阅读作业](classroom/features/teacher-classroom/prd.md)：独立教师 Web 应用、邀请入班和课堂阅读作业，草案待确认。个人学习站未开放教师发题。

- [雅思听力题型与模拟练习](review/features/ielts-listening/prd.md)：四部分场景、六类题型、填空与地图、考试规则及现有资源盘点；个人学习 Web 范围含 iPad，验收与发布状态另查交付记录。

- [管理端产品需求模块](settings/features/prd-browser/prd.md)：管理端独立入口，管理员登录后用 VitePress 浏览正式 PRD，首期桌面只读。

- [AI 词条校验、场景听力与语音服务管理](review/features/ai-listening/prd.md)：DeepSeek 校验与场景生成、豆包发音、管理端双服务配置；主模块 review，关联 vocabulary/context/settings。

## 目录约定

- `<module>/prd.md`：该模块当前入口、适用需求来源和覆盖缺口。
- `<module>/features/<feature>/prd.md`：正式需求正文；同目录保留决策与交互补充。
- `index.json`：稳定模块 ID、功能与主要/关联模块的映射，供后续自动化使用。
- `migration.json`：旧地址、新地址和迁移前摘要，方便追踪。

## 需求与版本规则

1. 新建、修改需求只在本目录维护；版本历史交给 Git。旧地址仅为迁移跳转，不再保留另一份正文。
2. 每个模块可包含多个独立功能的有效 PRD。模块入口必须列全，不能把最新日期的一份局部需求当作整个产品基线。
3. 保留原 FR/AC 编号；引用时增加命名空间，例如 `reading/add-recipients/AC-01`，防止不同 PRD 的 AC-01 混淆。没有原编号的要求后续需先建立来源映射，不能在迁移中擅改原文。
4. 不同功能相互补充；同一条款只有明确记录批准的修订才能覆盖。遇到冲突先记录待决，不擅自选最新文本。
5. `final` 是源文档的需求状态，不等于已实现、已部署或测试通过。模块需求不完整时全量报告必须显示缺口。
6. 个人学习 Web 覆盖电脑和 iPad 浏览器，管理端维持电脑范围。手机和原生应用条款保留供追溯。跨模块 Case 以稳定 ID 去重。
7. 设计、架构、实施计划和交付记录仍留在各自目录，通过链接引用本目录；评审稿与源码快照是历史证据，不作为当前需求。

## 测试关联

测试用例继续在 [docs/testing](../testing/README.md) 管理，Case 应引用这里的 PRD 路径及需求编号。后续 AI 测试流程从本索引选择模块，读取其正式需求和决策补充；不能仅扫描已有测试脚本推算需求覆盖。

本次为需求文档治理，不改变实现、测试或上线状态；验收能力以实际执行器和本次运行证据为准。

## 统一格式与历史范围

> 设备范围以明确修订为准。2026-12-22 用户将 iPad 浏览器纳入个人学习 Web。下层旧文档中的“仅电脑端”“移动端仅作历史范围”不排除本次明确纳入的 iPad 浏览器。其余业务规则、账号隔离与历史数据保护继续适用。

正文按背景目标、角色与端、范围、流程、功能、规则状态、权限异常、非功能、验收、来源决策组织；按实际内容合并章节，不虚构缺失规则。原 FR/AC 编号与后续覆盖修订保留，需求状态不等于研发/验收/部署状态。

整理核对与缺口见 [维护记录](maintenance/2026-10-28-prd-unification.md)，该记录不是另一份产品需求。
