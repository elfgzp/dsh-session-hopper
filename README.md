# <img src="assets/relay.png" alt="" width="34"> DSH 串门 · DSH Session Hopper

在笔记本上打开 DeepSeek Harness，从工作区「串门」到开发机，接着聊上次的任务。你可以在同一窗口并排打开多台电脑的会话。两端开启原生视图后，开发机上的输入框、模型选择和 Web 插件也能直接使用。

[快速开始](#快速开始) · [多机配对](#连接两台电脑) · [安装包](https://github.com/elfgzp/dsh-session-hopper/releases/download/v0.9.0/dsh-session-hopper-0.9.0.tgz) · [English](README.en.md)

![工作区里同时打开办公室电脑和云端开发机，右侧展示开发机的插件弹窗](docs/assets/workspace-sessions/native-dialog.png)

*隔离演示。左侧保留未发送的草稿，右侧打开了仅安装在开发机上的「会话收藏」测试扩展。原生视图需要在两端开启。*

## 快速开始

**新电脑 · 预览版**　[下载 0.9.1-setup.4 单文件安装器](https://raw.githubusercontent.com/elfgzp/dsh-session-hopper/feat/workspace-tabs-and-setup/DSH-Setup.ps1) · [安装步骤和验收记录](docs/one-file-setup.md)。保存为 `DSH-Setup.ps1`，Windows 在下载目录运行 `pwsh -NoProfile -File .\DSH-Setup.ps1`，macOS 或 Linux 运行 `sh ./DSH-Setup.ps1`。按提示输入 HTTPS 中继地址，或回车先在本机使用。

### 1. 安装插件

> 使用上述预览安装器后可直接跳到配对步骤。要安装稳定版 0.9.0，请使用下方完整的 GitHub Release 安装包地址。若已使用 DSH Relay，请先按[迁移步骤](#从-dsh-relay-迁移)停用旧插件。

**DSH Desktop**　在「插件 → 添加插件」中粘贴下方完整地址，安装并启用。遇到重启提示时先保存草稿，再重启当前实例。

```text
https://github.com/elfgzp/dsh-session-hopper/releases/download/v0.9.0/dsh-session-hopper-0.9.0.tgz
```

**DSH Web**　在运行 DSH 的机器上执行以下命令，然后重启对应实例。自定义配置请将 `web` 换成实际使用的配置名。

```sh
dsh plugin --profile web add https://github.com/elfgzp/dsh-session-hopper/releases/download/v0.9.0/dsh-session-hopper-0.9.0.tgz
```

安装完成后，在「设置」中可以看到 **DSH 串门**。桌面版与 Web 版使用各自的配置。在插件市场请核对来源 **elfgzp/dsh-session-hopper#plugin**。

### 2. 选择用法

| 想做什么 | 从哪里开始 | 需要自己部署什么 |
| --- | --- | --- |
| 手机在同一 Wi-Fi 下接着聊 | 电脑端「设置 → DSH 串门 → 局域网直连」扫码 | 无 |
| 并排打开多台电脑的会话 | [连接两台电脑](#连接两台电脑) | 一台共享的 HTTPS 中继 |
| 手机从外网访问 | 连接中继后扫公网二维码 | 一台可信的 HTTPS 中继 |

**手机第一次打开要输什么？** 在目标电脑上找到刚才扫码的区域，点「访问密码 → 显示」。局域网和公网各有自己的 8 位 PIN，电脑重启后浏览器可能需要重新输入。局域网入口和密码默认开启，HTTP 只适合可信网络。不需要时关闭局域网入口。

## 连接两台电脑

以笔记本和开发机为例。两台都装好插件，并保持 DSH 运行。没有中继时，先按[部署指南](docs/deploy-nas.md)启动服务端。

1. **登记两台机器。** 各自打开「设置 → DSH 串门 → 自建服务端」，填写同一个中继地址，例如 `https://relay.example.com:8443`，点「申请接入」。管理员在 `/__relay/admin` 核对每台机器的完整申请指纹后批准。两端应显示「已连接服务端」。
2. **在开发机生成设备码。** 点「工作区」标题右侧的「… → 设备管理 → 生成设备码」。使用 0.9.0 时从电脑图标进入。这组 8 位数字只能使用一次，5 分钟后过期。
3. **在笔记本上连接。** 打开「设备管理 → 连接其他设备」，输入设备码并点「连接」。看到「连接成功」后，展开开发机，点已有会话续聊，或用「＋」新建。之后再加机器，在组内任意一台生成新码即可。

> **只邀请可信设备。** 新成员默认与全组双向互通，可以查看、续聊和停止已登记工作区的普通会话。消息可能触发目标机工具。要单向限制访问，在被控机的「设备管理 → 哪些设备可以控制本机」取消勾选。选择「移出组」可断开该设备与全组的互访。中继会处理转发内容，请使用自己信任的服务端。

### 使用远端的原生输入框和插件

公开版默认使用普通会话模式。**原生视图会开放目标机完整的 DSH Web 权限**，包括模型、文件工具、插件和设置。两端同意后，分别在正在使用的 `~/.dsh/profiles/<profile>/cordis.patch.yml` 中合并以下条目，再重启两端 DSH。自定义了 `DSH_HOME` 时以该目录为准。

```yaml
- id: dsh-session-hopper
  config:
    nativeViews: true
```

若文件只有空列表 `[]`，用上面的列表替换。若已有 `dsh-session-hopper` 条目，在其 `config` 下加入该字段，保留其他配置。两端宿主、插件和中继都需支持原生视图。目标机装了新插件后，按插件要求重启目标端，重新打开会话即可查看。桌面专属功能和另需登录的服务取决于目标机环境。[查看后装插件验证](docs/native-conversations.md)

## 工作区和手机界面

预览版把本机和远端会话放在[同一条标签栏](docs/session-list.md#会话标签和关闭)。点会话打开标签，重复点击切回原标签。想并排看时，打开两个标签，点「向右拆分」。右键点「固定标签」，常用会话就留在左侧。批量关闭其他、左侧、右侧或全部标签时，会保留固定项。

预览版中，点机器名旁的「＋」就能[直接打开新会话](docs/session-list.md#从机器行直接新建)。需要换项目时，在原生输入框上方选择工作区。已经知道用哪个项目，也可以在「按工作区」里点项目旁的「＋」。

在「工作区 → 按机器」中，点机器名旁的齿轮，直接打开[这台电脑的 DSH 设置](docs/device-settings.md)，默认进入「模型」。远端需要在线、已配对，并在两端启用原生视图。关闭设置不会新建会话。

设备暂时离线时，固定标签和上次打开的位置会保留。要撤销互访，选择「移出组」。要从设备列表彻底移除旧电脑，请在中继管理台删除该客户端。其他电脑收到完整设备清单后，会清理它的标签和打开记录。

[预览版侧栏](docs/workspace-menu.md)首次打开默认按机器分组。点放大镜右侧的「视图选项」，分别选择分组、排序和归档筛选。「单列表」就是原来的平铺。点工作区右侧的「…」可以批量归档、仅看本机会话或管理设备。原生搜索仍打开本机会话。

| 工作区 | 视图选项 | 更多会话选项 |
| --- | --- | --- |
| ![默认按机器分组](docs/assets/workspace-menu/desktop.png) | ![原生视图选项中的分组、排序和筛选](docs/assets/workspace-menu/views.png) | ![更多会话选项](docs/assets/workspace-menu/more.png) |

以下为 0.9.0 的界面。

| 平铺 | 按机器 |
| --- | --- |
| ![悬停彩色图标显示办公室电脑](docs/assets/workspace-sessions/icons-hover.png) | ![按机器折叠会话，可从设备行新建](docs/assets/workspace-sessions/icons-groups.png) |
| 按最近更新时间混排。悬停彩色图标查看设备名。 | 展开一台机器查看会话，点「＋」在该机新建。 |

<p align="center">
  <img src="docs/assets/workspace-sessions/mobile-group.png" width="32%" alt="手机侧栏按机器展开">
  <img src="docs/assets/workspace-sessions/mobile-switch.png" width="32%" alt="手机从顶部切换会话">
</p>

手机上展开侧栏选设备，用顶部会话菜单切换。以上截图使用测试数据和手机尺寸的浏览器视口。在同一浏览器重新打开同一 DSH 地址，[上次打开的会话标签](docs/browser-tabs.md)会按原顺序回到顶部，固定项仍在左侧，并尝试回到上次选中的会话。刷新前请先保存重要草稿。

进入 DSH 后，串门先恢复上次选中的会话，再按内存余量预载没关的远端标签。浏览器只记录标签位置和设备身份，正文留在原生页面的内存里。查看[刷新后切换实测](docs/tab-preload.md)和[首次加载的流量开销](docs/startup-preload.md)。

触屏打开远端会话后，可直接切回已开的标签。查看[手机和平板切换耗时、缓存条件与截图](docs/touch-speed.md)。

## 从 DSH Relay 迁移

1. 保存草稿，备份当前 DSH 配置和 `$DSH_HOME/dsh-relay` 数据目录。`DSH_HOME` 默认是 `~/.dsh`。保留原数据目录及名称，DSH 串门会继续使用它。
2. **先停用 DSH Relay，再安装 DSH 串门。请勿同时启用两个插件。** 在当前配置的 `cordis.patch.yml` 里，将原 `id: dsh-relay` 的 `config` 合并到 `id: dsh-session-hopper`，检查原生视图权限，保留其他插件的配置。
3. 将更新源改为 [DSH 串门的 GitHub Release](https://github.com/elfgzp/dsh-session-hopper/releases) 中对应版本的完整安装包地址。重启当前实例，检查「设置 → DSH 串门」中的连接状态与工作区设备列表。
4. 自建中继包名为 `dsh-session-hopper-server`，沿用原协议、配置和数据路径。需要更换服务端程序时，先按[升级指南](docs/deploy-nas.md#3-从旧版升级)备份并保留登记数据。此前使用外接穿透的设备需手动连接自建 HTTPS 中继。

## 使用帮助

**给开发者与 AI**　[开发、跨设备联调和重启](docs/development.md) · [仓库 Skill](.agents/skills/dsh-hopper-dev/SKILL.md) · [快测验收](docs/development-check.md)。装好开发依赖后，运行 `pnpm smoke` 在一台机器上测试三个模拟端的六个方向。

- [预览版的工作区列表、检查更新与桌面连接验收](docs/session-list.md)

- [设备码、PIN 和权限常见问题](README.zh-CN.md) · [配对、撤销与恢复](docs/workspace-sessions.md) · [手机操作](docs/mobile-sessions.md)
- [自建中继与旧版升级](docs/deploy-nas.md) · [部署验收](docs/acceptance-checklist.md) · [安全说明](SECURITY.md)
- [0.9.0 安装与四端测试](docs/release-0.9.0.md) · [设备图标](docs/session-icons.md) · [四端互测](docs/four-device-sessions.md) · [原生会话](docs/native-conversations.md)
- [插件包](packages/plugin/README.md) · [中继代码](packages/server/README.md) · [更新记录](CHANGELOG.md)

DSH 串门由 [elfgzp/dsh-relay](https://github.com/elfgzp/dsh-relay) 演进而来，源自 [xiaohanqing/dsh-relay](https://github.com/xiaohanqing/dsh-relay)。项目现独立维护，沿用 [MIT 许可](LICENSE)。
