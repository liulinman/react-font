# 请求封装：把网络、协议与业务失败分开

## 问题：HTTP 200 也可能不能使用
浏览器 fetch 在服务器返回错误状态时通常仍会得到 Response；网络中断才进入异常路径。业务接口还可能在 HTTP 成功里携带失败 code。因此请求封装需要明确判断契约，不能用“没有抛异常”代替成功。

## 必要知识：三种数据通道
Freewing 中 JSON 接口、音频二进制和授权管理具有不同错误策略。`apps/english-world/src/aiListening/api.ts` 的 listeningFetch 无 body 时 GET，有 body 时 POST，并携带登录凭据。它尝试解析 JSON，同时要求 response.ok 与业务 code=200，成功只返回 data。transport 将普通网络异常改为可理解提示，但保留 AbortError，允许调用者把取消当作正常生命周期事件。

同文件 audioFetch 直接读取 Blob，并检查非空和 Content-Type 含 audio/。这是必要的协议校验：错误 HTML 页面即使状态异常配置成 200，也不应该交给播放器当音频。随后 audio.ts 还会解码与检查静音，逐层收紧有效性。

在词库切页时，页面会取消已经不需要的请求。`packages/api/src/axios.ts` 在检查网络错误前先判断 `axios.isCancel(error)`，保留 `ERR_CANCELED` 给调用方，并跳过失败日志。排查跨域问题时，先确认出错的是仍需完成的那次请求。

## 为什么授权管理更谨慎
`apps/english-world/src/page/englishWorld/component/McpAccessCard.tsx` 的 mcpAccessFetch 不直接显示服务端错误正文，避免上游消息意外携带凭据。401 显示登录失效，其余显示固定提示。它同时兼容包装的 code/data 和无 code 的直接对象；这属于该接口的项目兼容策略，不能复制后宣称所有 API 都应如此。

## 一个可推演的输入输出
以下为教学响应：

```json
{"code":200,"data":{"id":"demo-session","status":"review"}}
```

listeningFetch 的调用者得到 data 内对象。若 HTTP 200 但 code=500，会进入错误；若收到空音频 Blob，audioFetch 会报“音频无效”；若用户切页取消，请求抛 AbortError，页面可不显示红色失败提示。这些是按源码推演的结果，未发送线上请求。

## 验证与排错方法
测试时分别构造网络拒绝、非 JSON、HTTP 401、业务失败及正常包装，避免只测顺利路径。音频应覆盖错误媒体类型与零字节。排查时先记录状态码和响应类型，再看业务码，不把真实令牌或响应中的私有内容贴入公共日志。已有 `api.test.ts` 可作为回归位置，执行后才可报告通过；本篇仅介绍实现与验证方法。

## 账号表单的异步切换（本地开发版）

`page/login/Login.tsx` 通过 `server/user/user.ts` 描述符使用统一请求封装。每次切换登录、注册或找回都会递增操作版本；旧请求返回时只有版本匹配才更新当前步骤，避免用户已经返回登录却被迟到的邮件响应拉回验证码页。提交锁防止重复点击，服务器仍独立限制发送和验证频率。

注册表单收集用户名、密码、确认密码和图形验证码。两次密码一致后，点击「创建账号」提交一次请求。失败时表单显示错误并刷新图形挑战。成功时清理密码和验证码，保留用户名供下一次登录。已有绑定邮箱的用户可以走独立的邮件找回流程。登录回跳只接受合法站内路径，拒绝外部地址、协议相对地址、反斜线和登录循环。此段描述本地实现，发布状态见更新记录。


## 词库分页缓存

`useWordList.ts` 在当前页面实例内最多保留三页响应，有效期30秒。短时间翻回已访问页可直接复用结果；搜索、重置、刷新和掌握程度更新都会清除缓存，避免修改后继续看到旧记录。缓存不写入浏览器持久存储，首次访问和过期页仍请求服务端。

切换页码时通过 AbortController 取消上一页请求，并保留响应序号校验，防止慢响应覆盖当前页。取消客户端请求不代表服务端数据库查询也已停止。卡片视图等待时显示加载提示，屏幕外卡片使用 content-visibility 减少排版与绘制；这不会减少接口响应体，也不等于已经优化数据库查询。

## 阅读扩展的查询与保存

