# 个人学习 Web 需求核对记录

2026-12-23 · 维护证据。产品正文从[个人学习 Web 功能与导航](../settings/features/desktop-learning-nav/prd.md)进入，全部模块见[总目录](../README.md)。

## 依据与边界

- 用户明确保留个人收词、练习和听写，关闭教学发题。12 月 22 日确认移除个人 Web 的文章精读、复习手册和 GPT-5.6，区分两类阅读入口、调整好题收藏位置，支持电脑和 iPad。没有授权删除其他历史题目、记录或其他角色的功能。
- 以本轮开始时前后端 `mvp1.0` 工作树为基线，包含尚未提交的 Web 界面改动。对照前端导航、路由和各学习页，后端个人学习、词库统计、导入与作答汇总，以及[网页设计](../../design/settings/web-study/design.md)、[界面走查](../../delivery/2026-12-22-web-study/ui-review.md)与[插件 0.4.2 记录](../../delivery/2026-12-17-browser-reading-extension-r042/delivery.md)。原正文、同目录补充和决策仍在原址。
- 既有确认状态仅代表此前确认的范围。本次新增的实现细节供复核。个人选词记忆、批量导入与统计登记为草案。管理端、课堂、手机和原生应用不在此次改版内。环境、测试与上线状态不能由本记录推定。

## 旧条款与本次去向

| 原来源 | 修订或补充 | 保留边界 |
|---|---|---|
| [学习导航](../settings/features/desktop-learning-nav/prd.md)原四项菜单、FR-01 至 FR-11、AC-01 至 AC-10 | 保留各次修订顺序，前置个人任务表，新增 FR-12 至 FR-14、AC-11 至 AC-14 | 下线功能按 FR-08 处理，两个旧复习书签仍转场景听力。保留登录保护、品牌、来源与历史数据。 |
| [账号](../auth/features/account-access/prd.md)原注册与 11 月 26 日修订 | FR-15、AC-14 记录图形验证码加载失败和刷新 | 注册不再要求邮箱，邮件找回仅适用于已绑定的账号。 |
| [词库](../vocabulary/features/dictionary-workspace/prd.md) FR-04、AC-02 | FR-09 至 FR-10、AC-07 至 AC-09 区分勾选、看详情、编辑与保存 | 只退出制册，保留批量操作及[单词资料下载](../vocabulary/features/word-review-download/prd.md)。 |
| 词库导入入口、共同来源设计和重复处理 | [批量导入](../vocabulary/features/bulk-import/prd.md) FR-01 至 FR-07、AC-01 至 AC-06 | 区分预览、默认跳过和主动覆盖。插件单条收词沿用原数据保护。 |
| 词库选词、[昨日错词](../review/features/weak-word-repair/prd.md) FR-8 至 FR-10、[记忆地图](../review/features/word-journey/prd.md) FR-6 | [选词记忆与听写](../review/features/learning-session/prd.md) FR-01 至 FR-05、AC-01 至 AC-06，地图 AC-01 | 进入准备页不等于开始。区分会话、答题次数、完成词数与旧复习证据。 |
| 导航 FR-04、FR-10 及词库 FR-04 的统计入口 | [覆盖与学习数据](../vocabulary/features/word-statistics/prd.md) FR-01 至 FR-05、AC-01 至 AC-05 | 分开重复写入、当前等级、建词日期和词性标注次数。 |
| [阅读工作区](../reading/features/unified-workspace/prd.md) AC-01、AC-02、AC-11 至 AC-17 | AC-18 至 AC-19 补充重新选材和 iPad 横屏 | 保留计时、评分、题型、错词重试与原记录。重新选材不会自动提交。 |
| [扩展与收藏](../vocabulary/features/browser-reading-extension/prd.md) FR-17、FR-24 至 FR-33、AC-31 | FR-34 至 FR-35、AC-32 至 AC-34 记录复习范围和 0.4.2 站点授权 | 原题快照、原文链接及个人数据隔离不变。只在桌面 Chrome 使用插件，网页复习适用 iPad。 |
| [场景听力](../review/features/ai-listening/prd.md) FR-07、AC-07 和[雅思听力](../review/features/ielts-listening/prd.md) Q4、D02 | 场景 FR-18、AC-19 和雅思 FR-21、AC-19 | 按词与按材料两条独立流程。用户已明确纳入个人 iPad 浏览器，保留原音频、计时、服务与费用规则。 |
| [知识笔记](../notes/features/knowledge-notes/prd.md) FR-02、FR-03、AC-02 和[交互补充](../notes/features/knowledge-notes/interaction.md) | FR-15、AC-12 区分返回表单与保存词条 | 保留草稿、未保存提示、独立笔记与文件夹。 |
| [精读词卡](../intensive-reading/features/word-card/prd.md)、[复习册](../word-books/features/word-book/prd.md)、[笔记阅读](../notes/features/readable-notes/prd.md) AC-01、AC-04、AC-05 | 限定个人 Web 中失效的入口、制册与打印子句 | 历史材料和快照不清理，安全阅读和账号权限不变。 |

## 审核发现与待确认事项

1. 走查用的模拟响应只开放听音记忆。核对本地服务后确认五种模式都列为可用，已在走查记录注明更正。实际可选项受服务响应和逐词预览限制，未核对生产环境。
2. 批量导入可能忽略粘贴的中文。主动覆盖时，默认备注、来源、词性、程度等也可能改写旧值。是否保留输入中文、限制默认值覆盖，待产品确认。
3. 新记忆会话是否计入近 7 天正确率、昨日错词与记忆地图尚未确定。覆盖统计读取失败时仍可能同时出现空列表和错误提示，不能当成没有记录。
4. 旧稿要求长笔记在顶部返回，当前在底部。电脑 Web 无有效来源时登录后回词库，与旧导航 FR-06 的默认落点存在差异。两项均保留现状说明和原条款，待产品确认。
5. 未明确指名的其他题型继续保留。iPad 走查用模拟视口和触摸，完整听力作答、软键盘与旋转仍需实机核对。

## 条款保留核对

[逐行对应清单](2026-12-23-preservation.json)对照本轮开始时的工作树。34 份修改前文档共 1,483 个非空行均有去向，含无编号的例外、说明与决策。未改的文件原位保留。目录类改动更新关联、名称和历史状态，端范围类改动说明个人 iPad 例外，标题与日期只调整层级或时间标记，阅读补充更新验收范围，补齐来源修正词库模块的旧缺口描述。索引保留旧功能路径和归属，补上词库与精读词卡的历史关联。

项目需求解析器识别的原 743 条记录（634 条 FR/AC、109 条自动编号记录）均保持编号与正文。新增 62 条 FR/AC，共 805 条。既有用例的编号引用仍可解析。正文变更后用例依据需在下一次验收前重新核对，本次没有执行功能测试或线上验收。
