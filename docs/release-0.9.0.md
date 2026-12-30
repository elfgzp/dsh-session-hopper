# DSH 串门 0.9.0 验收报告

2026 年 12 月 30 日在 macOS 隔离目录使用 DSH Desktop 随附 CLI 0.4.0-rc.1、Chrome、四个独立 DSH Web 实例和本机 HTTPS 中继完成测试。两组互测各覆盖 12 个方向，合计 48 轮对话和 2 轮分支回复。

## 安装与改名

| 检查 | 结果 | 验证内容 |
| --- | --- | --- |
| 构建与语法 | 66/66 | 再次构建后宿主和前端产物一致 |
| 插件自动化 | 213/213 | 包名、配置补丁、Host 和 Web 加载标识一致，保留旧 RPC 通道 |
| 中继自动化 | 58/58 | 转发、设备组和连接恢复 |
| Desktop 与 Web 安装 | 2/2 | Desktop 在临时配置中离线安装两次，只增加一个入口。Web 从本地发行包安装，核对版本、双端产物、说明和许可 |
| Chrome 设置页 | 通过 | 申请、核对指纹、取消与重复提交保护，390 像素视口未出现页面横向溢出 |
| HTTPS 服务端 | 2/2 | 首启和再次启动检查状态页、管理页和管理密码文件保留 |
| 重连压力 | 通过 | 离线、上线、再离线，3 秒滑动平均峰值每秒 2 次，内存增长 4.0 MB |

![DSH 串门设置页中的自建服务端和局域网直连](assets/enrollment.png)

*设置页截图使用本版前端和合成申请数据。*

## 四端会话

第一组使用四份 0.9.0 安装包。第二组保留 Studio 和 Lab 为 0.9.0，将 Build 和 Office 换成原公开版 DSH Relay 0.8.1。两组使用 0.9.0 服务端。每台分别向其余三台新建会话，首轮发送消息，再切换本地回声模型续聊。核对原生输入框、回复、模型、目标端测试插件和会话对应关系。

表中行是发起端，列是执行端。每格表示两组测试中通过的轮数。

| 发起端 | Studio | Build | Lab | Office |
| --- | ---: | ---: | ---: | ---: |
| Studio | — | 2 + 2 | 2 + 2 | 2 + 2 |
| Build | 2 + 2 | — | 2 + 2 | 2 + 2 |
| Lab | 2 + 2 | 2 + 2 | — | 2 + 2 |
| Office | 2 + 2 | 2 + 2 | 2 + 2 | — |

全新版 12 个方向通过，混合版 12 个方向通过，均无失败。每组另从 Studio 打开的 Build 会话中创建分支，再发送一条消息，两组均通过。

![Studio 打开 Build 上的原生会话后切换模型并创建分支](assets/workspace-sessions/hopper-branch.png)

*机器名称均为测试用名，截图来自全新版四实例实测。分隔线以下为新分支的回复。*

## 验证范围与复现

使用测试模型和扩展，不调用外部推理服务。未改动正式设备。未覆盖实体手机、公网部署、同一配置同时启用两个插件或原地替换现有安装。旧版与新版共用配置目录和接口，请先[停用旧插件再迁移](../README.md#从-dsh-relay-迁移)。

检出本版本，准备 Node.js 22 或更高版本，把 `DSH_HOME` 设为临时目录，`DSH_CLI` 设为 DSH Desktop 随附 CLI 的绝对路径。

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm test
pnpm run test:worst
node scripts/check-desktop.mjs
node scripts/check-evidence.mjs
```

按[部署说明](deploy-nas.md)准备独立中继、临时证书和空注册表，使用[快速开始](../README.md#快速开始)为四个配置分别登记，配对后启用原生视图。在每个实例添加可区分目标的两种本地测试模型及状态扩展，按上表互测。浏览器驱动与模拟扩展不随包分发。

[发行包](https://github.com/elfgzp/dsh-session-hopper/releases/tag/v0.9.0) `dsh-session-hopper-0.9.0.tgz` 的 SHA-256 为 `9f44048f7a93e48d44ca89a0d459727b072ab73ce994832083001cef13b9288d`。
