# Contributing

感谢关注 dsh-session-hopper！欢迎 Issue 与 PR。

开发与排障先读[跨设备调试手册](docs/development.md)。AI 可使用仓库内的 [`$dsh-hopper-dev`](.agents/skills/dsh-hopper-dev/SKILL.md)。依赖装好后，`pnpm smoke` 即可验证三个模拟端的六个方向，无需连接真实设备。

## 开发环境

- Node.js ≥ 22，推荐 24
- pnpm，版本见根目录 `package.json` 的 `packageManager`

```bash
git clone https://github.com/elfgzp/dsh-session-hopper.git
cd dsh-session-hopper
pnpm install --frozen-lockfile
pnpm smoke
pnpm --filter dsh-session-hopper build
pnpm build
pnpm check
pnpm test
```

## 项目结构

```
packages/plugin   DSH 插件（src/ 服务端逻辑，client/ 设置页，client.js 为构建产物）
packages/server   中继服务端（入口 src/server.mjs，配对逻辑 src/pairing.mjs）
docs/protocol.md  两端通信协议——改动协议必须同步更新此文档
```

## 提交规范

- commit message 遵循 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/)（`feat:` / `fix:` / `docs:` / `refactor:` / `test:`）
- 新功能请附带测试；改协议请先开 Issue 讨论
- PR 前跑通两个包的测试与 `node --check` 全部源码

## 报告 Bug

开 Issue 时请附两端版本、中继部署方式、操作方向、最小复现步骤与脱敏结果。请用合成数据截图，只保留必要的错误码，去掉真实设备名称、地址、路径、会话、凭据与配对信息。
