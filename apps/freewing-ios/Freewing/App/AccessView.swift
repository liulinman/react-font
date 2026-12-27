import SwiftUI

struct AccessView: View {
    private enum Mode { case login, signup, recovery, reset
        var heading:String {
            switch self { case .login: return "欢迎回来"; case .signup: return "创建账号"; case .recovery: return "找回密码"; case .reset: return "设置新密码" }
        }
        var action:String {
            switch self { case .login: return "登录"; case .signup: return "注册"; case .recovery: return "发送邮件验证码"; case .reset: return "更新密码" }
        }
    }
    private enum Field { case user, password, verify, confirm, email, mailCode }
    @EnvironmentObject var api: API
    @Environment(\.dynamicTypeSize) private var typeSize
    @FocusState private var field: Field?
    @State private var mode:Mode = .login
    @State private var username = ""
    @State private var password = ""
    @State private var visible = false
    @State private var confirm = ""
    @State private var image: UIImage?
    @State private var challenge = ""
    @State private var email = ""
    @State private var mailCode = ""
    @State private var captchaID = ""
    @State private var code = ""
    @State private var busy = false
    @State private var refreshing = false
    @State private var notice = ""
    @State private var error = ""
    @State private var resendDate = Date.distantPast
    private var accountMode: Bool { mode == .login || mode == .signup }
    private var trimmed: String { username.trimmingCharacters(in:.whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment:.leading,spacing:22) {
                        HStack(spacing:10) {
                            Image("Logo").resizable().frame(width:45,height:45).clipShape(RoundedRectangle(cornerRadius:12))
                            Text("Freewing").font(.title2.weight(.bold))
                        }.padding(.bottom,14)
                        VStack(alignment:.leading,spacing:7) {
                            Text(mode.heading).font(.largeTitle.bold())
                            Text(subtitle).font(.subheadline).foregroundStyle(.secondary)
                        }
                        VStack(alignment:.leading,spacing:16) {
                            if accountMode {
                                entry("用户名","person") {
                                    TextField("输入用户名",text:$username)
                                        .textContentType(.username).accessibilityIdentifier("access.user")
                                        .focused($field,equals:.user).submitLabel(.next).onSubmit { field = .password }.id(Field.user)
                                }
                            } else if mode == .recovery {
                                entry("邮箱","envelope") {
                                    TextField("账号绑定的邮箱",text:$email).textContentType(.emailAddress)
                                        .keyboardType(.emailAddress).focused($field,equals:.email).id(Field.email)
                                }
                            } else {
                                entry("邮件验证码","envelope.badge") {
                                    TextField("输入邮件中的验证码",text:$mailCode).textContentType(.oneTimeCode)
                                        .keyboardType(.numberPad).focused($field,equals:.mailCode).id(Field.mailCode)
                                }
                            }
                            if mode != .recovery {
                                entry(accountMode ? "密码" : "新密码", "lock") {
                                    Group {
                                        if visible { TextField("输入密码",text:$password) }
                                        else { SecureField("输入密码",text:$password) }
                                    }.textContentType(mode == .login ? .password : .newPassword)
                                        .focused($field,equals:.password).accessibilityIdentifier("access.password")
                                        .submitLabel(.next).onSubmit { field = mode == .login ? .verify : .confirm }.id(Field.password)
                                    Button { visible.toggle() } label: {
                                        Image(systemName:visible ? "eye.slash" : "eye").frame(width:44,height:44)
                                    }.accessibilityLabel(visible ? "隐藏密码" : "显示密码").foregroundStyle(.secondary)
                                }
                                if mode != .login {
                                    entry("确认密码","lock.shield") {
                                        SecureField("再次输入密码",text:$confirm)
                                            .textContentType(.newPassword).focused($field,equals:.confirm).id(Field.confirm)
                                    }
                                }
                            }
                            if mode != .reset { captcha.id(Field.verify) }
                        }.textInputAutocapitalization(.never).autocorrectionDisabled()
                        if !error.isEmpty { Text(error).font(.subheadline).foregroundStyle(.red).accessibilityIdentifier("access.error") }
                        if !notice.isEmpty { Text(notice).font(.subheadline).foregroundStyle(.green) }
                        VStack(spacing:12) {
                            Button { submit() } label: {
                                HStack {
                                    if busy { ProgressView().tint(.white) }
                                    Text(mode.action).fontWeight(.semibold)
                                }.frame(maxWidth:.infinity,minHeight:38)
                            }.buttonStyle(StudyPrimaryStyle()).accessibilityIdentifier("access.submit")
                                .disabled(refreshing || (mode != .reset && image == nil))
                            HStack {
                                if accountMode {
                                    Button(mode == .login ? "注册账号" : "已有账号，去登录") { change(mode == .login ? .signup : .login) }
                                    Spacer()
                                    if mode == .login { Button("忘记密码？") { change(.recovery) } }
                                } else {
                                    Button("返回登录") { change(.login) }
                                    Spacer()
                                    if mode == .reset {
                                        TimelineView(.periodic(from:.now, by:1)) { context in
                                            let remaining = Int(ceil(resendDate.timeIntervalSince(context.date)))
                                            Button(remaining > 0 ? "\(remaining) 秒后重发" : "重新获取") { change(.recovery) }
                                                .disabled(remaining > 0)
                                        }
                                    }
                                }
                            }.font(.subheadline).frame(minHeight:44)
                        }
                    }.disabled(busy).frame(maxWidth:460).padding(.horizontal,24).padding(.top,34).padding(.bottom,20)
                        .frame(maxWidth:.infinity)
                }
                .scrollDismissesKeyboard(.interactively)
                .task(id:field) {
                    guard let target = field else { return }
                    // Wait for the software keyboard to finish resizing the visible area.
                    do { try await Task.sleep(for:.milliseconds(310)) } catch { return }
                    withAnimation(.easeOut(duration:0.2)) { proxy.scrollTo(target,anchor:.center) }
                }
            }
            .toolbar(.hidden,for:.navigationBar)
            .background(StudyBackdrop())

            .toolbar {
                ToolbarItemGroup(placement:.keyboard) {
                    Spacer()
                    Button("完成") { field = nil }
                }
            }
            .task { if captchaID.isEmpty { await refresh() } }
        }
    }

    private var subtitle:String {
        switch mode {
        case .login: return "登录后，接着上次的进度学习。"
        case .signup: return "用户名 3～20 个字符，密码 8～64 个字符。"
        case .recovery: return "输入邮箱并完成图形验证。"
        case .reset: return "验证码已发送，请检查邮箱。密码为 8～64 个字符。"
        }
    }

    @ViewBuilder private func entry<V: View>(_ name:String, _ icon:String, @ViewBuilder _ content:() -> V) -> some View {
        VStack(alignment:.leading,spacing:7) {
            Text(name).font(.subheadline.weight(.medium))
            HStack(spacing:10) {
                Image(systemName:icon).frame(width:20).foregroundStyle(.secondary)
                content().frame(minHeight:46)
            }.frame(minHeight:54).padding(.leading,14).padding(.trailing,9)
                .background(Color.studyPanel,in:RoundedRectangle(cornerRadius:14))
        }
    }
    private var captcha: some View {
        VStack(alignment:.leading,spacing:7) {
            Text("图形验证码").font(.subheadline.weight(.medium))
            let layout:AnyLayout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment:.leading)) : AnyLayout(HStackLayout(spacing:8))
            layout {
                TextField("输入验证码",text:$code)
                    .keyboardType(.asciiCapable).focused($field,equals:.verify)
                    .accessibilityIdentifier("access.code")
                    .submitLabel(.go).onSubmit { submit() }
                    .padding(.horizontal,14).frame(minHeight:54).background(Color.studyPanel,in:RoundedRectangle(cornerRadius:14))
                Button { Task { error = ""; await refresh() } } label: {
                    HStack(spacing:1) {
                        if let image { Image(uiImage:image).resizable().scaledToFit().frame(width:112,height:46).clipShape(RoundedRectangle(cornerRadius:9)) }
                        else if !refreshing { Text("重新加载").font(.subheadline) }
                        if refreshing { ProgressView().frame(width:36,height:44) }
                        else { Image(systemName:"arrow.clockwise").frame(width:34,height:44) }
                    }
                }.disabled(refreshing).accessibilityLabel("更换验证码").accessibilityIdentifier("access.refresh")
            }
        }
    }
    private func change(_ next:Mode) {
        mode = next
        password = ""; confirm = ""; code = ""; visible = false; field = nil
        notice = ""; error = ""; mailCode = ""; challenge = ""
        if image == nil { Task { await refresh() } }
    }
    private func refresh() async {
        guard !refreshing else { return }
        refreshing = true; image = nil; code = ""
        defer { refreshing = false }
        do {
            let next = try await api.post("/user/captcha", captchaID.isEmpty ? [:] : ["previousCaptchaId":captchaID])
            captchaID = next["captchaId"].string
            guard let payload = next["imageDataUrl"].string.split(separator:",").last,
                  let bytes = Data(base64Encoded:String(payload)), let pic = UIImage(data:bytes),
                  !captchaID.isEmpty else { throw FWError("验证码加载失败，请刷新") }
            image = pic
        } catch { self.error = error.localizedDescription }
    }
    private func submit() {
        guard !busy, !refreshing else { return }
        field = nil; error = ""; notice = ""
        if accountMode && trimmed.isEmpty { error = "请输入用户名"; return }
        if mode == .signup && trimmed.range(of:"^[\\p{Han}A-Za-z0-9_]{3,20}$",options:.regularExpression) == nil {
            error = "用户名为 3～20 个汉字、字母、数字或下划线"; return
        }
        if mode == .login && password.isEmpty { error = "请输入密码"; return }
        if mode == .reset || mode == .signup {
            guard (8...64).contains(password.count), password == confirm else { error = "请确认密码一致，长度为 8～64 个字符"; return }
        }
        if mode != .reset && image == nil { error = "请重新加载图形验证码"; return }
        if mode != .reset && code.trimmingCharacters(in:.whitespaces).isEmpty { error = "请输入图形验证码"; return }
        if mode == .recovery && !email.contains("@") { error = "请输入正确的邮箱"; return }
        if mode == .reset && mailCode.isEmpty { error = "请输入邮件验证码"; return }
        let credentials = ["username": trimmed,"password":password,"captchaId":captchaID,"captchaCode":code.trimmingCharacters(in:.whitespaces)]
        busy = true
        Task {
            defer { busy = false }
            do {
                switch mode {
                case .login: try await api.authenticate(credentials)
                case .signup:
                    _ = try await api.post("/user/register",credentials)
                    image = nil; change(.login); notice = "注册成功，请登录"
                case .recovery:
                    email = email.trimmingCharacters(in:.whitespacesAndNewlines).lowercased()
                    let reply = try await api.post("/user/email-code",["email":email,"purpose":"reset","captchaId":captchaID,"captchaCode":code])
                    challenge = reply["challengeId"].string
                    resendDate = Date().addingTimeInterval(reply["retryAfter"].double)
                    mode = .reset; image = nil; code = ""
                case .reset:
                    _ = try await api.post("/user/reset-password", ["email":email,"password":password,"challengeId":challenge,"emailCode":mailCode])
                    change(.login); notice = "已重置密码，请重新登录"
                }
            } catch {
                self.error = error.localizedDescription
                if mode != .reset { await refresh() }
            }
        }
    }
}
