# Chrome 段落练习与好题收藏 0.4.0

2026-12-17 用户确认按需求和原型开发。主需求 vocabulary/browser-reading-extension 的 FR-16 至 FR-33 和 AC-15 至 AC-30，保留 0.1.0 至 0.3.0。交互以 r04e 及其继承的 r04b 至 r04d 为准。范围为 Chrome 扩展和桌面自主练习。使用现有 English World 站点协议和响应封装。

同日确认优化新题质量，面向备考 IELTS 阅读 6.5–7 的学习者，不提供官方难度或分数结论。**0.4.1 为兼容升级。** 新包使用 Flash 普通模式与分次等待，兼容原同步调用，保留四个原版安装包、存量会话和收藏快照。

## API 契约

相对 /api/browser-reading，扩展用现有 Bearer，授权页 query 与 authorize body 可选 scope='paragraph-practice'，exchange 成功返回 {accessToken,scope?:'paragraph-practice'}。无 scope 保持原能力，练习仅限具备 scope 的会话。网站使用现有 Cookie 守卫。所有 ID 为 UUID v4，时间为 ISO 字符串。

- Question = {id:string,type:'single'|'tfng',stem:string,options:string[]}。第一题四选一，第二题固定 ['TRUE','FALSE','NOT GIVEN']。所有索引从 0 起。
- Solution = {key:number,why:string,refs:number[]}。refs 为 sentences 数组索引，why 为中文推断说明。Attempt = {choice:number,at:string}。
- 预检授权并返回 supportsDeferred:true 时才发送 deferred:true。超过 10 秒返回 {pending:true}，随后每 2.5 秒 POST practice/generation {requestId}，返回 pending、已完成的题组或明确错误。校验授权和会话属主，查询不重复发送正文或消耗模型额度。分次请求限 20 秒，总等待限 210 秒。任务租约 240 秒，成功会话保留 24 小时。
- Flash 拟题和复核均关闭思考，每轮最多 5000 个输出 token，限时分别为 35 秒和 25 秒。同步与分次模式仅等待协议不同。

- 扩展 POST practice/generate {text,requestId,deferred?:boolean} 快速完成时返回 {sessionId,sentences:string[],questions:Question[]}。只传本段，去首尾空白，2 至 6000 字符，至少 30 个英文单词，至少两句。服务端拒绝信息不足材料。客户端对同一次请求的重试复用 requestId。
- 扩展 POST practice/grade {sessionId,answers:number[]} → {results:(Solution & {id:string,choice:number,saved:boolean})[]}，顺序同题目。首次判定为准，不把未收藏练习写入数据库。
- 扩展 POST practice/save {sessionId,questionId,saved:boolean,url?:string} → {saved:boolean}。仅主动收藏才附带安全原链接，取消无 URL。扩展 POST practice/status {sessionId} → {savedIds:string[]}，供重新聚焦及重开同步。
- 网站 GET favorites → {items:Summary[]}，Summary = {id:string,type:'single'|'tfng',stem:string,sentences:string[],url:string|null,savedAt:string,mastered:boolean,attemptCount:number}。无答案。按收藏时间倒序，前端关键词和掌握状态筛选。
- 网站 GET favorites/:id → Question & {sentences:string[],url:string|null,savedAt:string,mastered:boolean}，不含旧记录或解析。GET favorites/:id/review 另加 Solution 字段和 attempts:Attempt[]（按时间升序）。
- 网站 POST favorites/:id/attempt {choice:number,requestId:string} → 同 review，幂等。POST favorites/:id/state {saved?:boolean,mastered?:boolean} → {saved:boolean,mastered:boolean}。取消后可撤销，不能读取未收藏或其他用户的题目与记录。
- 网站入口 /englishWorld/reading-practices?mode=practice&source=personal&view=favorites。数字参数严格校验，返回错误沿用业务中文消息。扩展身份失效时清理已展示的私人内容，禁用站点立即停止识别且移除入口。

## 仅后端使用的出题和复核流程

