---
title: 写作
status: approved
created: 2026-12-27
updated: 2027-01-01
---
# 写作 PRD 入口

个人学习 Web · 模块 `writing` · 已确认开发范围。用户已确认学术类雅思写作、网站自动出题和自带题目、计时、评分，以及单独的日记功能。[设计与试用原型](../../design/writing/ielts-writing/design.md)记录了交互选择。

## 从学习者的目的出发

在[个人学习导航](../settings/features/desktop-learning-nav/prd.md)的听力之后增加「写作」分组，直接列出两个目的地。两个入口各有自己的历史，打开写作无需先创建练习或选择课程。

| 今天想做什么 | 入口 | 再次打开 |
|---|---|---|
| 用 40 分钟写一篇议论文，找出最值得修改的一段 | [雅思写作](features/ielts-writing/prd.md) | 有进行中的练习时优先续写，交卷后可看原稿和分项反馈 |
| 写下今天的事，标记重点并插入照片和附件 | [英文日记](features/daily-journal/prd.md) | 回到当天的正文和保存状态，可按日期翻看以前的记录 |

## 正式功能目录（与索引同步）

- [雅思写作（学术类）](features/ielts-writing/prd.md)（`writing/ielts-writing`）
- [英文日记](features/daily-journal/prd.md)（`writing/daily-journal`）

## 适用边界

本轮面向个人学习网站的电脑和 iPad 浏览器。两项功能共用账号归属与保存反馈，但内容、计时、评分权限相互独立。既有「雅思单篇计时」继续用于阅读。日记不进入作文或知识笔记。用词建议只发送逐次确认的单句和选词位置。写完后可单独确认检查本句或整篇正文。

本模块仅覆盖这两项功能。除日记的手机扩展外，手机原生应用、插件、教师发题、公开分享、口语练习和学习能力总分均不在本轮。计时模式、评分服务和日记编辑规则详见各正文及同目录决策记录，实施、验收和上线状态另行记录。

## 已确认的日记扩展

[英文日记](features/daily-journal/prd.md#语境用词与手机日记)让电脑、iPad、iPhone App 和手机网页用户在写作时按需询问一个词的用法，并在手机上续写同一篇日记。仅主动获取建议时发送当句，此扩展不涉及雅思写作。

## 写完后再检查

[日记检查需求](features/daily-journal/prd.md#写完后的-ai-检查)补充语法、拼写和文字格式建议。每次主动点击发送并检查才提交所见纯文字。新检查的范围和交互见[可点击样稿](../../design/writing/daily-journal/proofreading/index.html)，不涉及雅思作文提交或评分。
