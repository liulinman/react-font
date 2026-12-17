# 阅读扩展 0.4.2 · 本站段落练习弹窗

[产品需求 FR-16、FR-17、AC-15、AC-16](../../../../../prd/vocabulary/features/browser-reading-extension/prd.md) · [规格 S1](../../../../../../specs/007-browser-reading-extension/revisions/r04/spec.md) · [弹窗行为测试](../../../../../../apps/english-world/src/browserReading/paragraphPopup.test.ts)

本次修正 0.4.1 的窄屏样式和授权提示，沿用现有品牌、配色、站点开关和账号设置。下图为 Chrome 的独立配置下使用合成会话渲染的实际扩展页面。设计细节由开发者根据用户反馈处理，尚未由用户验收。

| 原版 | 已开启 | 已关闭 |
|---|---|---|
| ![原开关占满行内空白](screenshots/before.png) | ![已开启且可查看段末操作提示](screenshots/on.png) | ![开启前显示本站识别和发送范围](screenshots/off.png) |

| 未连接 | 缺少段落权限 | 展开隐私说明 |
|---|---|---|
| ![连接账号](screenshots/disconnected.png) | ![去授权](screenshots/legacy.png) | ![数据说明](screenshots/privacy.png) |

- 站点域名另起一行，[长域名可换行](screenshots/long.png)。开关固定 42 × 24 CSS 像素，旁边标出当前状态。
- 账号未连接或缺少练习授权时，点击对应按钮进入设置。仅取得查词权限时，设置页提供刷新授权窗口的快捷键。仍由本人确认范围。
- 查词与段落练习保持独立。开启前说明本地识别和外发时机，开启后提示段末入口。底部可展开收藏和链接的处理说明。
