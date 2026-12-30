# DSH 串门 · 部署验收清单

按[快速开始](../README.md#快速开始)安装插件。如需多端会话，请先[部署 HTTPS 中继](deploy-nas.md)。根据实际使用的接入方式逐项检查。

## A. 服务端

- [ ] `curl https://relay.example.com:8443/__relay/status` → `{"ok":true,...}`（替换成你的域名）
- [ ] `docker compose logs relay` 出现 `listening on ...`，无报错循环
- [ ] 管理台 `https://<服务端>:8443/__relay/admin` 可登录（密码由管理员保存在 `data/admin-password`）
- [ ] 已在管理台修改默认管理密码
- [ ] `RELAY_TLS_CERT/RELAY_TLS_KEY` 已配置，多端会话需中继自身处理 TLS

## B. 插件（电脑侧）

- [ ] 从 DSH Relay 迁移时已备份配置并停用旧插件，保留原 `$DSH_HOME/dsh-relay` 数据目录，旧条目的 `config` 已迁移到 `id: dsh-session-hopper`
- [ ] 安装和更新来自 [DSH 串门的 GitHub 发行包](https://github.com/elfgzp/dsh-session-hopper/releases)
- [ ] 设置页出现「DSH 串门」，启用局域网后能看到局域网二维码
- [ ] 新机器一键接入提交申请后，管理台「待审批」出现该机器，核对完整申请指纹
- [ ] 批准后插件状态自动变「已连接服务端」，无需手动填密钥串
- [ ] 服务端 `docker compose logs relay` 出现 `plugin control connected (client=...)`
- [ ] 重启 DSH Web 后中继自动恢复

## C. 手机访问

- [ ] 手机与电脑连接同一 Wi-Fi，扫描局域网码，在登录页输入访问密码后进入 DSH
- [ ] 手机关闭 Wi-Fi 走蜂窝网络 → 打开公网地址 → 同样可用
- [ ] DSH 界面内 WebSocket 实时功能正常（会话流式输出实时滚动）
- [ ] 手机锁屏 10 分钟后重开页面仍可用（长连接保活生效）
- [ ] 未登录状态下直接访问 DSH 接口返回 401（PIN 防线生效）

## D. 工作区多端会话

- [ ] 两端使用同一 HTTPS 中继，用一次性设备码配对成功，平铺和按机器分组均可用
- [ ] 分别在两端向对方发起会话，确认回复属于目标机，并能切换目标机继续聊天
- [ ] 若双方已同意启用原生视图，检查目标机的输入框、模型和 Web 插件
- [ ] 在测试组中取消一台机器对本机的控制权限，确认它无法再打开本机会话

## E. 稳定性

- [ ] 服务端 `docker compose restart relay` → 插件 60 秒内自动重连，状态回「已连接」
- [ ] 电脑重启 → dsh web 启动后中继自动恢复
- [ ] 服务端长时间不可达时，插件重连有明显退避（日志无高频风暴）

## F. 安全

- [ ] 服务端密钥串未出现在任何聊天记录/截屏/代码仓库里
- [ ] 访问密码未分享给不需要的人，设备码仅用于可信设备
- [ ] 管理台已限制内网访问（反代 deny 规则或防火墙）
- [ ] 路由器只转发了必要端口（443 或反代端口），NAS 管理界面未暴露公网
