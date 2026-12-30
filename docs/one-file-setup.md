# 在新电脑上安装 DSH 串门

[下载 DSH-Setup.ps1](https://raw.githubusercontent.com/elfgzp/dsh-session-hopper/feat/workspace-tabs-and-setup/DSH-Setup.ps1) ｜ [查看安装器源文件](https://github.com/elfgzp/dsh-session-hopper/tree/feat/workspace-tabs-and-setup/installer)

如果浏览器直接显示脚本，用「另存为」保留原文件名。Windows、macOS 和 Linux 使用同一份文件。下载后在所在目录打开终端。

| 系统 | 运行命令 |
| --- | --- |
| Windows，PowerShell 7 | `pwsh -NoProfile -File .\DSH-Setup.ps1` |
| macOS、Linux | `sh ./DSH-Setup.ps1` |

1. 保存当前任务，完全退出已安装的 DSH 桌面版。安装器会复用已初始化的桌面版。没有桌面版时使用 DSH Web，终端需要保持打开。
2. 输入可信的 HTTPS 中继地址或由旧设备生成的配置。直接按回车只装本地版，日后在 **设置 → DSH 串门 → 中继连接** 中配置中继。已有设置会保留。
3. 配置里有可选插件时，先核对包名和版本，输入 `YES` 才会安装。仅支持固定版本的 npm 插件，跳过 Git 依赖。安装器不复制原机的账号、凭据或会话，不配置持续设置同步。
4. 需要远程会话时，先由管理员批准新设备，再到 **设备管理** 输入可信设备生成的设备码。请先核对组成员。配对后允许的设备可双向访问原生会话、模型、插件、文件与设置。

**运行条件**　无需 Git 或 SSH。优先使用带 npm 的 Node.js 24.22.3 以上的 24.x，或 26.13.1 及更高版本。缺少时从 nodejs.org 下载并校验，存放于当前用户目录。内置的是串门安装包。全新 Web 安装仍需访问 npm 软件源，以安装 DSH 0.4.0-rc.1 和 pnpm 11.28.5。系统策略禁止运行脚本时请使用所在组织批准的分发流程。

**已有环境**　遇到旧版 Relay、不同版本的串门、缺失清单的非空配置时会停止。请先按[迁移说明](../README.md#从-dsh-relay-迁移)处理。新建 Web 默认在本机回环地址选择空闲端口。`--no-open` 只控制 Web 自动打开浏览器。

## 0.9.1-setup.4 预览验收 · 2026-12-30

[设备更新与重启](device-settings.md)支持空闲和立即两种请求。由新版安装器直接管理的 Web 在明确收到插件的重启请求、进程正常按约定退出后，才会重新启动同一实例。其他退出、崩溃或用户关停不会触发拉起。桌面版和外部托管的 Web 仍需使用自己的重启方式。使用本地安装包的设备仍需在目标机准备新版。

| 文件 | SHA-256 |
| --- | --- |
| `DSH-Setup.ps1` | `991fe73b579d6a1044b4df02daf3c3a6a79dfd4ca1a9637c245ffbf18067faec` |
| `dsh-session-hopper-0.9.1-setup.4.tgz` | `75e19c3bfe514a199c36f76babfae6d55fdd30fe271c5c86a9b4f3a7a770cc4d` |

在 Linux x64、Node.js 24.22.3 中两次构建摘要一致。下方构建步骤将包名换为表中的文件名。语法检查 85 项通过，隔离回归 446 项通过，失败、跳过均为 0。桌面宽度与窄屏的操作截图见[设备设置与更新](device-settings.md)。

## 0.9.1-setup.3 预览验收 · 2026-12-30

该版安装器内置串门 0.9.1-setup.3。首次安装后，在「工作区 → 按机器」点设备名旁的齿轮，进入[该设备的 DSH 设置](device-settings.md)。默认显示模型页。旧电脑暂时离线时会保留打开记录。中继管理员删除客户端后，其他电脑收到完整清单才会清理相关标签。

| 文件 | SHA-256 |
| --- | --- |
| `DSH-Setup.ps1` | `76835933ed46a657ef7557cd2ddad617df77c32a2dbb3568fb2174b88633443e` |
| `dsh-session-hopper-0.9.1-setup.3.tgz` | `8c884bab100800ecc2d95b6b418b0c7d44f579f8e82e2da556505c3708f1f6ad` |

在独立的 Linux x64 目录中，使用 Node.js 24.22.3、npm 11.19.1 和已安装的项目依赖，从仓库根目录运行以下命令。

```sh
(cd packages/plugin && node build-host.mjs && node client/build.mjs)
node scripts/build.mjs
sh installer/build.sh
node scripts/check.mjs
node scripts/check-evidence.mjs
sha256sum DSH-Setup.ps1 installer/distribution/dsh-session-hopper-0.9.1-setup.3.tgz
```

此前一次构建验收遇到回环端口 13082 冲突。为避免占用其他服务的端口，本次在仅启用回环接口的独立 Linux 网络命名空间内执行全套测试。支持用户命名空间的 Linux 环境可用以下命令复现。

```sh
unshare --user --map-root-user --net sh -c '
  set -eu
  ip link set dev lo up
  node --test --test-force-exit --test-timeout=60000 installer/test/*.mjs packages/plugin/test/*.test.mjs packages/server/test/*.test.mjs
'
```

安装器、插件和中继共 429 项测试通过，0 项失败、取消或跳过。其中设备设置、升级通知、会话列表、移动端和删除清理等 175 项专项复测也全部通过。语法检查通过 83 项。文档校验覆盖 18 页、100 个本地链接和 58 张截图。

本次新增 12 项回归测试，覆盖本地安装包、目标机确认、自动更新授权、安装前复查、忙时等待、重复请求和旧版回执等场景。远端设置中的「DSH 串门」只展示目标设备正在运行的版本。要检查并通知升级，点「按机器」下设备行的下载图标。需要确认时，在目标设备的 DSH 主窗口处理。通知送达后仍需核对安装状态。其他设备的插件版本不会作为本地包的升级来源。

另在隔离环境单独验证远端版本组件。正常返回、旧版缺少版本、设备离线和页面提前关闭共 4 种模拟场景全部通过。每次只请求一次设备信息，不触发更新检查或安装。这 4 项未计入上述测试总数。

本脚本用于新机初始化。已有本地安装包的设备需要从原发布渠道获取匹配的同名插件，安装后重启 DSH。模拟测试未连接真实插件源升级，未重启正式设备。

首启回归覆盖了全新 Web 实例首次启动时引导弹窗打断设置加载的情况。串门只在确认仍是同一台设备后重试一次。设备连接已变更或重试仍被打断时，保持背景会话隐藏并返回错误。用户主动关闭已显示的设置面板时不会重开。

连续两次构建得到相同的安装脚本、插件包和前后端文件。核对了插件包里的 22 个文件和脚本内置的 9 个文件，均与构建目录中的文件逐字节一致。本次构建验收未执行真实设备安装、配对或在真实桌面上操作设置。下方各版记录和截图只适用于当时的验收范围。

## 0.9.1-setup.2 预览验收 · 2026-12-30

该版脚本内含 0.9.1-setup.2 插件。此脚本用于新机初始化，已有不同版本时会停止。下方旧版记录只适用于原验收版本。

| 文件 | SHA-256 |
| --- | --- |
| `DSH-Setup.ps1` | `6542d11efd0bd9650c6413721ab376c880b8399ac1fc98c7fd81b889250864fb` |
| `dsh-session-hopper-0.9.1-setup.2.tgz` | `dff07cef67acbac66d9d3224ecfd88b023dc27fcde7b9136096585281dba554b` |

在 Linux x64 隔离目录中使用 Node.js 24.22.3 和已安装的项目依赖，从仓库根目录运行以下命令。安装器连续构建两次，脚本和内置插件包的摘要均一致。包内 22 个文件与源码目录逐一比对通过。

```sh
node scripts/build.mjs
node scripts/check.mjs
node scripts/check-evidence.mjs
node --test --test-force-exit --test-timeout=60000 installer/test/*.mjs packages/plugin/test/*.test.mjs packages/server/test/*.test.mjs
sh installer/build.sh
sha256sum DSH-Setup.ps1 installer/distribution/dsh-session-hopper-0.9.1-setup.2.tgz
```

自动化测试通过 387 项，失败 0 项，跳过 0 项。源码检查通过 83 项。文档校验覆盖 17 页、97 个本地链接和 58 张截图。此次未重新执行跨系统真机安装和配对。[工作区与标签栏](session-list.md)及[本机导航与远端加载](native-navigation.md)中的截图来自先前的隔离验收。

## 0.9.1-setup.1 验收 · 2026-12-30

安装文件 SHA-256 为 `11e44d79eb4e822b2b18ffff5a7917b93be4cbdb9b35823816ae2f8a9312f416`。在 Linux x64 使用 Node.js 24.22.3 构建。检查同一文件可用 `sha256sum DSH-Setup.ps1`、`shasum -a 256 DSH-Setup.ps1` 或 `Get-FileHash .\DSH-Setup.ps1`。

- 安装器、插件和中继共 304 项测试通过，0 项失败。复现时在项目根目录安装开发依赖后运行 `sh installer/build.sh`，再运行 `node --test --test-force-exit --test-timeout=60000 installer/test/*.mjs packages/plugin/test/*.test.mjs packages/server/test/*.test.mjs`。重新打包使用仓内已构建的插件文件。修改宿主源码后需先重新构建。
- 使用独立用户目录和旧版 Node，校验自动补齐运行时及复用。测试故意提供错误配置，两次都在写 DSH 配置前停止。
- 使用全新目录直接回车对应的空配置，启动本地 Web，验证未申请入网。再次运行保留原配置且未启动重复实例。
- 在临时 HTTPS 中继上使用两份真实 DSH Web，核对入网申请再批准，建立双向配对，分别读取工作区。首次验收浏览器在启动阶段退出。缩短隔离目录后通过，随后在另一份新目录重跑，实际点击远程输入框、输入并清空草稿，未发送消息。测试结束检查两个服务都已关闭。
- 第二次构建调整了 Windows 的 Node.js 目录发布顺序，先把校验过的文件移入独立目录，移动遇到文件锁时限次等待，最后才启动 Node.js 验证。重新构建摘要一致，304 项测试重新通过。
- 本版本的端到端结果仅覆盖 Linux x64。PowerShell 7.5.4 在 Linux 校验过脚本入口。尚未在 Windows 和 macOS 完成本公开构建的端到端验收。

![双向配对后新机打开 Studio 原生输入框，可见隔离测试模型](assets/one-file-setup.png)

使用虚构设备和本地回声模型。截图为完成首次使用提示后的真实远程区域。
