# 错题本 iOS / iPadOS 原生 SwiftUI 版（v2.0.3）

纯原生 SwiftUI（iOS 17+ / iPadOS 17+）打造，**零第三方依赖**，与根目录的网页版 PWA **完整保留、互不影响**，并通过同一个 **Supabase 空间码**实现题目与原图的实时双向互通。

## 核心特性

- **纯正 Apple HIG 体验**：系统分组卡片、SF Symbols、深浅色自适应、iPhone 底部四标签 + iPad 横屏分栏多任务。
- **原生 `PencilKit` 阅后即焚草稿纸**：
  - iPad 横屏二刷支持「左题右纸」分栏，默认仅 Apple Pencil 落笔、单指滑动不误触；
  - iPhone 竖屏一键悬浮草稿纸，支持手指书写；
  - 3 色钢笔、3 档粗细、整笔/像素橡皮、套索、撤销/重做、白纸/米黄护眼纸底；
  - 切题或退出二刷自动彻底清空，绝不占用磁盘也不污染云端。
- **双间隔复习引擎**：完整移植网页版 **FSRS-4.5 四档自适应** 与 **经典 D+1/3/7/14/30**（连续 2 次答对已掌握，支持单题作答耗时 `elapsed_sec` 记录）。
- **六段式结构化解析与安全同步**：内置 `StructuredExplanationView` 渲染 `▸ 3秒破题眼`、`▸ 人话翻译`、`✓`/`✗` 选项排雷；Supabase 空间码存系统 Keychain，原图通过私有桶鉴权下载，Realtime 使用 Broadcast 通道通知 + 增量拉取 + 离线删除墓碑持久化。
- **原生拍卷与 AI 识题**：
  - 系统 `VNDocumentCameraViewController` 自动边缘识别、透视拉平、去阴影；
  - 交互式四角框选裁切 + 多页连拍；
  - 对接 DeepSeek `deepseek-flash` / 火山方舟豆包 / 任意 OpenAI 兼容接口（API Key 加密存系统 Keychain）；
  - 未配置 Key 或离线时，内置 **Apple Vision 离线识字** 兜底。
- **原生 `Swift Charts` 诊断 & `UIGraphicsPDFRenderer` 打印卷**：近 7 天趋势、未来 14 天负荷、模块薄弱排行、错因 Top 3、A4 带解析打印 PDF。
- **桌面小组件（WidgetKit）**：小号 / 中号实时显示今日待复习数与最急待刷题，轻点直达二刷（`cuoti://review`）。

## 无 Mac 云端编译与装机指南（SideStore / AltStore）

1. 打开本仓库 GitHub **Actions** → 点击 `Build iOS SwiftUI App` 最近一次绿色运行记录。
2. 在页面底部 **Artifacts** 下载 `Cuoti-iOS-v2.0.3-unsigned.zip`（文件名随 `ios/project.yml` 的 `MARKETING_VERSION` 自动同步），解压得到 **`Cuoti-iOS-v2.0.3-unsigned.ipa`**。
3. 使用 **SideStore** 或 **AltStore / Sideloadly** 导入 `.ipa` 安装到 iPhone / iPad：
   - **关于小组件扩展（Widget Extension）**：免费 Apple ID 同时最多 3 个自签 App ID。使用 SideStore 安装时，若名额充足选择 **保留扩展（Keep Extensions）** 即可使用桌面小组件；若想省名额，选择 **移除扩展（Remove Extensions）** 也能完整使用主 App 全部功能。
4. 安装打开后，进入 **「设置 → 云端同步」** 填入与网页版相同的**空间码**，点击「立即双向同步」即可拉取全部错题与原图。

## 有 Mac 本地开发

```bash
brew install xcodegen
cd ios
xcodegen generate
open Cuoti.xcodeproj
```
