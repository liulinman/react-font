# 学习与复习 PRD 入口

> 2026-12-26 个人学习 Web 的现行入口、选词与复习交互见[导航修订 AC-15 至 AC-24](../settings/features/desktop-learning-nav/prd.md)。旧名称仅用于对应历史版本。

## 正式功能目录（与索引同步）

> **个人学习 Web · 2026-12-23**　选词记忆含听写。场景听力按词练习，雅思听力按材料训练或模拟。记忆地图与旧复习书签的去向不同。个人学习站覆盖电脑及 iPad 浏览器，管理端仍按电脑范围。手机与原生应用条款仅作历史参考。

### 主要功能

- [薄弱词语境修复闭环](features/weak-word-repair/prd.md)（`review/weak-word-repair`）
- [可解释词汇掌握轨迹](features/word-journey/prd.md)（`review/word-journey`）
- [AI 词条校验、场景听力与语音服务管理](features/ai-listening/prd.md)（`review/ai-listening`）
- [雅思听力题型与模拟练习](features/ielts-listening/prd.md)（`review/ielts-listening`，AI 原创、豆包 3.0 英式配音、六题型与单部分/全套模拟，已授权研发，个人学习 Web 适用 iPad 修订，发布状态另查交付记录）
- [个人选词记忆与听写](features/learning-session/prd.md)（`review/learning-session`，现状核对稿）

### 跨模块关联

- [笔记统一阅读展示](../notes/features/readable-notes/prd.md)（`notes/readable-notes`，只维护一份正文）
- [个人学习 Web 功能与导航（电脑和 iPad）](../settings/features/desktop-learning-nav/prd.md)（`settings/desktop-learning-nav`，只维护一份正文）
- [个人词库批量导入](../vocabulary/features/bulk-import/prd.md)（`vocabulary/bulk-import`，现状核对稿）
- [词库覆盖与学习数据统计](../vocabulary/features/word-statistics/prd.md)（`vocabulary/word-statistics`，现状核对稿）

模块 ID：`review`。范围：今日复习、学习会话、提交恢复、薄弱词和记忆地图。

## 当前需求来源

- [薄弱词语境修复闭环](features/weak-word-repair/prd.md)（需求命名空间：`review/weak-word-repair`）。
- [可解释词汇掌握轨迹](features/word-journey/prd.md)（需求命名空间：`review/word-journey`）。

- [AI 词条校验、场景听力与语音服务管理](features/ai-listening/prd.md)（`review/ai-listening`，2026-10-22 用户确认；含管理员双服务管理、桌面与移动学习）。
- 2026-11-04雅思听力新增FR17–20/AC15–18：按Part变化题组、地图事实多样性及本人近期避重，用户批准研发；实现、验收与上线分别取证。

## 设计参考

下列设计作为补充线索，不代表已经形成完整 PRD：

- [2026-06-26-recite-short-review-loop-design.md](../../superpowers/specs/2026-06-26-recite-short-review-loop-design.md)

## 覆盖边界与维护

当前状态：已有局部 PRD，模块整体需求尚未确认完整。
模块范围清单只是分类，不新增验收要求，不代表功能已完成或测试已通过。执行测试时必须盘点各来源的全部适用条款、验收标准和决策补充，缺失需求单独报告。
不同功能 PRD 相互补充；只有明确的修订声明才能覆盖旧条款，不能单纯以日期新旧替代。
设备范围见本页开头。历史条款中的业务规则与数据保护继续有效。跨模块用例引用同一需求来源，执行时去重。
新需求在本入口补充或加入 `features/<feature>/prd.md` 并登记上级 `index.json`；不得在交付或历史目录继续维护另一份正文。

[返回全部模块](../README.md)
