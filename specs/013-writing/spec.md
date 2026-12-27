# 写作 013 · 个人网站

用户已确认[原型和界面](../../docs/design/writing/ielts-writing/design.md)并要求开发。[雅思 A 类](../../docs/prd/writing/features/ielts-writing/prd.md)和[日记](../../docs/prd/writing/features/daily-journal/prd.md)是业务依据。网站、个人账户、电脑和 iPad。所有权来自 AuthGuard。禁止接入原型数据或在正式页面伪造分数。

## 开发契约

请求按照项目默认封装，以下路径相对于 /api。服务端返回原始对象，经过现有全局响应封装。日期采用 epoch 毫秒。题目只含材料，批改另存。下列类型是前后端一致性约束。

```ts
type Task = 1|2
type Question = { source:'generated'|'own', title:string, prompt:string, chart?:{title:string,labels:string[],series:{name:string,values:number[]}[],unit:string}, table?:string, img?:string }
type Criterion = { score?:number, quote:string, why:string, rewrite:string }
type Feedback = { priority:string, feedback:Criterion[], score?:number } // 四项按 PRD 顺序，quote 必须为原文连续片段，遗漏可空
type Evaluation = { tasks: Partial<Record<Task,Feedback>>, score?:number, errors?:Partial<Record<Task,string>> }
type Attempt = { id:string, mode:1|2|3, task:Task, title:string, qs:Partial<Record<Task,Question>>, answers:Record<Task,string>, ai:boolean, rewrite:boolean, previous?:Record<Task,string>, parentId?:string, version:number, started:number, end:number|null, submitted:number|null, status:'writing'|'saved'|'pending'|'ready'|'failed', timeout:boolean, evaluation?:Evaluation, error?:string, serverNow:number }
type Summary = Pick<Attempt,'id'|'mode'|'title'|'status'|'started'|'submitted'|'rewrite'|'end'|'version'> & { score?:number }
```

- POST /writing/generate {task,topic?:string} → Question。题干 1–2000 字符，材料表 1–4000 字符。自带图片可用 JPEG/PNG/WebP data URL ≤ 1.2MB 二进制，仅保存在作答，不发给文本模型，仅有可读图片允许练习，批改小作文需附可核对的数据表或图意描述。建议前端压缩图。A 类生成小作文使用结构化分组柱图。大作文无图。
- GET /writing/attempts → {active:Attempt|null, rows:Summary[]}，rows 为已交稿，倒序。GET /writing/attempts/:id → Attempt。查询前结算已到期练习。同一账号至多一个进行中，后端保证原子性。
- POST /writing/attempts {mode,qs,ai} 或重写 {parentId,task,ai} → Attempt。重写继承本人原稿和题面，previous 为旧正文，未计时 end=null，独立记录。ai 默认 false。交卷前可更改。
- PUT /writing/attempts/:id {version,answers,task,ai} → Attempt，保存时版本递增。POST /writing/attempts/:id/submit 同入参 → Attempt。幂等交卷，超时锁定最后已保存的版本，确保写入无竞态。正文每篇最多 20000 字符。版本冲突 409。评分异步后台处理，GET 查询结果。
- POST /writing/attempts/:id/review {} → Attempt，明确用户申请，幂等创建或重试失败，不重复评分成功题。DELETE /writing/attempts/:id?version=... → {deleted:true} 删除或放弃，版本不符拒绝。重写稿为独立快照，删除前说明影响。
- AI 服务由主代理实现于 nestjs/src/interface/writing/writing-ai.service.ts。后端开发者负责 writing.types.ts 导出以上类型。WritingAiService.generate(userId:number,task:Task,topic?:string): Promise<Question>；WritingAiService.evaluate(userId:number,attempt:Attempt):Promise<Evaluation>；EMPTY 空白、MATERIAL 无文字数据、UNASSESSABLE 证据不足均跳过，RETRY 仅重试失败篇，错误汇总到 errors；WritingAiService.assertQuestion(task:Task,q:Question):void 仅检查语义材料，类型、长度、安全和归属由后端开发者负责。校准开放前仅提供试用文字反馈，未出数字时 UI 明示原因。
- 日记采用 /writing/journal 前缀，独立表、DTO、服务和页面，独立版本与删除标记。不进入评分、知识笔记或原有工具。

## 可验证场景与界面

下表的 I、J 分别代表雅思写作和英文日记的功能文档。每条需求按所属场景关联，精确到测试标题的人工映射保存在[交付记录](../../docs/delivery/2026-12-27-writing/traceability.json)。

| 场景 | 来源 | 设计状态与用户可验证行为 |
|---|---|---|
| W01 | I FR-01–04、AC-01 | 准备页与放大图。生成失败保留前题，自带题不触发出题，题干和材料就绪才开考 |
| W02 | I FR-05–06、AC-02–04 | 专注编辑器。单练 20 / 40 分钟，整套共用 60 分钟。自动保存、切换与恢复不改截止时间，字数分别统计 |
| W03 | I FR-07–09、AC-05–06 | 交卷确认、待确认、已锁定、批改队列。只按服务器确认的授权和版本执行，离线撤回未送达时明示风险。失败只重试缺失的篇目 |
| W04 | I FR-10–11、FR-15、AC-07、AC-10 | 报告。逐篇四项核对引用，整套按 1 比 2 合成，缺答不报总分。校准通过前屏蔽数字 |
| W05 | I FR-12–13、AC-08 | 历史与修改。重写另存题面与原稿快照，删除前告知范围，跨账号查不到记录 |
| W06 | I FR-14、AC-09 | 电脑和 iPad 编辑与对照。放大、旋转、软键盘和返回焦点不重置已写内容 |
| J01 | J FR-01–04、AC-01–02、AC-04 | 当天纸页、日历、历史与删除确认。按本地日历补记，一天一篇，不存空正文 |
| J02 | J FR-05、FR-08、AC-03、AC-05 | 断网和冲突对照。版本递增，账号重验时暂时遮蔽文字，原账号可继续恢复当前页 |
| J03 | J FR-06–07、AC-06 | 个人日记。无批改、共享、通知正文、MCP 或词库联动，历史不返回正文 |
| J04 | J FR-09、AC-07 | 电脑和 iPad 持续输入与横竖屏切换。成功状态以本次版本确认为准，软键盘不打断输入 |
