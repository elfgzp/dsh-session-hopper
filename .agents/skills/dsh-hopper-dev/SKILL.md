---
name: dsh-hopper-dev
description: 开发、调试或验收 DSH 串门（dsh-session-hopper）。用于跨设备会话串机、原生页与标签恢复、配对和重连、插件升级及 DSH 重启。提供三端六方向回环测试、目标端核验和脱敏报告方法。
---

# DSH 串门开发与调试

从包含 `packages/plugin` 和 `packages/server` 的仓库根目录执行。先看 `AGENTS.md`、`git status -sb` 和本次变更。使用仓库声明的 Node 和 pnpm 版本，首次执行 `pnpm install --frozen-lockfile`。其他模型也可以直接阅读[开发与跨设备调试手册](../../../docs/development.md)。

## 先验证最短路径

1. 运行 `pnpm smoke` 或 `node scripts/smoke.mjs`。真实回环中继连接三个合成客户端，核对六个方向、同 ID 隔离、重复请求和重连。没有真实 DSH 或模型。失败时记录第一个方向和错误码。
2. 按问题选一个分组。列表、焦点、恢复用 `pnpm smoke tabs`。原生页、缓存、代理用 `pnpm smoke native`，需要 OpenSSL。更新、重启用 `pnpm smoke restart`。组合用 `pnpm smoke all`。每次改动先用最小用例复现，再修复和复测。
3. 入口与生成物见[开发手册](../../../docs/development.md)。改插件源码后运行 `pnpm --filter dsh-session-hopper build`，检查生成物差异，再跑 `pnpm build`。根目录的 build 会写文件，发现漂移会报错。合并前补 `pnpm check`、`pnpm test` 和 `node scripts/check-evidence.mjs`。
4. 如果需要真实设备，再按[真机检查步骤](../../../docs/development.md#真机检查)做。不要拿正式会话做合成测试。

## 判断故障在哪端

- 先标明 A 是当前页面所属 DSH，B 是会话所属 DSH。中继只转发。手机看到的本机可能是 Web 入口机。
- 从当前控制端取 `devices`，再用目标的 `id + instance` 调 `catalog`。同名机器、同 ID 会话和同名工作区都不能互相替代。对端重连后重新核对配对身份与工作区。旧实例失效时不要回退到本机。
- 诊断默认只查元数据。需要读正文、写消息、改变配对、安装或重启时核对用户已授权的对象与范围。真实 `create` 会发首条消息，`send` 可能触发工具。结果不明先查回执，不自动重发。
- “更新已送达”只证明对端收到请求。按[更新与重启](../../../docs/development.md#更新与重启)核对目标配置、备份、运行版本和实际加载脚本。仅更换前端且热更生效时无需重启。
- 报告按测试层分开写明版本、方向、用例、结果、跳过项与回滚状态。使用 `alpha / bravo / charlie` 等别名。不要提交原始响应、凭据、设备或会话标识、个人路径、日志和未审截图。
