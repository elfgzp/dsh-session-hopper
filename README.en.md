# <img src="assets/relay.png" alt="" width="34"> DSH Session Hopper

From your laptop, hop into a conversation on your development machine and pick up where you left off. Keep conversations from different computers side by side in one DeepSeek Harness window. Enable native views on both ends to use the remote computer’s composer, model picker and Web plugins.

[简体中文](README.md) · [Download 0.9.0](https://github.com/elfgzp/dsh-session-hopper/releases/download/v0.9.0/dsh-session-hopper-0.9.0.tgz) · [Relay setup](packages/server/README.md)

![Two native conversations, with a test extension open on the right](docs/assets/workspace-sessions/native-dialog.png)

*Isolated demo with fictional device names and local echo models. Only the computer on the right has the test extension installed.*

## Quick start

**New computer · 0.9.1-setup.4 preview** — [Save DSH-Setup.ps1](https://raw.githubusercontent.com/elfgzp/dsh-session-hopper/feat/workspace-tabs-and-setup/DSH-Setup.ps1). Run `pwsh -NoProfile -File .\DSH-Setup.ps1` on Windows or `sh ./DSH-Setup.ps1` on macOS or Linux. Enter a trusted HTTPS relay URL or press Enter to start locally. The installer includes the plugin. Continue with [pairing](#pair-two-computers).

> For stable 0.9.0, use the full GitHub Release URL below. If you use DSH Relay, [disable it before installing DSH Session Hopper](#migrate-from-dsh-relay).

**Desktop** — Open **Plugins → Add plugin**. Paste the URL below, install and enable the plugin. Save your drafts before restarting DSH. In the market, check for **elfgzp/dsh-session-hopper#plugin**.

```text
https://github.com/elfgzp/dsh-session-hopper/releases/download/v0.9.0/dsh-session-hopper-0.9.0.tgz
```

**Web** — Run this command for the profile you actually use, then restart that instance. Desktop uses a separate profile.

```sh
dsh plugin --profile web add https://github.com/elfgzp/dsh-session-hopper/releases/download/v0.9.0/dsh-session-hopper-0.9.0.tgz
```

**One computer and a phone** — On trusted Wi-Fi, open **Settings → DSH Session Hopper → LAN direct** on the computer. Scan the QR code and reveal the PIN next to that entry. Public access uses a separate PIN. The LAN listener and its PIN are enabled by default. LAN HTTP is unencrypted. Turn the listener off when unused. For access over the internet, use a trusted HTTPS relay.

## Pair two computers

1. Install the plugin on both computers. Request enrollment on the same [self-hosted HTTPS relay](packages/server/README.md). Compare each full request fingerprint before approving in the relay admin console.
2. Open **Workspace → … → Device management** on the first computer. Version 0.9.0 uses the computer icon. Generate a single-use code and enter it on the second computer within five minutes. Web PINs and device codes are separate.
3. Expand a computer to resume a conversation, or click **+** next to its name to start one. In the preview build, **+** opens a new chat directly. Use the workspace menu above the native composer to switch projects. The preview defaults to **By device**. Choose **View options → In one list** beside Search to see recent activity across computers. Use **… → Bulk archive** to select conversations. Hover over a colored icon to see the computer name.

[Preview sidebar and menus](docs/workspace-menu.md) · The screenshots below show the earlier layout.

| Recent conversations | Grouped by computer |
| --- | --- |
| ![Flat view with device tooltip](docs/assets/workspace-sessions/icons-hover.png) | ![Grouped view](docs/assets/workspace-sessions/icons-groups.png) |

<p align="center">
  <img src="docs/assets/workspace-sessions/mobile-group.png" width="32%" alt="Browse conversations by computer on a phone">
  <img src="docs/assets/workspace-sessions/mobile-switch.png" width="32%" alt="Switch conversations using the menu at the top">
</p>

*On a phone, open the sidebar to select a computer. Use the menu at the top to switch conversations. These examples use a phone-sized browser window and demo data.*

**Trust boundary.** By default, every member can view, start, resume and stop other members’ regular workspace conversations. Prompts can invoke tools. In device management, uncheck a member to block its access to this computer, or remove it from the whole group. Only pair trusted computers. The relay can see forwarded content.

### Optional native views

Full native access includes the target computer’s DSH Web settings, models, plugins and file tools. To opt in, merge this entry into the active profile’s `~/.dsh/profiles/<profile>/cordis.patch.yml` on both computers. Adapt the base directory if you set `DSH_HOME`. Replace an empty `[]` or merge into an existing entry, preserving your other settings. Restart both instances.

```yaml
- id: dsh-session-hopper
  config:
    nativeViews: true
```

The relay and both DSH hosts must support native views. After enabling a new Web extension on the target, follow its restart instructions and reopen the conversation. Desktop-only features and separate service logins depend on the target environment. Save unsent drafts before refreshing.

## Conversation tabs in the preview build

In the workspace sidebar, group conversations by computer and click the gear next to a name. [DSH settings](docs/device-settings.md) opens on **Models** for that computer without starting a chat. A remote computer must be online and paired, with native views enabled on both ends.

Reopen the same DSH address in the same browser to [restore the open tabs](docs/browser-tabs.md), their order, the pinned tabs, and the active conversation. Tab history stays in that browser. Save important drafts before reloading.

Going offline preserves pinned tabs and the last open conversations. Removing a computer from the pairing group ends mutual access. To remove it from the device list, delete the client in the relay admin console. Other computers clear its tabs and bookmarks when they receive the complete device list.

Local and remote chats share a [tab strip](docs/session-list.md). Click a chat to open it or return to its existing tab. Use **Split Right** to put two chats side by side. Right-click a tab and choose **Pin Tab** to keep it on the left. Bulk close actions keep pinned tabs open. Choose **Unpin Tab** to return a tab to its original position. Closing the last tab leaves an empty workspace.

## Development and testing

After `pnpm install --frozen-lockfile`, run `pnpm smoke` to test six directions between three synthetic devices on loopback. See the [development and restart guide](docs/development.md) and [repository skill](.agents/skills/dsh-hopper-dev/SKILL.md) for debugging steps.

## Migrate from DSH Relay

1. Save drafts and back up the active profile and `$DSH_HOME/dsh-relay`. Keep the data directory in place under its original name. The default home directory for DSH is `~/.dsh`.
2. Disable DSH Relay before installing DSH Session Hopper. Never run both plugins together. In your profile’s `cordis.patch.yml`, merge the old `config` from `id: dsh-relay` into `id: dsh-session-hopper`. Review native view permissions.
3. Use the full package URL from the appropriate [DSH Session Hopper release](https://github.com/elfgzp/dsh-session-hopper/releases) as your new update source. Restart the instance and check the connection and device list.
4. The server is now called `dsh-session-hopper-server`. It keeps the existing protocol, configuration and data paths. Back up the server’s registry before [upgrading](docs/deploy-nas.md#3-从旧版升级). If you used an external tunnel, connect to a self-hosted HTTPS relay manually.

[Release checks](docs/release-0.9.0.md) · [Mobile screenshots](docs/mobile-sessions.md) · [Security](SECURITY.md)

DSH Session Hopper is independently maintained under the [MIT license](LICENSE). It builds on [elfgzp/dsh-relay](https://github.com/elfgzp/dsh-relay), which originated from [xiaohanqing/dsh-relay](https://github.com/xiaohanqing/dsh-relay).
