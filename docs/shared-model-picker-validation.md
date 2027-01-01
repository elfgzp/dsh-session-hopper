# 共享模型选择器验收

## 体验和边界

在支持模型详情面板的 DSH 上，打开会话的模型菜单，选择「共享模型」。同名条目折叠成一行，可以按模型名、设备或来源搜索。展开后，每个可用项显示设备、来源和账号核实状态。同设备和来源有多个版本时，可通过来源旁的上游模型 ID 区分。

当前选中项排在最前，其余选项优先显示本机。选择成功后，本浏览器按设备记住该名称上次使用的选项。当前模型不存在或已下线时，输入栏提供「共享模型」快捷入口。宿主模型目录、现有会话保存的模型 ID 和按账号选路均保持原有行为。原生「模型」和 `/model` 仍可访问完整目录。

## 核验

| 检查 | 范围和结果 |
| --- | --- |
| 自动化 | 串门 219 项、共享 Provider 2 项、中继 58 项，全部通过 |
| DSH 0.4.0-rc.2 Web 独立实例 | 使用实际安装包和合成目录，223 条折叠成 74 行。验证展开、按设备和来源搜索、键盘选择、精确切换、390 px 窄屏和 Escape 返回。另一独立实例验证旧选择不可用时可从快捷入口选中具体路由，选择待确认时不能再次提交。 |
| 现有集群目录 | 对五台设备的真实目录做只读验证，各自从 223 条生成 74 行，每个原始模型 ID 均可从分组中选回。生产界面未更新。 |

本轮验证了选模，未发起新推理。不同或未知账号继续使用原有独立路由。

## 复现

1. 运行 `pnpm test`、`node scripts/check.mjs` 和 `node scripts/build.mjs`。
2. 从 `packages/plugin` 打包串门，将安装包加入临时 DSH Web profile。另建只用于测试的 `hopper-picker-fixture` ESM 包，入口使用 [合成目录](../packages/plugin/test/fixtures/shared-model-picker-host.mjs)。在该 profile 中加入样例插件，设置 `agent-default-model` 的 provider 为 `hopper-shared`、model 为 `first-local`。
3. 用 `dsh --profile <测试配置> --host 127.0.0.1 --port 0 --no-open` 启动实例。将仅用于测试的完整入口 URL 写入未纳入版本控制的文件。使用已安装 Playwright 和 Chrome 的环境运行 `node scripts/check-shared-model-picker.cjs <入口文件>`。
4. 用另一份空白测试目录重复设置，将默认模型改为 `unavailable-sample`。启动后执行同一脚本并传入 `--no-current`。
