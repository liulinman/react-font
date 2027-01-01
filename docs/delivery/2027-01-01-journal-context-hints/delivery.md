# 英文日记 · 按需用词和手机续写

2027 年 1 月 1 日，确认在电脑、iPad、手机网页及 iPhone App 上开发并发布。每次仅在用户点击「获取建议」时，才把预览的当句和选词位置交给 AI。自动保存、预览和取消不调用 AI。保留原有日记和个人附件。手机仅续写普通段落，复杂稿只读。

[PRD](../../prd/writing/features/daily-journal/prd.md) · [原型](../../design/writing/daily-journal/context-hints/index.html) · [执行规格](../../../specs/015-journal-hints/spec.md) · [测试场景](../../testing/cases/writing/daily-journal.json)

联调采用合成内容与本地模型替身。开发时的 [浏览器复测](https://cloud.cypress.io/projects/hajrxe/runs/113)通过 22 项，包含本次新增的 5 项。iPhone 模拟器通过 6 项单元和 3 项界面测试。发布版本从当前线上代码分离，未合入跟本功能无关的学习进度、听力和雅思写作改动。未使用真实日记验证模型效果。线上状态以实际部署回执为准。
