# DSH 串门开发与跨设备调试

改完会话路由，先跑 `pnpm smoke`。它会在一台开发机上启动一个真实中继和三个插件客户端，检查六个方向，结束时关闭连接和监听器。无需安装 DSH、准备账号、接入正式设备或调用模型。

支持仓库 Skill 的工具可用 [`$dsh-hopper-dev`](../.agents/skills/dsh-hopper-dev/SKILL.md)。其他模型直接读本页即可。

> 可交给 AI 的任务示例
>
> “从仓库根目录运行三端快测。复现两台机器拥有相同会话 ID 时的切换问题，先补失败用例，再改代码。验证关闭标签、断线重连和刷新恢复。只用隔离数据，按方向报告，列出没有测到的部分。”

## 第一次运行

仓库声明 Node.js 22 及以上，建议使用 Node.js 24。pnpm 版本以根目录 `package.json` 的 `packageManager` 为准。沿用仓库的 hoisted 布局和锁文件。以下命令在仓库根目录执行。

```sh
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm smoke
```

依赖已经装好时可直接运行 `node scripts/smoke.mjs`。只想看参数可加 `--help`。实际耗时与环境有关，下面是[本次 Linux 验收](development-check.md)的 Node 测试用时，不含安装和包管理器启动。

| 改动场景 | 命令 | 应该看到什么 | 参考用时 |
| --- | --- | --- | --- |
| 会话路由、配对、断线 | `pnpm smoke` | 六个方向分别通过，重连不回放 | 约 0.5–0.8 秒 |
| 侧栏、标签、工作区、选中位置 | `pnpm smoke tabs` | 同 ID 隔离、慢网恢复、关闭与预加载 | 约 4 秒 |
| 原生页、资源缓存、转发 | `pnpm smoke native` | 含真实回环 HTTP、WebSocket 和 TLS 用例，需 OpenSSL 可执行文件 | 约 2 秒 |
| 升级通知、策略、重启 | `pnpm smoke restart` | 含临时子进程和 IPC，正式设备不重启 | 约 1 秒 |
| 上述四组 | `pnpm smoke all` | 汇总通过、失败和跳过数 | 约 4 秒 |

**读懂结果。** 默认测试报告的 8 项包括一个父测试、六个方向和一个重连子测试。三台各有同一个合成工作区和会话 ID。每一方向都验证对端列表、正文、创建并发送首条、向已有会话续聊和重复请求去重。最终恰好 12 次模拟投递。未配对时必须拒绝，断开后旧实例必须失效。退出码非零或意外跳过时，不要宣布通过。

[三端用例](../packages/plugin/test/cross-device.test.mjs)使用真实 `RelayClient`、`createRelayServer` 和 `createSessionAccess`，DSH 宿主由内存对象模拟。只在回环地址上用动态端口和测试凭据。它不能证明原生输入框可用、模型已登录或移动网络稳定。测试文件与子集清单见 [smoke.mjs](../scripts/smoke.mjs)。需要单步调试时可只跑一个文件。

```sh
node --test --test-name-pattern="same session id" packages/plugin/test/session-access.test.mjs
```

## 代码从哪里看

| 现象 | 优先阅读 |
| --- | --- |
| 列表不对、切换后串机、关闭后又出现 | [列表入口](../packages/plugin/client/workspace-list.jsx) → [索引](../packages/plugin/client/machine-index.js) → [标签状态](../packages/plugin/client/session-desk.jsx) → [恢复记录](../packages/plugin/client/session-bookmarks.js) |
| 远端白屏、首次打开慢、切回来重新加载 | [预加载](../packages/plugin/client/startup-preload.js)、[页面复用](../packages/plugin/client/native-warm.js)、[嵌入页](../packages/plugin/client/native-child.js)、[控制端代理](../packages/plugin/src/native-source.mjs)、[目标端](../packages/plugin/src/native-target.mjs) |
| 机器可见但列表为空或无法续聊 | [前端调用](../packages/plugin/client/settings.jsx) → [宿主入口](../packages/plugin/src/index.js) → [权限与路由](../packages/plugin/src/session-access.mjs) → [客户端连接](../packages/plugin/src/relay.mjs) → [中继](../packages/server/src/server.mjs) → [目标宿主](../packages/plugin/src/session-host.mjs) |
| 配对、移出设备、更新送达但没生效 | [组成员](../packages/server/src/pairing.mjs)、[下载按钮与确认框](../packages/plugin/client/notices.jsx)、[接收策略](../packages/plugin/src/permissions.mjs)、[安装判定](../packages/plugin/src/update-runner.mjs)、[重启](../packages/plugin/src/managed-restart.mjs) |

