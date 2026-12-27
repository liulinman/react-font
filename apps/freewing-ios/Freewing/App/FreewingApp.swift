import SwiftUI

@main struct FreewingApp: App {
    @StateObject private var api = API()
    @StateObject private var jobs = ListeningJobs()
    @AppStorage("appearance") private var appearance = 0

    var body: some Scene {
        WindowGroup {
            ZStack {
                if api.checking {
                    VStack(spacing:22) {
                        Image("Logo").resizable().frame(width:78,height:78).clipShape(RoundedRectangle(cornerRadius:20))
                        ProgressView("正在打开学习记录…")
                    }
                } else if api.signedIn {
                    LearnerTabs().id(api.user.id)
                } else if api.offline {
                    ContentUnavailableView {
                        Label("暂时无法连接",systemImage:"wifi.slash")
                    } description: { Text("学习记录会保留在服务器上，请联网后重试。") }
                    actions: { Button("重试") { Task { await api.restore() } }.buttonStyle(.borderedProminent) }
                } else {
                    AccessView()
                }
            }
            .environmentObject(api)
            .environmentObject(jobs)
            .tint(.blue)
            .preferredColorScheme(appearance == 0 ? nil : (appearance == 2 ? .dark : .light))
            .task { await api.restore() }
            .onChange(of:api.user.id) { old, new in if !old.isEmpty && old != new { jobs.reset() } }
        }
    }
}

private struct LearnerTabs: View {
    @EnvironmentObject var api: API
    @EnvironmentObject var jobs: ListeningJobs
    @State private var tab = 0
    @State private var toolsPath: [StudyTool] = []
    @State private var unread = 0
    @State private var countRequest: UUID?
    @Environment(\.scenePhase) private var phase

    // A count requested before an inbox read receipt must not restore a stale badge.
    private var unreadBadge: Binding<Int> {
        Binding(get: { unread }, set: { value in
            countRequest = nil
            unread = value
        })
    }

    private func refreshUnread() async {
        let request = UUID()
        countRequest = request
        if let count = try? await api.get("/notifications/unread-count"),
           !Task.isCancelled, countRequest == request {
            unread = count["count"].int
        }
    }

    var body: some View {
        TabView(selection:$tab) {
            NavigationStack {
                LearningHome(unread: unreadBadge, refreshUnread: refreshUnread, showTools: { toolsPath.removeAll(); tab = 2 })
            }
                .tabItem { Label("学习",systemImage:"house.fill") }.tag(0)
            NavigationStack { WordLibraryView(root:true) }
                .tabItem { Label("词库",systemImage:"books.vertical.fill") }.tag(1)
            NavigationStack(path:$toolsPath) { Toolbox() }
                .tabItem { Label("工具",systemImage:"square.grid.2x2.fill") }.badge(jobs.activeCount).tag(2)
            NavigationStack { AccountView(unread: unreadBadge) }
                .tabItem { Label("我的",systemImage:"person.crop.circle") }.tag(3)
        }
        .task(id:phase) {
            guard phase == .active else { return }
            try? await jobs.refresh(api)
        }
        .task(id:phase) {
            guard phase == .active else { return }
            while !Task.isCancelled {
                await refreshUnread()
                do { try await Task.sleep(for:.seconds(60)) } catch { break }
            }
        }
    }
}

