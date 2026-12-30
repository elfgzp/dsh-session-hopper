# DSH 串门更新记录

## 0.9.1-setup.1 · 单文件安装预览

- 在同一个脚本内检查 Node.js、安装 DSH Web 或复用已有桌面版、挂载串门插件，支持新机提交入网申请。
- 远程服务断开后，丢弃迟到的 HTTP 响应，避免重复写入响应头导致进程退出。
- [安装与验收记录](docs/one-file-setup.md)

## 0.9.0 · 2026 年 12 月 30 日

- 首个独立版本。中文名为 DSH 串门，英文名为 DSH Session Hopper，插件包名为 `dsh-session-hopper`。
- 在工作区按机器分组或按时间混排会话。通过设备码连接多台电脑，双端启用原生视图后可以并排使用各自的模型和插件。
- 保留局域网直连和自建 HTTPS 中继。沿用原协议与本机配置目录，支持与 DSH Relay 0.8.1 分批迁移。
- [从 DSH Relay 迁移](README.md#从-dsh-relay-迁移) · [测试与截图](docs/release-0.9.0.md)

## 来源与许可

本版基于 [elfgzp/dsh-relay 的公开源码](https://github.com/elfgzp/dsh-relay/tree/65effd4f61ecc4cee2ba573037fa09cddfcbef2a)，上游为 [xiaohanqing/dsh-relay](https://github.com/xiaohanqing/dsh-relay)。原有版权声明和 [MIT 许可](LICENSE) 保持不变。[早期版本记录](https://github.com/elfgzp/dsh-relay/blob/65effd4f61ecc4cee2ba573037fa09cddfcbef2a/CHANGELOG.md)
