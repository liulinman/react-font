# 配置边界与错误码

## AI 服务管理与账户余额 {#ai-service-balances}

管理员打开「AI 服务管理」，默认进入「服务概览」。点「刷新数据」重新查询两家账户的余额。每个账户单独显示更新时间，缺少凭据或查询失败时显示原因，金额留空。

- **DeepSeek** 按币种显示可用余额、充值余额和赠送余额。举个例子，充值剩余 10 元、赠送剩余 2.50 元时，可用余额为 12.50 元。查询优先使用管理端已保存的密钥。只有从未保存过配置时，后端才会尝试用 `DEEPSEEK_API_KEY` 查询，并标注「服务器密钥」。这次查询不会导入密钥或启用生成。清除密钥后也不会自动回退。
- **豆包语音** 显示火山引擎账户的可用余额。点「[费用中心](https://console.volcengine.com/finance/account-overview)」核对账户，或将鼠标悬停在控制台顶部的「费用」上查看可用余额。点「[剩余字数](https://console.volcengine.com/speech/new/setting/activate?projectName=default)」进入开通管理，在「语音合成 3.0」卡片查看当前项目的可用字数。「我的资源」里没有资源包时也可能仍有试用字数。若显示「未接入余额查询」，请为对应账户创建仅允许查询余额（`QueryBalanceAcct`）的只读凭据，在后端设置 `VOLCENGINE_BILLING_ACCESS_KEY_ID` 和 `VOLCENGINE_BILLING_SECRET_ACCESS_KEY` 后重启。临时凭据还需设置 `VOLCENGINE_BILLING_SESSION_TOKEN`。语音合成密钥仅用于配音。

点服务卡片的「配置」打开侧边栏。密钥留空会保留原值，删除时需选择「清除密钥」。在「连接与试听」中，可分别测试 DeepSeek 连接、[常规音色与雅思双音色](/ai/doubao#ielts-speech)。这些测试会消耗服务用量，查询余额无需生成内容。

余额来自后端 `src/interface/ai-services/ai-services.controller.ts` 的两个管理员接口 `GET /api/admin/ai-services/deepseek/balance` 和 `GET /api/admin/ai-services/doubao/balance`。浏览器只接收查询结果，响应禁止缓存。

## 每日限额与今日用量 {#ai-daily-limits}

「使用限制」按用户、按服务设置每日限额。「今日用量」汇总本站所有用户当天的调用记录。即使账户余额充足，单个用户也可能因达到站内限额而暂停生成。

| 服务 | 每人每日默认限额 | 管理接口字段 | 后端默认值配置 |
| --- | --- | --- | --- |
| [DeepSeek](/ai/deepseek#token-limit) | 30,000 Token，含输入和输出 | `tokensPerDay` | `AI_DAILY_TOKEN_LIMIT` |
| [豆包语音](/ai/doubao#speech-limit) | 30,000 个朗读字符，常规语音和雅思听力共用 | `charactersPerDay` | `AI_DAILY_CHARACTER_LIMIT` |

两项填 `0` 均可关闭对应限制。后端 `src/interface/ai-services/ai-limits.ts` 读取默认值。升级时，旧的 DeepSeek 字符上限不换算成 Token，缺少 Token 配置时采用新默认值。管理员可在「使用限制」中调整并保存。

## 个人阅读练习的模型选择

Web 从词库或「阅读出题与练习」出题时使用 DeepSeek。GPT-5.6 已下线。后端的 `src/common/utils/chat-model.util.ts` 会检查模型标识，因此旧书签、兼容客户端和已保存的配置也要使用可用模型。已有题目和答题历史仍可查看。

兼容客户端显式选择 OpenAI 时，需要配置服务商支持的 `OPENAI_MODEL`。未配置或仍指向已下线版本，服务会在调用上游前拒绝请求。检查配置时只需核对模型名称，日志中不要打印密钥。

## 个人版的课堂开关

| 位置 | 默认值 | 生效时机 |
| --- | --- | --- |
| 前端 `packages/ui/src/features.ts` 中的 `CLASSROOM_ENABLED` | `false` | 构建时决定学生端、管理端和教师端的入口 |
| 后端 `TEACHING_ENABLED` | `false` | 启动时决定课堂与作业接口、通知和定时任务是否启用 |

在教学构建中，学生打开分配给自己的阅读练习，面包屑显示“老师发的题”。个人版默认进入自己的阅读练习。回归测试在本机分别启动两组服务，教学组使用独立的测试入口。两组的结果要分开看，教学用例通过并不意味着个人站点已开放教师功能。

只改前端不会关闭后端接口。恢复完整教学版还需同步更新反向代理和教师服务，见[部署说明](/deploy/docker-nginx)。

## 公开地址不是任意字符串

后端 `src/interface/mcp-access/mcp-security.ts` 的 `publicEndpoint` 读取 `MCP_PUBLIC_URL`。合法公开示例为 `https://your-host.example/api/mcp`，路径必须精确为 `/api/mcp`，不能附带用户名、密码、查询参数或片段。生产环境要求 HTTPS；仅在非生产环境允许 `localhost` 或 `127.0.0.1` 的 HTTP。`NODE_ENV` 因而会影响地址校验边界。

这些是配置名称和校验规则，不是线上环境文件的公开副本。浏览器平台从信息接口获得地址，客户端不需要知道数据库、反向代理或其他服务私有配置。客户端变量 `ENGLISH_WORLD_MCP_TOKEN` 仅是教程采用的名称，其内容由客户端读取，服务器不会自动读取这个变量来授权请求。

## 先分清错误发生在哪一层

| 层级 | 错误或状态 | 应检查的内容 |
| --- | --- | --- |
| HTTP | 401 unauthorized | Bearer 是否可见、是否过期或撤销 |
| HTTP | 403 untrusted_origin | Origin 是否属于公开地址的同源 |
| HTTP | 405 method_not_allowed | 是否误用 GET，入口只接收 POST |
| 业务 | forbidden | 授权是否包含对应 words scope |
| 业务 | not_found | 是否为当前授权账号的词条 |
| 业务 | duplicate_word | 先查询，已有词改走预览覆盖 |
| 业务 | no_changes | 过滤空值后是否真的存在差异 |
| 业务 | request_conflict | 同 requestId 是否换了操作或参数 |
| 业务 | invalid_preview | 凭证、账号、授权或动作是否匹配 |
| 业务 | expired_preview | 是否超过十分钟，应重新预览 |
| 业务 | word_changed | 预览后词条是否被其他操作修改 |
| 业务 | operation_failed | 保留脱敏记录，检查服务端异常 |

`confirmation_required` 表示没有显式确认；不过控制器 schema 已要求 `confirmed: true`，正常客户端可能先收到 schema 校验失败。工具参数验证与业务异常属于不同路径，不应强行给每个 SDK 错误套一个业务码。

## 阅读一个失败结果

以下为示意 MCP 工具结果，表示传输已经得到回复，但业务没有完成：

```json
{
  "isError": true,
  "content": [{ "type": "text", "text": "{\"code\":\"forbidden\",\"message\":\"此授权没有对应操作权限\"}" }]
}
```

遇到这种结果，不要把请求重试当作获取权限的方法。先核对工具对应权限，再由授权所有者决定是否需要变更授权。对于 `word_changed`，必须展示重新生成的差异并重新确认；对于网络超时的写入，则应使用原请求 ID 和相同内容核对结果，不能盲目制造新请求。

## 有边界的验证

可以在测试环境检查非法 URL 是否在启动时被拒绝、只读授权是否不能写入、撤销后是否不能继续查询。来源验证需要分别覆盖同源、不可信来源和不携带 Origin 的客户端。记录状态码、错误码和工具名即可，不应记录完整认证头、真实用户资料或数据库环境值。源码只能证明设计和当前实现，实际部署是否正确仍需独立验证；本文没有声称全部验收已通过。

## 找回密码的邮件配置（本地开发版）

注册使用用户名、密码和图形验证码，可在 `MAIL_ENABLED=false` 时完成。邮件找回仅适用于已有绑定邮箱的账号。

邮件服务默认关闭。服务端 `MAIL_ENABLED=true` 且 `SMTP_HOST`、`SMTP_USER`、`SMTP_PASSWORD`、`SMTP_FROM` 完整时才尝试发信。`SMTP_PORT` 默认465；`SMTP_SECURE` 默认true，代表连接即TLS，使用587与STARTTLS时设置false。无论哪种方式都要求TLS且校验证书，连接/Socket超时各10秒。具体端口和发信地址须采用服务商授权配置，密码只放部署秘密配置，不进入前端或报告。

`POST /api/user/email-code` 接收 `purpose: "reset"`、邮箱及图形挑战答案。受理后返回 `challengeId`、60 秒重发等待和 600 秒有效期。邮箱验证码为 6 位，仅可使用一次。服务端按邮箱累计错误次数，并限制请求频率。图形挑战有效期为 120 秒。未配置邮件服务、投递拒绝或超时返回 503。SMTP 受理与最终送达应分别验证。

配置改变后，先用隔离收件服务检查模板、冷却、重复请求和失败恢复，再用授权测试邮箱验证公网送达。当前尚无真实SMTP服务，公网邮件联调保留待办。本段描述本地实现，不代表已经上线。

### 反向代理后的限流身份

`TRUSTED_PROXY_CIDRS` 仅接受明确的代理IP或CIDR列表，默认不信任转发头。上线前应按实际Nginx来源配置该列表，避免所有访问都被计入代理IP。禁止用true、跳数或全网通配信任；直接访问后端的伪造X-Forwarded-For不应改变限流身份。此配置不自动修改线上网络或Nginx。


## 笔记 MCP 扩展错误

`invalid_input` 表示字段不合法；`not_found` 表示笔记、文件夹或关联词不存在或无权访问；`no_changes` 拒绝空修改；`note_changed` 提示回读并重新展示修改。`expired_preview`、`invalid_preview` 分别表示过期或不匹配的确认凭证。`folder_changed` 需重新展示归档路径，`folder_exists` 应选择已有目录，`folder_limit` 达到200目录上限。`request_conflict` 不可换内容复用请求ID。SDK结构验证错误可能无这些业务码，先检查 `isError`。这些错误均不得被客户端解释为保存成功。

## 雅思写作的自动出题与试用反馈 {#writing-review}

Web 写作需要先在目标数据库执行 `migrations/create-writing.sql` 和 `migrations/create-writing-journal.sql`。自带题、计时、保存和日记可以独立使用。网站出题和批改复用已启用的 DeepSeek 服务，按现有用量限制执行。出题只发送所选任务和可选主题。批改另需本人授权，每篇单独发送题干、可用图表数据和对应作文，上传图片不会传给文字模型。

网站小作文生成两组年份的柱状图，图形和评分材料使用同一组数据。粘贴自带题后可以上传一张题图。仅看图练习时不必录入数据，需要批改时请在开始前补上图表数据或图意说明。

`WRITING_SCORE_CALIBRATED` 默认关闭。试用反馈包含优先修改建议、四项理由、原文依据和改写示例。引用必须能从本次原稿中找到，确有遗漏时可指向题目要求。不能核对的反馈允许重试。

开放数字估分前，要用有授权的样文和人工参考分分别校准两种任务，评估各项偏差和多次批改的稳定性。可将去掉正文的分项数据交给 `node scripts/writing-calibration.mjs scores.json` 在本地汇总。只有人工审核通过后才考虑将配置设为 `true`。更换模型或评分规则后应重新核验。

练习分按每篇四项均值计算。完整模拟将小作文均值与两倍大作文均值相加再除以三，最后取最近的半分。比如两篇均值为 6.25 与 6.75，合并值约 6.58，展示为 6.5。任一篇无法评估时不显示整套分。练习结果仅用于复盘。

## 日记附件如何保存和搬迁 {#journal-storage}

新环境先执行 `migrations/create-writing-journal.sql`，再执行 `migrations/upgrade-writing-journal.sql`。已有旧表的环境只需增量脚本。保留原文与版本，增加文档格式字段和附件表。日记的普通 JSON 请求与文件上传分开处理。

个人附件目录需要位于网站静态目录之外，并挂载为可写的持久卷。默认目录为 `/app/uploads/journal`。不要把目录映射成公开静态路径。容器重建后应检查卷是否保留，备份时同时保存数据库与文件。只恢复数据库时，页面能找到文件编号，却找不到照片本身。

| 类别 | 文件 | 上限 |
|---|---|---|
| 图片 | JPEG、PNG、WebP | 单张 10 MiB，最多 4,000 万像素 |
| 学习文档 | PDF、TXT、MD、DOCX、XLSX、PPTX | 单个 20 MiB |
| 每篇日记 | 图片与文档合计 | 9 个、50 MiB |

照片会按方向处理并去掉元数据，下载的图片与手机原文件可能有差异。文档按附件下载，格式检查不能替代病毒扫描。遇到 HEIC 照片时先导出为 JPEG 或 PNG。反向代理的上传上限要为 multipart 表单留出余量。

搬迁时先记录附件编号、对象键、字节数和 SHA-256 摘要。分批复制后核对摘要，补齐迁移期间新增、变更或移除的文件，再切换位置。先在隔离环境验证本人能读取、其他账号无法读取、已删除的引用不会恢复，最后再清理旧副本。迁往对象存储还需接入相应的私有读写实现，保留相同的附件编号。

后端可以通过 `JOURNAL_STORAGE_DIR` 指定私有目录。每账号附件合计上限 512 MiB，待绑定和等待清理的文件暂时占用空间。服务器为卷保留 2 GiB 可用空间。单账号 10 分钟内最多发起 30 次上传，服务繁忙时稍后再试。只在页面移除文件后，实际占用可能要等清理任务完成才释放。
