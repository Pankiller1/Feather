# Feather 项目规则

## macOS 打包

- 用户要求打包新 DMG 时，使用 `pnpm desktop:dmg`。已有最新 release 二进制、仅需重新封装时，可用 `pnpm desktop:dmg bundle`。
- 每次打包成功且新 DMG 通过 `hdiutil verify` 后，将新包固定放在项目根目录 `Feather.dmg`，交付时链接到此路径。自动清理项目根目录和 `src-tauri/target/` 下其余 Feather DMG，包括历史备份、验证副本和同版本副本。只保留本次生成的一份，不要另存旧 DMG。
- 替换前若这些旧包仍在挂载，先正常推出。若卷被占用，不强制推出，保留旧包并说明情况。
- 若使用其他打包方式，也须执行相同的验证和清理。打包失败、验证失败或无法确认新产物时，保留旧包。不得删除其他项目的镜像或非 DMG 文件。
