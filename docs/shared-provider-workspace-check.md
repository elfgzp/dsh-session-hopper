# 共享模型工作区验收

本次改动基于串门 0.9.0 的主分支提交 `ad8fa48`。验证环境为 macOS arm64、Node.js 26.14.0、pnpm 11.25.0，使用干净的工作树及本地测试夹具。

| 检查 | 复现 | 结果 |
| --- | --- | --- |
| 工作区发现 | `pnpm install --frozen-lockfile`，然后 `pnpm --filter dsh-session-hopper-provider --fail-if-no-match exec node -p "require('./package.json').private"` | 识别 4 个工作区项目。Provider 包为私有包。 |
| 语法和构建 | `pnpm check`、`pnpm build` | 66 项语法检查通过。宿主和界面构建产物无变更。 |
| 客户端与中继 | `pnpm test` | 客户端 213 通过，中继 58 通过，0 失败。 |
| 启动压力夹具 | `pnpm test:worst` | 通过。 |
| 现有发行包 | `npm pack ./packages/plugin --ignore-scripts` | 0.9.0 压缩包含 21 个文件。解包到工作区外可以导入宿主入口，保留原插件包的安装入口。 |
| 文档链接 | `node scripts/check-evidence.mjs` | 通过。 |

本轮仅验证仓库和工作区结构，以及原插件的打包回归。没有修改运行时或发布插件。共享模型的同包安装、账号去重、入池自动启用和跨机调用尚待实现及验证。