private struct LearningHome: View {
    @EnvironmentObject var api:API
    @EnvironmentObject var jobs:ListeningJobs
    @Environment(\.dynamicTypeSize) var typeSize
    @Binding var unread: Int
    let refreshUnread: () async -> Void
    let showTools:()->Void
    @State private var stats = J(NSNull())
    @State private var loadError = false
    private var columns:[GridItem] { Array(repeating:GridItem(.flexible(),spacing:12), count:typeSize.isAccessibilitySize ? 1 : 2) }
    private func shortcut(_ symbol: String, badge: Int = 0) -> some View {
        Image(systemName: symbol)
            .font(.body.weight(.medium)).dynamicTypeSize(...DynamicTypeSize.xLarge)
            .foregroundStyle(.blue)
            .frame(width: 38, height: 38)
            .background(Color.studyPanel, in: Circle())
            .overlay(alignment: .topTrailing) {
                if badge > 0 {
                    Text(badge > 99 ? "99+" : String(badge))
                        .font(.system(size: 12, weight: .semibold, design: .rounded))
                        .monospacedDigit().foregroundStyle(.white)
                        .padding(.horizontal, 5).frame(minWidth: 19, minHeight: 19)
                        .background(Color(rgb: 0xD42F42), in: Capsule())
                        .overlay(Capsule().stroke(Color.studyPanel, lineWidth: 1.5))
                        .fixedSize().offset(x: 5, y: -4)
                        .accessibilityHidden(true)
                }
            }
            .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
    }