`apps/browser-reading-extension` 的网页脚本读取用户主动选中的词和所在句或原文片段，扩展后台请求已授权站点的 `/api/browser-reading/explain`。网页 URL 和页面标题由服务端用于绑定来源。语境查询将选词和语境交给 AI，常见释义查询只发送所选单词。

0.1.0 和 0.2.0 点击收藏后，扩展调用 `/api/browser-reading/save`，提交服务端返回的预览标识。词条和首次引用在同一数据库事务中保存；已有词条只追加引用。词库通过 `GET /api/browser-reading/words/:wordId/sources` 读取当前账号的出处。扩展授权依靠一次性授权码和 PKCE，扩展后台持有仅用于查词和收词的凭据，关闭浏览器会清除本地的会话凭据。


### 阅读扩展的段落练习与收藏 {#阅读扩展-0-4-0-的段落练习与收藏}

查一个词和上传整段正文涉及不同的授权范围。旧连接保持原权限。用户在学习站点同意段落练习后，授权码才携带 `paragraph-practice` 范围。在扩展工具栏开启某个网站，只会在该站点本地识别英文段落。

例如，已经能在网站甲查词，仍可能需要先授权才能练习。0.4.2 的 `apps/browser-reading-extension/popup.js` 在缺少练习授权时提供「去授权」按钮，打开账号设置。此时不会上传正文，也不会自动开启任何网站的练习。完成[账号授权](/start/local-development#阅读扩展-0-4-0-的段落练习)后，再为网站甲打开开关，网站乙仍保持关闭。

| 操作 | 接口与数据范围 |
| --- | --- |
| 练这段 | 先向 `/api/browser-reading/practice/access` 发送空对象核对授权。通过后，`practice/generate` 接收当前段落和请求编号。拟题时只向模型提供分句后的本段文字。 |
| 提交答案 | `practice/grade` 接收练习编号和两项选择。服务端固定首次提交结果，返回正确选项、中文解析和原句序号。Redis 临时练习最多保存 24 小时。 |
| 收藏 | `practice/save` 接收练习编号、单题编号、收藏状态和可选的原文链接。服务端从已判分的练习中取题，在同一事务中写入单题快照及首次作答。取消后保留历史以便撤销。 |
| 网站重做 | 登录态下的 `/api/browser-reading/favorites` 列表和单题详情不含答案。提交 `/:id/attempt` 按原答案判分，使用请求编号防止重试重复计次。直接看解析使用 `/:id/review`，不新增作答。 |

[Chrome 扩展的后台服务](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)等待一次 `fetch()` 响应超过 30 秒时可能被终止。0.4.1 把等待过程拆成多次短请求。以下接口都位于 `/api/browser-reading/` 下。

1. 扩展从 `POST practice/access` 收到 `{ authorized: true, supportsDeferred: true }` 后，向 `POST practice/generate` 提交 `{ text, requestId, deferred: true }`。服务端能在 10 秒内完成就直接返回题组，仍在生成时返回 `{ pending: true }`。
2. 每次收到 `pending` 后，扩展等待 2.5 秒，再向 `POST practice/generation` 提交 `{ requestId }`。服务端重新校验练习授权，只查询本人的结果。轮询不重传正文，不调用模型。收到题组或错误后停止。
3. 两个接口的单次请求各限 20 秒。扩展从点击「练这段」起最多等待 210 秒。超时后不会自动重试，后台已发起的调用仍可能消耗额度。

旧版后端仅返回 `{ authorized: true }` 时，扩展省略 `deferred`，按原流程同步取题。旧扩展连接新版后端时也沿用同步调用。`deferred` 只改变扩展等待结果的方式。以配置了 Flash 的站点为例，两种请求均使用普通模式。

在 `apps/browser-reading-extension/` 中，`practice.js` 安排轮询，`background.js` 检查站点和会话，`connection.js` 控制单次请求的超时。后端 `src/interface/english/browser-reading-practice.service.ts` 在 Redis 中按账号和请求编号保留 240 秒的生成标记，避免重复启动。成功后临时练习保留 24 小时，查询和交卷都不续期。失败时仅缓存段落摘要和错误类别，保留 240 秒。

服务器筛选候选后，最多再向同一模型发一次[独立复核请求](/ai/deepseek#阅读扩展的跨句推断与盲审)。这次提供原段分句和候选题型、题干、选项，不附预设答案、解析、依据索引、网页标题、网址或账号信息。两次调用分别使用原有 AI 额度。复核失败时不展示部分题目。

例如原文说有 420 人领了公交优惠，同时停车场每天少了 300 车次。两组数据没有关联到具体个人，不能据此推断领优惠的人中多数以前开车。提交后能看到 NOT GIVEN 及对应的两句依据。只收藏这道判断题，网站就只留下这一题。原段、选项和判分依据来自收藏时的快照，重做不消耗 AI 额度。

扩展和服务端过滤带凭据或敏感参数的来源地址。可用时保留原文链接，页面有唯一段落标识时可附加锚点。网站在新标签页打开原文并禁止发送来源页信息。网页改版或下线时，用户仍可对照快照复习。

### 阅读扩展 0.3.0 的笔记覆盖

查词和保存有时间差。比如两个窗口同时查询 bank，第一个窗口已经收词，第二个窗口仍可能显示「加入词库」。只依靠前端提示会把第二次点击误当成新增操作。

`browser-reading.service.ts` 在 Redis 里保存本人查词预览，有效期 10 分钟。已有词预览绑定词条 ID 和笔记摘要，扩展只收到 `wordExists`、`supportsNoteReplacement` 和预览标识等查询结果，无需把原笔记传给阅读页。0.3.0 通过 `POST /api/browser-reading/save-v3` 提交 `previewToken`、`action` 和 `note`。

| 操作 | 服务端检查与结果 |
| --- | --- |
| `create` | 新词连同原句和出处一起保存，返回 `created`。已存在时返回 `duplicate` 与可用于确认的预览标识，不新增词条或出处。 |
| `replaceNote` | 用户确认后，服务端锁定本人词条，核对原形和笔记摘要。匹配时只更新 `english_note`，返回 `note_replaced`。空白笔记不允许覆盖。 |
| 其他窗口已改笔记或删词重建 | 返回 `stale`，保留本次输入，重新查询后再选择。预览过期同样需要重新查询。 |

因此第二个窗口会先提示「已在词库」。选择「保留原笔记」不会发送覆盖请求。重复点击或网络重试不会追加同一条笔记。覆盖不会新增或删除原文出处。未升级的服务端仍可提供查词，0.3.0 禁用保存，避免误走旧版追加流程。

### 浏览器阅读扩展 0.2.0 的资料与保存

`/api/browser-reading/explain` 在本人扩展授权下返回 `mode`、`phonetic`、`meaning`、`sentence`、`explanation` 和安全校验后的 `source`。`mode` 为 `context` 时，`meaning` 是本句词义，`sentenceTranslation` 是整句译文。两者来自同一次语境生成，译文缺失时查询失败。

标题选区携带可选的 `contextKind: 'fragment'`。服务端也会识别孤立单词和缺少句末标点的片段。这类请求返回 `mode: 'dictionary'`，`meaning` 是常见释义，`sentence` 保留所选片段，`sentenceTranslation` 省略。扩展在请求失败时显示中文重试提示。

保存请求仍使用短时 `previewToken`，可选 `note` 最多4000字符。旧0.1.0未发送笔记的请求仍兼容。服务在事务内锁定本人词条，确认引用尚未存在，才追加笔记并插入包含 `sentence_translation` 的引用；重试或同一引用并发不能重复追加，旧笔记和学习字段保持。接口本身不信任客户端提供的来源或AI字段。历史引用新增字段为空，显示时不编造译文。

词卡把安全来源标题与完整地址显示出来，可打开原文章。浏览器朗读只在用户点击后使用系统英语语音；音标仍由释义资料提供，语音失败不会阻止查看资料或保存笔记。

### 在词库打开来源链接

桌面词库的「来源链接」可打开最近保存的原网页。`nestjs/src/interface/english/english.service.ts` 在 `/api/english/filterWordList` 中从词条的 `english_browser_citation` 记录读取 `sourceUrl`，已有出处会随列表显示。以 `bank` 为例，先收藏银行新闻，再收藏河岸游记，列表会打开河岸游记，两篇文章仍可在「原文出处」中查看。「引用」继续显示词条原先记录的内容。

表格视图里「来源链接」和「引用」默认收进「列设置」，勾选后按原渲染逻辑显示；数据仍来自同一次 `/api/english/filterWordList` 响应，不发起额外请求。
