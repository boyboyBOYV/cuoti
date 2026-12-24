import SwiftUI

@main
struct CuotiApp: App {
    @State private var appState = AppState()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootContainerView()
                .environment(appState)
                .onOpenURL { url in
                    appState.handleDeepLink(url)
                }
                .onChange(of: scenePhase) { _, newPhase in
                    if newPhase == .active {
                        appState.refreshTodayIfNeeded()
                        if !appState.spaceCode.isEmpty && appState.autoSync {
                            Task { await appState.connectAndSync() }
                        }
                    }
                }
        }
    }
}

struct RootContainerView: View {
    @Environment(AppState.self) private var state
    @Environment(\.horizontalSizeClass) private var hSizeClass

    var body: some View {
        @Bindable var bindableState = state

        ZStack(alignment: .bottom) {
            if hSizeClass == .regular {
                iPadSplitRoot
            } else {
                iPhoneTabRoot
            }

            if let msg = state.toastMessage {
                ToastBanner(message: msg, isError: state.toastIsError)
                    .padding(.bottom, hSizeClass == .regular ? 28 : 88)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .zIndex(99)
            }
        }
        .animation(.spring(response: 0.32, dampingFraction: 0.85), value: state.toastMessage)
        .fullScreenCover(item: $bindableState.activeReview) { session in
            ReviewSessionView(session: session)
                .environment(state)
        }
        .sheet(isPresented: $bindableState.showCaptureSheet) {
            CaptureFlowView()
                .environment(state)
        }
        .sheet(isPresented: $bindableState.showNewQuestionSheet) {
            NavigationStack {
                QuestionEditorView(question: nil)
                    .environment(state)
            }
        }
    }

    private var iPhoneTabRoot: some View {
        @Bindable var bindableState = state
        return TabView(selection: $bindableState.selectedTab) {
            NavigationStack { TodayView() }
                .tabItem { Label("今日", systemImage: "sun.max.fill") }
                .tag(AppTab.today)
                .badge(state.dueQuestions.count)

            NavigationStack { BankListView() }
                .tabItem { Label("错题库", systemImage: "books.vertical.fill") }
                .tag(AppTab.bank)

            NavigationStack { StatsView() }
                .tabItem { Label("统计", systemImage: "chart.bar.xaxis") }
                .tag(AppTab.stats)

            NavigationStack { SettingsView() }
                .tabItem { Label("设置", systemImage: "gearshape.fill") }
                .tag(AppTab.settings)
        }
    }

    private var iPadSplitRoot: some View {
        @Bindable var bindableState = state
        return NavigationSplitView {
            List(selection: Binding<AppTab?>(
                get: { state.selectedTab },
                set: { if let v = $0 { state.selectedTab = v } }
            )) {
                Section("学习") {
                    ForEach([AppTab.today, .bank, .stats]) { tab in
                        Label {
                            HStack {
                                Text(tab.title)
                                Spacer()
                                if tab == .today && !state.dueQuestions.isEmpty {
                                    Text("\(state.dueQuestions.count)")
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 7)
                                        .padding(.vertical, 2)
                                        .background(Color.accentColor.opacity(0.15), in: Capsule())
                                        .foregroundStyle(Color.accentColor)
                                }
                            }
                        } icon: {
                            Image(systemName: tab.systemImage)
                        }
                        .tag(tab)
                    }
                }
                Section("工具") {
                    Button {
                        state.showCaptureSheet = true
                    } label: {
                        Label("拍照 / 录题", systemImage: "camera.viewfinder")
                    }
                    .foregroundStyle(.primary)

                    Label(AppTab.settings.title, systemImage: AppTab.settings.systemImage)
                        .tag(AppTab.settings)
                }
            }
            .navigationTitle("错题本")
        } detail: {
            switch state.selectedTab {
            case .today:
                NavigationStack { TodayView() }
            case .bank:
                NavigationStack { BankListView() }
            case .stats:
                NavigationStack { StatsView() }
            case .settings:
                NavigationStack { SettingsView() }
            }
        }
    }
}
