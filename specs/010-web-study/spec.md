# 个人 Web 学习工作区

本次以[导航需求](../../docs/prd/settings/features/desktop-learning-nav/prd.md) FR-08 至 FR-11、[阅读工作区](../../docs/prd/reading/features/unified-workspace/prd.md) AC-13 至 AC-17 和[收藏](../../docs/prd/vocabulary/features/browser-reading-extension/prd.md) AC-31 为依据。

| 用户动作 | 实现与边界 | 检查 |
| --- | --- | --- |
| 从精读或手册书签进入 | 路由替换到自主练习或词库，丢弃旧 ID 和查询，不请求历史模块 | router.test、desktop-learning-nav |
| 选词听写 | 首页和记忆地图向现有预览传本人词条 ID，用户确认后创建会话，暂停、刷新和重试沿用原会话 | screenshot-demo、learning-listening-session |
| 从个人练习进入计时 | 列出成功、有正文及题目、非微练习的文章，打开后取详情，倒计时与草稿仍按本人和任务隔离 | ReadingExamLibrary、ContextLabPage.test、context-lab-ielts-exam |
| 插件返回收藏 | 同一查询参数驱动侧栏、标题和收藏视图，按收藏人加载，保留阅读原文与重做 | ReadingFavorites.test、EnglishHeader.test |
| 兼容平板 | 视口订阅与手动偏好隔离，900 以下含边界使用抽屉，901 至 1180 默认图标栏，其他宽度默认展开 | desktop-learning-nav、login-layout、WebKit 触摸检查 |
| 移除不支持的模型 | Web 提交 DeepSeek，服务端在新建任务和请求供应商前检查旧值。历史查询无需调用模型 | word-library-batch-context-lab、后台模型校验测试 |

不对已保存的笔记、题目、单词、作答、学习状态进行迁移或删除。浏览器扩展、手机原生客户端和管理后台视觉不在本次范围。设计见[设计说明](../../docs/design/settings/web-study/design.md)。
