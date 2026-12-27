import SwiftUI

struct InboxMessage: Identifiable {
    let id: String
    let title: String
    let body: String
    let summary: String
    let category: String
    let priority: String
    let date: Date?
    var isRead: Bool

    init(_ item: J) {
        id = item.id
        let heading = item["title"].string.trimmingCharacters(in: .whitespacesAndNewlines)
        title = heading.isEmpty ? "消息通知" : heading
        body = item["body"].string.trimmingCharacters(in: .whitespacesAndNewlines)
        summary = body.prefix(220).split(whereSeparator: \.isWhitespace).joined(separator: " ")
        category = item["category"].string
        priority = item["priority"].string
        isRead = !item["readAt"].isNull
        date = Self.parse(item["publishedAt"].string) ?? Self.parse(item["createTime"].string)
    }

    static func parse(_ text: String) -> Date? {
        guard !text.isEmpty else { return nil }
        return (try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(text))
            ?? (try? Date.ISO8601FormatStyle().parse(text))
    }

    enum Period: String, CaseIterable, Identifiable {
        case today = "今天", yesterday = "昨天", earlier = "更早"
        var id: Self { self }
    }

    func period(relativeTo now: Date, calendar: Calendar = .current) -> Period {
        guard let date else { return .earlier }
        if calendar.isDate(date, inSameDayAs: now) { return .today }
        if let previous = calendar.date(byAdding: .day, value: -1, to: now),
           calendar.isDate(date, inSameDayAs: previous) { return .yesterday }
        return .earlier
    }
}

struct MessageInbox {
    private(set) var messages: [InboxMessage] = []
    private(set) var cursor = ""

    var unreadCount: Int { messages.filter { !$0.isRead }.count }

    mutating func merge(_ page: J, replacing: Bool) {
        if replacing { messages.removeAll() }
        var ids = Set(messages.map(\.id))
        for item in page["list"].array where !item.id.isEmpty && ids.insert(item.id).inserted {
            messages.append(InboxMessage(item))
        }
        let next = page["nextCursor"].string
        cursor = !replacing && next == cursor ? "" : next
    }

    mutating func markRead(_ id: String? = nil) {
        for i in messages.indices where id == nil || messages[i].id == id {
            messages[i].isRead = true
        }
    }

    func groups(unreadOnly: Bool, now: Date) -> [(period: InboxMessage.Period, items: [InboxMessage])] {
        let visible = unreadOnly ? messages.filter { !$0.isRead } : messages
        let grouped = Dictionary(grouping: visible) { $0.period(relativeTo: now) }
        return InboxMessage.Period.allCases.compactMap { period in
            grouped[period].map { (period, $0) }
        }
    }
}

struct MessagesPage: View {
    @EnvironmentObject private var api: API
    @Binding var unread: Int
    @State private var inbox = MessageInbox()
    @State private var unreadOnly = false
    @State private var opened: InboxMessage?
    @State private var loading = false
    @State private var started = false
    @State private var saving = false
    private enum Page { case first, next }
    @State private var failedPage: Page?
    @State private var confirmedCount: Int?
    @State private var countRequest: UUID?
    @State private var readFailed = false
    @State private var allFailed = false

    private var visibleCount: Int { max(unread, inbox.unreadCount) }
    private var hasMore: Bool {
        !inbox.cursor.isEmpty && (!unreadOnly || confirmedCount != unread || inbox.unreadCount < unread)
    }

