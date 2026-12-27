# 写作一致性核对

项目已有 Spec Kit 1.2.3 集成，无扩展钩子。以显式工作目录运行前置检查，未切换或改写项目默认功能目录。

```sh
SPECIFY_FEATURE_DIRECTORY=specs/013-writing SPECIFY_FEATURE_NO_PERSIST=1 bash .specify/scripts/bash/check-prerequisites.sh --json --require-spec --require-tasks --include-tasks
```

返回目录为 specs/013-writing，包含 tasks.md。输出只验证文件前提。以下为需求、方案和实现之间的人工复核。

- 41 项 FR / AC 都已映射到场景与任务。日记和雅思写作只复用会话与网站外壳，数据边界无重叠。
- 题图的练习资格与批改资格分开。清晰图片可以作答，文字模型无法据此判断图表内容。授权只对本次稿件有效。数字分数默认关闭。
- 保护规则在服务器端执行。自带题不依赖 AI，写作与日记在审核、权限和测试上分开。覆盖明细按执行器证据和人工核对分别记录。
- 仍缺少实体 iPad 输入证据与获授权的人工判分样本。未经校准不开放数字分数。公开教程和验收结果均无上线含义。