1. 拟题（`english-world-paragraph-v6`）只接收 `{sentences}`。两轮仅在发给供应商的分句前加 `[0] `、`[1] ` 等编号，题面、原文与接口返回的分句不加编号。把原文当作不可信材料。单选和判断各拟 1–3 题，共 2–6 题，提供题干与必要句子索引。使用 `singles` 和 `tfng` 两个数组，单选直接提供四个选项和答案下标。兼容原 `questions` 数组以及 `questions` 仅含单选、`tfng` 独立的情况。交叉单选提供 `axes`，不得另传 `options`，仅兼容与两个首项完全一致的冗余 `key: [0,0]`。判断提供 `key`，按整段判定，不预设偏向 Not Given。固定选项可由服务端补全。首轮解析不进入最终结果。
2. 本地先检查结构、英文措辞、与原文重合程度、选项差异、答案范围、句子索引有效且不重复，单选至少两句，判断至少一句。排除不合格和重复候选，若无法搭配出两种题型，停止调用。词数和重合度用于筛查明显提示，无法证明语义合格。
3. 候选可配对且额度允许时，在全新上下文中由同一模型盲审一次。业务数据严格限定为 `{sentences, questions:[{type,stem,options}]}`，不附带首轮对话、`axes`、预设答案、解析、引用、网页元数据、账号或请求编号。两次调用分别通过既有 AI 额度和并发检查。
4. 复核（`english-world-paragraph-review-v3`）一次独立求解各候选，返回 `{reviews:[{index,key,refs,why,survivors?}],independentPairs:[[单选索引,判断索引]]}`。候选索引从零起算，指向初筛后的数组。每题须与拟题答案一致，且两轮引用至少有一句重合。两题应考查不同要点，不能互相提示。服务端仅按复核列出的顺序从最多 9 个有效跨题型配对中选首个通过校验的组合（可跳过同类配对，原始列表最多 15 项）。仅采用复核的解析与依据。整组通过后才建会话，提交前只返回题面。
5. 材料不足或任一轮明确返回 `insufficient:true` 时提示换段（400）。结果格式错误、无法配对或盲答冲突导致没有合格组合时沿用质量错误（503）。额度不足沿用 429。不得只返回一道题、放宽条件或自动追加调用。失败后用户主动重试可能再次消耗额度。已成功的请求在原会话有效期内按原规则复用结果。

交叉单选的 `axes` 是左右两组短语，每组两项，首项符合原文。服务端以 `左 — 右` 生成四种组合，按各项文本的 SHA-256 摘要稳定排序，定位两个首项组成的正确项和只改左侧、只改右侧的干扰项。对于只调换词序的两个说法、在正确短语里重复题干特有关键词、缺少相应原词支撑的显式长短快慢比较，先做保守过滤。首轮 `refs` 前两项依次对应左右条件，盲审须独立求解且引用这两句。服务端将两句与对应的单侧干扰项配对。

非交叉单选直接给出 `options` 与 `key`，复核可省略删句分析。若提供则校验 `survivors: [[句下标,干扰项下标],[句下标,干扰项下标]]`。两种路径均从 0 起算，每对表示删去该句后仍无法排除该项。两句必须不同且均在两轮 `refs` 的交集中，两个选项必须不同、在范围内且都不能指向正确答案。配对信息仅用于后端筛选，不进入会话、接口响应或收藏。判断题完整复用正确项一侧且该侧至少有三个英文词时排除该配对。交叉单选复核后、建会话前随机重排并同步正确索引。解析含显式选项编号时保留原顺序。会话及收藏按原顺序重用。

复核逐句尝试求解。若一句已足以决定答案、干扰项可凭常识排除、正确项有独特的长度或措辞提示，舍弃该题。对于 Not Given，应说明相关事实之间缺失的联系，检查整段仍无法证实或驳倒该命题。仅一句没有提及不能决定答案。

## 独立可验收的场景

- S1（FR-16、17、23，AC-15、16、21）旧授权照常查词。只有明确同意扩展范围后才可启用站点。点「练这段」先发空体 POST practice/access → {authorized:true,supportsDeferred?:true}，失败时不得上传段落。禁用、撤销、改账号时不得复用原会话。
- S2（FR-18 至 22、33，AC-17 至 20、30）从浏览页点一下原文段，原地完成单选与判断。生成等待防重、选项可改，失败可重试，收起换段保留，刷新重置。只有两题均已作答并提交后才给判分及中文依据。检查单选是否能结合两句、判断是否有明确依据、干扰项是否合理。用合成样例覆盖真、假、未给出及两轮请求边界，真实供应商的语义质量单独验证。
- S3（FR-24 至 26，AC-22 至 24）提交后可按题收藏，服务端取本次已判分题目及答案。另一题、网页标题与相邻内容不保存。重复保存无额外记录，事务错误可重试，跨用户不可访问。
- S4（FR-27 至 30，AC-25 至 27）收藏列表、重做与直接看解析隔离。记录只在首次收藏与重做提交时写入。单题、搜索、连续复习、标记掌握与恢复、取消撤销均保留历史。
- S5（FR-31、32，AC-28、29）新标签从列表或练习详情打开安全原链接，不传练习信息，不改变作答。无有效链接时保留段落快照。

早期需求阶段的“暂不开发”由 2026-12-17 本次用户明确授权替代。本轮不涉及课堂、定时提醒、移动端、发布、推送或线上数据修改。长度及题目重复校验是可调的实现约束，不代表用户指定阈值。