    var body: some View {
        let now = Date.now
        let groups = inbox.groups(unreadOnly: unreadOnly, now: now)
        List {
            if !inbox.messages.isEmpty {
                Picker("消息范围", selection: $unreadOnly) {
                    Text("全部消息").tag(false)
                    Text(visibleCount > 0 ? "未读（\(visibleCount)）" : "未读").tag(true)
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("inbox.filter")
                .disabled(loading || saving)
                .onChange(of: unreadOnly) { _, selected in
                    if selected && hasMore { Task { await load(.next) } }
                }
                .listRowSeparator(.hidden)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }
            if allFailed && visibleCount > 0 {
                retry("未能全部标为已读", button: "重试全部已读") { await markRead(nil) }
            }
            ForEach(groups, id: \.period) { group in
                Section {
                    ForEach(group.items) { item in
                        Button {
                            opened = item
                            readFailed = false
                            if !item.isRead { Task { await markRead(item) } }
                        } label: {
                            MessageRow(item: item, period: group.period)
                        }
                        .buttonStyle(.plain)
                        .disabled(saving || loading)
                        .accessibilityIdentifier("inbox.row.\(item.id)")
                        .accessibilityValue(item.isRead ? "已读" : "未读")
                        .accessibilityHint("打开全文")
                        .listRowInsets(EdgeInsets(top: 15, leading: 15, bottom: 15, trailing: 15))
                        .listRowBackground(Color.studyPanel)
                    }
                } header: {
                    Text(group.period.rawValue)
                        .font(.headline).foregroundStyle(Color.primary.opacity(0.8))
                        .accessibilityAddTraits(.isHeader)
                }
            }

            if loading || !started {
                ProgressView("正在加载消息…").frame(maxWidth: .infinity)
                    .listRowBackground(Color.clear)
            } else if let failedPage {
                retry("消息加载失败", button: "重新加载") { await load(failedPage) }
            } else if hasMore {
                Button {
                    Task { await load(.next) }
                } label: {
                    Label(unreadOnly ? "加载更多未读消息" : "更多消息", systemImage: "chevron.down")
                        .font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, minHeight: 44)
                }
                .disabled(saving)
                .accessibilityIdentifier("inbox.more")
                .listRowBackground(Color.clear)
            } else if groups.isEmpty && visibleCount > 0 {
                retry("有新消息，刷新后查看。", button: "刷新消息") { await load() }
            } else if groups.isEmpty {
                StudyEmpty(unreadOnly ? "没有未读消息" : "暂无消息",
                           unreadOnly ? "所有消息都已读完。" : "收到新通知后会显示在这里。",
                           symbol: unreadOnly ? "checkmark.circle" : "bell",
                           tint: unreadOnly ? .teal : .blue)
                    .padding(.top, 64)
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
            }
        }
        .studyPage()
        .contentMargins(.top, 8, for: .scrollContent)
        .navigationTitle("消息通知")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if visibleCount > 0 && !inbox.messages.isEmpty {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("全部已读") { Task { await markRead(nil) } }
                        .disabled(loading || saving)
                        .accessibilityIdentifier("inbox.readAll")
                }
            }
        }
        .sheet(item: $opened) { item in
            MessageDetail(item: item, readFailed: readFailed) {
                Task { await markRead(item) }
            }
        }
        .refreshable { await load() }
        .task { await load() }
    }

    private func retry(_ message: String, button: String, action: @escaping () async -> Void) -> some View {
        VStack(spacing: 6) {
            Text(message).font(.subheadline).foregroundStyle(.secondary)
            Button(button) { Task { await action() } }
                .buttonStyle(.bordered).disabled(loading || saving)
        }
        .padding(.top, inbox.messages.isEmpty ? 70 : 0)
        .frame(maxWidth: .infinity)
        .listRowSeparator(.hidden).listRowBackground(Color.clear)
    }

    private func load(_ page: Page = .first) async {
        guard !loading, !saving else { return }
        loading = true
        failedPage = nil
        do {
            var updated = inbox
            var cursor = page == .first ? "" : inbox.cursor
            var visited = Set<String>()
            // Withdrawn notices can leave an empty page with a valid next cursor.
            // Limit automatic paging so sparse inboxes never hold the UI indefinitely.
            repeat {
                let response = try await api.get("/notifications", cursor.isEmpty ? [:] : ["cursor": cursor])
                try Task.checkCancellation()
                updated.merge(response, replacing: cursor.isEmpty)
                visited.insert(cursor)
                cursor = updated.cursor
                if unreadOnly {
                    if updated.unreadCount >= 20 || (updated.unreadCount > 0 && updated.unreadCount >= unread) { break }
                } else if !response["list"].array.isEmpty { break }
            } while !cursor.isEmpty && !visited.contains(cursor) && visited.count < 5
            inbox = updated
        } catch {
            if !Task.isCancelled { failedPage = page }
        }
        loading = false
        started = true
        guard page == .first, failedPage == nil, !Task.isCancelled else { return }

        // The counter must not block reading or overwrite a later read receipt.
        confirmedCount = nil
        let request = UUID()
        countRequest = request
        if let result = try? await api.get("/notifications/unread-count"),
           countRequest == request, !Task.isCancelled {
            confirmedCount = result["count"].int
            unread = result["count"].int
            if unread == 0 { allFailed = false }
        }
    }

    private func markRead(_ item: InboxMessage?) async {
        guard !saving, !loading else { return }
        saving = true
        countRequest = nil
        if item == nil { allFailed = false } else { readFailed = false }
        defer { saving = false }
        do {
            let path = item.map { "/notifications/\($0.id)/read" } ?? "/notifications/read-all"
            let result = try await api.post(path)
            inbox.markRead(item?.id)
            unread = result["unreadCount"].int
            confirmedCount = unread
            if unread == 0 { allFailed = false }
        } catch {
            if item == nil { allFailed = true } else { readFailed = true }
        }
    }
}

