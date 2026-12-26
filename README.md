<p align="center">
  <img src="design/feather-air/line/Feather.png" width="120" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a></p>

Feather 是一款面向 macOS 的开源音乐播放器。你可以从本地文件夹开始听歌，点一下播放栏的封面，把整个窗口留给歌词、黑胶唱片或专辑封面。

**1.0.0** 已在 Apple Silicon Mac 上完成构建和启动验证。最低系统版本设为 macOS 12，其他平台尚未验证。

## 从一首歌开始

1. 在侧栏打开 **本地音乐 → 添加扫描目录**，选中存放音乐的文件夹。
2. 播放一首歌，点击底部播放栏的专辑封面，进入沉浸舞台。
3. 想边听边读歌词，可以试试「双栏沉浸」「柔光诗篇」或「独角戏」。想看唱片和封面，可以切到「黑胶舞台」或「封面长廊」。「粉墨登场」则让歌词像笔墨一样逐渐写出。

在 Feather 中按 `⌘ D` 开启桌面歌词，切换到其他窗口后也能跟着唱。按 `⌘ K` 搜索，按空格暂停或继续播放。想回顾这个月常听的歌，可以打开侧栏的 **Replay 档案**。

## 扩展与在线服务

登录酷狗账号后可以访问云端歌单和私人音乐云盘。Feather 是独立的第三方客户端，与酷狗官方无隶属关系。

**扩展插件 → 桌面扩展商店** 使用 [MELUNE 的桌面目录](https://github.com/HaydenXue/melune-plugins)，可用扩展会随上游更新。Feather 1.0.0 按 MELUNE 2.8.5 的接口版本判断插件兼容性。导入本地插件前，请确认来源和权限。开发者可查阅[插件协议](docs/PLUGIN_SPEC.md)。

## 在 macOS 上构建

准备好 Xcode 命令行工具、Rust 稳定版、Node.js 22 或更高版本及 pnpm。克隆时请一并拉取 `server` 子模块。

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

退出开发模式后，在项目根目录生成应用和安装镜像。

```sh
npx @tauri-apps/cli@2 build --bundles app,dmg --ci
```

构建产物位于 `src-tauri/target/release/bundle/` 下的 `macos/Feather.app` 和 `dmg/`。默认使用本机临时签名，未经过 Apple 公证。

### 运行测试

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## 来源与许可

Feather 基于 Hayden Xue 和贡献者开发的 [弥音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5，沿用 [GPL-3.0-only](LICENSE)。感谢原项目及[第三方依赖的维护者](THIRD_PARTY_NOTICES.md)。

歌曲下载请遵守相应服务的使用条款，仅保存已获授权的内容。另见[原项目的「严禁倒卖」声明](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.md)。
