import SwiftUI
import PhotosUI

struct AccountView: View {
    @EnvironmentObject private var api: API
    @Binding var unread: Int
    @AppStorage("appearance") private var appearance = 0
    @State private var confirm = false
    @State private var pending = false
    @State private var message = ""
    var body: some View {
        List {
            Section {
                NavigationLink {
                    ProfileEditor()
                } label: {
                    HStack(spacing:14) {
                        AvatarView()
                        VStack(alignment:.leading,spacing:4) {
                            Text(api.displayName).font(.title3.bold())
                            let user = api.user["username"].string
                            Text(user.isEmpty || api.displayName == user ? "编辑个人资料" : "@"+user)
                                .font(.subheadline).foregroundStyle(.secondary)
                        }
                    }.padding(.vertical,8)
                }.accessibilityIdentifier("account.profile")
            }
            Section {
                NavigationLink { ProgressHistoryView() } label: { AccountLabel("默写记录","chart.bar.fill",.orange) }
                NavigationLink { ListeningTasksView() } label: { AccountLabel("任务中心","list.bullet.clipboard.fill",.blue) }
                NavigationLink { MessagesPage(unread:$unread) } label: { AccountLabel("消息通知","bell.fill",.pink) }
                    .badge(unread).accessibilityIdentifier("account.messages")
            }
            Section {
                NavigationLink { PasswordEditor() } label: { AccountLabel("修改密码","lock.fill",.teal) }
                    .accessibilityIdentifier("account.password")
                Picker(selection:$appearance) {
                    Text("跟随系统").tag(0)
                    Text("浅色").tag(1)
                    Text("深色").tag(2)
                } label: { AccountLabel("外观","circle.lefthalf.filled",.indigo) }
                    .accessibilityIdentifier("account.appearance")
            }
            Section {
                Button(role:.destructive) { confirm = true } label: {
                    Text("退出登录").frame(maxWidth:.infinity,minHeight:34)
                }.accessibilityIdentifier("account.logout").disabled(pending)
                if !message.isEmpty { Text(message).foregroundStyle(.red) }
            } footer: {
                Text("Freewing  v" + (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""))
                    .font(.footnote).frame(maxWidth:.infinity).padding(.top,8)
            }
        }.studyPage().navigationTitle("我的").navigationBarTitleDisplayMode(.large)
            .confirmationDialog("要退出当前账号吗？", isPresented:$confirm,titleVisibility:.visible) {
                Button("确认退出",role:.destructive) {
                    pending = true
                    Task {
                        defer { pending = false }
                        do { try await api.logout() }
                        catch { message = error.localizedDescription }
                    }
                }
                Button("取消",role:.cancel) {}
            }
    }
}

private struct AccountLabel: View {
    let title: String
    let icon: String
    let color: Color
    init(_ title: String, _ icon: String, _ color: Color) {
        self.title = title
        self.icon = icon
        self.color = color
    }
    var body: some View {
        HStack(spacing: 13) {
            Image(systemName:icon)
                .font(.system(size:16,weight:.semibold)).foregroundStyle(.white)
                .frame(width:32,height:32)
                .background(color.gradient,in:RoundedRectangle(cornerRadius:10))
                .accessibilityHidden(true)
            Text(title)
        }.padding(.vertical,2)
    }
}

private struct AvatarView: View {
    @EnvironmentObject var api:API
    var avatar:UIImage? {
        let url = api.user["avatar"].string
        guard url.hasPrefix("data:image/"), let content = url.split(separator:",").last,
              let data = Data(base64Encoded:String(content)) else { return nil }
        return UIImage(data:data)
    }
    var body:some View {
        Group {
            if let avatar { Image(uiImage:avatar).resizable().scaledToFill() }
            else {
                Text(String(api.displayName.prefix(1)).uppercased()).font(.title.bold()).foregroundStyle(.white)
                    .frame(maxWidth:.infinity,maxHeight:.infinity).background(.linearGradient(colors:[Color(rgb:0x5595FF), Color(rgb:0x214EC1)],startPoint:.topLeading,endPoint:.bottomTrailing))
            }
        }.frame(width:60,height:60).clipShape(Circle()).accessibilityHidden(true)
    }
}

