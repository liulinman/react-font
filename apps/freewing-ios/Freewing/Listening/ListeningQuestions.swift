import SwiftUI

enum ListeningQuestion {
    // Map questions share the diagram's scroll anchor. A row anchor would scroll the plan away.
    static func mapAnchor(_ group: J) -> String? {
        guard group["kind"].string == "map", group["map"]["nodes"].array.count >= 2,
              let first = group["questions"].array.first else { return nil }
        return "plan-\(first.id)"
    }

    static func wordBank(_ group: J) -> Bool {
        group["kind"].string == "completion" && group["format"].string == "flow" && !group["options"].array.isEmpty
    }
    static func display(_ option: J, bank: Bool = false) -> String {
        let text = option["text"].string
        if bank { return text }
        return text.isEmpty || text == option.id ? option.id : "\(option.id) · \(text)"
    }
    static func prompt(_ question: J, group: J) -> String {
        let text = question["prompt"].string
        guard ["completion","sentence"].contains(group["kind"].string) else { return text }
        let table = group["format"].string == "table"
        let before = question["before"].isNull ? (table ? "" : text) : question["before"].string
        let after = question["after"].string
        let gap = [before, "_____", after].filter { !$0.isEmpty }.joined(separator: " ")
        return table ? "\(text)\n\(gap)" : gap
    }
}

struct ListeningGroup: View {
    @ObservedObject var exam: ListeningAttempt
    let group: J
    let viewportHeight: CGFloat
    let focus: FocusState<Int?>.Binding
    let next: () -> Void
    @State private var mapQuestion: Int?
    @State private var lastMapID: Int?
    @State private var sheetHeight: CGFloat = 0
    @Environment(\.dynamicTypeSize) private var textSize
    private var questions: [J] { group["questions"].array }
    private var ids: [Int] { questions.map { $0["id"].int } }
    private var kind: String { group["kind"].string }
    private var options: [J] { group["options"].array }
    private var bank: Bool { ListeningQuestion.wordBank(group) }
    private var currentQuestion: J? {
        let current = ids.contains(exam.cursor) ? exam.cursor : lastMapID
        return questions.first { $0["id"].int == current } ?? questions.first
    }
    private var multiple: Bool { kind == "multiple" }
    private var selected: Int { ids.filter { !exam.draft.answer($0).isEmpty }.count }
    private var range: String {
        if ids.count == 1 { return "Question \(ids.first ?? 0)" }
        return "Questions \(ids.first ?? 0)–\(ids.last ?? 0)"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            heading
            if let anchor = ListeningQuestion.mapAnchor(group), let question = currentQuestion {
                let id = question["id"].int
                diagram(id)
                    .id(anchor)
                    .onChange(of: exam.cursor, initial: true) { _, selected in
                        if ids.contains(selected) { lastMapID = selected }
                    }
                row(question)
            } else {
                if kind == "map" {
                    Label("这组题缺少地图。请返回材料列表再打开本次练习。", systemImage: "map")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                if bank || kind == "matching" { optionBank }
                if multiple {
                    combined
                } else {
                    ForEach(questions) { question in
                        Divider()
                        row(question).id(question["id"].int)
                    }
                }
            }
        }
        .studyCard()
        .sheet(isPresented: Binding(get: { mapQuestion != nil }, set: { if !$0 { mapQuestion = nil } })) {
            ListeningMapSheet { mapSheet($0) }
        }
    }

