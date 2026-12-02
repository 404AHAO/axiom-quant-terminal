# Apple 真机签名 IPA

Apple 不允许 IPA 自行获取或伪造真机签名权限。要生成可直接安装到指定 iPhone 的 IPA，必须准备以下材料：

- Apple Development 或 Apple Distribution 证书导出的 `.p12` 文件及密码。
- 包含目标 iPhone UDID 的 `.mobileprovision` 描述文件。
- 证书和描述文件所属的 Apple Team ID。
- 描述文件对应的 Bundle ID 必须是 `cn.ahao.axiom.quant`。

## 配置到 GitHub Secrets

在仓库 `Settings > Secrets and variables > Actions` 中添加：

| Secret | 内容 |
| --- | --- |
| `IOS_BUILD_CERTIFICATE_BASE64` | `.p12` 文件的 Base64 文本 |
| `IOS_P12_PASSWORD` | `.p12` 导出时设置的密码 |
| `IOS_PROVISIONING_PROFILE_BASE64` | `.mobileprovision` 文件的 Base64 文本 |
| `IOS_TEAM_ID` | Apple Developer Team ID，通常为 10 位字母数字 |

Windows PowerShell 生成 Base64：

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\build-certificate.p12")) | Set-Clipboard
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\build-profile.mobileprovision")) | Set-Clipboard
```

不要把 `.p12` 密码、证书或描述文件直接发送到聊天。

## 构建

材料配置完成后，运行 GitHub Actions 中的“构建 Apple 真机签名 IPA”：

- 自己注册过的真机使用 `development`。
- 通过 Ad Hoc 分发并已登记 UDID 的设备使用 `ad-hoc`。
- 也可以把 `codex/ios-signed-build` 分支推送一次来自动触发签名构建。

构建成功后会生成 `AxiomQuantTerminal-signed.ipa`，并创建公开 Release 下载地址。签名后仍应使用 Apple Configurator、Xcode Devices、iMazing 或爱思助手等工具安装；这些工具只负责把已签名 IPA 传到设备，不负责替 Apple 生成签名。
