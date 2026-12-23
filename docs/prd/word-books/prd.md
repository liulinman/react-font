# 复习册 PRD 入口

> 自 2026-12-22 起，个人学习 Web 不再提供复习手册。原有 Web 地址回到词库，历史数据保留。下文保留原版本需求，当前入口见[个人学习 Web](../settings/features/desktop-learning-nav/prd.md)。

## 正式功能目录（与索引同步）

> 当前研发范围：电脑端学生端与管理端，按本功能实际角色适用。移动端仅作历史范围保留，不纳入当前设计、研发与验收；混合条款中的电脑端、业务及数据保护要求继续有效。历史“后续适配移动端”等计划不再默认启动。

### 主要功能

- [单词与知识速读复习册](features/word-book/prd.md)（`word-books/word-book`）

### 跨模块关联

- [笔记统一阅读展示](../notes/features/readable-notes/prd.md)（`notes/readable-notes`，只维护一份正文）
- [电脑端学习导航精简与名称统一](../settings/features/desktop-learning-nav/prd.md)（`settings/desktop-learning-nav`，只维护一份正文）


模块 ID：`word-books`。范围：复习册创建、阅读、管理、知识整理和打印。

## 当前需求来源

- [单词与知识速读复习册](features/word-book/prd.md)（需求命名空间：`word-books/word-book`）。

## 覆盖边界与维护

当前状态：已有局部 PRD，模块整体需求尚未确认完整。
模块范围清单只是分类，不新增验收要求，不代表功能已完成或测试已通过。执行测试时必须盘点各来源的全部适用条款、验收标准和决策补充，缺失需求单独报告。
不同功能 PRD 相互补充；只有明确的修订声明才能覆盖旧条款，不能单纯以日期新旧替代。
当前研发仅电脑端学生端与管理端；移动端原需求仅属历史范围，不纳入当前验收；跨模块用例引用同一需求来源并在执行时去重。
新需求在本入口补充或加入 `features/<feature>/prd.md` 并登记上级 `index.json`；不得在交付或历史目录继续维护另一份正文。

[返回全部模块](../README.md)