    private var heading: some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(range).font(.subheadline.bold()).foregroundStyle(.tint)
            let title = group["title"].string
            let instruction = group["instruction"].string
            if !title.isEmpty && title != questions.first?["prompt"].string {
                Text(title).font(.title3.bold())
            }
            if !instruction.isEmpty && instruction != questions.first?["prompt"].string {
                Text(instruction).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
            }
            if kind == "matching" {
                Text(group["reusable"].bool ? "选项可重复使用" : "每个选项只能使用一次").font(.caption).foregroundStyle(.secondary)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private var optionBank: some View {
        VStack(alignment: .leading, spacing: 6) {
            if bank {
                Text(options.map { $0["text"].string }.joined(separator: "   ·   "))
            } else {
                ForEach(options) { option in
                    Text(ListeningQuestion.display(option))
                }
            }
        }
        .font(.subheadline).frame(maxWidth: .infinity, alignment: .leading)
        .padding(12).background(Color.accentColor.opacity(0.06), in: RoundedRectangle(cornerRadius: 12))
    }

    private var combined: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(questions.first?["prompt"].string ?? "").font(.body.weight(.medium))
            if !exam.reviewed {
                Text(selected == ids.count ? "已选满，取消一项后可更换" : "已选 \(selected) / \(ids.count)")
                    .font(.footnote).foregroundStyle(.secondary)
                let layout = textSize >= .xxLarge || ids.count > 2
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout())
                layout {
                    ForEach(ids, id: \.self) { id in
                        HStack(spacing: 4) {
                            Text("\(id)  \(exam.draft.answer(id).isEmpty ? "—" : exam.draft.answer(id))")
                            flag(id)
                        }.id(id)
                    }
                }
            }
            choices(ids)
            if exam.reviewed {
                ForEach(ids, id: \.self) { id in
                    Divider()
                    ListeningReviewRow(exam: exam, id: id, lookup: false).id(id)
                }
            }
        }
    }

    private func row(_ question: J) -> some View {
        let n = question["id"].int
        return VStack(alignment: .leading, spacing: 8) {
            if !question["category"].string.isEmpty || !question["stage"].string.isEmpty {
                Text([question["category"].string,question["stage"].string].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.caption.bold()).foregroundStyle(.secondary)
            }
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text("\(n)").font(.subheadline.bold().monospacedDigit()).foregroundStyle(.tint)
                Text(ListeningQuestion.prompt(question, group: group))
                    .font(.body.weight(.medium)).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if !exam.reviewed { flag(n) }
            }
            if kind == "single" { choices([n]) }
            if exam.reviewed {
                ListeningReviewRow(exam: exam, id: n, lookup: options.isEmpty || bank)
            } else if !options.isEmpty && (kind == "map" || kind == "matching" || bank) {
                choose(n)
            } else if kind != "single" {
                field(n)
            }
        }
    }

    private func flag(_ id: Int) -> some View {
        let active = exam.draft.flags.contains(id)
        return Button {
            exam.flag(id)
        } label: {
            Image(systemName: active ? "flag.fill" : "flag")
                .font(.body).foregroundStyle(active ? Color.orange : Color.secondary)
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .accessibilityLabel(active ? "取消标记第 \(id) 题" : "标记第 \(id) 题")
        .disabled(!exam.canEdit)
    }

    private func field(_ n: Int, sheetFocus: FocusState<Int?>.Binding? = nil) -> some View {
        let inMap = sheetFocus != nil
        let current = exam.draft.answer(n)
        let binding = sheetFocus ?? focus
        let last = inMap ? ids.last : exam.inputIDs.last
        return VStack(alignment: .leading, spacing: 4) {
            TextField("第 \(n) 题答案", text: Binding(get: { exam.draft.answer(n) }, set: { exam.answer(n, $0) }))
                .focused(binding, equals: n)
                .submitLabel(n == last ? .done : .next)
                .onSubmit {
                    if inMap {
                        let nextID = ids.drop(while: { $0 != n }).dropFirst().first
                        if let nextID { mapQuestion = nextID }
                        binding.wrappedValue = nextID
                    } else { next() }
                }
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                .keyboardType(.asciiCapable)
                .disabled(!exam.canEdit)
                .padding(.horizontal, 12)
                .frame(minHeight: 46)
                .background(Color(uiColor: .secondarySystemFill), in: RoundedRectangle(cornerRadius: 10))
                .overlay {
                    if binding.wrappedValue == n { RoundedRectangle(cornerRadius: 10).stroke(Color.accentColor, lineWidth: 2).allowsHitTesting(false) }
                }
                .id(inMap ? "map-answer-\(n)" : "answer-\(n)")
                .accessibilityIdentifier(inMap ? "listening.map.answer.\(n)" : "listening.answer.\(n)")
            if current.count > 18 { Text(current).font(.footnote).foregroundStyle(.secondary).textSelection(.enabled) }
        }
    }

    private func choices(_ slots: [Int]) -> some View {
        ForEach(options) { option in
            let chosen = slots.contains { exam.draft.answer($0) == option.id }
            let change = exam.draft.multipleChange(option.id, ids: slots)
            let symbol = multiple ? (chosen ? "checkmark.square.fill" : "square") : (chosen ? "largecircle.fill.circle" : "circle")
            Button {
                if multiple {
                    if let change { exam.answer(change.0, change.1) }
                } else if let n = slots.first {
                    exam.answer(n, chosen ? "" : option.id)
                }
            } label: {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Image(systemName: symbol).foregroundStyle(chosen ? Color.accentColor : Color.secondary)
                    Text(ListeningQuestion.display(option)).multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, 10).padding(.vertical, 8).frame(minHeight: 44)
                .background((chosen ? Color.accentColor : Color.secondary).opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(!exam.canEdit || (multiple && change == nil))
            .accessibilityAddTraits(chosen ? [.isSelected] : [])
        }
    }

    private func choose(_ id: Int) -> some View {
        let value = exam.draft.answer(id)
        let option = options.first { (bank ? $0["text"].string : $0.id) == value }
        let same = ids.filter { $0 != id && !value.isEmpty && exam.draft.answer($0) == value }
        return VStack(alignment: .leading, spacing: 4) {
            Menu {
                ForEach(options) { item in
                    let key = bank ? item["text"].string : item.id
                    Button {
                        exam.answer(id, key)
                    } label: {
                        if key == value { Label(ListeningQuestion.display(item, bank: bank), systemImage: "checkmark") }
                        else { Text(ListeningQuestion.display(item, bank: bank)) }
                    }
                }
                if !value.isEmpty { Button("清空选择", role: .destructive) { exam.answer(id, "") } }
            } label: {
                HStack {
                    Text(option.map { ListeningQuestion.display($0, bank: bank) } ?? "选择答案")
                        .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: "chevron.up.chevron.down")
                }
                .padding(.horizontal, 12).padding(.vertical, 7).frame(minHeight: 46)
                .background(Color.accentColor.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
            }
            .disabled(!exam.canEdit)
            .accessibilityIdentifier("listening.answer.\(id)")
            if !group["reusable"].bool, let other = same.first {
                Text("和第 \(other) 题的选择重复，请检查").font(.caption).foregroundStyle(.orange)
            }
        }
    }

    private func mapIndex(_ id: Int, focus: FocusState<Int?>.Binding) -> some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack {
                    ForEach(ids, id: \.self) { n in
                        Button {
                            focus.wrappedValue = nil
                            mapQuestion = n
                        } label: {
                            Text("\(n)").bold().monospacedDigit().frame(minWidth: 44, minHeight: 44)
                                .foregroundStyle(n == id ? Color.white : Color.primary)
                                .background(n == id ? Color.accentColor : Color.secondary.opacity(0.12),
                                            in: RoundedRectangle(cornerRadius: 10))
                        }.id(n).accessibilityLabel("第 \(n) 题")
                            .accessibilityAddTraits(n == id ? [.isSelected] : [])
                    }
                }
            }
            .onChange(of: id, initial: true) { _, n in
                exam.cursor = n
                proxy.scrollTo(n, anchor: .center)
            }
        }
    }

    private func mapActions(_ id: Int) -> some View {
        let index = ids.firstIndex(of: id) ?? 0
        return HStack(spacing: 4) {
            Button {
                focus.wrappedValue = nil
                mapQuestion = id
            } label: {
                Label("大图看题", systemImage: "arrow.up.left.and.arrow.down.right")
                    .font(.subheadline.weight(.semibold)).frame(minHeight: 44)
            }
            .accessibilityIdentifier("listening.expandMap")
            Spacer(minLength: 2)
            if ids.count > 1 {
                ForEach([-1, 1], id: \.self) { step in
                    if step > 0 {
                        Text("\(index + 1) / \(ids.count)").font(.subheadline.monospacedDigit())
                            .accessibilityLabel("本组第 \(index + 1) 题，共 \(ids.count) 题")
                    }
                    let target = index + step
                    Button {
                        if ids.indices.contains(target) { exam.cursor = ids[target] }
                    } label: {
                        Image(systemName: step < 0 ? "chevron.left" : "chevron.right")
                            .frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .disabled(!ids.indices.contains(target))
                    .accessibilityLabel(step < 0 ? "上一道地图题" : "下一道地图题")
                }
            }
        }
    }

    private func diagram(_ id: Int, sheetFocus: FocusState<Int?>.Binding? = nil) -> some View {
        let expanded = sheetFocus != nil
        let answer = exam.record["result"]["items"].array.first { $0["id"].int == id }
        let correct = answer.map { options.isEmpty ? String(id) : $0["accepted"][0].string } ?? ""
        let incorrect = answer.map { $0["correct"].bool || options.isEmpty ? "" : $0["answer"].string } ?? ""
        let editing = (sheetFocus ?? focus).wrappedValue == id
        // The sheet and the paper have separate viewports when the keyboard is visible.
        let fittingHeight = expanded ? max(94, sheetHeight - 198) : max(94, viewportHeight - 154)
        return VStack(spacing: 4) {
            ListeningDiagram(
                map: group["map"], correct: correct, incorrect: incorrect,
                compactHeight: editing ? fittingHeight : nil,
                selected: exam.reviewed ? "" : (options.isEmpty ? String(id) : exam.draft.answer(id)),
                expanded: expanded
            )
            if !expanded && !editing { mapActions(id) }
        }
    }

    private func mapSheet(_ mapFocus: FocusState<Int?>.Binding) -> some View {
        let id = mapQuestion ?? ids.first ?? 0
        let q = questions.first { $0["id"].int == id }
        let answer = exam.record["result"]["items"].array.first { $0["id"].int == id }
        return NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    diagram(id, sheetFocus: mapFocus)
                    mapIndex(id, focus: mapFocus)
                    Text("\(id)   \(q?["prompt"].string ?? "")").bold()
                    if exam.reviewed {
                        Text("参考答案  \(answer?["accepted"].array.map(\.string).joined(separator: " / ") ?? "")").foregroundStyle(.green)
                        Text("我的答案  \(exam.draft.answer(id).isEmpty ? "未作答" : exam.draft.answer(id))")
                        Text(answer?["evidence"].string ?? "").foregroundStyle(.secondary)
                    } else if !options.isEmpty { choose(id) }
                    else { field(id, sheetFocus: mapFocus) }
                }.padding()
            }
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { sheetHeight = $0 }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(group["title"].string.isEmpty ? "地图题" : group["title"].string)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("完成") { mapQuestion = nil } } }
            .onChange(of: exam.reviewed) { _,_ in mapQuestion = nil }
            .onChange(of: exam.part) { _,_ in mapQuestion = nil }
        }
    }
}

