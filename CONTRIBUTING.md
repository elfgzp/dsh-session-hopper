# Contributing

感谢关注 dsh-session-hopper！欢迎 Issue 与 PR。

## 开发环境

- Node.js ≥ 22
- pnpm

```bash
git clone https://github.com/elfgzp/dsh-session-hopper.git
cd dsh-session-hopper
pnpm install --frozen-lockfile
pnpm --filter dsh-session-hopper build
pnpm build
pnpm check
pnpm test
```

## 项目结构

```
packages/plugin   DSH 插件（src/ 服务端逻辑，client/ 设置页，client.js 为构建产物）
packages/server   NAS 服务端（src/server.mjs 单文件实现）
packages/provider 共享模型工作区包，随串门插件打包交付（当前为开发骨架）
docs/protocol.md  两端通信协议——改动协议必须同步更新此文档
```

共享模型的打包、协议兼容及来源去重约定见 [共享模型](packages/provider/README.md)。

## 提交规范

- commit message 遵循 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/)（`feat:` / `fix:` / `docs:` / `refactor:` / `test:`）
- 新功能请附带测试；改协议请先开 Issue 讨论
- PR 前跑通两个包的测试与 `node --check` 全部源码

## 报告 Bug

开 Issue 时请附：两端版本、NAS 部署方式、插件状态页截图（**遮挡 token 与密码**）、服务端日志片段。
