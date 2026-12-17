# 从好题收藏回到原文章

0.4.0 · r04e · 2026-12-17

[网站收藏列表](prototype/website.html) · [插件收藏](prototype/index.html) · [需求与验收](../../../../../prd/vocabulary/features/browser-reading-extension/prd.md) · [实现复核](../../../../../../specs/007-browser-reading-extension/revisions/r04/review.md)

- 在[收藏列表](screenshots/library.png)的日期和作答次数旁点「阅读原文」。新标签页展示整篇文章。能可靠定位时，直接跳到收藏段落。
- 在[重做](screenshots/retry.png)或[解析](screenshots/review.png)中，链接放在「收藏时的原段」右侧。打开原文章不提交答案、不计作答，原页保留筛选和未提交的选择。
- [原文示例](screenshots/article.png)以浅黄色标出整个来源段落，避免泄露正确答案。交卷后的「看依据」仍只标示推断所用的句子。[窄窗口示例](screenshots/compact.png)。
- [没有可用链接](screenshots/fallback.png)时显示「仅存原段」。已知不安全或缺失的链接不可点击。原站失效时仍可按快照复习。

仅在主动收藏时增加安全的来源地址，出题和判题不发送网址。原型把三段材料映射到内置英文文章的三个段落，模拟原网站支持定位的情况。真实网页会受自身结构、登录及内容变化影响。没有接入真实账号、采集外站或改动正式插件。
