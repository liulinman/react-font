# 写英文日记时，想不起一个词

[打开离线原型](index.html) · [需求与验收提案](../../../../prd/writing/features/daily-journal/prd.md#语境用词与手机日记) · [本轮记录](../../../../delivery/2027-01-01-journal-context-hints/delivery.md)

**交互版本 v1，2027-01-01 用户已确认按此开发。** 点第一段和第二段的「曲折」，也可以选中最后一段的 *very tired* 再点「AI 用词」。右上角切换手机预览。原型只用本地准备的例句，不登录、不持久化、不调用模型。刷新会重置试写内容。

## 先写完，再决定要不要问

| 用户动作 | 界面反馈 | 相关需求 |
| --- | --- | --- |
| 写到一半想到中文，继续写下去 | 输入法上屏后本地标虚线。忽略标记即可继续输入，标记不写入日记 | FR-13 |
| 点虚线或选中词组后点「AI 用词」 | 单句预览标出目标，可取消。跨句时请缩小选区 | FR-13、14 |
| 点「获取建议」 | 仅请求标出的这一句和词的位置。展示 1 至 3 个英文表达、简短解释和替换后的整句。没有合适表达时回到原文 | FR-14、15 |
| 选择一个表达 | 只改本次选区，光标留在新表达后面。保留原有格式，单次撤销可恢复。关闭、取消和失败都不改原文 | FR-15、AC-11、12 |

第一段的 *The road to the lake was **winding** but beautiful.* 描写道路形状。第二段的 *This trip was full of **twists and turns**.* 说的是旅途多波折。这是同一个中文词在两种语境下的用法。只需要一个词时，不改写整段。遇到拼写歧义，应说明每个候选的意思，由作者判断。

## 手机续写

电脑与 iPad 沿用「写作 → 英文日记」。电脑靠近选词展示浮层，iPad 支持点按。沿用现有蓝色强调、细边线和衬线英文排版，编辑与撤销仍在工具栏。

iPhone App 与手机网页都要新增「工具 → 英文日记」。App 放在「听读与笔记」，手机网页放在「知识笔记」旁。直接进入今天，同账号同日期对应同一篇。手机初版建议只编辑普通段落，保留原稿的日期、标题、文档结构和版本。手机无法无损保存的图文、复杂格式或附件整篇只读，在电脑或 iPad 上继续。禁止用纯文本覆盖原有结构化文档。

手机底部面板同时显示原句和候选，操作按钮至少 44 像素高。可见高度不足时面板内部滚动，关闭入口保持可见。先关面板再返回工具。保存、版本冲突与失败恢复遵循已有 FR-03、05。退出、换号、换日、正文版本或目标改变后废弃在途建议。FR-16、AC-13 的跨端同步、软键盘和系统返回仍需正式实现及真机验证。

[手机写作](../revisions/context-hints-v1/screenshots/phone-editor.png) · [发送前预览](../revisions/context-hints-v1/screenshots/phone-consent.png) · [候选](../revisions/context-hints-v1/screenshots/phone.png) · [替换与撤销](../revisions/context-hints-v1/screenshots/phone-applied.png) · [只读提示](../revisions/context-hints-v1/screenshots/phone-readonly.png) · [电脑](../revisions/context-hints-v1/screenshots/desktop.png) · [iPad](../revisions/context-hints-v1/screenshots/ipad.png)

## 每次授权的范围

已确认的例外仅适用于作者主动找词。普通输入、保存、查阅不触发 AI。先展示将发送的全部文字，若只有一句，应明确提醒包含全部正文。允许取消并回到正文修改。确认前告知服务商可能保留内容。重试重新预览，禁止后台自动重发。只发送预览原句与目标的起止位置，排除其他句子、标题、日期元数据、图注、图片及附件。正文里的私人信息仍可能随该句发送。

本站仅按现有流程保存作者确认的日记。建议请求和候选不得另存或进入日志、分析和学习记录。返回表达只能当普通文字插入。正式接入前需覆盖登录权限、服务端输入限制、模型超时、异常结果、旧请求失效与敏感内容排查。除该操作外，原有日记隐私规则继续生效。

## 本地复现

直接打开 index.html。附加 [#tools](index.html#tools) 可试手机入口，[#retry](index.html#retry) 演示首次失败后重试，[#readonly](index.html#readonly) 演示保护性只读。工具页只展示本次入口。原型通过 ProseMirror 提供选择、替换和撤销，示例建议按有限规则匹配。没有原生 App、后端、保存、真实文件或跨端同步。源码为 template.html、hints.css 和 hints.js，安装仓库依赖后在此目录运行 `node build.cjs` 生成单文件。
