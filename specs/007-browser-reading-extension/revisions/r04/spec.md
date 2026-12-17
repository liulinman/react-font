# Chrome 段落练习与好题收藏 0.4.0

2026-12-17 用户确认按需求和原型开发。主需求 vocabulary/browser-reading-extension 的 FR-16 至 FR-32 和 AC-15 至 AC-29，保留 0.1.0 至 0.3.0。交互以 r04e 及其继承的 r04b 至 r04d 为准。范围为 Chrome 扩展和桌面自主练习。使用现有 English World 站点协议和响应封装。

## API 契约

相对 /api/browser-reading，扩展用现有 Bearer，授权页 query 与 authorize body 可选 scope='paragraph-practice'，exchange 成功返回 {accessToken,scope?:'paragraph-practice'}。无 scope 保持原能力，练习仅限具备 scope 的会话。网站使用现有 Cookie 守卫。所有 ID 为 UUID v4，时间为 ISO 字符串。

- Question = {id:string,type:'single'|'tfng',stem:string,options:string[]}。第一题四选一，第二题固定 ['TRUE','FALSE','NOT GIVEN']。所有索引从 0 起。
- Solution = {key:number,why:string,refs:number[]}。refs 为 sentences 数组索引，why 为中文推断说明。Attempt = {choice:number,at:string}。
- 扩展 POST practice/generate {text,requestId} → {sessionId,sentences:string[],questions:Question[]}。只传本段，去首尾空白，2 至 6000 字符，至少 30 个英文单词，至少两句。服务端拒绝信息不足材料。客户端对同一次请求的重试复用 requestId。
- 扩展 POST practice/grade {sessionId,answers:number[]} → {results:(Solution & {id:string,choice:number,saved:boolean})[]}，顺序同题目。首次判定为准，不把未收藏练习写入数据库。
- 扩展 POST practice/save {sessionId,questionId,saved:boolean,url?:string} → {saved:boolean}。仅主动收藏才附带安全原链接，取消无 URL。扩展 POST practice/status {sessionId} → {savedIds:string[]}，供重新聚焦及重开同步。
- 网站 GET favorites → {items:Summary[]}，Summary = {id:string,type:'single'|'tfng',stem:string,sentences:string[],url:string|null,savedAt:string,mastered:boolean,attemptCount:number}。无答案。按收藏时间倒序，前端关键词和掌握状态筛选。
- 网站 GET favorites/:id → Question & {sentences:string[],url:string|null,savedAt:string,mastered:boolean}，不含旧记录或解析。GET favorites/:id/review 另加 Solution 字段和 attempts:Attempt[]（按时间升序）。
- 网站 POST favorites/:id/attempt {choice:number,requestId:string} → 同 review，幂等。POST favorites/:id/state {saved?:boolean,mastered?:boolean} → {saved:boolean,mastered:boolean}。取消后可撤销，不能读取未收藏或其他用户的题目与记录。
- 网站入口 /englishWorld/reading-practices?mode=practice&source=personal&view=favorites。数字参数严格校验，返回错误沿用业务中文消息。扩展身份失效时清理已展示的私人内容，禁用站点立即停止识别且移除入口。

## 独立可验收的场景

- S1（FR-16、17、23，AC-15、16、21）旧授权照常查词。只有明确同意扩展范围后才可启用站点。点「练这段」先发空体 POST practice/access → {authorized:true}，失败时不得上传段落。禁用、撤销、改账号时不得复用原会话。
- S2（FR-18 至 22，AC-17 至 20）从浏览页点一下原文段，原地完成单选与判断。生成等待防重、选项可改，失败可重试，收起换段保留，刷新重置。只有两题均已作答并提交后才给判分及中文依据。两题至少各引用两句，避免逐句照抄。用合成样例覆盖真、假、未给出，真实供应商的语义质量单独验证。
- S3（FR-24 至 26，AC-22 至 24）提交后可按题收藏，服务端取本次已判分题目及答案。另一题、网页标题与相邻内容不保存。重复保存无额外记录，事务错误可重试，跨用户不可访问。
- S4（FR-27 至 30，AC-25 至 27）收藏列表、重做与直接看解析隔离。记录只在首次收藏与重做提交时写入。单题、搜索、连续复习、标记掌握与恢复、取消撤销均保留历史。
- S5（FR-31、32，AC-28、29）新标签从列表或练习详情打开安全原链接，不传练习信息，不改变作答。无有效链接时保留段落快照。

早期需求阶段的“暂不开发”由 2026-12-17 本次用户明确授权替代。本轮不涉及课堂、定时提醒、移动端、发布、推送或线上数据修改。长度及题目重复校验是可调的实现约束，不代表用户指定阈值。
