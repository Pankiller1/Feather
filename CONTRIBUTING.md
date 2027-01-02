# Contributing to Feather

感谢你对 **Feather** 的关注与支持！无论你是修复 Bug、优化音频引擎、打磨界面细节，还是完善多语言翻译与文档，都非常欢迎参与共建。

Thank you for your interest in **Feather**! Bug fixes, audio engine improvements, UI polish, translations, and documentation PRs are all warmly welcome.

---

## 核心设计原则 / Core Design Principles

在提交 PR 或发起功能提案前，请了解 Feather 坚守的五条底线：

1. **纯净本地、零遥测零后端（Pure On-Device & Privacy First）**：绝不引入第三方广告、埋点 SDK 或中心化中转服务器。所有网络交互均在设备端直连完成。
2. **苹果克制美学（Apple HIG Restraint）**：坚持高对比度、清晰排版层级与克制的液态玻璃材质。我们认真倾听每一个真实痛点，但界面布局以整体审美自洽为先，不堆砌杂乱控件。
3. **Android 低版本 WebView 强兼容（Chromium 80+ CSS Guard）**：生产 CSS 必须通过 `CSS_GUARD` 检查，禁止未降级的 `@layer`、`:where(`、`.dark *`、`oklch(` / `oklab(`。
4. **保持应用身份兼容**：严禁改动 Android `applicationId ("com.xhd2005.puretone")`、Tauri `identifier` 与 Windows 凭据服务名，保持应用标识一致。Android 覆盖升级还需要使用相同的签名密钥。
5. **测试护航（Test-Backed Changes）**：新功能与 Bug 修复须附带对应的 Vitest / Kotlin JUnit / Rust `cargo test` 回归测试。

---

## 开发环境要求 / Prerequisites

Feather 发布 macOS、Windows 和 Android 版本。仅修改 Android 模块时才需要安装 Android 工具链。

| 平台 / Platform | 环境要求 / Requirements |
| --- | --- |
| **Frontend (Shared)** | Node.js `>= 22`, pnpm |
| **macOS (Tauri v2)** | Rust stable toolchain, Xcode Command Line Tools |
| **Android** | JDK `21`, Android SDK `35` (Build Tools `35.0.0`), NDK `27.3.13750724`, Rust stable |
| **Windows / Desktop (Tauri v2)** | Rust stable toolchain, Visual Studio Build Tools (MSVC), WebView2 Runtime |

---

## 快速上手 / Quick Start

```bash
# 1. 克隆仓库（含子模块）/ Clone with submodules
git clone --recursive https://github.com/Pankiller1/Feather.git
cd Feather

# 2. 安装前端依赖 / Install dependencies
pnpm install --frozen-lockfile

# 3. 本地 Web 预览调试 / Run dev server
pnpm dev

# 4. 运行类型检查与前端测试 / Typecheck & unit tests
pnpm typecheck
pnpm test
pnpm build
```

### Android 本地构建与测试

Android 和桌面端共用 `crates/feather-karaoke-core`。Gradle 会通过 NDK 为四个 ABI 编译 JNI 库。默认使用 SDK 下的 `ndk/27.3.13750724`，也可以设置 `ANDROID_NDK_HOME` 指向已安装的 NDK。

```bash
sdkmanager "platforms;android-35" "build-tools;35.0.0" "ndk;27.3.13750724"
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
cargo test --locked --manifest-path crates/feather-karaoke-core/Cargo.toml
pnpm apk:debug
cd android
./gradlew :app:testDebugUnitTest
# 已连接测试设备或模拟器时，可运行本地双轨样本的解码、跳转和混音测试
./gradlew :app:connectedDebugAndroidTest
```

在开发服务器打开 `/?platform=android` 可预览手机布局。原生播放、旋转屏幕及双轨混音需要在 Android 上验证。`pnpm apk:debug` 和 `pnpm apk:release` 将验证通过的安装包放在项目根目录 `Feather-<版本号>.apk`，两种构建共用同一个文件名。

### macOS / Windows (Tauri v2) 本地调试与测试
```bash
# 运行 Rust 音频 / 接力 / 存储单元测试
cargo test --manifest-path src-tauri/Cargo.toml

# 启动桌面端热重载开发窗口
npx @tauri-apps/cli@2 dev
```

---

## 提交 PR 流程 / Pull Request Workflow

1. **Fork 本仓库** 并基于 `main` 创建语义化分支（如 `fix/sleep-timer-doze`、`feat/desktop-shortcut`）。
2. 提交信息推荐使用 Conventional Commits：`feat(...)`、`fix(...)`、`perf(...)`、`docs(...)`、`refactor(...)`。
3. 发起 PR 前请确认以下本地校验全部通过：
   - `pnpm typecheck && pnpm test && pnpm build`
   - 若涉及 Android 原生代码：`./gradlew :app:testDebugUnitTest`
   - 若涉及桌面端 Rust 代码：`cargo test --manifest-path src-tauri/Cargo.toml`
4. 在 PR 描述中简要说明**问题背景、改造思路与验证方式**（涉及 UI 改动请附浅色 + 深色模式截图）。

---

## 问题反馈与功能建议 / Issues

提交前请先搜索 [Feather 已有的 Issues](https://github.com/Pankiller1/Feather/issues)，看看是否有人报告过同样的问题。

- [反馈问题](https://github.com/Pankiller1/Feather/issues/new?template=bug_report.yml)时，请提供 Feather 版本、系统信息和复现步骤。
- [提出功能建议](https://github.com/Pankiller1/Feather/issues/new?template=feature_request.yml)时，请说明使用场景和期望的改进。

## 开源协议 / License

本项目基于 **GPL-3.0-only** 协议开源。提交贡献即表示你同意将代码以同一协议授权给本项目。
