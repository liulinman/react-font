# 练习结果的阅读顺序

2026-12-17 · 0.4.0 原型 r04c · 仅细化提交后的视觉与排版

[打开结果示例](prototype/index.html) · [从文章开始](prototype/index.html#article) · [上一版](../r04b/design.md) · [需求 FR-21 与 AC-19](../../../../../prd/vocabulary/features/browser-reading-extension/prd.md)

用户希望优化第三段练习结果的样式。原型默认用 C 和 FALSE 演示一对一错，试题与评分标准沿用前版。默认展示的答案为本地示意数据。

- 题号和题型在左，查看原文依据的操作在右。题目之间用细线分开，解析不再穿插操作链接。
- 答对时只展示一次选项。答错时分别标出「你的答案」与「正确答案」，文字、图标、颜色同时区分。判断题在空间足够时并排，长单选项按行展示。
- 「看依据」点亮对应原文，再次点击清除。收起、重新查看与继续阅读沿用原来的操作。

[截图同一组答案](screenshots/review.png) · [原文定位](screenshots/evidence.png) · [长选项](screenshots/incorrect.png) · [窄窗口](screenshots/results-390.png) · [宽窗口](screenshots/results-1320.png)

浏览器原型复核覆盖 320、390、536、660、661 和 1320 像素窗口。初检发现旧布局把英文答案挤成竖排，移除冲突样式后复查了各区块纵向顺序及换行。以三组示例验证成绩、定位、收起恢复和键盘操作。未使用正式插件或在线出题服务。
