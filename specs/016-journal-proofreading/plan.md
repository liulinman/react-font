# 开发计划

沿用登录与日记所有者校验。POST /writing/journal/proofread 仅接受 scope (sentence 或 body) 和 text。预览与发送完全一致，UTF-16 本句最多 400、正文最多 20000。正文段落用 LF 保留空行。排除标题、小标题、图注、附件、日期等元数据。服务商仅获 text。用户主动发送一次，不持久化检查内容，不自动重试，客户端超时 65 秒。

返回 data.issues 和 partial。最多 24 条，每条 start、end 为 UTF-16 半开区间，original 1 至 180，replacement 0 至 180，reason 中文最多 180，kind 为 grammar、spelling、format、style。禁止跨行、重叠或偏移不符。重复词不猜测。服务端校验和客户端校验相互独立。

Web 在 ProseMirror 映射位置，iOS 用原生选区。临时显示定位，逐项变更走编辑器历史与保存。手工修改作废，取消忽略晚到响应。用合成例句做单测、浏览器和模拟器验证，隔离服务商进行集成回归，核对公开文档。