先确认本次要改的是控制端、目标端还是中继。插件包名是 `dsh-session-hopper`，沿用的 RPC 通道是 `/dsh-relay`。不要按包名批量替换协议字符串。修改协议时同步维护[协议文档](protocol.md)和新旧版本互通用例。

### 构建与提交

修改源码前先加会失败的最小用例。只改插件的前端或宿主时，可分别执行 `pnpm --filter dsh-session-hopper build:client` 或 `pnpm --filter dsh-session-hopper build:host`。提交前在干净的开发环境中执行下列命令。

```sh
pnpm --filter dsh-session-hopper build
git diff --stat -- packages/plugin/client/client.js packages/plugin/lib/index.js
pnpm build
pnpm check
pnpm test
node scripts/check-evidence.mjs
```

前端入口是 `client/settings.jsx`，输出 `client/client.js`。宿主入口是 `src/index.js`，输出 `lib/index.js`，均相对 `packages/plugin`。这两个生成物随库提交。根目录 `pnpm build` 会重建并与磁盘原件比较，发现漂移时写出新文件并报错。先审查差异、构建环境和插件 ID，再验证。`pnpm test` 跑插件和中继全套，另跑 `pnpm smoke restart` 覆盖安装器重启。全套中部分旧用例使用固定端口，同一环境避免并发跑两套。

## 真机检查

先用两个独立测试 profile。把当前网页所属的 DSH 记为 A，目标为 B，中继为 R。即使 A 和 R 在同一台主机上，它们也是不同进程。手机打开 A 的 Web 后，列表中的「本机」指 A。只使用获准的设备、工作区与操作范围，开发任务本身不会授权上线或读取用户对话。

1. **核对实例。** 在每端确认 Desktop 或 Web、实际 `DSH_HOME`、profile、插件 ID、运行版本、插件清单和原启动方式。同机多个实例时，用实际入口与对应配置交叉核对。不要用空白 profile 的结果代表多插件实例。
2. **建立测试组。** 已配对就跳过。新实例在「设置 → DSH 串门 → 自建服务端」接入同一可信 HTTPS 中继。管理员核对申请指纹后批准。由 B 在「工作区 → … → 设备管理」生成一次性设备码，A 点「连接其他设备」输入并连接。设备码与浏览器访问 PIN 用途不同。新成员默认与组内设备双向互通，隔离测试请用独立组。
3. **打开另一台机器。** 在放大镜旁的视图选项选择「按机器」，展开 B，点测试会话。核对标签设备图标、目标工作区及合成标记。单击应切换标签，只有显式选择「向右拆分」才分屏。点 B 行「＋」进入新建页。原生模式下在页内选工作区，点 B 的齿轮可打开[目标设置](device-settings.md)。
4. **确认访问方向。** B 的「哪些设备可以控制本机」决定 A 能否控制 B。撤掉 A 的勾选后，A → B 应被拒绝，B → A 需独立检查。「移出组」影响整个组。删除中继注册还会影响重新接入。仅在获准的隔离组验证这些变更，参见[设备管理](device-switch-validation.md)。
5. **按范围验收。** 只读验收停在设备和工作区元数据。有权打开测试会话后，再查原生界面。只有允许调用模型和工具的专用测试会话才发送无副作用的测试文字。真实 `create` 会发送首条消息。若超时，先核对目标回执，禁止盲目重试。