private struct ProfileEditor: View {
    @EnvironmentObject private var api:API
    @State private var photo:PhotosPickerItem?
    @State private var name = ""
    @State private var busy = false
    @State private var error = ""
    @Environment(\.dismiss) private var dismiss
    var body:some View {
        Form {
            HStack(spacing:18) {
                AvatarView()
                PhotosPicker("更换头像", selection:$photo,matching:.images)
                if busy { ProgressView() }
            }
            Section("登录信息") {
                LabeledContent("用户名", value:api.user["username"].string)
                if !api.user["email"].string.isEmpty { LabeledContent("邮箱", value:api.user["email"].string) }
            }
            Section {
                TextField("请输入昵称",text:$name).accessibilityIdentifier("profile.name")
            } header: { Text("昵称") } footer: { Text("最多 32 个字符") }
            Section {
                Button("保存昵称") { save() }.buttonStyle(StudyPrimaryStyle()).listRowInsets(EdgeInsets()).listRowBackground(Color.clear).disabled(name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || name.count > 32)
            }
            if !error.isEmpty { Text(error).foregroundStyle(.red) }
        }.studyPage().scrollDismissesKeyboard(.interactively).disabled(busy).navigationTitle("个人资料").navigationBarTitleDisplayMode(.inline)
            .onAppear { name = api.user["displayName"].string }
            .onChange(of:photo) { _, item in if let item { save(item) } }
    }

    func save(_ image:PhotosPickerItem? = nil) {
        guard !busy else { return }
        busy = true; error = ""
        Task {
            defer { busy = false; photo = nil }
            do {
                if let image {
                    guard let bytes = try await image.loadTransferable(type:Data.self), let picture = UIImage(data:bytes),
                          let small = await picture.byPreparingThumbnail(ofSize:CGSize(width:768,height:768)),
                          let jpeg = small.jpegData(compressionQuality:0.84) else { throw FWError("无法读取该照片") }
                    _ = try await api.upload("/user/avatar",data:jpeg,filename:"profile.jpg",mime:"image/jpeg")
                } else {
                    _ = try await api.post("/user/display-name",["displayName":name.trimmingCharacters(in:.whitespacesAndNewlines)])
                }
                try await api.refreshUser()
                if image == nil { dismiss() }
            } catch { self.error = error.localizedDescription }
        }
    }
}

private struct PasswordEditor: View {
    @EnvironmentObject var api:API
    @State private var current = ""
    @State private var password = ""
    @State private var confirm = ""
    @State private var busy = false
    @State private var error = ""
    var body:some View {
        Form {
            Section {
                SecureField("输入当前密码",text:$current).textContentType(.password)
            } header: { Text("当前密码") }
            Section {
                SecureField("输入新密码",text:$password).textContentType(.newPassword)
                SecureField("确认新密码",text:$confirm).textContentType(.newPassword)
            } header: { Text("新密码") } footer: {
                VStack(alignment:.leading,spacing:6) {
                    Text("新密码须为 8～64 个字符。修改后需要重新登录。")
                    if !password.isEmpty && !(8...64).contains(password.count) { Text("请检查新密码长度").foregroundStyle(.red) }
                    else if !confirm.isEmpty && password != confirm { Text("两次输入的新密码不一致").foregroundStyle(.red) }
                }
            }
            if !error.isEmpty { Text(error).foregroundStyle(.red) }
            Button("修改并重新登录") {
                error = ""
                busy = true
                Task {
                    defer { busy = false }
                    do {
                        _ = try await api.post("/user/change-password",["currentPassword":current,"password":password])
                        api.forget()
                    } catch { self.error = error.localizedDescription }
                }
            }.buttonStyle(StudyPrimaryStyle()).listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                .disabled(current.isEmpty || !(8...64).contains(password.count) || password != confirm)
                .accessibilityIdentifier("account.updatePassword")
        }.studyPage().scrollDismissesKeyboard(.interactively).disabled(busy).navigationTitle("修改密码").navigationBarTitleDisplayMode(.inline)
    }
}
