# 共享模型选择器验收

## 体验和边界

在支持模型详情面板的 DSH 上，打开会话的模型菜单，选择「共享模型」。同名条目折叠成一行，主列表只显示模型名。单一可用项可直接选择。多个可用项展开时只显示足以区分的来源或设备。搜索仍匹配模型名、设备和来源。通过搜索框旁的「账号」可查看和管理合并规则。

当前选中项排在最前，其余选项优先显示本机。选择成功后，本浏览器按设备记住该名称上次使用的选项。当前模型不存在或已下线时，输入栏提供「共享模型」快捷入口。布局调整保留宿主模型目录、现有会话的模型 ID 和按账号选路。原生「模型」和 `/model` 仍可访问完整目录。

## 核验

| 检查 | 范围和结果 |
| --- | --- |
| 自动化 | 串门 222 项、共享 Provider 4 项、中继 58 项，全部通过 |
| DSH 0.4.0-rc.2 Web 独立实例 | 使用实际安装包和合成目录，223 条折叠成 74 行。验证展开、按设备和来源搜索、键盘选择、精确切换、390 px 窄屏和 Escape 返回。另一独立实例验证旧选择不可用时可从快捷入口选中具体路由，选择待确认时不能再次提交。 |
| 现网手机尺寸 | 在 390 px 宽、触摸输入启用的 Chrome 窗口打开实际设备界面。验证列表滚动、多选项点击展开及单一选项直接显示。可选项来自已保存的 63 条人工合并规则。未在实体手机上测试。 |

隔离实例验证了精确选模，未发起新推理。真实集群的账号合并结果见[合并验收](shared-model-account-merges.md)。

## 复现

1. 运行 `pnpm test`、`node scripts/check.mjs` 和 `node scripts/build.mjs`。
2. 从 `packages/plugin` 打包串门，将安装包加入临时 DSH Web profile。另建只用于测试的 `hopper-picker-fixture` ESM 包，入口使用 [合成目录](../packages/plugin/test/fixtures/shared-model-picker-host.mjs)。在该 profile 中加入样例插件，设置 `agent-default-model` 的 provider 为 `hopper-shared`、model 为 `first-local`。
3. 用 `dsh --profile <测试配置> --host 127.0.0.1 --port 0 --no-open` 启动实例。将仅用于测试的完整入口 URL 写入未纳入版本控制的文件。使用已安装 Playwright 和 Chrome 的环境运行 `node scripts/check-shared-model-picker.cjs <入口文件>`。
4. 用另一份空白测试目录重复设置，将默认模型改为 `unavailable-sample`。启动后执行同一脚本并传入 `--no-current`。