公开版默认普通会话。原生模式会开放目标 DSH Web 的模型、文件工具、插件及设置权限。仅在两端同意后，按[原生界面配置](../README.md#使用远端的原生输入框和插件)在两端实际 profile 中合并 `nativeViews: true`，按原方式重启。不要覆盖原有配置，也不要用扩大权限解决连接超时。

### AI 怎么检查目标机

优先复用宿主已授权的接口。下面的函数适合在 [`settings.jsx`](../packages/plugin/client/settings.jsx) 的 `apply(ctx)` 作用域或测试夹具中使用，传入已有的 `call`。它不是浏览器全局函数。`call` 已检查 RPC 信封和业务结果两层 `ok`。嵌入的原生子页面只返回自己的身份摘要，完整查询应从外层控制端发起。

```js
async function inspectTarget(call, targetId) {
  const snapshot = await call({ op: 'devices' });
  const peer = snapshot.peers?.find(p => p.id === targetId && !p.local);
  if (!peer?.online || !peer.capable || !peer.mutual || !peer.instance) {
    return { ready: false };
  }
  const route = { target: peer.id, instance: peer.instance };
  const catalog = await call({ op: 'catalog', ...route });
  return { ready: true, native: !!peer.native, workspaces: catalog.workspaces.length };
}
```

用已核实的设备 ID 定位，不能按名称取第一台。上例不输出工作区名称或 ID。需要列表时，在上例函数内、最后一行 `return` 之前，传入已授权的 `workspaceId`，用函数内的 `route` 调用 `call({op:'list', ...route, workspaceId, page:true})`。结果为 `{items,next}`，下一页传 `after:next`，`next` 为空就停止。标题也可能包含隐私。`read` 返回正文，不用于探活。`relay.status` 含敏感字段，不要把整份响应复制到报告。

同一会话的定位要同时核对设备、工作区和会话 ID。每次重连重新读取 `instance`，确认配对身份未变后再使用新路由。`resumeId` 用于核对连续性，不能授予权限。`requestId` 在同一有效授权内用于写入去重，不能保证跨进程永久去重。

### 如何判断测到了什么

| 场景 | 怎么测 | 通过标准 |
| --- | --- | --- |
| A ↔ B 或多端互测 | 两端分别发起，增加 C 后逐方向记录。N 台有 N × (N − 1) 个跨机方向 | 每一方向都核对发起端、目标端与回执。缺一个方向就单列未测 |
| 同 ID 和本地直开 | 使用合成副本，分别从本机与远端行打开 | 目标副本的测试标记正确，断线时不跳到本机副本。[复现步骤](session-selection.md) |
| 缓存和插件 | 分开测首次进入即点、预加载完成后点、切走再回。记录从点击到目标输入框可用的时间 | 目标设备与会话正确后才计时结束。对照 B 原生页面核对模型源、插件按钮和附件预览。[预加载](startup-preload.md) |
| 浏览器重开 | 打开混合标签并固定一项，刷新、关页重开、单关再重开。窄屏点顶部会话菜单 | 顺序和焦点正确，已关项不复活，无重复创建。[标签恢复](browser-tabs.md)与[预载命中检查](tab-preload.md) |
| 断线和工作区 | 在隔离环境让 B 离线再上线，核对 B 端真实工作目录 | 同一身份恢复原会话，撤权后停止。目录不存在时先核对机器和工作区，不在其他设备创建同名目录。[自动重连](auto-reconnect.md) |

## 更新与重启

先确认要生效的层。仅在本机私下核对原实例、安装来源、运行版本和回退办法，检查未保存输入、在途任务及其他更新。需要重启的操作只在用户授权的目标范围执行。同一实例一次只让一个操作者写入。

| 变化 | 操作与核对 |
| --- | --- |
| 只有控制端前端 | 用目标实例原有安装方式更新。若服务会按需读取静态文件，保存草稿后刷新 A。目标内嵌页更新则重开 B 的标签 |
| 插件宿主、配置、权限处理 | 更新对应实例，按下方原启动方式重启 DSH。重新检查插件加载、实例和授权 |
| 中继协议 | 在隔离环境先测新旧两端混用。只有改动了中继才安排中继更新，重启会影响所有连接 |

**在 A 请求更新 B。** 「工作区 → 按机器 → B 行下载图标」可选择空闲后更新或立即更新并重启。即时操作需要再次确认。B 必须在线、双向配对、支持维护并允许该操作。默认在目标主窗口确认。允许空闲更新不会自动允许立即重启。安装来源由 B 决定，文件或链接安装可能需要在 B 用原来源安装。详细条件见[设备更新](device-settings.md)。

**点了下载图标没反应时怎么查**

| 看到的情况 | 下一步 |
| --- | --- |
| 第一次点击 | 只应打开时机选择框。若没有弹框，检查是否已有对话框、同一实例是否有在途请求，运行 `pnpm smoke restart` 中的按钮与双击去重用例 |
| 显示送达或等待 | 看 B 的主窗口、确认策略和运行任务。不要连点或依赖第二次下发唤醒第一次请求 |
| 提示只能本机安装 | 检查 B 的安装来源。已安装新版但仍跑旧版时，只需确认重启条件。没有新版时，先在 B 用原来源更新 |
| B 已重连 | 从 A 重新读取 `devices` 的目标版本，或查看 B 行更新图标悬停信息。版本没变时再核对实际加载模块 |

**实际重启按部署方式选择。**

- **安装器直接托管的 Web**。在该实例的更新入口操作。仅当前安装器持有实例锁、同一子进程发出重启标记并以 75 退出时才会自动拉起。普通退出或崩溃不具备这一语义。不要手工伪造标记或退出码。
- **桌面应用**。在目标机用应用菜单或托盘「退出」，macOS 可用 ⌘Q。关窗口可能只是隐藏。检查原主进程与专属宿主已结束，再以原用户、原配置启动一次。已自动拉起时不要再开第二份。
- **外部服务或手工启动的 Web**。用原服务管理器重启已核实的单个服务。若由前台终端启动，正常停止后用同一用户、目录、参数和 profile 启动。不要把另一实例的启动命令照搬过来。

只有实际使用 systemd 用户服务时才适用下列示例。将 `UNIT` 设为已核对的服务名，先检查主进程。中间的重启命令会中断任务。

```sh
systemctl --user show "$UNIT" -p MainPID -p ActiveState -p ActiveEnterTimestamp
systemctl --user restart "$UNIT"
systemctl --user show "$UNIT" -p MainPID -p ActiveState -p ActiveEnterTimestamp
```

**没有立即更新入口怎么办。** 公开插件没有通用远程命令或任意强杀接口。需要本机操作时，使用已授权的设备管理渠道，明确目标实例、允许变更的文件和恢复方式。若普通退出失败，只有已获强制中断授权、能核实精确进程和原启动方式时才处理该实例。禁止按进程名批量结束、重启整台系统或修改权限来绕过失败。

**如何确认生效。** 区分通知送达、等待确认、磁盘已安装、等待重启和已运行。`received`、`pending`、`restart-required` 或 `restarting` 都不能单独作为成功依据。

1. 重启后核对原实例已结束，新实例唯一，配置和插件清单未丢。前端热更新允许 PID 不变。
2. 原生模式下从 A 打开 B 的设置查看运行版本，普通模式在 B 本机核对。版本未变时，在开发者工具选择正确的主页面或目标 iframe，核对实际加载的串门模块。若响应合并了多个插件，只对比对应模块，不能把合并响应的摘要当作单个文件的摘要。单看 304 也不能证明已更新。
3. 再跑一次对应方向的功能检查。出现超时先复核当前进程、配对和回执。若新版本加载失败，且确认没有并发写入，按原安装方式恢复已验证的备份并复测。

**只想验证重启代码。** 先跑 `pnpm smoke restart`。若隔离 Linux 环境已有 DSH CLI，且 `dsh` 的真实入口是 JavaScript 文件，可用以下命令演练安装器拉起。若命令实际指向 shell 包装器，应把变量改为真实的 CLI JS 入口绝对路径。

```sh
export DSH_TEST_WEB_BIN="$(readlink -f "$(command -v dsh)")"
node installer/test-local/supervised-web.mjs
```

[演练脚本](../installer/test-local/supervised-web.mjs)创建临时 HOME 和 Web profile，模拟旧运行版本，使用真实 DSH 子进程。通过时包含 `FIXTURE:relaunched` 和退出码序列 `[75, 0]`。这项演练不安装新版，也不重启其他实例。

## 留给下一个模型的验收记录

```text
版本与变更层    提交、插件版本、控制端 / 目标端 / 中继
环境            回环 / 隔离 Web / 浏览器模拟 / 授权真机
逐方向          A → B 和 B → A 各自的步骤、预期、实测、通过或阻塞
生效依据        运行版本、模块比对、必要时记录是否换代
测试统计        通过、失败、跳过、未验证项、重试原因
收尾            是否回滚、临时环境是否清理、脱敏截图链接
```

正式信息只在获准环境中核对。公开材料使用虚构设备名、工作区名和合成会话。图标提示和设备名可能回退显示真实 ID。不要提交地址、机器名、用户名、路径、真实 ID、邀请码、凭据、聊天内容、原始日志或浏览器数据。截图先核对像素与元数据，再按 [AGENTS.md](../AGENTS.md) 记录摘要。自动检查无法代替人工检查。
