# 共享模型实现验收

验证环境为 macOS arm64、Node.js 26.14.0、pnpm 11.25.0。测试使用独立中继、合成的设备和模型响应，不使用真实账号或模型额度。

使用 `pnpm check`、`pnpm build`、`pnpm test` 和 `pnpm test:worst`。按组件检查时运行 `pnpm --filter dsh-session-hopper-provider test` 及 `node --test --test-timeout=18000 --test-force-exit packages/plugin/test/shared-model.test.mjs`。

| 验证 | 预期和实测 |
| --- | --- |
| 模型目录 | 同源、同模型、同账号合并并保留两个设备候选。一台断线后 ID 保持稳定。不同账号和未知账号不合并。 |
| 串门流式通道 | 独立中继连接五个测试设备。请求经中继到选中的机器。池外设备没有模型目录且请求返回 403。客户端取消能停止目标流。 |
| 推理结果 | 确认流式块、用量和结束事件回到发起者。会话 ID、额外登录字段和适配器回放元数据没有跨机传输。 |
| 旧功能 | 构建产物与源码一致。原有会话和中继测试仍能通过。 |

真实集群的更新与测试单独保留运维记录。上游账号识别需要适配器明确提供账号身份，不能从通用 Provider 目录推断。
