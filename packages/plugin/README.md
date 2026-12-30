# DSH 串门 · DSH Session Hopper

从笔记本「串门」到开发机，在同一个 DeepSeek Harness 窗口里并排打开多台电脑的会话。两端开启原生视图后，可以直接使用开发机上的输入框、模型和 Web 插件。

![两台机器并排续聊，右侧显示目标机独有的收藏弹窗](https://raw.githubusercontent.com/elfgzp/dsh-session-hopper/main/docs/assets/workspace-sessions/native-dialog.png)

*隔离演示使用虚构设备、回声模型和测试扩展。右侧的收藏功能由目标机插件提供。*

## 快速开始

> 新电脑可使用 [0.9.1-setup.4 预览版安装器](https://github.com/elfgzp/dsh-session-hopper/blob/feat/workspace-tabs-and-setup/docs/one-file-setup.md)。稳定版 0.9.0 使用下方完整的 GitHub Release 安装包地址。已使用 DSH Relay 的用户请先阅读[迁移步骤](#安装与升级说明)，停用旧插件。

**桌面版**　在「插件 → 添加插件」粘贴下方完整安装包地址，安装并启用。使用插件市场时请核对来源 **elfgzp/dsh-session-hopper#plugin**。

```text
https://github.com/elfgzp/dsh-session-hopper/releases/download/v0.9.0/dsh-session-hopper-0.9.0.tgz
```

**Web 版**　在实际运行的配置中安装，再重启该 DSH 实例。以下命令适用于名为 `web` 的配置。

```sh
dsh plugin --profile web add https://github.com/elfgzp/dsh-session-hopper/releases/download/v0.9.0/dsh-session-hopper-0.9.0.tgz
```

### 手机访问一台电脑

手机和电脑连接同一个可信 Wi-Fi。在电脑上打开「设置 → DSH 串门 → 局域网直连」，用手机扫码，在相应的「访问密码」旁点「显示」查看 PIN。默认开启局域网入口和密码，局域网 HTTP 不加密，不需要时可关闭入口。公网入口有单独的 PIN。

### 在一个工作区连接多台电脑

1. 每台电脑都安装插件，选择「自建服务端」，向[同一台 HTTPS 中继](https://github.com/elfgzp/dsh-session-hopper/blob/main/docs/deploy-nas.md)申请接入。管理员核对完整申请指纹后批准。
2. 在已接入的电脑上点「工作区」右侧的「… → 设备管理 → 生成设备码」。另一台电脑在「连接其他设备」中输入这 8 位数字，点「连接」。设备码一次有效，5 分钟后失效。
3. 首次使用默认按机器分组。展开目标机续聊，或点机器名旁的「＋」新建。点放大镜右侧的「视图选项」更改分组、排序或归档筛选。选「单列表」可混排多台机器的会话。点工作区的「…」可批量归档或仅看本机会话。

**只邀请可信设备。** 新成员默认与全组双向互通，消息可能触发目标机工具。在「设备管理 → 哪些设备可以控制本机」取消勾选可单向阻止访问。「移出组」会断开该设备与全组的互访。

### 使用目标机的原生输入框和插件

公开版默认使用普通会话模式。若接受完整 DSH Web 访问权限，请在两端实际使用的 `$DSH_HOME/profiles/<profile>/cordis.patch.yml` 中合并以下配置，然后重启两端。默认目录为 `~/.dsh`。若已有同名条目，合并到其 `config` 中，保留其他设置。若文件只有空列表 `[]`，用下面的列表替换它。

```yaml
- id: dsh-session-hopper
  config:
    nativeViews: true
```

原生视图可访问目标机的模型、插件、文件工具和设置。需要两端宿主和中继支持。目标机启用新的 Web 插件后，按该插件要求重启目标端，再重新打开会话。桌面独占功能和独立登录仍取决于目标机环境。

[图文指南](https://github.com/elfgzp/dsh-session-hopper#readme) · [配对和撤销](https://github.com/elfgzp/dsh-session-hopper/blob/main/docs/workspace-sessions.md) · [原生视图验证](https://github.com/elfgzp/dsh-session-hopper/blob/main/docs/native-conversations.md) · [English](https://github.com/elfgzp/dsh-session-hopper/blob/main/README.en.md)

## 安装与升级说明

1. 保存草稿，备份当前配置和 `$DSH_HOME/dsh-relay`。保留原数据目录和名称。
2. 先停用 DSH Relay，再安装 DSH 串门。请勿同时启用两个插件。在 `cordis.patch.yml` 中将旧条目的 `config` 合并到 `id: dsh-session-hopper`，检查原生视图权限。
3. 把更新源改为 [GitHub Release](https://github.com/elfgzp/dsh-session-hopper/releases) 中对应版本的完整安装包地址，重启并核对设备。自建中继包名为 `dsh-session-hopper-server`，保留原有协议、配置和数据路径。详见[服务端升级说明](https://github.com/elfgzp/dsh-session-hopper/blob/main/docs/deploy-nas.md#3-从旧版升级)。

### 版本与兼容性

预览版打开「设备管理」或插件设置后会自动检查版本，也可以点击「检查更新」。使用本地安装包时，页面会标明需要手动安装和重启。其他设备的版本仅供参考。[查看更新入口与验证范围](https://github.com/elfgzp/dsh-session-hopper/blob/feat/workspace-tabs-and-setup/docs/session-list.md#检查更新)

在「工作区 → 按机器」点机器名旁的齿轮，打开[该设备的 DSH 设置](https://github.com/elfgzp/dsh-session-hopper/blob/feat/workspace-tabs-and-setup/docs/device-settings.md)，默认进入「模型」。远端需要在线、已配对，并在两端启用原生视图。

暂时离线会保留固定标签和上次打开的位置。「移出组」会撤销互访。要让旧电脑从列表消失，请在中继管理台删除该客户端。其他电脑收到完整设备清单后会清理相关标签和打开记录。

预览版中，点机器名旁的「＋」直接打开新会话，在原生输入框上方切换工作区。点项目旁的「＋」则在该项目里新建。[工作区列表与验收截图](https://github.com/elfgzp/dsh-session-hopper/blob/feat/workspace-tabs-and-setup/docs/session-list.md)还包括手动排序、置顶、归档、恢复、重命名和分叉。远端列表管理需要两端启用原生视图，并更新中继。

本机和远端共用一条标签栏。点会话打开或选中标签，点「向右拆分」才并排显示。右键选「固定标签」可把常用会话留在左边，选「取消固定」可移回原位。批量关闭会跳过固定项。窄屏下，点顶部图钉就能切换当前会话的固定状态。详见[固定标签和验收记录](https://github.com/elfgzp/dsh-session-hopper/blob/feat/workspace-tabs-and-setup/docs/session-list.md#固定标签)。

- 本包内含宿主和浏览器构建产物，无需在使用者机器上构建。使用 Node.js 22 或更高版本。运行时由 DSH 提供 Cordis。
- 升级前备份中继数据、当前配置和草稿。点击下载图标可通知支持该功能的设备。每台设备需单独配置更新来源。旧宿主或不支持的安装来源需手动更新和重启。
- 重新打开列表会尝试恢复最近两条会话的位置。网页刷新不保留未发送草稿，也不会重发消息。
- 在仓库根目录运行 `pnpm install --frozen-lockfile`、`pnpm build` 和 `pnpm test` 可验证构建及测试。[查看 0.9.0 验收记录](https://github.com/elfgzp/dsh-session-hopper/blob/main/docs/release-0.9.0.md)

DSH 串门在 [elfgzp/dsh-relay](https://github.com/elfgzp/dsh-relay) 和 [xiaohanqing/dsh-relay](https://github.com/xiaohanqing/dsh-relay) 的基础上独立维护，沿用 [MIT 许可](https://github.com/elfgzp/dsh-session-hopper/blob/main/LICENSE)。