    private var taskProgress: some View {
        let count = jobs.activeCount
        let title = count > 1 ? "正在生成 \(count) 份听力材料" : "听力材料生成中"
        let detail = count == 1
            ? jobs.materials.first(where: jobs.isRunning).map(ListeningRoutes.status) ?? "查看任务进度"
            : "查看全部任务"
        return NavigationLink(value: StudyTool.jobs) {
            HStack(spacing: 10) {
                Image(systemName: "waveform").foregroundStyle(.blue)
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(.subheadline.weight(.semibold))
                    Text(detail).font(.footnote).foregroundStyle(.secondary).monospacedDigit()
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(.secondary)
            }
            .padding(.horizontal, 14).padding(.vertical, 11)
            .background(Color.studyPanel, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(ToolPressStyle()).accessibilityIdentifier("home.jobs")
        .accessibilityLabel("任务中心").accessibilityValue("\(title)，\(detail)")
    }

    private var banner:some View {
        NavigationLink {
            LearnView()
        } label: {
            HStack(spacing:8) {
                VStack(alignment:.leading,spacing:7) {
                    Text("每日词卡").font(.subheadline.weight(.medium)).opacity(0.85)
                    Text("词汇学习").font(.title.bold())
                    HStack(spacing:13) {
                        Text("开始学习")
                        Image(systemName:"arrow.right")
                    }
                    .font(.subheadline.weight(.semibold)).foregroundStyle(Color(red:0.09,green:0.30,blue:0.70))
                    .padding(.horizontal,18).frame(minHeight:44).background(.white,in:Capsule()).padding(.top,4)
                }
                Spacer(minLength:0)
                if !typeSize.isAccessibilitySize {
                    ZStack {
                        RoundedRectangle(cornerRadius:15).fill(.white.opacity(0.26)).rotationEffect(.degrees(-16)).offset(x:-18,y:-3)
                        RoundedRectangle(cornerRadius:15).fill(Color(red:0.73,green:0.87,blue:1)).rotationEffect(.degrees(-3))
                        ZStack {
                            RoundedRectangle(cornerRadius:15).fill(.linearGradient(colors:[.white,Color(red:0.87,green:0.93,blue:1)],startPoint:.top,endPoint:.bottom))
                            Text("Aa").font(.system(size:38,weight:.semibold,design:.serif)).foregroundStyle(Color(red:0.12,green:0.33,blue:0.71))
                        }.rotationEffect(.degrees(12)).offset(x:12,y:10)
                    }.frame(width:83,height:111).shadow(color:.black.opacity(0.06),radius:6,y:4).padding(.trailing,18).accessibilityHidden(true)
                }
            }.padding(19).foregroundStyle(.white)
                .background(.linearGradient(colors:[Color(red:0.08,green:0.28,blue:0.64),Color(red:0.22,green:0.51,blue:0.96)],startPoint:.topLeading,endPoint:.bottomTrailing),in:RoundedRectangle(cornerRadius:23))
        }.buttonStyle(.plain).accessibilityIdentifier("home.learn")
    }
    var body:some View {
        ScrollView {
            VStack(alignment:.leading,spacing:14) {
                HStack(spacing:6) {
                    Image("Logo").resizable().frame(width:36,height:36).clipShape(RoundedRectangle(cornerRadius:11))
                    Text("Freewing").font(.title2.bold()).lineLimit(1).minimumScaleFactor(0.68)
                    Spacer(minLength:0)
                    NavigationLink(value: StudyTool.notes) { shortcut("note.text") }
                        .buttonStyle(ToolPressStyle()).accessibilityLabel("知识笔记").accessibilityIdentifier("home.notes")
                    NavigationLink {
                        MessagesPage(unread: $unread)
                    } label: {
                        shortcut("bell", badge: unread)
                    }
                    .buttonStyle(ToolPressStyle()).accessibilityIdentifier("home.messages")
                    .accessibilityLabel("消息通知")
                    .accessibilityValue(unread > 0 ? "\(unread) 条未读" : "没有未读消息")
                }
                if jobs.activeCount > 0 { taskProgress }
                banner
                VStack(spacing:8) {
                    HStack {
                        Text("专项练习").font(.title3.bold())
                        Spacer()
                        Button(action:showTools) { Label("全部工具",systemImage:"square.grid.2x2").font(.subheadline).frame(minHeight:44) }
                            .accessibilityIdentifier("home.tools")
                    }
                    LazyVGrid(columns:columns,spacing:12) {
                        tile(.listening, "专项与整卷模拟")
                        tile(.reading, "自主与限时练习")
                        tile(.scenes, "听对话，练填空")
                        tile(.review, "回顾学过的词")
                    }
                }
                VStack(alignment:.leading,spacing:8) {
                    HStack {
                        Text("近七天").font(.title3.bold())
                        Spacer()
                        NavigationLink { ProgressHistoryView() } label: {
                            HStack { Text("默写记录"); Image(systemName:"chevron.right").font(.caption) }
                                .font(.subheadline).frame(minHeight:44)
                        }
                    }
                    (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment:.leading)) : AnyLayout(HStackLayout(spacing:18))) {
                        stat(stats.isNull ? "—" : stats["totalCount"].string, "默写词次")
                        if !typeSize.isAccessibilitySize { Divider().frame(height:38) }
                        stat(stats.isNull || stats["totalCount"].int == 0 ? "—" : "\(Int(stats["accuracy"].double.rounded()))%", "默写正确率")
                        if loadError { Button("重试") { Task { await load() } } }
                    }.studyCard()
                }
            }.frame(maxWidth:650).padding(.horizontal,18).padding(.vertical,12).frame(maxWidth:.infinity)
        }.background(StudyBackdrop())
            .navigationDestination(for:StudyTool.self) { $0.destination }
            .navigationTitle("学习").toolbar(.hidden,for:.navigationBar)
            .refreshable { await refreshUnread(); await load(); try? await jobs.refresh(api) }
            .task { await load() }
    }
    private func load() async {
        do {
            let response = try await api.post("/recite/stats",["days":7])
            stats = response["statistics"]; loadError = false
        } catch { if !Task.isCancelled { loadError = true } }
    }
    private func stat(_ value:String, _ name:String) -> some View {
        VStack(alignment:.leading,spacing:4) {
            Text(value).font(.system(.title,design:.rounded,weight:.semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.65)
            Text(name).font(.caption).foregroundStyle(.secondary)
        }.frame(maxWidth:.infinity,alignment:.leading)
    }
    private func tile(_ tool: StudyTool, _ detail: String) -> some View {
        NavigationLink(value:tool) {
            VStack(alignment: .leading, spacing: 5) {
                StudyToolArt(tool: tool).offset(x: -3).padding(.bottom, 3)
                Text(tool.title).font(.headline)
                Text(detail).font(.caption).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, minHeight: 90, alignment: .leading).padding(14)
            .background(Color.studyPanel, in: RoundedRectangle(cornerRadius: 20))
            .contentShape(Rectangle())
        }
        .buttonStyle(ToolPressStyle()).accessibilityIdentifier("home." + tool.rawValue)
    }
}
