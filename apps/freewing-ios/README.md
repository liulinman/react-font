# Freewing iPhone 学习端

这里是独立的 SwiftUI 工程，支持 iOS 17 及以上。它与 `apps/english-world/ios` 下的 Capacitor 工程分别构建。当前源码包含学习首页铃铛、任务进度、通知分页和听力地图题。仓库保留工程的基础版本号，真机发布版本由构建参数指定。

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

## 本次改动

学习首页右上角的铃铛与「我的 → 消息通知」共享未读数。生成听力材料时，点首页进度可进入任务中心。翻到列表底部可继续加载历史通知。点开查看正文，关闭后返回原处。大字号与深色模式跟随系统设置。

见 [验证记录](验证记录.md)、[工程入口](Freewing/App/FreewingApp.swift)、[通知列表](Freewing/App/MessagesPage.swift) 和 [界面测试](UITests/FreewingUITests.swift)。