// The presented view owns its focus so the map can resize while typing.
private struct ListeningMapSheet<Content: View>: View {
    @FocusState private var focus: Int?
    let content: (FocusState<Int?>.Binding) -> Content

    var body: some View { content($focus) }
}

private struct ListeningReviewRow: View {
    @ObservedObject var exam: ListeningAttempt
    let id: Int
    let lookup: Bool
    var body: some View {
        if let row = exam.record["result"]["items"].array.first(where: { $0["id"].int == id }) {
            let good = row["correct"].bool
            let value = row["answer"].string
            let accepted = row["accepted"].array.map(\.string)
            VStack(alignment: .leading, spacing: 9) {
                HStack {
                    Label("第 \(id) 题 · \(good ? "正确" : value.isEmpty ? "未作答" : "错误")",
                          systemImage: good ? "checkmark.circle.fill" : "xmark.circle.fill")
                        .foregroundStyle(good ? Color.green : Color.red)
                    Spacer()
                    if !good && !value.isEmpty { Text(row["reason"].string).foregroundStyle(.secondary) }
                }.font(.subheadline.weight(.semibold))
                if good && accepted == [value] {
                    Text("答案   \(value)").bold()
                } else {
                    Text("我的答案   \(value.isEmpty ? "未作答" : value)")
                    Text("参考答案   \(accepted.joined(separator: " / "))").bold()
                }
                if !row["evidence"].string.isEmpty {
                    Text(row["evidence"].string).lineSpacing(3).italic()
                        .padding(.leading, 12)
                        .overlay(alignment: .leading) { Rectangle().fill(Color.accentColor).frame(width: 3) }
                }
                if !row["explanation"].string.isEmpty {
                    Text(row["explanation"].string).font(.subheadline).lineSpacing(3).foregroundStyle(.secondary)
                }
                if !good {
                    HStack {
                        Text("记录错因").font(.subheadline)
                        Spacer()
                        Picker("记录错因", selection: Binding(get: { exam.record["reflections"][String(id)].string },
                                                           set: { exam.reflect(id, cause: $0) })) {
                            Text("未选择").tag("")
                            ForEach(["听不出","词不认识","跟丢","定位错误"], id: \.self) { cause in
                                Text(cause).tag(cause)
                            }
                        }.labelsHidden().disabled(exam.conflict)
                    }
                }
                if lookup {
                    ForEach(accepted.filter { $0.range(of: "^[A-Za-z][A-Za-z -]*$", options: .regularExpression) != nil }, id: \.self) { word in
                        NavigationLink {
                            WordLibraryView(initialQuery: word)
                        } label: {
                            Label("在词库查找 \(word)", systemImage: "books.vertical")
                                .multilineTextAlignment(.leading)
                                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                                .contentShape(Rectangle())
                        }
                        .font(.subheadline)
                    }
                }
            }.textSelection(.enabled)
        }
    }
}
