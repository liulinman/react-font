# Freewing iPhone 学习端

这里是独立的 SwiftUI 工程，支持 iOS 17 及以上。它与 `apps/english-world/ios` 下的 Capacitor 工程分别构建。当前源码包含学习首页铃铛、任务进度、通知分页、听力地图题和英文日记。仓库保留工程的基础版本号，真机发布版本由构建参数指定。

## 运行与验证

在安装了 Xcode 及 iPhone 模拟器的 Mac 上打开 [Freewing.xcodeproj](Freewing.xcodeproj)，选择 Freewing 方案及一台模拟器运行。在本目录可执行以下操作。

| 命令 | 作用 |
| --- | --- |
| `bash scripts/test.sh` | 启动本地 Node 示例服务与一次性模拟器，执行单元和界面测试 |
| `bash scripts/build.sh --simulator` | 生成 Release 模拟器包 |
| `bash scripts/build.sh --development` | 使用已有的本地开发签名生成设备安装包 |
| `bash "安装到 iPhone.command" --check` | 校验已生成的设备包及开发签名 |
| `python3 scripts/package-source.py` | 按白名单导出独立源码压缩包 |

普通运行会访问学习服务。测试使用本地示例和隔离会话，测试脚本需要空闲的 48197 端口。签名、个人设备信息和构建产物保留在开发机，仓库没有预签名安装包。真机需先在 Xcode 中为应用标识选择有权限的开发团队。

## 英文日记

在「工具 → 听读与笔记 → 英文日记」打开今天，点日期可补记或续写。正文停止编辑后会自动保存到当前账号，也可以手动保存。版本冲突时可以对照或复制尚未同步的文字。手机只编辑普通段落，电脑写下的标题原样保留。遇到包含附件或手机无法无损保存的排版时，正文只读，请在电脑或 iPad 上继续。

写到想不起的词可以先写中文，点蓝色虚线，或在同一句里选词后点「AI 用词」。打开预览、编辑、关闭和保存均不触发建议请求。只有主动点「获取建议」才会把预览中的这句话和词的位置发给 AI。若全文只有一句，预览会额外说明。点选候选后可在工具栏撤销或重做。失败后需再次点击获取建议。

[日记数据和文本范围](Freewing/App/JournalData.swift) · [输入和撤销](Freewing/App/JournalEditor.swift) · [界面和主动发送入口](Freewing/App/JournalPage.swift) · [单元测试](Tests/JournalTests.swift)

## 消息通知

学习首页右上角的铃铛与「我的 → 消息通知」共享未读数。生成听力材料时，点首页进度可进入任务中心。翻到列表底部可继续加载历史通知。点开查看正文，关闭后返回原处。大字号与深色模式跟随系统设置。

见 [验证记录](验证记录.md)、[工程入口](Freewing/App/FreewingApp.swift)、[通知列表](Freewing/App/MessagesPage.swift) 和 [界面测试](UITests/FreewingUITests.swift)。
