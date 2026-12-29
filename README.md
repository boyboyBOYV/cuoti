# 错题本 · 行测（Web PWA + 原生 iOS SwiftUI）

面向公考行测备考（国考行政执法卷、福建省考、广东省考等）的双端错题本系统：
- **Web PWA 版（`v1.2.9`）**：纯静态 HTML/CSS/JS，Safari/桌面浏览器打开即用，支持离线缓存（IndexedDB + Service Worker）。
- **iOS / iPadOS 原生 SwiftUI 版（`v2.0.3`）**：零第三方依赖，支持 `PencilKit` 阅后即焚草稿纸、`VNDocumentCameraViewController` 扫卷、Apple Vision 离线识字、Swift Charts 统计、WidgetKit 桌面小组件。
- **双端实时互通**：通过同一个 Supabase 空间码同步题目（`cuoti_questions`）与私有存储桶原图（`cuoti-img`，鉴权下载），采用 Realtime Broadcast 通知 + 增量拉取 + 离线删除墓碑持久化。

## 核心功能

- **双间隔复习引擎**：
  - **FSRS-4.5 自适应**：四档评分（又错 / 蒙对 / 想起 / 秒杀）动态计算记忆稳定性与下次复盘日期；
  - **经典 D+1/3/7/14/30**：固定阶梯间隔，连续 2 次答对标记为「已掌握」，答错重置为「待二刷」并回 D+1。
- **整篇计时与分题复盘**：单题计时阈值提示，资料分析支持连续整篇交卷与小题独立解析。
- **六段式结构化解析**：按 `【1 题型识别】`～`【6 易错点与复盘动作】` 自动渲染高亮卡片（`▸ 3秒破题眼`、`▸ 人话翻译`、`✓`/`✗` 选项排雷）；图推题严格执行「只存不讲」。
- **AI 识题与多格式导出**：支持 DeepSeek（`deepseek-flash`）/ OpenAI 兼容接口识图拆题与讲解；支持 JSON 备份导入导出、PDF 与 Word 打印卷导出。

## 目录结构

```text
.
├── index.html              # Web PWA 入口 (v1.2.9)
├── styles.css              # 响应式与深浅色样式
├── sw.js                   # Service Worker (JS/CSS network-first)
├── js/
│   ├── core.js             # 题目规范化、经典间隔算法、日期与导出逻辑
│   ├── fsrs.js             # FSRS-4.5 自适应引擎
│   ├── store.js            # IndexedDB 事务封装（含 KV / 图片 / 每日笔记）
│   ├── sync.js             # Supabase 同步（私有图桶下载、Broadcast、墓碑持久化）
│   └── app.js              # Web 应用主逻辑
├── tests/
│   └── test_cuoti_web.mjs  # Web 核心与回归测试
├── ios/                    # 原生 SwiftUI App (v2.0.3, XcodeGen)
├── .github/workflows/      # web-ci.yml 与 ios-build.yml
├── 使用说明.md              # 详细使用手册
└── LICENSE                 # MIT License
```

## 本地校验与测试

```bash
node --check js/app.js
node --check js/core.js
node --check js/fsrs.js
node --check js/store.js
node --check js/sync.js
node --check sw.js
node tests/test_cuoti_web.mjs
```

## 文档

- Web 详细使用指南：[使用说明.md](使用说明.md)
- iOS 原生版编译与装机指南：[ios/README.md](ios/README.md)

## 安全说明

- 请勿将个人 Supabase 空间码、API Key 或真实错题备份提交至公开仓库。
- Web 端与 iOS 端均使用私有存储桶鉴权访问（`download()` / `/storage/v1/object/authenticated/`）与 `x-space-code` 请求头；iOS 端空间码与 API Key 均存放于系统 Keychain。

## License

MIT — see [LICENSE](LICENSE).