private struct MessageIcon: View {
    let item: InboxMessage
    @ScaledMetric(relativeTo: .body) private var diameter = 39

    private var style: (String, Color) {
        switch item.category {
        case "ielts_daily": ("book.fill", .blue)
        case "exam_vocabulary": ("character.book.closed.fill", .teal)
        case "recent_event": ("globe.asia.australia.fill", .indigo)
        case "announcement": ("megaphone.fill", .orange)
        case "system": ("gearshape.fill", .secondary)
        default: ("bell.fill", .blue)
        }
    }

    var body: some View {
        let (symbol, tint) = style
        let size = min(diameter, 50)
        Image(systemName: symbol)
            .font(.system(size: size * 0.46, weight: .medium))
            .foregroundStyle(tint)
            .frame(width: size, height: size)
            .background(tint.opacity(0.12), in: Circle())
            .overlay(alignment: .topTrailing) {
                if !item.isRead {
                    Circle().fill(.blue).frame(width: 10, height: 10)
                        .overlay(Circle().stroke(Color.studyPanel, lineWidth: 2))
                }
            }
            .accessibilityHidden(true)
    }
}

private struct MessageRow: View {
    let item: InboxMessage
    let period: InboxMessage.Period
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        let header = type.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 8))
        HStack(alignment: .top, spacing: 12) {
            if !type.isAccessibilitySize { MessageIcon(item: item) }
            VStack(alignment: .leading, spacing: 5) {
                header {
                    if type.isAccessibilitySize && !item.isRead {
                        Label("未读", systemImage: "circle.fill").font(.caption.bold()).foregroundStyle(.blue)
                    }
                    Text(verbatim: item.title)
                        .font(.body.weight(item.isRead ? .medium : .semibold))
                        .lineLimit(type.isAccessibilitySize ? nil : 2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if let date = item.date {
                        Text(period == .earlier
                             ? date.formatted(.dateTime.month().day())
                             : date.formatted(.dateTime.hour().minute()))
                            .font(.caption).foregroundStyle(.secondary).fixedSize()
                    }
                }
                if item.priority == "urgent" || item.priority == "important" {
                    Label(item.priority == "urgent" ? "紧急" : "重要", systemImage: "flag.fill")
                        .font(.caption.weight(.medium)).foregroundStyle(.red)
                }
                if !item.summary.isEmpty {
                    Text(verbatim: item.summary).font(.subheadline).foregroundStyle(Color.primary.opacity(0.64))
                        .lineSpacing(3).lineLimit(2)
                }
            }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

// Leave space for the heading, date and a short bilingual note even on a compact phone.
private struct MessageReadingHeight: CustomPresentationDetent {
    static func height(in context: Context) -> CGFloat? {
        min(context.maxDetentValue, max(410, context.maxDetentValue * 0.52))
    }
}

private struct MessageDetail: View {
    let item: InboxMessage
    let readFailed: Bool
    let retry: () -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text(verbatim: item.title).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                    if let date = item.date {
                        Text(date.formatted(date: .long, time: .shortened))
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    if readFailed {
                        Button("未能标为已读，点击重试", action: retry)
                            .frame(minHeight: 44).accessibilityIdentifier("inbox.retry")
                    }
                    Divider()
                    Text(verbatim: item.body).font(.body).lineSpacing(6).textSelection(.enabled)
                        .accessibilityIdentifier("inbox.body")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 22).padding(.vertical, 12)
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }.accessibilityIdentifier("inbox.dismiss")
                }
            }
        }
        .presentationDragIndicator(.visible)
        .presentationDetents(type.isAccessibilitySize || item.body.count > 220 ? [.large] : [.custom(MessageReadingHeight.self), .large])
    }
}
