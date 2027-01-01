# 实施与验证

复用已有身份、版本、日记格式。NestJS 提供只读建议计算，不查询日记库。各端用独立显式操作 POST /writing/journal/suggestions，X-Requested-With 为 journal/<当前用户 id>，正文仅 {sentence,start,end}，按 UTF-16 半开区间，单句至多 400、片段 1 至 60。返回 data.suggestions，每项 {word,meaning,reason}，最多三条，用纯文本渲染。无自动重试。表单失败不清空原文。服务端限制字段、输入、模型响应及异常泄露。

Web 在原 ProseMirror 编辑器内使用 decoration、历史事务和可取消对话框。复用在手机网页，普通段落模式不暴露新增复杂排版的操作。原生端沿用现有鉴权与系统编辑器，处理输入法、版本冲突和只读保护。无数据库迁移。先独立测试边界和组件，再构建及使用合成数据走查，保留真机及真实模型未测项。
