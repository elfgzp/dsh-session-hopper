window.__ModuleLoader__.load({
  id: "dsh-session-hopper",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require("react");
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// client/settings.jsx
var settings_exports = {};
__export(settings_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(settings_exports);
var import_react = require("react");

// client/api.js
var RELAY_RPC_CHANNEL = "/dsh-relay";
var RELAY_ENDPOINTS = Object.freeze({
  status: "relay.status",
  peers: "relay.peers",
  session: "relay.session",
  relayStart: "relay.start",
  relayStop: "relay.stop",
  relaySetConfig: "relay.setConfig",
  lanSetEnabled: "lan.setEnabled",
  lanAuthSetEnabled: "lanAuth.setEnabled",
  lanSetOverride: "lan.setOverride",
  pinSetCustom: "pin.setCustom",
  relayReset: "relay.reset",
  relayEnroll: "relay.enroll",
  relayEnrollState: "relay.enrollState",
  relayEnrollCancel: "relay.enroll.cancel"
});
var MODES = ["relay", "lan"];
function registeredIds(snapshot) {
  if (!snapshot?.self || snapshot.registryComplete === false || !Array.isArray(snapshot.peers)) return null;
  if (!snapshot.peers.every((p) => typeof p?.id === "string" && p.id)) return null;
  const ids = new Set(snapshot.peers.map((p) => p.id));
  return ids.has(snapshot.self) ? ids : null;
}
function createRegistryFilter() {
  let latest2;
  return {
    observe(snapshot) {
      const ids = registeredIds(snapshot);
      if (ids) latest2 = { self: snapshot.self, ids };
      return ids;
    },
    begin() {
      const before = latest2;
      return (devices) => {
        if (before === latest2 || latest2.self !== devices.self) return devices;
        return { ...devices, peers: devices.peers.filter((p) => latest2.ids.has(p.id)) };
      };
    }
  };
}
function redactStatus(s) {
  const rawPeers = Array.isArray(s?.peers) ? s.peers : [];
  return {
    proxyRunning: s?.proxyRunning === true,
    proxyPort: s?.proxyPort ?? null,
    dshPort: s?.dshPort ?? null,
    // 接入方式；老 host 无 mode 字段时按运行中的通道推断
    mode: MODES.includes(s?.mode) ? s.mode : s?.relayRunning === true ? "relay" : "lan",
    lanUrl: s?.lanUrl ?? null,
    lanQr: s?.lanQr ?? null,
    lanCandidates: Array.isArray(s?.lanCandidates) ? s.lanCandidates : [],
    lanIpOverride: s?.lanIpOverride ?? "",
    lanEnabled: s?.lanEnabled !== false,
    lanAuthEnabled: s?.lanAuthEnabled !== false,
    relayRunning: s?.relayRunning === true,
    relayUrl: s?.relayUrl ?? null,
    relayQr: s?.relayQr ?? null,
    relayState: s?.relayState ?? { phase: "idle" },
    relayConfig: {
      url: typeof s?.relayConfig?.url === "string" ? s.relayConfig.url : "",
      tokenSet: s?.relayConfig?.tokenSet === true,
      customCa: s?.relayConfig?.customCa === true
    },
    accessToken: s?.accessToken ?? null,
    lanToken: s?.lanToken ?? null,
    publicPinCustom: s?.publicPinCustom === true,
    lanPinCustom: s?.lanPinCustom === true,
    enroll: s?.enroll ?? { phase: "idle", detail: "" },
    sessionDevices: Array.isArray(s?.sessionDevices) ? s.sessionDevices.filter((id) => typeof id === "string") : null,
    peers: rawPeers.map((p) => ({
      id: typeof p?.id === "string" ? p.id : "",
      name: typeof p?.name === "string" ? p.name : "",
      hostname: typeof p?.hostname === "string" ? p.hostname : "",
      os: typeof p?.os === "string" ? p.os : "",
      online: p?.online === true
    })),
    self: typeof s?.self === "string" ? s.self : null
  };
}
function relayPeerDisplayName(peer) {
  if (!peer || typeof peer !== "object") return "";
  const name2 = typeof peer.name === "string" ? peer.name.trim() : "";
  if (name2) return name2;
  const hostname = typeof peer.hostname === "string" ? peer.hostname.trim() : "";
  if (hostname) return hostname;
  const id = typeof peer.id === "string" ? peer.id.trim() : "";
  return id;
}
function relayLocationEntries(status) {
  const self = typeof status?.self === "string" && status.self ? status.self : null;
  const peers = Array.isArray(status?.peers) ? status.peers : [];
  const currentPeer = self ? peers.find((p) => p?.id === self) ?? null : null;
  const current = {
    id: self,
    name: relayPeerDisplayName(currentPeer) || (self ?? ""),
    known: currentPeer !== null
  };
  const remotes = peers.filter((p) => p && p.id !== self).map((p) => {
    const online = p.online === true;
    return {
      id: typeof p.id === "string" ? p.id : "",
      name: relayPeerDisplayName(p),
      os: typeof p.os === "string" ? p.os : "",
      online,
      // 离线机器置灰不可选（离线时改道过去只会拿到一个连不上的页面）
      selectable: online
    };
  });
  return { self, current, remotes, hasRelay: self !== null };
}

// client/idle-settings.jsx
var React = __toESM(require("react"), 1);

// src/idle-archive.mjs
var ZONE = 8 * 36e5;
var intervals = [1, 2, 3, 6, 12];
function idleCutoff(now, months) {
  if (!intervals.includes(months)) throw new RangeError("Invalid inactivity period");
  const d = new Date(now + ZONE), day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() - months, 1);
  const end = new Date(d);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  d.setUTCDate(Math.min(day, end.getUTCDate()));
  return d.getTime() - ZONE;
}
var archiveBatchSize = 100;
function reviewPeriod(snap) {
  const pulse = [snap.devices?.idlePulse, ...snap.groups.map((g) => !g.error && g.idlePulse)].filter((p) => Number.isSafeInteger(p?.at) && p.at >= 0 && intervals.includes(p.months)).sort((a, b) => b.at - a.at)[0];
  return { months: pulse?.months || 1, stamp: pulse?.at ? String(pulse.at) : null };
}
var ready = (d, p) => p.online && p.capable && p.instance && (p.id === d.self ? p.local : !p.local && p.mutual === true && p.native === true);
var eligible = (row, cutoff) => row.manageable === true && row.idleArchive === true && !row.pinned && !row.archived && Number.isSafeInteger(row.updatedAt) && row.updatedAt > 0 && row.updatedAt < cutoff;
var same = (devices, p) => devices?.peers?.some((d) => d.id === p.id && d.instance === p.instance && d.resumeId === p.resumeId && ready(devices, d));
var currentSource = (report, d) => report.self === d?.self && report.instance === d?.instance;
async function scanIdle(call, { months, now = Date.now(), active = () => true }) {
  const cutoff = idleCutoff(now, months);
  const d = await call({ op: "devices" });
  if (!d?.self || !d.instance || !Array.isArray(d.peers)) throw Error("OFFLINE");
  const result = { self: d.self, instance: d.instance, months, cutoff, rows: [], skipped: [], checked: 0 };
  const pending = d.peers.slice();
  async function visit(peer) {
    if (!ready(d, peer)) return { peer, reason: peer.online ? "access" : "offline" };
    const route2 = { target: peer.id, instance: peer.instance };
    const catalog = peer.local ? d : await call({ op: "catalog", ...route2 });
    const spaces = new Map(catalog.workspaces.filter((w) => w.id).map((w) => [w.id, w.name || w.id]));
    const all = peer.local || catalog.all === true;
    if (!all && spaces.size !== 1) return { peer, reason: "access" };
    const cmd = peer.local ? { op: "localList" } : { op: "list", ...all ? { all: true } : { workspaceId: spaces.keys().next().value } };
    const cursors = /* @__PURE__ */ new Set(), rows = /* @__PURE__ */ new Map();
    let after;
    if (spaces.size) do {
      if (!active()) throw Error("CANCELED");
      const page = await call({ ...route2, ...cmd, page: true, ...after ? { after } : {} });
      if (!Array.isArray(page?.items)) return { peer, reason: "upgrade" };
      for (const item of page.items) {
        const { workspaceId, id, title, updatedAt } = item;
        if (!id || !spaces.has(workspaceId)) continue;
        if (typeof item.idleArchive !== "boolean") return { peer, reason: "upgrade" };
        if (eligible(item, cutoff)) rows.set(id, { peer, workspaceId, workspaceName: spaces.get(workspaceId), id, title, updatedAt });
      }
      after = page.next;
      if (after && (typeof after !== "string" || cursors.has(after) || cursors.size >= 99)) return { peer, reason: "limit" };
      cursors.add(after);
    } while (after);
    return { peer, rows: [...rows.values()].sort((a, b) => a.updatedAt - b.updatedAt) };
  }
  const scanned = /* @__PURE__ */ new Map();
  async function worker() {
    while (pending.length && active()) {
      const peer = pending.shift();
      try {
        scanned.set(peer.id, await visit(peer));
      } catch {
        scanned.set(peer.id, { peer, reason: "failed" });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, pending.length) }, worker));
  if (!active()) throw Error("CANCELED");
  const fresh = await call({ op: "devices" });
  if (!currentSource(result, fresh)) throw Error("OFFLINE");
  for (const peer of fresh.peers) {
    const group2 = scanned.get(peer.id);
    if (!group2 || group2.reason || !same(fresh, group2.peer)) {
      result.skipped.push({ peer, reason: group2?.reason || "changed" });
    } else {
      result.checked++;
      result.rows.push(...group2.rows);
    }
  }
  return result;
}
function stillAvailable(report, devices) {
  return currentSource(report, devices) && report.rows.every((row) => same(devices, row.peer));
}
async function archiveSelection(call, report, selection, active, onProgress) {
  const allowed2 = new Set(report.rows);
  const selected = [...new Set(selection)].filter((row) => allowed2.has(row));
  const result = { done: 0, failed: [] };
  if (!selected.length) return result;
  let devices;
  for (const [i, row] of selected.entries()) {
    if (i % archiveBatchSize === 0 && active()) {
      try {
        devices = await call({ op: "devices" });
      } catch {
        devices = null;
      }
    }
    if (!active() || !currentSource(report, devices)) {
      result.failed = result.failed.concat(selected.slice(i));
      onProgress?.(selected.length);
      break;
    }
    try {
      if (!same(devices, row.peer)) throw Error("OFFLINE");
      const requestId2 = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
      const reply = await call({
        op: "organize",
        action: "archiveIfIdle",
        requestId: requestId2,
        target: row.peer.id,
        instance: row.peer.instance,
        workspaceId: row.workspaceId,
        sessionId: row.id,
        expectedUpdatedAt: row.updatedAt
      });
      if (reply?.ok !== true) throw Error("FAILED");
      result.done++;
    } catch {
      result.failed.push(row);
    }
    onProgress?.(result.done + result.failed.length);
  }
  return result;
}

// client/idle-settings.jsx
function IdleSettings({ call, text }) {
  const [job, setJob] = React.useState(null);
  const [draft, setDraft] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  const current = React.useRef(0);
  const request = async (payload) => {
    const seq = ++current.current;
    setBusy(true);
    setError(false);
    try {
      const next = await call(payload);
      if (typeof next?.enabled !== "boolean") throw Error();
      if (seq !== current.current) return;
      setJob(next);
      setDraft({ months: next.months, time: next.time });
    } catch {
      if (seq === current.current) setError(true);
    } finally {
      if (seq === current.current) setBusy(false);
    }
  };
  React.useEffect(() => {
    void request({ op: "idleSchedule" });
    return () => {
      current.current++;
    };
  }, []);
  const fmt = (ms) => new Date(ms).toLocaleString(text("zh-CN", "en-US"), {
    timeZone: "Asia/Shanghai",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const changed = job && (draft.months !== job.months || draft.time !== job.time);
  const save = (enabled) => request({ op: "idleScheduleSet", enabled, ...enabled ? draft : { time: job.time, months: job.months } });
  return /* @__PURE__ */ React.createElement("section", { "data-idle-settings": "", "aria-busy": busy }, /* @__PURE__ */ React.createElement("style", null, css), /* @__PURE__ */ React.createElement("div", { className: "riLine" }, /* @__PURE__ */ React.createElement("strong", null, text("\u4F1A\u8BDD\u5F52\u6863\u63D0\u9192", "Archive reminders")), job && /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      role: "switch",
      "aria-label": text("\u5728\u672C\u673A\u5B9A\u65F6\u68C0\u67E5", "Schedule checks here"),
      "aria-checked": job.enabled,
      disabled: busy || !job.enabled && (!job.available || !draft.time),
      onClick: () => save(!job.enabled)
    },
    /* @__PURE__ */ React.createElement("span", null)
  )), /* @__PURE__ */ React.createElement("p", null, text(
    "\u5728\u672C\u673A\u5B9A\u65F6\u68C0\u67E5\u6240\u6709\u5DF2\u8FDE\u63A5\u8BBE\u5907\uFF0C\u53EA\u63D0\u9192\uFF0C\u52FE\u9009\u5E76\u786E\u8BA4\u540E\u624D\u4F1A\u5F52\u6863\u3002\u5EFA\u8BAE\u53EA\u5728\u4E00\u53F0\u5E38\u5728\u7EBF\u7684\u8BBE\u5907\u5F00\u542F\u3002",
    "Check all connected devices from this host. Only your confirmed selection is archived. Enable on one always-on device."
  )), job && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "riLine" }, /* @__PURE__ */ React.createElement("label", null, text("\u672A\u66F4\u65B0\u8D85\u8FC7", "Inactive for over"), /* @__PURE__ */ React.createElement("select", { value: draft.months, disabled: busy, onChange: (e) => setDraft({ ...draft, months: Number(e.target.value) }) }, intervals.map((m) => /* @__PURE__ */ React.createElement("option", { key: m, value: m }, m + text(" \u4E2A\u6708", m === 1 ? " month" : " months"))))), /* @__PURE__ */ React.createElement("label", null, text("\u6BCF\u5929\uFF08\u5317\u4EAC\u65F6\u95F4\uFF09", "Daily (UTC+8)"), /* @__PURE__ */ React.createElement("input", { type: "time", value: draft.time, disabled: busy, required: true, onChange: (e) => setDraft({ ...draft, time: e.target.value }) })), job.enabled && (changed ? /* @__PURE__ */ React.createElement("button", { type: "button", disabled: busy || !draft.time, onClick: () => save(true) }, text("\u4FDD\u5B58\u8BA1\u5212", "Save")) : /* @__PURE__ */ React.createElement("button", { type: "button", "data-idle-run": "", disabled: busy || !job.available, onClick: () => request({ op: "idleCheck" }) }, busy ? text("\u68C0\u67E5\u4E2D\u2026", "Checking\u2026") : text("\u7ACB\u5373\u68C0\u67E5", "Check now")))), /* @__PURE__ */ React.createElement("p", { role: "status" }, !job.available ? text("\u672C\u673A\u5B9A\u65F6\u5668\u4E0D\u53EF\u7528", "Host timer unavailable") : !job.enabled ? text("\u672C\u673A\u672A\u5F00\u542F\uFF0C\u4ECD\u53EF\u5728\u5DE5\u4F5C\u533A\u67E5\u770B\u5176\u4ED6\u8BBE\u5907\u7684\u63D0\u9192\u3002", "Off here. Reminders from other devices remain visible.") : (job.retry ? text("\u4E0B\u6B21\u91CD\u8BD5 ", "Retry ") : text("\u4E0B\u6B21\u68C0\u67E5 ", "Next check ")) + fmt(job.nextAt)), job.enabled && job.last && /* @__PURE__ */ React.createElement("p", null, text("\u4E0A\u6B21\u68C0\u67E5 ", "Last check ") + fmt(job.last.at) + " \xB7 " + text(job.last.count + " \u4E2A\u5F85\u786E\u8BA4\uFF0C" + job.last.skipped + " \u53F0\u672A\u68C0\u67E5", job.last.count + " to review, " + job.last.skipped + " devices skipped"))), error && /* @__PURE__ */ React.createElement("p", { role: "alert" }, text("\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8BF7\u91CD\u65B0\u68C0\u67E5\u3002", "Action incomplete. Check again."), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => request({ op: "idleSchedule" }) }, text("\u5237\u65B0", "Refresh"))));
}
var css = `
[data-idle-settings]{font:inherit;margin:8px 0 16px;padding:14px 0;border-block:1px solid var(--dsw-alias-border-primary,#8883)}
[data-idle-settings] .riLine,[data-idle-settings] label{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
[data-idle-settings] .riLine{justify-content:space-between}
[data-idle-settings] p{font-size:13px;color:var(--dsw-alias-label-secondary,inherit);line-height:1.6;margin:6px 0 10px}
[data-idle-settings] p:last-child{margin-bottom:0}
[data-idle-settings] :is(input,select,button){color:inherit;font:inherit;border:1px solid #8885;background:transparent;padding:5px 8px;min-height:32px;border-radius:7px;cursor:pointer}
[data-idle-settings] button[role=switch]{border:none;display:flex;align-items:center;width:38px;min-height:22px;height:22px;border-radius:18px;padding:3px;background:#8886}
[data-idle-settings] button[role=switch] span{width:16px;height:16px;background:white;border-radius:100%}
[data-idle-settings] button[aria-checked=true]{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary,CanvasText));justify-content:flex-end}
[data-idle-settings] button[aria-checked=true] span{background:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-layer-1,Canvas))}
[data-idle-settings] button:disabled{opacity:.6}
`;

// client/device-settings.jsx
var React4 = __toESM(require("react"), 1);

// client/notices.jsx
var React3 = __toESM(require("react"), 1);
var import_react_dom = require("react-dom");

// client/plugin-update.jsx
var React2 = __toESM(require("react"), 1);
function statusText(info, text) {
  if (info.state === "restart-required") return text("\u5DF2\u5B89\u88C5\uFF0C\u8BF7\u5728\u672C\u673A\u91CD\u542F DSH\u3002", "Installed. Restart DSH locally.");
  if (info.state === "failed") return text("\u65E0\u6CD5\u786E\u8BA4\u66F4\u65B0\u7ED3\u679C\uFF0C\u8BF7\u91CD\u65B0\u68C0\u67E5\u3002", "Could not verify the update. Check again.");
  if (info.source === "file" || info.state === "manual") {
    return text("\u4F7F\u7528\u672C\u5730\u5B89\u88C5\u5305\u3002\u8BF7\u7528\u539F\u5B89\u88C5\u6765\u6E90\u5347\u7EA7\u540C\u540D\u63D2\u4EF6\uFF0C\u7136\u540E\u91CD\u542F DSH\u3002\u5176\u4ED6\u673A\u5668\u7684\u7248\u672C\u4E0D\u80FD\u76F4\u63A5\u5B89\u88C5\u3002", "Local package. Upgrade the same plugin from its original source, then restart DSH. Peer versions cannot be installed directly.");
  }
  if (info.latestFrom === "peer") return text(
    "\u5176\u4ED6\u8BBE\u5907\u7684\u7248\u672C\u4EC5\u4F9B\u53C2\u8003\uFF0C\u65E0\u6CD5\u4ECE\u5BF9\u7AEF\u81EA\u52A8\u5B89\u88C5\u3002\u8BF7\u5728\u672C\u673A\u68C0\u67E5\u63D2\u4EF6\u6765\u6E90\u3002",
    "The peer version is for reference only. Check the local plugin source to update."
  );
  if (info.state === "current" && info.latestFrom === "configured")
    return text("\u672C\u673A\u6307\u5B9A\u7684\u7248\u672C\u65E0\u9700\u66F4\u65B0\u3002", "No update needed for the configured release.");
  if (info.state === "current" && (info.latestFrom === "registry" || info.source === "registry"))
    return text("\u63D2\u4EF6\u6E90\u6682\u65E0\u53EF\u7528\u7684\u517C\u5BB9\u66F4\u65B0\u3002", "No compatible update available from the registry.");
  return {
    available: text("\u6709\u53EF\u7528\u66F4\u65B0\uFF0C\u5B89\u88C5\u540E\u53EF\u80FD\u91CD\u542F DSH\u3002", "An update is available. Installation may restart DSH."),
    unconfigured: text("\u672C\u673A\u5C1A\u672A\u6307\u5B9A\u5347\u7EA7\u7248\u672C\uFF0C\u8BF7\u5728\u63D2\u4EF6\u7BA1\u7406\u4E2D\u68C0\u67E5\u66F4\u65B0\u3002", "No release configured. Check the local plugin manager."),
    unsupported: text("\u6B64\u5B89\u88C5\u65B9\u5F0F\u4E0D\u652F\u6301\u81EA\u52A8\u66F4\u65B0\uFF0C\u8BF7\u5728\u672C\u673A\u624B\u52A8\u66F4\u65B0\u3002", "Update this installation manually on this device."),
    busy: text("\u672C\u673A\u6B63\u5728\u6267\u884C\u4EFB\u52A1\uFF0C\u8BF7\u7A7A\u95F2\u540E\u518D\u68C0\u67E5\u3002", "Check again when this device is idle."),
    applied: text("\u5DF2\u66F4\u65B0\u5E76\u751F\u6548\u3002", "Update applied."),
    restarting: text("\u5DF2\u5B89\u88C5\uFF0CDSH \u6B63\u5728\u91CD\u542F\u3002", "Installed. DSH is restarting.")
  }[info.state] || text("\u6682\u65F6\u65E0\u6CD5\u786E\u8BA4\u6700\u65B0\u7248\u672C\u3002", "The latest version could not be determined.");
}
function RemoteVersion({ call, text }) {
  const [version, setVersion] = React2.useState(null);
  React2.useEffect(() => {
    let live = true;
    void call({ op: "devices" }).then((r) => {
      if (live) setVersion(typeof r?.pluginVersion === "string" ? r.pluginVersion : "");
    }, () => {
      if (live) setVersion("");
    });
    return () => {
      live = false;
    };
  }, [call]);
  return /* @__PURE__ */ React2.createElement("div", { "data-relay-version": "" }, /* @__PURE__ */ React2.createElement("strong", null, text("\u8FD0\u884C\u7248\u672C", "Running version"), " \xB7 ", version === null ? "\u2026" : version || text("\u672A\u77E5", "Unknown")), /* @__PURE__ */ React2.createElement("p", null, text("\u5728\u300C\u6309\u673A\u5668\u300D\u4E2D\u70B9\u8BE5\u8BBE\u5907\u7684\u4E0B\u8F7D\u56FE\u6807\u68C0\u67E5\u66F4\u65B0\u3002\u9700\u8981\u786E\u8BA4\u65F6\uFF0C\u8BF7\u5728\u76EE\u6807\u8BBE\u5907\u7684 DSH \u4E3B\u7A97\u53E3\u5904\u7406\u3002", "Check for updates from the device row. When prompted, confirm in the target\u2019s main DSH window.")));
}
function PluginUpdate({ call, text }) {
  const [info, setInfo] = React2.useState({});
  const [pending, setPending] = React2.useState("check");
  const [confirming, setConfirming] = React2.useState(false);
  const [checked, setChecked] = React2.useState("");
  const running = React2.useRef(false);
  const mounted = React2.useRef(false);
  const canInstall = info.state === "available" && info.source !== "file" && info.latestFrom !== "peer" && !!info.latestVersion;
  const run = async (install) => {
    if (running.current) return;
    if (install && (!canInstall || !confirming)) return;
    running.current = true;
    setConfirming(false);
    setPending(install ? "install" : "check");
    try {
      const result = await call(install ? { op: "installUpdate", confirm: true, expectedVersion: info.latestVersion } : { op: "checkUpdate" });
      if (mounted.current) {
        setInfo(result || { state: "failed" });
        setChecked(!install && result && result.state !== "failed" ? (/* @__PURE__ */ new Date()).toLocaleTimeString() : "");
      }
    } catch {
      if (mounted.current) setChecked("");
      if (mounted.current) setInfo({ currentVersion: info.currentVersion, source: info.source, state: "failed" });
    } finally {
      running.current = false;
      if (mounted.current) setPending("");
    }
  };
  React2.useEffect(() => {
    mounted.current = true;
    void run(false);
    return () => {
      mounted.current = false;
    };
  }, []);
  const label = info.latestFrom === "peer" ? text("\u5BF9\u7AEF\u7248\u672C\uFF08\u4EC5\u4F9B\u53C2\u8003\uFF09", "Peer version (reference only)") : info.latestFrom === "configured" ? text("\u6307\u5B9A\u7248\u672C", "Configured release") : text("\u6765\u6E90\u7248\u672C", "Source version");
  return /* @__PURE__ */ React2.createElement("div", { "data-relay-version": "", "aria-busy": !!pending }, /* @__PURE__ */ React2.createElement("style", null, css2), /* @__PURE__ */ React2.createElement("div", { style: { flex: "1 1 220px", minWidth: 0 } }, /* @__PURE__ */ React2.createElement("strong", null, text("\u63D2\u4EF6\u7248\u672C", "Plugin version"), info.currentVersion && " \xB7 " + info.currentVersion), info.latestVersion && (info.source !== "file" || info.latestFrom !== "peer") && /* @__PURE__ */ React2.createElement("div", null, label, " \xB7 ", info.latestVersion), /* @__PURE__ */ React2.createElement("div", { role: "status" }, pending === "install" ? text("\u6B63\u5728\u5B89\u88C5\u66F4\u65B0\u2026", "Installing update\u2026") : pending ? text("\u6B63\u5728\u68C0\u67E5\u66F4\u65B0\u2026", "Checking for updates\u2026") : statusText(info, text)), !pending && checked && /* @__PURE__ */ React2.createElement("div", null, text("\u4E0A\u6B21\u68C0\u67E5", "Last checked"), " \xB7 ", checked)), confirming && canInstall ? /* @__PURE__ */ React2.createElement(React2.Fragment, null, /* @__PURE__ */ React2.createElement("div", { role: "alert", style: { flexBasis: "100%" } }, text(
    "\u786E\u8BA4\u5728\u672C\u673A\u5B89\u88C5 " + info.latestVersion + "\uFF1FDSH \u53EF\u80FD\u91CD\u542F\uFF0C\u8FDE\u63A5\u5C06\u77ED\u6682\u4E2D\u65AD\u3002",
    "Install " + info.latestVersion + " on this device? DSH may restart and briefly disconnect."
  )), /* @__PURE__ */ React2.createElement("button", { type: "button", "data-relay-cancel": "", onClick: () => setConfirming(false) }, text("\u53D6\u6D88", "Cancel")), /* @__PURE__ */ React2.createElement("button", { type: "button", "data-relay-confirm": "", onClick: () => run(true) }, text("\u786E\u8BA4\u5B89\u88C5", "Confirm installation"))) : /* @__PURE__ */ React2.createElement(React2.Fragment, null, /* @__PURE__ */ React2.createElement(
    "button",
    {
      type: "button",
      "data-relay-check": "",
      disabled: !!pending,
      onClick: () => run(false)
    },
    text("\u68C0\u67E5\u66F4\u65B0", "Check for updates")
  ), canInstall && /* @__PURE__ */ React2.createElement(
    "button",
    {
      type: "button",
      "data-relay-install": "",
      disabled: !!pending,
      onClick: () => setConfirming(true)
    },
    text("\u5B89\u88C5\u66F4\u65B0", "Install update")
  )));
}
var css2 = `
[data-relay-version]{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin:16px 0;line-height:1.55;overflow-wrap:anywhere}
[data-relay-version]>div>div{font-size:13px;color:var(--dsw-alias-label-secondary,inherit)}
[data-relay-version] button[type=button]{cursor:pointer;font:inherit;color:inherit;white-space:normal;max-width:100%;background:transparent;border:1px solid var(--dsw-alias-border-l2,#8886);padding:6px 12px;border-radius:8px}
[data-relay-version] button:is([data-relay-install],[data-relay-confirm]){background:#2460bc;color:white;border-color:transparent}
[data-relay-version] button:enabled:hover{background:var(--dsw-alias-interactive-bg-hover,#8882)}
[data-relay-version] button:is([data-relay-install],[data-relay-confirm]):enabled:hover{background:#1c519f}
[data-relay-version] button:disabled{cursor:default;opacity:.55}
@media(pointer:coarse){[data-relay-version] button{min-height:44px;touch-action:manipulation}}
`;

// client/notices.jsx
var lang = (t) => t("localeTag") === "en" ? (_, en2) => en2 : (zh2) => zh2;
function createNotices(call, t) {
  const listeners = /* @__PURE__ */ new Set();
  const pending = /* @__PURE__ */ new Set();
  const waiting = /* @__PURE__ */ new Map();
  function observe(devices) {
    if (!waiting.size || !devices?.peers) return;
    for (const [id, prior] of waiting) {
      const peer = devices.peers.find((p) => p.id === id);
      if (Date.now() >= prior.until || !peer && devices.registryComplete || peer?.instance && !peer.mutual) {
        waiting.delete(id);
        continue;
      }
      if (!peer?.online || !peer.maintenance || !peer.version || !peer.instance || peer.instance === prior.instance) continue;
      waiting.delete(id);
      const version = peer.version;
      const same2 = version === prior.version;
      show((peer.name || id) + " \xB7 " + text(
        "\u5DF2\u91CD\u65B0\u8FDE\u63A5 \xB7 " + version + (same2 ? "\uFF08\u7248\u672C\u672A\u53D8\u5316\uFF09" : ""),
        "Reconnected \xB7 " + version + (same2 ? " (version unchanged)" : "")
      ));
    }
  }
  const text = lang(t);
  let toast = "", timer, choice = null;
  function select(next) {
    choice = next;
    listeners.forEach((f) => f());
  }
  const keyOf = (peer) => JSON.stringify([peer.id, peer.instance]);
  function open(peer) {
    if (!peer.maintenance) {
      show((peer.name || peer.id) + " \xB7 " + text("\u65E7\u7248\u65E0\u6CD5\u63A5\u6536\u5347\u7EA7\u901A\u77E5\u3002\u8BF7\u5728\u76EE\u6807\u8BBE\u5907\u66F4\u65B0\u4E32\u95E8\u5E76\u91CD\u542F DSH\u3002", "This version cannot receive notices. Update Session Hopper and restart DSH on that device."));
      return;
    }
    if (!peer.mutual || pending.has(keyOf(peer)) || choice) return;
    const { id, instance, name: name2, version } = peer;
    select({ id, instance, name: name2, version, confirming: false });
  }
  function choose(request, action) {
    if (!request || request !== choice) return;
    if (action === "cancel") return select(null);
    if (!request.confirming && action === "now") return select({ ...request, confirming: true });
    if (action !== (request.confirming ? "confirm" : "idle")) return;
    select(null);
    return send(request, request.confirming ? "updateNow" : "updateNotice");
  }
  function show(message) {
    clearTimeout(timer);
    toast = message;
    listeners.forEach((f) => f());
    if (toast) timer = setTimeout(() => show(""), 6500);
  }
  async function send(peer, op) {
    const prefix = (peer.name || peer.id) + " \xB7 ";
    const key = keyOf(peer);
    if (pending.has(key)) return;
    const immediate = op === "updateNow";
    pending.add(key);
    const notDelivered = text("\u672A\u786E\u8BA4\u9001\u8FBE\uFF0C\u8BF7\u68C0\u67E5\u8BBE\u5907\u8FDE\u63A5\u3002", "Delivery unconfirmed. Check the connection.");
    show(prefix + text("\u6B63\u5728\u67E5\u8BE2\u76EE\u6807\u8BBE\u5907\u7684\u66F4\u65B0\u72B6\u6001\u2026", "Checking update status on the target\u2026"));
    try {
      const reply = await call({ op, target: peer.id, instance: peer.instance, ...immediate ? { confirm: true } : {} });
      if (reply?.received !== true) return show(prefix + notDelivered);
      if (["pending", "automatic", "accepted", "restarting"].includes(reply.state) && peer.version) {
        waiting.set(peer.id, { instance: peer.instance, version: peer.version, until: Date.now() + 15 * 6e4 });
      }
      const status = {
        manual: text("\u4F7F\u7528\u672C\u5730\u5B89\u88C5\u5305\uFF0C\u8BF7\u5728\u76EE\u6807\u673A\u7528\u540C\u4E00\u6765\u6E90\u7684\u5B89\u88C5\u5668\u5347\u7EA7\u3002\u672A\u66F4\u6539\u7248\u672C\u3002", "Local package. Use its original installer on the target. No version change."),
        pending: text("\u6B63\u5728\u7B49\u5F85\u76EE\u6807\u8BBE\u5907\u786E\u8BA4\uFF0C\u8BF7\u5728\u8BE5\u673A\u7684 DSH \u4E3B\u7A97\u53E3\u5904\u7406\u3002", "Waiting for confirmation in the target\u2019s main DSH window."),
        automatic: text("\u76EE\u6807\u8BBE\u5907\u6B63\u5728\u5904\u7406\uFF0C\u91CD\u8FDE\u540E\u8BF7\u6838\u5BF9\u7248\u672C\u3002", "The target is handling the request. Check its version after reconnecting."),
        accepted: immediate ? text("\u76EE\u6807\u8BBE\u5907\u5DF2\u786E\u8BA4\uFF0C\u8BF7\u5728\u91CD\u8FDE\u540E\u6838\u5BF9\u7248\u672C\u3002", "Confirmed. Check the target version after reconnecting.") : text("\u5DF2\u786E\u8BA4\uFF0C\u7B49\u5F85\u76EE\u6807\u8BBE\u5907\u7A7A\u95F2\u3002", "Confirmed. Waiting for the target to become idle."),
        busy: immediate ? text("\u76EE\u6807\u8BBE\u5907\u6B63\u5728\u5904\u7406\u5176\u4ED6\u66F4\u65B0\uFF0C\u8BF7\u7A0D\u540E\u6838\u5BF9\u7248\u672C\u3002", "Another update is in progress. Check the version later.") : text("\u76EE\u6807\u8BBE\u5907\u6709\u4EFB\u52A1\uFF0C\u7A7A\u95F2\u540E\u91CD\u8BD5\u3002", "The target is busy. Retry when idle."),
        current: text("\u5F53\u524D\u5B89\u88C5\u6E90\u65E0\u9700\u66F4\u65B0\u3002", "No update needed from this source."),
        unconfigured: text("\u76EE\u6807\u673A\u672A\u914D\u7F6E\u66F4\u65B0\u6E90\u3002\u8BF7\u5728\u8BE5\u673A\u68C0\u67E5\u4E32\u95E8\u7684\u63D2\u4EF6\u7248\u672C\u3002", "No release configured. Check Session Hopper on the target."),
        unsupported: immediate ? text("\u76EE\u6807\u673A\u4E0D\u652F\u6301\u7ACB\u5373\u66F4\u65B0\u5E76\u91CD\u542F\uFF0C\u8BF7\u68C0\u67E5\u5B89\u88C5\u6765\u6E90\u548C DSH \u91CD\u542F\u652F\u6301\u3002", "Immediate update and restart unavailable. Check the target\u2019s installation source and DSH restart support.") : text("\u76EE\u6807\u673A\u4E0D\u652F\u6301\u81EA\u52A8\u66F4\u65B0\uFF0C\u8BF7\u68C0\u67E5\u5B89\u88C5\u6765\u6E90\u3002", "Automatic updates are unavailable on the target. Check the installation source."),
        failed: text("\u672A\u80FD\u786E\u8BA4\u66F4\u65B0\uFF0C\u8BF7\u5728\u76EE\u6807\u673A\u68C0\u67E5\u63D2\u4EF6\u7BA1\u7406\u3002", "Update unconfirmed. Check the target\u2019s plugin manager."),
        "restart-required": text("\u5DF2\u5B89\u88C5\uFF0C\u7B49\u5F85\u76EE\u6807\u8BBE\u5907\u91CD\u542F DSH\u3002", "Installed. Restart DSH on the target."),
        restarting: text("\u5DF2\u5B89\u88C5\uFF0C\u76EE\u6807\u8BBE\u5907\u6B63\u5728\u91CD\u542F DSH\u3002", "Installed. DSH is restarting on the target."),
        applied: text("\u76EE\u6807\u8BBE\u5907\u5DF2\u66F4\u65B0\u5E76\u751F\u6548\u3002", "Update applied on the target.")
      };
      show(prefix + (Object.hasOwn(status, reply.state) ? status[reply.state] : text("\u901A\u77E5\u5DF2\u9001\u8FBE\uFF0C\u65E7\u7248\u672A\u8FD4\u56DE\u5B89\u88C5\u7ED3\u679C\u3002\u8BF7\u5728\u76EE\u6807\u673A\u6838\u5BF9\u7248\u672C\u3002", "Notice delivered. This version did not report the installation result. Check the target.")));
    } catch (e) {
      if (immediate && e?.code === "INVALID")
        show(prefix + text("\u8BF7\u5148\u5347\u7EA7\u4E2D\u7EE7\u548C\u4E24\u7AEF\u7684\u4E32\u95E8\u63D2\u4EF6\uFF0C\u518D\u7533\u8BF7\u7ACB\u5373\u66F4\u65B0\u3002", "Update the relay and both Session Hopper plugins before requesting an immediate update."));
      else if (e?.code === "DENIED")
        show(prefix + text("\u8BF7\u68C0\u67E5\u914D\u5BF9\u72B6\u6001\u548C\u76EE\u6807\u8BBE\u5907\u7684\u63A7\u5236\u6743\u9650\u3002", "Check pairing and control permissions on the target."));
      else show(prefix + (e?.code === "BUSY" ? text("\u64CD\u4F5C\u9891\u7E41\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002", "Please retry later.") : notDelivered));
    } finally {
      pending.delete(key);
    }
  }
  return {
    get: () => toast,
    getChoice: () => choice,
    choose,
    observe,
    subscribe: (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    show,
    renderUpdate(peer) {
      if (peer.maintenance && !peer.mutual) return null;
      const title = (peer.maintenance ? text("\u68C0\u67E5\u5E76\u901A\u77E5\u5347\u7EA7", "Request update") : text("\u5982\u4F55\u5347\u7EA7", "How to update")) + (peer.version ? " \xB7 " + peer.version : "");
      return /* @__PURE__ */ React3.createElement(
        "button",
        {
          type: "button",
          "data-rm-update": peer.id,
          className: "rmAsk",
          title,
          "aria-label": title + " \xB7 " + (peer.name || peer.id),
          "aria-haspopup": peer.maintenance ? "dialog" : void 0,
          onClick: () => open(peer)
        },
        peer.maintenance ? /* @__PURE__ */ React3.createElement("svg", { width: "15", height: "15", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React3.createElement("path", { d: "M8 2v8m-3-3 3 3 3-3M2 10v3h12v-3" })) : text("\u9700\u5347\u7EA7", "Update")
      );
    }
  };
}
function UpdatePolicy({ call, text }) {
  const [policy, set] = React3.useState(null);
  const [error, setError] = React3.useState(false);
  const [saving, setSaving] = React3.useState(false);
  React3.useEffect(() => {
    let live = true;
    if (call) void call({ op: "inbox" }).then((r) => {
      if (live) set(r.auto === true ? r.immediate === true ? "immediate" : "auto" : "manual");
    }, () => {
      if (live) setError(true);
    });
    return () => {
      live = false;
    };
  }, [call]);
  return /* @__PURE__ */ React3.createElement("div", { style: { margin: "18px 0" } }, /* @__PURE__ */ React3.createElement(PluginUpdate, { call, text }), /* @__PURE__ */ React3.createElement("label", null, text("\u6536\u5230\u5347\u7EA7\u901A\u77E5\u65F6", "Update notices"), "\u3000", /* @__PURE__ */ React3.createElement(
    "select",
    {
      "data-relay-policy": "",
      style: { maxWidth: "100%" },
      disabled: policy === null || saving,
      value: policy || "manual",
      onChange: async (e) => {
        const next = e.target.value;
        if (saving || !["manual", "auto", "immediate"].includes(next)) return;
        setSaving(true);
        try {
          await call({ op: "autoUpdate", enabled: next !== "manual", confirm: true, ...next === "immediate" ? { immediate: true } : {} });
          set(next);
          setError(false);
        } catch {
          setError(true);
        } finally {
          setSaving(false);
        }
      }
    },
    /* @__PURE__ */ React3.createElement("option", { value: "manual" }, text("\u6BCF\u6B21\u786E\u8BA4", "Ask every time")),
    /* @__PURE__ */ React3.createElement("option", { value: "auto" }, text("\u7A7A\u95F2\u81EA\u52A8\u5347\u7EA7\u5E76\u91CD\u542F", "Update & restart when idle")),
    /* @__PURE__ */ React3.createElement("option", { value: "immediate" }, text("\u5141\u8BB8\u7ACB\u5373\u66F4\u65B0\u5E76\u91CD\u542F\uFF08\u53EF\u80FD\u4E2D\u65AD\u4EFB\u52A1\uFF09", "Allow immediate restart (may interrupt tasks)"))
  )), policy === "immediate" && /* @__PURE__ */ React3.createElement("p", { role: "status" }, text(
    "\u5141\u8BB8\u63A7\u5236\u672C\u673A\u7684\u8BBE\u5907\u53EF\u8BA9 DSH \u5728\u4EFB\u52A1\u8FD0\u884C\u65F6\u66F4\u65B0\u5E76\u91CD\u542F\uFF0C\u65E0\u9700\u518D\u6B21\u786E\u8BA4\u3002",
    "Permitted devices can update and restart DSH during active tasks without further confirmation."
  )), /* @__PURE__ */ React3.createElement("p", null, error ? text("\u65E0\u6CD5\u8BFB\u53D6\u6216\u4FDD\u5B58\u5347\u7EA7\u504F\u597D\u3002", "Could not load or save update policy.") : text(
    "\u81EA\u52A8\u5347\u7EA7\u53EA\u54CD\u5E94\u5141\u8BB8\u63A7\u5236\u672C\u673A\u7684\u7EC4\u5185\u8BBE\u5907\u3002\u9700\u8981\u672C\u673A\u6307\u5B9A\u53EF\u4FE1\u7248\u672C\u548C\u5BBF\u4E3B\u91CD\u542F\u652F\u6301\u3002\u672C\u5730\u5B89\u88C5\u5305\u9700\u624B\u52A8\u66F4\u65B0\u3002",
    "Automatic updates only respond to trusted devices. A local release and host restart support are required. File installations require manual updates."
  )));
}
function resultText(state, text) {
  return {
    busy: text("\u6709\u4EFB\u52A1\u6B63\u5728\u8FD0\u884C\uFF0C\u7A7A\u95F2\u540E\u91CD\u8BD5\u3002", "Busy. Will retry when idle."),
    unsupported: text("\u8BF7\u5230\u8BBE\u7F6E\u91CC\u7684\u300C\u63D2\u4EF6\u7248\u672C\u300D\u68C0\u67E5\u66F4\u65B0\u548C\u5B89\u88C5\u6765\u6E90\u3002", "Check the version and installation source in plugin settings."),
    current: text("\u5DF2\u662F\u672C\u673A\u6307\u5B9A\u7684\u7248\u672C\u3002", "Already at the configured version."),
    applied: text("\u5DF2\u5347\u7EA7\u5E76\u751F\u6548\u3002", "Update applied."),
    "restart-required": text("\u5DF2\u5B89\u88C5\uFF0C\u8BF7\u5728\u672C\u673A\u91CD\u542F DSH\u3002", "Installed. Restart DSH locally."),
    restarting: text("\u5DF2\u5347\u7EA7\uFF0C\u6B63\u5728\u91CD\u542F\u3002", "Updated. Restarting.")
  }[state] || text("\u5347\u7EA7\u672A\u5B8C\u6210\uFF0C\u8BF7\u68C0\u67E5\u672C\u673A\u63D2\u4EF6\u7BA1\u7406\u3002", "Update incomplete. Check the local plugin manager.");
}
function NoticeArea({ call, notices, t }) {
  const text = lang(t);
  const toast = React3.useSyncExternalStore(notices.subscribe, notices.get);
  const choice = React3.useSyncExternalStore(notices.subscribe, notices.getChoice);
  const dialog = React3.useRef(null);
  const choose = (action) => notices.choose(choice, action);
  React3.useEffect(() => {
    const el = dialog.current;
    if (!choice || !el) return;
    el.showModal();
    return () => el.close();
  }, [!!choice]);
  const [box, setBox] = React3.useState(null);
  const [busy, setBusy] = React3.useState(false);
  const seq = React3.useRef(0);
  const refresh = async () => {
    const n = ++seq.current;
    try {
      const r = await call({ op: "inbox" });
      if (seq.current === n) setBox(r);
    } catch {
      if (seq.current === n) setBox(null);
    }
  };
  React3.useEffect(() => {
    const poll = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(poll, 3e3);
    document.addEventListener("visibilitychange", poll);
    poll();
    return () => {
      clearInterval(timer);
      seq.current++;
      document.removeEventListener("visibilitychange", poll);
    };
  }, [call]);
  const q = box?.items?.find((item) => item.op === "updateNow" && !item.accepted) ?? box?.items?.[0];
  const immediate = q?.op === "updateNow";
  const decide = async (op) => {
    if (busy) return;
    setBusy(true);
    try {
      await call({ op, target: q?.from, instance: q?.instance, noticeId: q?.id, confirm: true });
    } catch {
      notices.show(text("\u64CD\u4F5C\u5931\u8D25\uFF0C\u7533\u8BF7\u53EF\u80FD\u5DF2\u5931\u6548\u3002", "Action failed. The request may have expired."));
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  if (!choice && !q && !toast && !box?.result) return null;
  return (0, import_react_dom.createPortal)(/* @__PURE__ */ React3.createElement("aside", { "data-relay-notices": "", "aria-live": "polite" }, /* @__PURE__ */ React3.createElement("style", null, css3), choice && /* @__PURE__ */ React3.createElement(
    "dialog",
    {
      ref: dialog,
      "data-relay-update-dialog": "",
      "aria-labelledby": "relay-update-title",
      "aria-describedby": "relay-update-description",
      onCancel: (e) => {
        e.preventDefault();
        choose("cancel");
      },
      onClick: (e) => {
        if (e.target === e.currentTarget) choose("cancel");
      }
    },
    /* @__PURE__ */ React3.createElement("section", null, /* @__PURE__ */ React3.createElement("strong", { id: "relay-update-title" }, choice.confirming ? text("\u786E\u8BA4\u7ACB\u5373\u66F4\u65B0\u5E76\u91CD\u542F\uFF1F", "Update and restart now?") : text("\u66F4\u65B0 DSH \u4E32\u95E8", "Update Session Hopper")), /* @__PURE__ */ React3.createElement("div", null, choice.name || choice.id, choice.version ? " \xB7 " + choice.version : ""), /* @__PURE__ */ React3.createElement("p", { id: "relay-update-description" }, choice.confirming ? text(
      "\u76EE\u6807\u8BBE\u5907\u5C06\u6309\u672C\u673A\u7B56\u7565\u66F4\u65B0\u5E76\u91CD\u542F DSH\uFF0C\u53EF\u80FD\u4E2D\u65AD\u6B63\u5728\u8FD0\u884C\u7684\u4EFB\u52A1\u3002\u5DF2\u5B89\u88C5\u66F4\u65B0\u65F6\u53EA\u91CD\u542F DSH\u3002",
      "The target may interrupt active tasks when it updates and restarts DSH. If the update is already installed, only DSH will restart."
    ) : text(
      "\u76EE\u6807\u8BBE\u5907\u4ECE\u81EA\u5DF1\u7684\u5B89\u88C5\u6E90\u68C0\u67E5\u66F4\u65B0\uFF0C\u6309\u8BE5\u673A\u8BBE\u7F6E\u51B3\u5B9A\u662F\u5426\u9700\u8981\u786E\u8BA4\u3002",
      "The target checks its own installation source and may ask for confirmation."
    )), /* @__PURE__ */ React3.createElement("footer", { "data-confirming": choice.confirming }, /* @__PURE__ */ React3.createElement("button", { type: "button", "data-relay-update-cancel": "", onClick: () => choose("cancel") }, text("\u53D6\u6D88", "Cancel")), choice.confirming ? /* @__PURE__ */ React3.createElement("button", { type: "button", "data-relay-confirm-now": "", onClick: () => choose("confirm") }, text("\u786E\u8BA4\u7ACB\u5373\u66F4\u65B0\u5E76\u91CD\u542F", "Confirm update and restart now")) : /* @__PURE__ */ React3.createElement(React3.Fragment, null, /* @__PURE__ */ React3.createElement("button", { type: "button", "data-relay-update-idle": "", onClick: () => choose("idle") }, text("\u7A7A\u95F2\u540E\u66F4\u65B0", "Update when idle")), /* @__PURE__ */ React3.createElement("button", { type: "button", "data-relay-update-now": "", onClick: () => choose("now") }, text("\u7ACB\u5373\u66F4\u65B0\u5E76\u91CD\u542F", "Update and restart now")))))
  ), toast && /* @__PURE__ */ React3.createElement("div", { role: "status" }, /* @__PURE__ */ React3.createElement(
    "button",
    {
      type: "button",
      "data-relay-dismiss-toast": "",
      "aria-label": text("\u5173\u95ED\u63D0\u793A", "Dismiss message") + " \xB7 " + toast,
      onClick: () => notices.show("")
    },
    /* @__PURE__ */ React3.createElement("span", null, toast),
    /* @__PURE__ */ React3.createElement("span", { "aria-hidden": "true" }, "\xD7")
  )), q ? /* @__PURE__ */ React3.createElement("div", { key: q.id, "data-relay-incoming": q.op }, /* @__PURE__ */ React3.createElement("strong", null, immediate ? text("\u7ACB\u5373\u91CD\u542F\u7533\u8BF7", "Immediate restart request") : text("\u5347\u7EA7\u63D0\u9192", "Update notice"), " \xB7 ", q.from), /* @__PURE__ */ React3.createElement("p", null, immediate ? q.restartOnly ? text("\u5DF2\u5B89\u88C5\u66F4\u65B0\u3002\u7ACB\u5373\u91CD\u542F\u672C\u673A DSH \u53EF\u80FD\u4E2D\u65AD\u6B63\u5728\u8FD0\u884C\u7684\u4EFB\u52A1\u3002", "Update installed. Restarting DSH now may interrupt active tasks.") : text("\u5C06\u4ECE\u672C\u673A\u5B89\u88C5\u6E90\u66F4\u65B0\u4E32\u95E8\u5E76\u7ACB\u5373\u91CD\u542F DSH\uFF0C\u53EF\u80FD\u4E2D\u65AD\u6B63\u5728\u8FD0\u884C\u7684\u4EFB\u52A1\u3002", "Updating Session Hopper from this device\u2019s source and restarting DSH now may interrupt active tasks.") : q.accepted ? text("\u7B49\u5F85\u4EFB\u52A1\u7ED3\u675F\uFF0C\u7A7A\u95F2\u540E\u91CD\u8BD5\u3002", "Waiting for idle.") : text("\u68C0\u67E5\u672C\u673A\u6307\u5B9A\u7684 DSH \u4E32\u95E8 \u7248\u672C\u3002\u7A7A\u95F2\u65F6\u5B89\u88C5\uFF0C\u6309\u9700\u91CD\u542F\u3002", "Check the locally configured DSH Session Hopper release, install when idle and restart if needed.")), /* @__PURE__ */ React3.createElement("footer", null, /* @__PURE__ */ React3.createElement("button", { "data-relay-decline": "", disabled: busy, onClick: () => decide("decline") }, text("\u62D2\u7EDD", "Decline")), !q.accepted && /* @__PURE__ */ React3.createElement("button", { "data-relay-upgrade": "", disabled: busy, onClick: () => decide("acceptUpdate") }, immediate ? q.restartOnly ? text("\u7ACB\u5373\u91CD\u542F DSH", "Restart DSH now") : text("\u7ACB\u5373\u66F4\u65B0\u5E76\u91CD\u542F", "Update and restart now") : text("\u7A7A\u95F2\u65F6\u5347\u7EA7\u5E76\u91CD\u542F", "Update and restart when idle")))) : box?.result && /* @__PURE__ */ React3.createElement("div", { "data-relay-update-state": box.result.state }, ["manual", "unconfigured", "unsupported"].includes(box.result.state) ? /* @__PURE__ */ React3.createElement(PluginUpdate, { call, text }) : resultText(box.result.state, text), /* @__PURE__ */ React3.createElement("footer", null, /* @__PURE__ */ React3.createElement("button", { disabled: busy, onClick: () => decide("dismissUpdate") }, text("\u77E5\u9053\u4E86", "Dismiss"))))), document.body);
}
var css3 = `
[data-relay-notices]{position:fixed;right:16px;bottom:18px;width:min(340px,calc(100vw - 32px));z-index:10004;pointer-events:auto;display:grid;gap:8px;max-height:85vh;overflow:auto}
[data-relay-notices]>div,[data-relay-update-dialog]{background:var(--dsw-alias-bg-layer-1,Canvas);color:var(--dsw-alias-label-primary,CanvasText);border:1px solid #8885;border-radius:14px;box-shadow:0 6px 24px #0002;padding:16px;font:13px/1.55 system-ui;overflow-wrap:anywhere}
[data-relay-update-dialog]{position:fixed;inset:0;margin:auto;padding:0;width:min(410px,calc(100vw - 32px));max-height:calc(var(--dsha-mobile-visible-vh,100dvh) - 32px);overflow:auto}
[data-relay-update-dialog]::backdrop{background:#0006}
[data-relay-update-dialog] section{padding:18px}
[data-relay-update-dialog] strong{font-size:16px;display:block;margin-bottom:6px}
[data-relay-update-dialog] p{color:var(--dsw-alias-label-secondary,inherit)}
body[data-ds-dark-theme] [data-relay-notices]{color-scheme:dark}
[data-relay-notices] p{margin:7px 0 12px}
[data-relay-notices] footer{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:12px}
[data-relay-update-dialog] footer[data-confirming=true]{justify-content:space-between}
[data-relay-update-dialog] footer[data-confirming=true] [data-relay-update-cancel]{order:1}
[data-relay-notices] button,[data-relay-notices] select{cursor:pointer;color:inherit;font:inherit;border:1px solid #8885;border-radius:7px;padding:5px 10px;background:transparent}
[data-relay-notices] select{width:100%}
[data-relay-notices] option{background:Canvas;color:CanvasText}
[data-relay-notices] > div footer > button:last-child:not(:only-child),[data-relay-notices] [data-relay-update-idle]{background:#2460bc;color:white;border-color:transparent}
[data-relay-notices] [data-relay-confirm-now],[data-relay-notices] [data-relay-incoming="updateNow"] footer > [data-relay-upgrade]:last-child:not(:only-child){background:#b43628;color:white;border-color:transparent}
[data-relay-notices] :disabled{opacity:.55;cursor:default}
[data-relay-notices] [data-relay-dismiss-toast]{display:flex;align-items:center;justify-content:space-between;width:100%;gap:10px;border:0;padding:0;text-align:start;overflow-wrap:anywhere}
[data-relay-dismiss-toast] [aria-hidden]{font-size:20px;line-height:1}
@media (max-width:700px), (max-width:1023px) and (pointer:coarse){
  /* Match the Host's visible viewport while the software keyboard is open. */
  [data-relay-notices]{
    --rn-height:var(--dsha-mobile-visible-vh,100dvh);
    --rn-gap:calc(env(safe-area-inset-top,0px) + min(64px,var(--rn-height) / 8));
    top:calc(var(--dsha-mobile-viewport-top,0px) + var(--rn-gap));bottom:auto;
    right:calc(10px + env(safe-area-inset-right,0px));
    width:min(360px,100vw - 20px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px));
    max-height:calc(var(--rn-height) - var(--rn-gap) - env(safe-area-inset-bottom,0px) - 10px);
    overscroll-behavior:contain;grid-template-columns:minmax(0,1fr)
  }
  [data-relay-notices]>div{padding:12px;font-size:14px}
  [data-relay-notices]>[role=status]{padding-block:4px}
  [data-relay-notices] button{min-height:44px;min-width:44px;white-space:normal}
  [data-relay-update-dialog] footer{display:grid;grid-template-columns:1fr}
}
`;

// client/device-settings.jsx
function DeviceSettings({ call, text, target, index, desk }) {
  const [status, setStatus] = React4.useState(null);
  const [busy, setBusy] = React4.useState(false);
  const [code, setCode] = React4.useState("");
  const [problem, setProblem] = React4.useState("");
  const [disconnected, setDisconnected] = React4.useState(false);
  const ticket = React4.useRef(0);
  const membership = React4.useRef(null);
  const refresh = async () => {
    const n = ++ticket.current;
    try {
      const r = await call({ op: "pair", action: "status" });
      if (n !== ticket.current) return;
      const key = JSON.stringify(r.members.map((p) => [p.id, p.registration, p.allowControl]));
      if (membership.current !== key) {
        membership.current = key;
        if (index.get().devices) void index.refresh();
        void desk.sync();
      }
      setStatus(r);
      setDisconnected(false);
    } catch {
      if (n === ticket.current) {
        setDisconnected(true);
        setStatus(null);
      }
    }
  };
  React4.useEffect(() => {
    const poll = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(poll, 2200);
    void refresh();
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      ticket.current++;
      document.removeEventListener("visibilitychange", poll);
    };
  }, [call]);
  const devices = desk.get?.().devices;
  const ids = status?.self.id === devices?.self ? registeredIds(devices) : null;
  const removed = target && ids?.has(target) === false;
  React4.useEffect(() => {
    setCode("");
    setProblem("");
  }, [target, removed]);
  const run = async (p) => {
    if (busy) return;
    setProblem("");
    setBusy(true);
    try {
      await call(p);
      if (p.action === "connect") setCode("");
    } catch (e) {
      setProblem({
        BUSY: text("\u5C1D\u8BD5\u6B21\u6570\u8FC7\u591A\u3002\u8BF7\u7B49\u5F85 5 \u5206\u949F\u540E\u518D\u8BD5\u3002", "Too many attempts. Retry in five minutes."),
        DENIED: text("\u8BBE\u5907\u7801\u65E0\u6548\u3001\u5DF2\u8FC7\u671F\u6216\u8BBE\u5907\u4E0D\u5339\u914D\u3002", "Code expired, invalid or from a different device."),
        ALREADY_GROUPED: text("\u8BF7\u7531\u7EC4\u5185\u8BBE\u5907\u751F\u6210\u8BBE\u5907\u7801\uFF0C\u5728\u8981\u52A0\u5165\u7684\u65B0\u8BBE\u5907\u4E0A\u8F93\u5165\u3002", "Generate a code on a group member and enter it on the new device.")
      }[e.code] || text("\u672A\u5B8C\u6210\u64CD\u4F5C\uFF0C\u8BF7\u68C0\u67E5\u8BBE\u5907\u548C\u4E2D\u7EE7\u8FDE\u63A5\u3002", "Action failed. Check the relay connection."));
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  const pair = (action, extra) => run({ op: "pair", action, ...extra });
  if (!status) return /* @__PURE__ */ React4.createElement("p", null, disconnected ? text("\u8BBE\u5907\u7BA1\u7406\u4E0D\u53EF\u7528\uFF0C\u8BF7\u68C0\u67E5\u4E2D\u7EE7\u7248\u672C\u548C\u8FDE\u63A5\u3002", "Check relay version and connection.") : text("\u8BFB\u53D6\u8BBE\u5907\u2026", "Loading devices\u2026"));
  const { issued, self } = status;
  const members = ids ? status.members.filter((p) => ids.has(p.id)) : status.members;
  const connected = ids?.has(status.connected) === false ? null : status.connected;
  const destination = target && !removed && !members.some((m) => m.id === target) && target !== self.id ? target : "";
  const remove = (p) => {
    if (window.confirm(text("\u5C06 " + p.id + " \u79FB\u51FA\u8BBE\u5907\u7EC4\uFF1F\u5B83\u5C06\u4E0E\u6240\u6709\u7EC4\u5185\u8BBE\u5907\u65AD\u5F00\u4E92\u8BBF\u3002", "Remove " + p.id + " from this group? It will lose access to all group members.")))
      void pair("unpair", { target: p.id, registration: p.registration, confirm: true });
  };
  return /* @__PURE__ */ React4.createElement("div", { className: "dpManage" }, /* @__PURE__ */ React4.createElement("style", null, css4), /* @__PURE__ */ React4.createElement("p", null, text("\u672C\u673A", "This computer"), " \xB7 ", /* @__PURE__ */ React4.createElement("b", null, self.id)), connected && /* @__PURE__ */ React4.createElement("div", { role: "status", className: "dpSuccess" }, text("\u8FDE\u63A5\u6210\u529F", "Connected"), " \xB7 ", connected), /* @__PURE__ */ React4.createElement("div", { className: "dpJoin" }, /* @__PURE__ */ React4.createElement("div", null, /* @__PURE__ */ React4.createElement("strong", null, text("\u8BA9\u5176\u4ED6\u8BBE\u5907\u52A0\u5165", "Invite a device")), /* @__PURE__ */ React4.createElement("p", null, text("\u4EC5\u7ED9\u53EF\u4FE1\u8BBE\u5907\u3002\u65B0\u6210\u5458\u9ED8\u8BA4\u4E0E\u5168\u7EC4\u4E92\u901A\u3002\u542F\u7528\u539F\u751F\u4F1A\u8BDD\u540E\uFF0C\u53EF\u4F7F\u7528\u5F7C\u6B64\u5B8C\u6574\u7684 DSH\uFF0C\u5305\u62EC\u6A21\u578B\u3001\u63D2\u4EF6\u3001\u6587\u4EF6\u5DE5\u5177\u548C\u8BBE\u7F6E\u3002", "Only share with trusted devices. Native access allows all group members to use each other\u2019s full DSH, including models, plugins, file tools and settings.")), issued ? /* @__PURE__ */ React4.createElement(React4.Fragment, null, /* @__PURE__ */ React4.createElement("b", { className: "dpCode", "data-pair-code": "" }, issued.code.slice(0, 4), "-", issued.code.slice(4)), /* @__PURE__ */ React4.createElement("p", null, text("\u4E00\u6B21\u6709\u6548\uFF0C\u5269\u4F59 ", "Single use \xB7 "), Math.max(0, Math.ceil((issued.expiresAt - Date.now()) / 1e3)), " s"), /* @__PURE__ */ React4.createElement("button", { disabled: busy, onClick: () => pair("cancel") }, text("\u53D6\u6D88\u8BBE\u5907\u7801", "Cancel code"))) : /* @__PURE__ */ React4.createElement("button", { "data-pair-generate": "", disabled: busy, onClick: () => pair("generate") }, text("\u751F\u6210\u8BBE\u5907\u7801", "Generate code"))), /* @__PURE__ */ React4.createElement("div", null, /* @__PURE__ */ React4.createElement("strong", null, destination ? text("\u8FDE\u63A5\u5230 ", "Connect to ") + destination : text("\u8FDE\u63A5\u5176\u4ED6\u8BBE\u5907", "Join another device")), /* @__PURE__ */ React4.createElement("p", null, text("\u8F93\u5165\u53EF\u4FE1\u8BBE\u5907\u751F\u6210\u7684\u8BBE\u5907\u7801\u3002\u52A0\u5165\u540E\u9ED8\u8BA4\u4E0E\u5168\u7EC4\u53CC\u5411\u4E92\u901A\uFF0C\u542F\u7528\u539F\u751F\u4F1A\u8BDD\u7684\u8BBE\u5907\u53EF\u76F8\u4E92\u4F7F\u7528\u5B8C\u6574 DSH\u3002\u7F51\u9875\u8BBF\u95EE\u5BC6\u7801\u5355\u72EC\u7BA1\u7406\u3002", "Enter a trusted device\u2019s code. Joining enables mutual access across the group, including full DSH on native-enabled devices. Web PINs remain separate.")), /* @__PURE__ */ React4.createElement("form", { onSubmit: (e) => {
    e.preventDefault();
    if (busy || code.length !== 8) return;
    if (window.matchMedia("(pointer:coarse)").matches) e.currentTarget.elements.deviceCode.blur();
    void pair("connect", { code, ...destination ? { target: destination } : {} });
  } }, /* @__PURE__ */ React4.createElement(
    "input",
    {
      "data-pair-input": "",
      name: "deviceCode",
      inputMode: "numeric",
      enterKeyHint: "go",
      autoComplete: "off",
      "aria-label": text("\u8BBE\u5907\u7801", "Device code"),
      placeholder: "0000-0000",
      value: code.length > 4 ? code.slice(0, 4) + "-" + code.slice(4) : code,
      onChange: (e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))
    }
  ), /* @__PURE__ */ React4.createElement("button", { "data-pair-submit": "", className: "rdPrimary", type: "submit", disabled: busy || code.length !== 8 }, text("\u8FDE\u63A5", "Connect"))))), busy && /* @__PURE__ */ React4.createElement("p", { role: "status" }, text("\u6B63\u5728\u5904\u7406\u2026", "Working\u2026")), problem && /* @__PURE__ */ React4.createElement("p", { role: "alert" }, problem), /* @__PURE__ */ React4.createElement("h3", null, text("\u54EA\u4E9B\u8BBE\u5907\u53EF\u4EE5\u63A7\u5236\u672C\u673A", "Who can control this computer")), /* @__PURE__ */ React4.createElement("p", null, text("\u9ED8\u8BA4\u5141\u8BB8\u5168\u90E8\u7EC4\u5458\u3002\u53D6\u6D88\u52FE\u9009\u540E\uFF0C\u5BF9\u65B9\u4E0D\u80FD\u8BBF\u95EE\u672C\u673A\u4F1A\u8BDD\uFF0C\u4F60\u4ECD\u53EF\u4EE5\u8FDE\u63A5\u5BF9\u65B9\u3002", "All group members are allowed by default. Turning one off blocks its access to this computer only.")), members.length === 0 && /* @__PURE__ */ React4.createElement("p", null, text("\u8FD8\u6CA1\u6709\u8FDE\u63A5\u5176\u4ED6\u8BBE\u5907\u3002", "No other devices connected.")), members.map((p) => /* @__PURE__ */ React4.createElement("div", { key: p.registration, className: "dpMember", "data-pair-member": p.id }, /* @__PURE__ */ React4.createElement("label", null, /* @__PURE__ */ React4.createElement(
    "input",
    {
      type: "checkbox",
      checked: !!p.allowControl,
      "data-pair-allow": p.id,
      disabled: busy,
      onChange: (e) => run({ op: "control", target: p.id, registration: p.registration, enabled: e.target.checked, confirm: true })
    }
  ), /* @__PURE__ */ React4.createElement("span", null, /* @__PURE__ */ React4.createElement("b", null, p.id), " \xB7 ", p.online ? text("\u5728\u7EBF", "Online") : text("\u79BB\u7EBF", "Offline"))), /* @__PURE__ */ React4.createElement("button", { "data-pair-remove": p.id, onClick: () => remove(p), disabled: busy }, text("\u79FB\u51FA\u7EC4", "Remove")))), !!members.length && /* @__PURE__ */ React4.createElement("button", { className: "dpLeave", disabled: busy, onClick: () => remove(self) }, text("\u672C\u673A\u9000\u51FA\u8BBE\u5907\u7EC4", "Leave group")), /* @__PURE__ */ React4.createElement(UpdatePolicy, { call, text }));
}
var css4 = `
.dpManage p{line-height:1.6;color:var(--dsw-alias-label-secondary,inherit);margin:6px 0 12px;overflow-wrap:anywhere}
.dpManage h3{font-size:15px;margin:22px 0 4px}
.dpManage .dpJoin{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:10px;margin-top:16px}
.dpJoin>div{border:1px solid var(--rd-line,#8884);border-radius:12px;padding:15px;display:flex;flex-direction:column;align-items:start;min-width:0}
.dpJoin>div>strong{overflow-wrap:anywhere}
.dpJoin form,.dpMember,.dpMember label{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dpJoin form,.dpJoin>div>button{margin-top:auto}
.dpJoin input,.dpCode{font:600 18px/1.5 ui-monospace,monospace;letter-spacing:.08em}
.dpJoin input{background:transparent;width:146px;color:inherit;padding:4px 9px;border-radius:7px;border:1px solid #8887}
.dpCode{user-select:all;font-size:24px}
.dpManage .dpSuccess{color:var(--rd-blue,#3273d4);font-weight:600;overflow-wrap:anywhere}
.dpMember{padding:9px 0;border-bottom:1px solid var(--rd-line,#8884);justify-content:space-between;overflow-wrap:anywhere}
.dpMember label{cursor:pointer}
.dpMember input[type=checkbox]{width:16px;height:16px;accent-color:#2768c6}
.dpManage .dpLeave{margin-top:12px}
@media (max-width:700px), (max-width:1023px) and (pointer:coarse){
  [data-dsh-session-desk] .dpManage :is(button,select,[data-pair-input]),.dpMember label{min-height:44px}
  [data-dsh-session-desk] .dpManage select{font-size:16px;margin-top:5px}
  .dpManage .dpJoin>div{padding:12px}
  .dpManage .dpJoin form{display:grid;width:100%;grid-template-columns:minmax(0,1fr) auto;gap:8px;scroll-margin-block:12px}
  .dpJoin [data-pair-input]{width:100%;font-size:16px}
  .dpMember{display:grid;grid-template-columns:minmax(0,1fr) auto;padding:5px 0}
  .dpMember label{flex-wrap:nowrap;gap:8px}
  .dpMember input[type=checkbox]{flex:none;width:20px;height:20px;margin:0}
}
`;

// client/workspace-list.jsx
var React12 = __toESM(require("react"), 1);
var import_react_dom4 = require("react-dom");

// client/device-colors.js
var palette = [
  ["#be335c", "#ff84a7"],
  ["#7641c5", "#bc9afa"],
  ["#2464c8", "#77b4ff"],
  ["#b64d0c", "#ffa15b"],
  ["#08775e", "#4ed6ac"],
  ["#087490", "#57d5ef"],
  ["#896000", "#e4c356"],
  ["#a32e9d", "#ee98df"]
];
function deviceColors(peers) {
  const colors = /* @__PURE__ */ new Map();
  const used = /* @__PURE__ */ new Set();
  const ids = [...new Set(peers.map((p) => p.id))].sort();
  for (const id of ids) {
    let hash = 0;
    for (const ch of id) hash = Math.imul(hash, 31) + ch.codePointAt(0) >>> 0;
    let light, dark;
    if (used.size < palette.length) {
      let slot = hash % palette.length;
      while (used.has(slot)) slot = (slot + 1) % palette.length;
      used.add(slot);
      [light, dark] = palette[slot];
    } else {
      const hue = (colors.size - palette.length) * 137.508 % 360;
      light = "hsl(" + hue + " 68% 37%)";
      dark = "hsl(" + hue + " 78% 71%)";
    }
    colors.set(id, { "--rm-light": light, "--rm-dark": dark });
  }
  return colors;
}

// client/idle-review.jsx
var React6 = __toESM(require("react"), 1);
var import_react_dom3 = require("react-dom");

// client/session-actions.jsx
var React5 = __toESM(require("react"), 1);
var import_react_dom2 = require("react-dom");
var paths = {
  archive: "M3 4h18v4H3z M5 8v12h14V8 M10 12h4",
  restore: "M3 4h18v4H3z M5 8v12h14V8 M9 14l3-3 3 3 M12 11v6",
  pin: "M8 4h8l-1 7 3 3v1H6v-1l3-3z M12 15v6",
  unpin: "M10 4h6l-1 6 M8 8l1 3-3 3v1h9 M12 15v6 M3 3l18 18",
  menu: "M5 12h.1 M12 12h.1 M19 12h.1"
};
function Icon({ name: name2 }) {
  return /* @__PURE__ */ React5.createElement(
    "svg",
    {
      width: "16",
      height: "16",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      strokeWidth: name2 === "menu" ? 3.3 : 1.7,
      "aria-hidden": "true"
    },
    /* @__PURE__ */ React5.createElement("path", { d: paths[name2] })
  );
}
function SessionActions({ row, text, act, split, children }) {
  const [menu, setMenu] = React5.useState(null);
  const [renaming, rename] = React5.useState(false);
  const [pending, setPending] = React5.useState(false);
  const popup = React5.useRef(null);
  const trigger = React5.useRef(null);
  React5.useLayoutEffect(() => {
    if (!menu || !popup.current) return;
    const el = popup.current;
    el.style.top = Math.max(5, Math.min(menu.top, window.innerHeight - el.offsetHeight - 5)) + "px";
  }, [menu, renaming]);
  React5.useEffect(() => {
    if (!menu) return;
    const close = (e) => {
      if (e.type === "keydown" && e.key !== "Escape") return;
      if (e.type === "pointerdown" && (popup.current?.contains(e.target) || trigger.current?.contains(e.target))) return;
      setMenu(null);
      if (e.type === "keydown") trigger.current?.focus();
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menu]);
  if (!row.manageable) return Array.isArray(children) ? children[0] : children;
  const labels = {
    archive: text("\u5F52\u6863\u4F1A\u8BDD", "Archive session"),
    restore: text("\u53D6\u6D88\u5F52\u6863", "Unarchive"),
    pin: text("\u7F6E\u9876\u4F1A\u8BDD", "Pin session"),
    unpin: text("\u53D6\u6D88\u7F6E\u9876", "Unpin"),
    menu: text("\u4F1A\u8BDD\u64CD\u4F5C", "Session actions"),
    rename: text("\u91CD\u547D\u540D", "Rename"),
    read: text("\u6807\u4E3A\u5DF2\u8BFB", "Mark as read"),
    unread: text("\u6807\u4E3A\u672A\u8BFB", "Mark as unread"),
    fork: text("\u5206\u53C9\u4F1A\u8BDD", "Fork session"),
    copy: text("\u590D\u5236 Session ID", "Copy session ID"),
    split: text("\u5E76\u6392\u6253\u5F00", "Open side by side")
  };
  const pin = row.pinned ? "unpin" : "pin";
  const archive = row.archived ? "restore" : "archive";
  const show = (e) => {
    e.preventDefault();
    const rect = trigger.current.getBoundingClientRect();
    const mouse = e.type === "contextmenu";
    rename(false);
    setMenu({
      left: Math.max(4, Math.min(mouse ? e.clientX : rect.right - 180, window.innerWidth - 192)),
      top: mouse ? e.clientY : rect.bottom
    });
  };
  const run = async (name2, title) => {
    setMenu(null);
    setPending(true);
    try {
      if (name2 === "split") await split();
      else await act(row, name2, title);
    } finally {
      setPending(false);
    }
  };
  const tool = (name2) => /* @__PURE__ */ React5.createElement(
    "button",
    {
      key: name2,
      type: "button",
      "aria-label": labels[name2],
      title: labels[name2],
      ref: name2 === "menu" ? trigger : null,
      "aria-expanded": name2 === "menu" ? !!menu : void 0,
      disabled: pending,
      "data-rm-action": name2,
      onClick: name2 === "menu" ? menu ? () => setMenu(null) : show : () => run(name2)
    },
    /* @__PURE__ */ React5.createElement(Icon, { name: name2 })
  );
  const reminder = typeof row.unread === "boolean" ? [row.unread ? "read" : "unread"] : [];
  const items = row.archived ? ["restore", "rename", "fork", "copy"] : [...split ? ["split"] : [], pin, "rename", ...reminder, "fork", "copy", "archive"];
  return /* @__PURE__ */ React5.createElement(
    "div",
    {
      className: "rmEntry",
      "data-rm-entry": row.id,
      "data-rm-device": row.peer.id,
      "data-rm-archived": row.archived || void 0,
      onContextMenu: show,
      onKeyDown: (e) => {
        if (e.shiftKey && e.key === "F10") show(e);
      }
    },
    (row.archived || row.pinned) && /* @__PURE__ */ React5.createElement("span", { className: "rmBadge", title: row.archived ? text("\u5DF2\u5F52\u6863", "Archived") : text("\u5DF2\u7F6E\u9876", "Pinned") }, /* @__PURE__ */ React5.createElement(Icon, { name: row.archived ? "archive" : "pin" })),
    row.unread && /* @__PURE__ */ React5.createElement("span", { role: "img", "aria-label": text("\u672A\u8BFB", "Unread"), className: "rmUnread" }),
    children,
    /* @__PURE__ */ React5.createElement("span", { className: "rmInline" }, !row.archived && tool(pin), tool(archive), tool("menu")),
    menu && (0, import_react_dom2.createPortal)(/* @__PURE__ */ React5.createElement("div", { "data-rm-options": "", ref: popup, style: menu, role: "group", "aria-label": labels.menu }, renaming ? /* @__PURE__ */ React5.createElement("form", { onSubmit: (e) => {
      e.preventDefault();
      const name2 = e.currentTarget.elements.title.value.trim();
      if (name2) run("rename", name2);
    } }, /* @__PURE__ */ React5.createElement(
      "input",
      {
        name: "title",
        "aria-label": labels.rename,
        autoFocus: true,
        required: true,
        maxLength: 160,
        defaultValue: row.title,
        onFocus: (e) => e.target.select()
      }
    ), /* @__PURE__ */ React5.createElement("button", { type: "submit" }, text("\u4FDD\u5B58", "Save")), /* @__PURE__ */ React5.createElement("button", { type: "button", onClick: () => setMenu(null) }, text("\u53D6\u6D88", "Cancel"))) : items.map((name2) => /* @__PURE__ */ React5.createElement("button", { type: "button", key: name2, onClick: () => name2 === "rename" ? rename(true) : run(name2) }, labels[name2]))), document.body)
  );
}

// client/machine-index.js
var PARALLEL = 4;
var MAX_PAGES = 10;
var MAX_ROWS = 2e3;
var latest = (a, b) => b.updatedAt - a.updatedAt;
var empty = () => ({ devices: null, groups: [], rows: [], loading: false, error: null });
var group = (peer, error = null) => ({ peer, workspaces: [], rows: [], next: null, loading: !error, error });
var failure = (e) => /^[A-Z_]{2,40}$/.test(e?.code) ? e.code : "UNAVAILABLE";
var archiveKey = (row) => JSON.stringify([row.peer.id, row.peer.instance, row.workspaceId, row.id]);
var canArchive = (row) => row.manageable && !row.archived;
function createMachineIndex(call) {
  const registry = createRegistryFilter();
  let filter = "active", state = { ...empty(), filter }, epoch = 0, discovering = false;
  const pending = /* @__PURE__ */ new Set();
  const sources = /* @__PURE__ */ new WeakMap(), undoable = /* @__PURE__ */ new WeakSet();
  const listeners = /* @__PURE__ */ new Set();
  const cursors = /* @__PURE__ */ new Map();
  function publish(snapshot) {
    state = { ...snapshot, filter };
    for (const listener of listeners) listener();
  }
  function update(devices, groups) {
    publish({
      devices,
      groups,
      rows: groups.flatMap((g) => g.rows).sort(latest),
      loading: groups.some((g) => g.loading),
      error: null
    });
  }
  function replace(item) {
    update(state.devices, state.groups.map((g) => g.peer.id === item.peer.id ? item : g));
  }
  async function load(ticket, item, append) {
    const { peer } = item;
    const current = () => ticket === epoch && state.devices?.peers.includes(peer);
    if (!current()) return;
    const route2 = { target: peer.id, instance: peer.instance };
    const local = peer.id === state.devices.self;
    try {
      const catalog = append ? item : local ? state.devices : await call({ op: "catalog", ...route2 });
      if (!current()) return;
      const { workspaces, idlePulse } = catalog;
      const all = !local && catalog.all === true;
      if (!local && !all && (workspaces.length !== 1 || !workspaces[0].id)) {
        cursors.delete(peer.id);
        replace(group(peer, "DENIED"));
        return;
      }
      const names2 = new Map(workspaces.filter((w) => w?.id).map((w) => [w.id, w.name || w.id]));
      if (all && !names2.size) {
        cursors.delete(peer.id);
        replace({ ...group(peer), all, idlePulse, loading: false });
        return;
      }
      if (!append && !local && peer.native && peer.mutual && names2.size) {
        replace({
          ...item,
          workspaces,
          all,
          catalogReady: true,
          rows: item.rows.filter((r) => names2.has(r.workspaceId))
        });
        if (!current()) return;
      }
      const request = local ? { op: "localList" } : all ? { op: "list", all: true } : { op: "list", workspaceId: workspaces[0].id };
      if (filter !== "active" && (local || peer.native)) request.filter = filter;
      const seen = new Set(append ? cursors.get(peer.id) : []);
      const rows = new Map(append ? item.rows.map((r) => [r.id, r]) : []);
      let next = append ? item.next : null;
      const depth = Math.min(MAX_ROWS, item.rows.length);
      do {
        if (next) seen.add(next);
        const query = { ...route2, ...request, page: true, ...next ? { after: next } : {} };
        let result;
        try {
          result = await call(query);
        } catch (e) {
          if (!local || append || next || !current() || !["UNAVAILABLE", "HOST_UNAVAILABLE", "HOST_TIMEOUT", "TIMEOUT"].includes(failure(e))) throw e;
          await new Promise((resolve) => setTimeout(resolve, 300));
          if (!current()) return;
          if (globalThis.document?.hidden) throw e;
          result = await call(query);
        }
        if (!current()) return;
        const page = Array.isArray(result) ? { items: result } : result;
        for (const entry of page.items) {
          const { id, workspaceId, title, updatedAt } = entry;
          if (!id || rows.has(id) || !names2.has(workspaceId)) continue;
          if (filter === "archived" && !entry.archived || filter === "active" && entry.archived) continue;
          const row = { id, workspaceId, title, updatedAt, peer, workspaceName: names2.get(workspaceId) };
          if (entry.manageable && (local || peer.native)) Object.assign(row, {
            manageable: true,
            archived: !!entry.archived,
            pinned: !!entry.pinned,
            pinRank: entry.pinRank,
            unread: entry.unread,
            completedTurn: entry.completedTurn
          });
          sources.set(row, state.devices.instance);
          rows.set(id, row);
          if (rows.size >= MAX_ROWS) break;
        }
        next = typeof page.next === "string" && page.next && !seen.has(page.next) && seen.size + 1 < MAX_PAGES && rows.size < MAX_ROWS ? page.next : null;
      } while (!append && next && rows.size < depth);
      cursors.set(peer.id, seen);
      replace({ peer, workspaces, idlePulse, ...all ? { all } : {}, rows: [...rows.values()].sort(latest), next, loading: false, error: null });
    } catch (e) {
      if (!current()) return;
      cursors.delete(peer.id);
      replace(group(peer, failure(e)));
    }
  }
  async function refresh() {
    const ticket = ++epoch;
    discovering = true;
    publish({ ...state, discovering: true, loading: true, error: null });
    try {
      const filterDevices = registry.begin();
      const devices = filterDevices(await call({ op: "devices" }));
      if (ticket !== epoch) return;
      discovering = false;
      cursors.clear();
      const sameSource = devices.self === state.devices?.self && devices.instance === state.devices?.instance;
      const old = new Map(sameSource ? state.groups.map((g) => [g.peer.id, g]) : []);
      const groups = devices.peers.map((peer) => {
        if (!peer.online) return group(peer, "OFFLINE");
        if (!peer.capable || !peer.instance) return group(peer, "UNAVAILABLE");
        if (!peer.local && peer.mutual === false) return group(peer, "DENIED");
        const previous = old.get(peer.id);
        return previous && previous.peer.instance === peer.instance && previous.peer.resumeId === peer.resumeId ? { ...previous, peer, error: null, loading: true, catalogReady: false } : group(peer);
      });
      update(devices, groups);
      const pending2 = groups.filter((g) => g.loading);
      async function worker() {
        while (ticket === epoch && pending2.length) await load(ticket, pending2.shift(), false);
      }
      await Promise.all(Array.from({ length: Math.min(PARALLEL, pending2.length) }, worker));
    } catch (e) {
      if (ticket !== epoch) return;
      discovering = false;
      cursors.clear();
      publish({ ...empty(), error: failure(e) });
    }
  }
  async function more(id) {
    const item = state.groups.find((g) => g.peer.id === id);
    if (discovering || !item?.next || item.loading) return;
    const ticket = epoch;
    replace({ ...item, loading: true });
    await load(ticket, item, true);
  }
  function prune(snapshot) {
    const ids = registry.observe(snapshot);
    if (!ids || state.devices?.self !== snapshot.self) return;
    const peers = state.devices.peers.filter((p) => ids.has(p.id));
    if (peers.length === state.devices.peers.length) return;
    const groups = state.groups.filter((g) => ids.has(g.peer.id));
    for (const id of cursors.keys()) if (!ids.has(id)) cursors.delete(id);
    update({ ...state.devices, peers }, groups);
  }
  function clear() {
    epoch++;
    discovering = false;
    cursors.clear();
    publish(empty());
  }
  async function setFilter(value) {
    if (!["active", "all", "archived"].includes(value) || filter === value) return;
    filter = value;
    clear();
    await refresh();
  }
  async function write(row, action, title, refreshAfter) {
    const current = state.rows.find((r) => r.peer.id === row.peer.id && r.peer.instance === row.peer.instance && r.workspaceId === row.workspaceId && r.id === row.id);
    const undo = action === "restore" && undoable.has(row) && (!current || current.manageable && current.archived) && state.groups.some((g) => g.peer.id === row.peer.id && g.peer.instance === row.peer.instance && !g.error);
    if (!sources.has(row) || sources.get(row) !== state.devices?.instance || !undo && (!current?.manageable || current.archived !== row.archived || current.pinned !== row.pinned)) {
      throw Object.assign(new Error("OFFLINE"), { code: "OFFLINE" });
    }
    const key = JSON.stringify([row.peer.id, row.peer.instance, row.id]);
    if (pending.has(key)) throw Object.assign(new Error("BUSY"), { code: "BUSY" });
    pending.add(key);
    try {
      const requestId2 = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
      const result = await call({
        op: "organize",
        requestId: requestId2,
        action,
        target: row.peer.id,
        instance: row.peer.instance,
        workspaceId: row.workspaceId,
        sessionId: row.id,
        ...action === "rename" ? { title } : {},
        ...action === "read" ? { throughTurn: row.completedTurn } : {}
      });
      if (result?.ok !== true) throw new Error("HOST_ERROR");
      if (action === "archive") undoable.add(row);
      if (action === "restore") undoable.delete(row);
      if (refreshAfter && state.devices?.instance === sources.get(row)) {
        if (action === "fork" && result.sessionId && row.archived && filter === "archived") await setFilter("all");
        else await refresh();
      }
      return result;
    } finally {
      pending.delete(key);
    }
  }
  const organize = (row, action, title) => write(row, action, title, true);
  async function archiveMany(rows, onProgress) {
    const batch = new Map(rows.filter(canArchive).map((row) => [archiveKey(row), row]));
    const source = state.devices?.instance;
    const failed = [];
    let done = 0;
    for (const row of batch.values()) {
      try {
        await write(row, "archive", void 0, false);
      } catch {
        failed.push(row);
      }
      onProgress?.(++done);
    }
    if (batch.size && source && state.devices?.instance === source) await refresh();
    return failed;
  }
  return {
    get: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    scanIdle: (options2) => scanIdle(call, options2),
    async confirmIdle(report, selected, active, progress) {
      const result = await archiveSelection(call, report, selected, active, progress);
      if (active()) await refresh();
      return result;
    },
    refresh,
    more,
    clear,
    prune,
    setFilter,
    organize,
    archiveMany
  };
}

// client/idle-review.jsx
function dismissed(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function useIdleReview({ index, snap, scope, active, text, colors }) {
  const { months, stamp } = reviewPeriod(snap);
  const key = scope && scope + ".idle-review";
  const scanned = React6.useRef(null);
  const [hidden, hide] = React6.useState(null);
  const [show, setShow] = React6.useState(false);
  const [report, setReport] = React6.useState(null);
  const [error, setError] = React6.useState(false);
  const [loading, setLoading] = React6.useState(false);
  const [progress, setProgress] = React6.useState(null);
  const [receipt, setReceipt] = React6.useState(null);
  const token = React6.useRef(0);
  const writing = React6.useRef(false);
  const source = JSON.stringify([scope, snap.devices?.self, snap.devices?.instance, active]);
  const visible = !!(active && stamp && hidden !== stamp && (!key || dismissed(key) !== stamp));
  const valid2 = (r) => {
    const latest2 = reviewPeriod(index.get());
    return !!r && r.months === latest2.months && r.stamp === latest2.stamp && !index.get().error && stillAvailable(r, index.get().devices) && r.rows.every((row) => index.get().groups.some((g) => !g.error && g.peer.id === row.peer.id && g.workspaces.some((w) => w.id === row.workspaceId)));
  };
  const scan = async () => {
    if (writing.current) return;
    const seq = ++token.current;
    setError(false);
    setReceipt(null);
    setReport(null);
    setLoading(true);
    try {
      const next = await index.scanIdle({ months, active: () => seq === token.current });
      if (seq === token.current) setReport({ ...next, stamp });
    } catch {
      if (seq === token.current) setError(true);
    } finally {
      if (seq === token.current) setLoading(false);
    }
  };
  React6.useEffect(() => {
    scanned.current = null;
    setShow(false);
    setReport(null);
    setError(false);
    setReceipt(null);
    setProgress(null);
    setLoading(false);
    hide(null);
    return () => {
      token.current++;
      writing.current = false;
    };
  }, [index, source]);
  const roster = snap.groups.map((g) => [g.peer.id, g.peer.instance, g.peer.mutual, g.peer.native].join("/")).join("|");
  React6.useEffect(() => {
    if (!visible || show || !snap.devices || !roster) return;
    const cycle = JSON.stringify([source, stamp, months, roster]);
    if (scanned.current === cycle) return;
    const id = setTimeout(() => {
      scanned.current = cycle;
      void scan();
    }, 850);
    return () => clearTimeout(id);
  }, [visible, stamp, months, source, roster, show]);
  const dismiss = () => {
    hide(stamp);
    if (key && stamp) try {
      localStorage.setItem(key, stamp);
    } catch {
    }
  };
  const close = () => {
    if (writing.current) return;
    if (loading) scanned.current = null;
    token.current++;
    setLoading(false);
    setShow(false);
    setReceipt(null);
  };
  const open = () => {
    if (!writing.current) {
      scanned.current = JSON.stringify([source, stamp, months, roster]);
      setShow(true);
      void scan();
    }
  };
  async function confirm(rows) {
    if (writing.current || !rows.length || !valid2(report) || receipt) return;
    const seq = ++token.current;
    const live = () => seq === token.current && valid2(report);
    writing.current = true;
    setProgress({ done: 0, total: rows.length });
    try {
      const out = await index.confirmIdle(report, rows, live, (done) => {
        if (seq === token.current) setProgress({ done, total: rows.length });
      });
      if (seq === token.current) {
        setReceipt(out);
        if (!out.failed.length && report.stamp === reviewPeriod(index.get()).stamp) dismiss();
      }
    } catch {
      if (seq === token.current) setError(true);
    } finally {
      if (seq === token.current) {
        writing.current = false;
        setProgress(null);
      }
    }
  }
  const count = valid2(report) ? report.rows.length : 0;
  const title = text("\u5F52\u6863\u63D0\u9192", "Archive reminders");
  const notice = visible && !show && count > 0 ? /* @__PURE__ */ React6.createElement("div", { className: "riNotice", role: "status" }, /* @__PURE__ */ React6.createElement("button", { type: "button", "data-idle-review": "", onClick: open }, /* @__PURE__ */ React6.createElement(Icon, { name: "archive" }), /* @__PURE__ */ React6.createElement("span", null, text(count + " \u4E2A\u4F1A\u8BDD\u957F\u671F\u672A\u66F4\u65B0", count + " inactive sessions")), /* @__PURE__ */ React6.createElement("strong", null, text("\u67E5\u770B", "Review"))), /* @__PURE__ */ React6.createElement(
    "button",
    {
      type: "button",
      "data-idle-later": "",
      "aria-label": text("\u4E0B\u6B21\u68C0\u67E5\u65F6\u518D\u63D0\u9192", "Remind me at the next check"),
      title: text("\u4E0B\u6B21\u68C0\u67E5\u65F6\u518D\u63D0\u9192", "Remind me at the next check"),
      onClick: dismiss
    },
    "\xD7"
  )) : null;
  const modal = show && active ? (0, import_react_dom3.createPortal)(/* @__PURE__ */ React6.createElement(
    ReviewDialog,
    {
      ...{ title, text, colors, close, scan, loading, progress, receipt, confirm },
      months: report?.months || months,
      report,
      invalid: error || !!report && !valid2(report)
    }
  ), document.body) : null;
  return { open, notice, modal };
}
function ReviewDialog({ title, text, colors, months, close, scan, loading, progress, receipt, confirm, report, invalid }) {
  const ref = React6.useRef(null);
  const [selection, select] = React6.useState(/* @__PURE__ */ new Set());
  const [limits, limit] = React6.useState({});
  React6.useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  React6.useEffect(() => {
    select(/* @__PURE__ */ new Set());
    limit({});
  }, [report]);
  const groups = /* @__PURE__ */ new Map();
  const rows = invalid ? [] : report?.rows || [];
  for (const row of rows) {
    if (!groups.has(row.peer.id)) groups.set(row.peer.id, []);
    groups.get(row.peer.id).push(row);
  }
  const chosen = rows.filter((r) => selection.has(r));
  const batches = Math.ceil(chosen.length / archiveBatchSize);
  function toggle(items, on) {
    select((prev) => {
      const next = new Set(prev);
      for (const r of items) on ? next.add(r) : next.delete(r);
      return next;
    });
  }
  const date = (ms) => new Date(ms).toLocaleDateString(text("zh-CN", "en-CA"), { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" });
  const reasons = {
    offline: text("\u79BB\u7EBF", "Offline"),
    access: text("\u65E0\u6743\u9650\u6216\u7248\u672C\u4E0D\u652F\u6301", "Access or version unavailable"),
    limit: text("\u5217\u8868\u8FC7\u957F\uFF0C\u8BF7\u5206\u6279\u6574\u7406", "List limit reached"),
    upgrade: text("\u9700\u5347\u7EA7\u4E32\u95E8", "Update Hopper")
  };
  return /* @__PURE__ */ React6.createElement(
    "dialog",
    {
      "data-idle-dialog": "",
      ref,
      "aria-label": title,
      onCancel: (e) => {
        e.preventDefault();
        close();
      },
      onClick: (e) => {
        if (e.target === e.currentTarget) close();
      }
    },
    /* @__PURE__ */ React6.createElement("style", null, reviewCss),
    /* @__PURE__ */ React6.createElement("div", { className: "riPanel" }, /* @__PURE__ */ React6.createElement("header", null, /* @__PURE__ */ React6.createElement("div", null, /* @__PURE__ */ React6.createElement("strong", null, title), !receipt && report && !invalid && /* @__PURE__ */ React6.createElement("span", { className: "riBadge" }, rows.length)), /* @__PURE__ */ React6.createElement("button", { type: "button", "data-idle-close": "", disabled: !!progress, onClick: close, "aria-label": text("\u5173\u95ED", "Close") }, "\xD7")), /* @__PURE__ */ React6.createElement("p", null, text(
      "\u8D85\u8FC7 " + months + " \u4E2A\u6708\u672A\u66F4\u65B0 \xB7 \u5DF2\u6392\u9664\u7F6E\u9876\u3001\u8FD0\u884C\u4E2D\u548C\u7A7A\u767D\u4F1A\u8BDD",
      "Inactive for over " + months + (months === 1 ? " month" : " months") + " \xB7 Excludes pinned, running and blank sessions"
    )), /* @__PURE__ */ React6.createElement("div", { className: "riBody" }, progress ? /* @__PURE__ */ React6.createElement("p", { role: "status" }, text("\u6B63\u5728\u5F52\u6863 ", "Archiving ") + progress.done + " / " + progress.total) : receipt ? /* @__PURE__ */ React6.createElement("div", { role: "status", "data-idle-result": "" }, /* @__PURE__ */ React6.createElement("strong", null, text("\u5DF2\u5F52\u6863 " + receipt.done + " \u4E2A\u4F1A\u8BDD", receipt.done + " archived")), !!receipt.failed.length && /* @__PURE__ */ React6.createElement(React6.Fragment, null, /* @__PURE__ */ React6.createElement("p", null, text(
      receipt.failed.length + " \u4E2A\u672A\u786E\u8BA4\u5F52\u6863\uFF0C\u53EF\u80FD\u6709\u65B0\u6D3B\u52A8\u6216\u8BBE\u5907\u8FDE\u63A5\u5DF2\u53D8\u5316\u3002\u8BF7\u91CD\u65B0\u68C0\u67E5\u3002",
      receipt.failed.length + " unconfirmed. Check activity and access before retrying."
    )), !invalid && receipt.failed.map((r) => /* @__PURE__ */ React6.createElement("p", { key: archiveKey(r) }, r.peer.name || r.peer.id, " \xB7 ", r.title))), /* @__PURE__ */ React6.createElement("p", null, text("\u53EF\u5728\u300C\u7B5B\u9009\u4F1A\u8BDD \u2192 \u4EC5\u663E\u793A\u5DF2\u5F52\u6863\u300D\u4E2D\u6062\u590D\u3002", "Restore from Filter sessions \u2192 Archived only."))) : loading ? /* @__PURE__ */ React6.createElement("p", { role: "status" }, text("\u6B63\u5728\u68C0\u67E5\u5404\u53F0\u8BBE\u5907\u2026", "Checking devices\u2026")) : invalid ? /* @__PURE__ */ React6.createElement("p", { role: "alert" }, text("\u8BA1\u5212\u6216\u8BBE\u5907\u72B6\u6001\u53EF\u80FD\u5DF2\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u68C0\u67E5\u3002", "Schedule or device state may have changed. Check again.")) : report && /* @__PURE__ */ React6.createElement(React6.Fragment, null, !!report.skipped.length && /* @__PURE__ */ React6.createElement("div", { className: "riSkipped" }, text("\u672A\u68C0\u67E5", "Not checked"), " \xB7 ", report.skipped.map(({ peer, reason }) => (peer.name || peer.id) + " (" + (reasons[reason] || text("\u7A0D\u540E\u91CD\u8BD5", "Retry later")) + ")").join("\u3001")), !rows.length && /* @__PURE__ */ React6.createElement("p", null, text("\u5DF2\u68C0\u67E5\u7684\u8BBE\u5907\u6CA1\u6709\u7B26\u5408\u6761\u4EF6\u7684\u4F1A\u8BDD\u3002", "No matching sessions on the devices checked.")), [...groups].map(([id, items]) => {
      const peer = items[0].peer;
      const shown = items.slice(0, limits[id] || 50);
      const all = shown.every((r) => selection.has(r));
      return /* @__PURE__ */ React6.createElement("section", { key: id, "data-idle-device": id }, /* @__PURE__ */ React6.createElement("div", { className: "riHeading" }, /* @__PURE__ */ React6.createElement("i", { style: colors.get(id) }), /* @__PURE__ */ React6.createElement("strong", { title: id }, peer.name || id), /* @__PURE__ */ React6.createElement("small", null, items.length), /* @__PURE__ */ React6.createElement("button", { type: "button", onClick: () => toggle(shown, !all) }, all ? text("\u53D6\u6D88\u5168\u9009", "Deselect shown") : shown.length === items.length ? text("\u5168\u9009\u672C\u7EC4", "Select group") : text("\u5168\u9009\u5DF2\u663E\u793A", "Select shown"))), shown.map((row) => /* @__PURE__ */ React6.createElement("label", { key: archiveKey(row), "data-idle-row": "" }, /* @__PURE__ */ React6.createElement("input", { type: "checkbox", checked: selection.has(row), onChange: (e) => toggle([row], e.target.checked) }), /* @__PURE__ */ React6.createElement("span", null, /* @__PURE__ */ React6.createElement("span", { title: row.title }, row.title || text("\u672A\u547D\u540D\u4F1A\u8BDD", "Untitled")), /* @__PURE__ */ React6.createElement("small", { title: row.workspaceName }, row.workspaceName)), /* @__PURE__ */ React6.createElement("time", { dateTime: new Date(row.updatedAt).toISOString() }, date(row.updatedAt)))), shown.length < items.length && /* @__PURE__ */ React6.createElement("button", { type: "button", onClick: () => limit({ ...limits, [id]: shown.length + 50 }) }, text("\u663E\u793A\u66F4\u591A", "Show more")));
    }))), /* @__PURE__ */ React6.createElement("footer", null, !receipt && !progress && batches > 1 && /* @__PURE__ */ React6.createElement("div", { className: "riBatch", role: "status" }, text(
      "\u5DF2\u9009 " + chosen.length + " \u4E2A\uFF0C\u786E\u8BA4\u540E\u5206 " + batches + " \u6279\u5F52\u6863",
      chosen.length + " selected \xB7 Archive in " + batches + " batches"
    )), /* @__PURE__ */ React6.createElement("button", { type: "button", disabled: loading || !!progress, onClick: () => void scan() }, text("\u91CD\u65B0\u68C0\u67E5", "Check again")), /* @__PURE__ */ React6.createElement("button", { type: "button", disabled: !!progress, onClick: close }, receipt ? text("\u5B8C\u6210", "Done") : text("\u53D6\u6D88", "Cancel")), !receipt && /* @__PURE__ */ React6.createElement(
      "button",
      {
        type: "button",
        "data-idle-confirm": "",
        disabled: !chosen.length || !!progress || invalid || loading,
        onClick: () => void confirm(chosen)
      },
      progress ? text("\u5F52\u6863\u4E2D\u2026", "Archiving\u2026") : text("\u786E\u8BA4\u5F52\u6863", "Archive selected") + " (" + chosen.length + ")"
    )))
  );
}
var reviewCss = `
[data-idle-dialog]{--ri-muted:var(--dsw-alias-label-secondary,GrayText);--ri-line:var(--dsw-alias-border-primary,#8883);--ri-accent:var(--dsw-alias-brand-primary,#397be4);width:min(570px,calc(100vw - 24px));max-width:none;max-height:none;border:1px solid var(--ri-line);border-radius:16px;color:var(--dsw-alias-label-primary,CanvasText);background:var(--dsw-alias-bg-layer-1,Canvas);padding:0;margin:auto;box-shadow:0 20px 72px #0003;font:inherit;font-size:14px}
[data-idle-dialog]::backdrop{background:#12172464}
[data-idle-dialog] .riPanel{display:flex;flex-direction:column;max-height:min(76dvh,710px);min-width:0;padding:14px 18px 0}
[data-idle-dialog] :is(header,footer,.riHeading,label){display:flex;align-items:center;gap:10px}
[data-idle-dialog] header{justify-content:space-between;font-size:17px}
[data-idle-dialog] button{border:none;border-radius:8px;min-height:34px;background:transparent;font:inherit;color:inherit;padding:5px 10px;cursor:pointer}
[data-idle-dialog] button:hover,[data-idle-dialog] label:hover{background:#8881}
[data-idle-dialog] button:disabled{opacity:.5;cursor:default}
[data-idle-dialog] header button{font-size:21px}
[data-idle-dialog] .riBody{overflow:auto;overscroll-behavior:contain;min-height:0;padding-bottom:12px}
[data-idle-dialog] :is(p,small,time,.riSkipped){font-size:12px;color:var(--ri-muted);line-height:1.55;margin:3px 0 10px}
[data-idle-dialog] :is(small,time){margin:0;display:block;white-space:nowrap}
[data-idle-dialog] .riSkipped{background:#8881;padding:8px;border-radius:8px;overflow-wrap:anywhere}
[data-idle-dialog] .riHeading{background:var(--dsw-alias-bg-layer-1,Canvas);border-bottom:1px solid var(--ri-line);position:sticky;top:0;padding:4px 2px}
[data-idle-dialog] .riHeading strong,[data-idle-dialog] label span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
[data-idle-dialog] .riHeading button{margin-left:auto;color:var(--ri-accent);font-size:12px}
[data-idle-dialog] .riHeading i{background:var(--rm-light);width:8px;height:8px;border-radius:50%;flex-shrink:0}
[data-idle-dialog] label{cursor:pointer;padding:8px 6px;border-radius:8px}
[data-idle-dialog] label>span{min-width:0;flex:1}
[data-idle-dialog] input{accent-color:var(--ri-accent);height:17px;width:17px;flex:none}
[data-idle-dialog] .riBadge{font-size:12px;border-radius:10px;padding:2px 7px;background:#8882;margin-left:9px}
[data-idle-dialog] footer{gap:5px;flex-wrap:wrap;justify-content:flex-end;padding:12px 0;border-top:1px solid var(--ri-line);font-size:13px}
[data-idle-dialog] footer button:first-of-type{margin-right:auto}
[data-idle-dialog] .riBatch{flex-basis:100%;font-size:12px;color:var(--ri-muted);padding:0 0 4px}
[data-idle-dialog] button[data-idle-confirm]{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary,CanvasText));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-layer-1,Canvas));-webkit-text-fill-color:currentColor;font-weight:600;white-space:nowrap;touch-action:manipulation}
[data-idle-dialog] button[data-idle-confirm]:disabled{opacity:1;color:var(--ri-muted);background:var(--dsw-alias-button-primary-dimmed,#8882)}
[data-idle-dialog] button[data-idle-confirm]:enabled:active{opacity:.82}
@media(pointer:coarse){[data-idle-dialog] button{min-height:44px}}
@media(max-width:480px){[data-idle-dialog] .riPanel{padding:10px 12px 0;max-height:88dvh}[data-idle-dialog] button{min-height:44px;padding-inline:7px}[data-idle-dialog] label{gap:6px;padding-inline:0}}
`;

// client/batch-archive.jsx
var React7 = __toESM(require("react"), 1);

// client/archive-drag.js
function rangeSelection(before, rows, anchor, end) {
  const next = new Set(before);
  const remove = before.has(rows[anchor]);
  for (let i = Math.min(anchor, end); i <= Math.max(anchor, end); i++) {
    if (remove) next.delete(rows[i]);
    else next.add(rows[i]);
  }
  return next;
}
function scrollParent(root) {
  for (let node = root.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement;
}
function beginArchiveDrag(event, keys, setKeys, gesture) {
  if (event.pointerType !== "mouse" || event.button !== 0 || !event.isPrimary) return;
  const start = event.currentTarget;
  const root = start.closest("[data-relay-index]");
  const { pointerId, clientY: origin } = event;
  const nodes = [...root.querySelectorAll("[data-archive-key]")];
  const anchor = nodes.indexOf(start);
  if (anchor < 0) return;
  const ids = nodes.map((node) => node.dataset.archiveKey);
  const scroller = scrollParent(root);
  const control = new AbortController();
  const listen = (type, fn) => window.addEventListener(type, fn, { capture: true, signal: control.signal });
  let y = origin, frame, box, last = -1;
  const stop = (cancel) => {
    control.abort();
    cancelAnimationFrame(frame);
    gesture.current.cancel = null;
    if (!box) return;
    box.remove();
    if (cancel) setKeys(keys);
  };
  gesture.current.cancel = () => stop(true);
  const draw = () => {
    if (!start.isConnected) return stop(true);
    if (nodes.some((node) => !node.isConnected)) return stop(true);
    let end = anchor;
    const direction = y < start.getBoundingClientRect().top ? -1 : 1;
    while (nodes[end + direction]) {
      const rect = nodes[end + direction].getBoundingClientRect();
      if (direction > 0 ? y < rect.top : y > rect.bottom) break;
      end += direction;
    }
    if (end === last) return;
    last = end;
    const top = nodes[Math.min(anchor, end)].getBoundingClientRect().top;
    const bottom = nodes[Math.max(anchor, end)].getBoundingClientRect().bottom;
    box.style.top = top - root.getBoundingClientRect().top + "px";
    box.style.height = bottom - top + "px";
    setKeys(rangeSelection(keys, ids, anchor, end));
  };
  const tick = () => {
    const toolbar = root.querySelector(".rmBatch");
    if (!toolbar || !root.isConnected) return stop(true);
    const viewport = scroller === document.scrollingElement ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
    const top = Math.max(viewport.top, toolbar.getBoundingClientRect().bottom);
    const speed = y < top + 24 ? -10 : y > viewport.bottom - 24 ? 10 : 0;
    if (speed) scroller.scrollTop += speed;
    if (!control.signal.aborted) frame = requestAnimationFrame(tick);
  };
  scroller.addEventListener("scroll", () => {
    if (box) draw();
  }, { signal: control.signal });
  if (scroller === document.scrollingElement) listen("scroll", () => {
    if (box) draw();
  });
  listen("pointermove", (e) => {
    if (e.pointerId !== pointerId) return;
    if (!(e.buttons & 1)) return stop(true);
    y = e.clientY;
    if (!box) {
      if (Math.abs(y - origin) < 5) return;
      gesture.current.dragged = true;
      start.setPointerCapture(pointerId);
      box = document.createElement("div");
      box.className = "rmMarquee";
      root.appendChild(box);
      frame = requestAnimationFrame(tick);
    }
    draw();
  });
  listen("pointerup", (e) => {
    if (e.pointerId === pointerId) stop(false);
  });
  listen("pointercancel", (e) => {
    if (e.pointerId === pointerId) stop(true);
  });
  listen("keydown", (e) => {
    if (e.key === "Escape") stop(true);
  });
  listen("blur", (e) => {
    if (e.target === window) stop(true);
  });
}

// client/batch-archive.jsx
function useBatchArchive(index, context, text, setStatus) {
  const [keys, setKeys] = React7.useState(null);
  const [progress, setProgress] = React7.useState(null);
  const gesture = React7.useRef({});
  const generation2 = React7.useRef(0);
  React7.useEffect(() => {
    setKeys(null);
    return () => {
      gesture.current.cancel?.();
      generation2.current++;
    };
  }, [index, context]);
  const visible = [];
  function entry(row, title, name2) {
    const allowed2 = canArchive(row);
    if (allowed2) visible.push(row);
    if (!keys) return null;
    const key = archiveKey(row);
    const label = [name2, row.workspaceName, title].filter(Boolean).join(" / ");
    return /* @__PURE__ */ React7.createElement(
      "label",
      {
        key,
        className: "rmCheck",
        title: label,
        "data-archive-key": allowed2 && !progress ? key : void 0,
        onPointerDown: (e) => {
          gesture.current.dragged = false;
          if (allowed2 && !progress) beginArchiveDrag(e, keys, setKeys, gesture);
        },
        onClickCapture: (e) => {
          if (gesture.current.dragged && e.detail) {
            e.preventDefault();
            e.stopPropagation();
          }
        }
      },
      /* @__PURE__ */ React7.createElement(
        "input",
        {
          type: "checkbox",
          disabled: !allowed2 || !!progress,
          checked: allowed2 && keys.has(key),
          "aria-label": label,
          onChange: (e) => {
            const next = new Set(keys);
            if (e.target.checked) next.add(key);
            else next.delete(key);
            setKeys(next);
          }
        }
      ),
      /* @__PURE__ */ React7.createElement("span", { className: "rmTitle" }, title),
      /* @__PURE__ */ React7.createElement("small", null, name2)
    );
  }
  function action() {
    if (keys || progress) return null;
    return { disabled: !visible.length, start: () => {
      if (!visible.length) return;
      setKeys(/* @__PURE__ */ new Set());
      setStatus("");
    } };
  }
  function toolbar() {
    if (progress) return /* @__PURE__ */ React7.createElement("div", { className: "rmBatch", "data-selecting": "", role: "status" }, text("\u6B63\u5728\u5F52\u6863", "Archiving"), " ", progress.done, "/", progress.total);
    if (!keys) return null;
    const selected = visible.filter((row) => keys.has(archiveKey(row)));
    const total = selected.length;
    const all = total > 0 && total === visible.length;
    async function archive() {
      if (!total || !window.confirm(text(
        "\u5F52\u6863\u9009\u4E2D\u7684 " + total + " \u4E2A\u4F1A\u8BDD\uFF1F\u53EF\u5728\u300C\u4EC5\u663E\u793A\u5DF2\u5F52\u6863\u300D\u4E2D\u6062\u590D\u3002",
        "Archive " + total + " selected sessions? Restore them under Archived only."
      ))) return;
      const start = generation2.current;
      setStatus("");
      setProgress({ done: 0, total });
      try {
        const failed = await index.archiveMany(selected, (done) => setProgress({ done, total }));
        if (start !== generation2.current) return;
        const count = total - failed.length;
        setKeys(failed.length ? new Set(failed.map(archiveKey)) : null);
        setStatus(text("\u5DF2\u5F52\u6863 " + count + " \u4E2A\u4F1A\u8BDD", count + " archived") + (failed.length ? text(
          "\uFF0C" + failed.length + " \u4E2A\u672A\u5B8C\u6210\uFF0C\u8BF7\u68C0\u67E5\u8FD0\u884C\u72B6\u6001\u6216\u8FDE\u63A5\u540E\u91CD\u8BD5\u3002",
          ". " + failed.length + " failed. Check session and connection status before retrying."
        ) : ""));
      } finally {
        setProgress(null);
      }
    }
    return /* @__PURE__ */ React7.createElement("div", { className: "rmBatch", "data-selecting": "" }, /* @__PURE__ */ React7.createElement("span", { className: "rmDragHint" }, text("\u62D6\u52A8\u6846\u9009\uFF0C\u4ECE\u5DF2\u9009\u884C\u62D6\u52A8\u53EF\u53D6\u6D88\u9009\u62E9", "Drag to select. Drag from a checked row to deselect.")), /* @__PURE__ */ React7.createElement("button", { type: "button", disabled: !visible.length, onClick: () => setKeys(new Set(all ? [] : visible.map(archiveKey))) }, all ? text("\u6E05\u7A7A\u9009\u62E9", "Clear") : text("\u5168\u9009\u53EF\u89C1", "Select visible")), /* @__PURE__ */ React7.createElement("button", { type: "button", disabled: !total, onClick: archive }, text("\u5F52\u6863", "Archive"), " (", total, ")"), /* @__PURE__ */ React7.createElement("button", { type: "button", onClick: () => setKeys(null) }, text("\u53D6\u6D88", "Cancel")));
  }
  return { entry, action, toolbar };
}

// client/session-order.js
var names = new Intl.Collator(void 0, { numeric: true, sensitivity: "base" });
var compareLabels = (a, b) => names.compare(a || "", b || "");
var modes = /* @__PURE__ */ new Set(["updated", "manual", "oldest", "title", "workspace"]);
var keyFor = (scope) => (scope || "dsh-relay.session-list") + ".order";
var rowKey = (row) => JSON.stringify([row.peer.id, row.workspaceId, row.id]);
function nativeView(storage) {
  try {
    return JSON.parse((storage || window.localStorage).getItem("dsh.workspace.view.v5")) || {};
  } catch {
    return {};
  }
}
function nativeArchiveFilter(storage) {
  const value = nativeView(storage).archivedFilter;
  return value === "only" ? "archived" : value === "show" ? "all" : "active";
}
function orderPreference(scope, storage) {
  const native = nativeView(storage);
  const fallback = native.orderBy === "manual" ? "manual" : "updated";
  try {
    const saved = JSON.parse((storage || window.localStorage).getItem(keyFor(scope)));
    if (modes.has(saved?.mode)) return { mode: saved.mode, keys: Array.isArray(saved.keys) ? saved.keys : [] };
  } catch {
  }
  return { mode: fallback, keys: [] };
}
function saveOrder(scope, mode, keys, storage) {
  try {
    (storage || window.localStorage).setItem(keyFor(scope), JSON.stringify({ mode, keys }));
  } catch {
  }
}
function sortRows(rows, order) {
  const mode = order?.mode || order;
  return [...rows].sort((a, b) => {
    const pins = Number(b.pinned === true) - Number(a.pinned === true);
    if (pins) return pins;
    if (a.pinned && b.pinned && mode === "updated") {
      const rank = (a.pinRank ?? Infinity) - (b.pinRank ?? Infinity);
      if (rank) return rank;
    }
    const recent = (b.updatedAt || 0) - (a.updatedAt || 0);
    if (mode === "oldest") return -recent;
    if (mode === "title") return compareLabels(a.title, b.title) || recent;
    if (mode === "workspace") return compareLabels(a.workspaceName, b.workspaceName) || recent;
    if (mode === "manual" && order.ranks) {
      return (order.ranks.get(rowKey(a)) ?? Infinity) - (order.ranks.get(rowKey(b)) ?? Infinity) || recent;
    }
    return recent;
  });
}
function manualKeys(rows, saved = [], view = {}) {
  const sorted = sortRows(rows, "updated");
  const keys = sorted.map(rowKey);
  if (saved.length) {
    const available = new Set(keys);
    return [...saved.filter((key) => available.delete(key)), ...available];
  }
  const accounts = view.sessionOrderByAccount;
  if (!accounts) return keys;
  const local = /* @__PURE__ */ new Map();
  sorted.forEach((row, i) => {
    if (!row.peer.local) return;
    const group2 = view.groupBy === "flat" ? "__flat_session_order__" : row.workspaceId;
    if (!local.has(group2)) local.set(group2, []);
    local.get(group2).push(i);
  });
  for (const [group2, indices] of local) {
    if (!Array.isArray(accounts[group2])) continue;
    const ranks = new Map(accounts[group2].map((id, i) => [id, i]));
    const rank = (i) => ranks.get(sorted[i].id) ?? Infinity;
    const positions = [...indices].sort((a, b) => rank(a) - rank(b));
    indices.forEach((i, n) => {
      keys[i] = rowKey(sorted[positions[n]]);
    });
  }
  return keys;
}
function moveKey(keys, from, to, before) {
  if (from === to || !keys.includes(from) || !keys.includes(to)) return keys;
  const next = keys.filter((k) => k !== from);
  next.splice(next.indexOf(to) + (before ? 0 : 1), 0, from);
  return next;
}
function moveWithinVisible(saved, visible, from, to, before) {
  const moved = moveKey(visible, from, to, before);
  if (moved === visible) return saved;
  const present = new Set(visible);
  const all = /* @__PURE__ */ new Set([...saved, ...visible]);
  let i = 0;
  return Array.from(all, (key) => present.has(key) ? moved[i++] : key);
}
var choices = [
  ["group", "workspace"],
  ["group", "workspace-tree"],
  ["group", "flat"],
  ["order", "manual"],
  ["order", "updated"],
  ["filter", "active"],
  ["filter", "all"],
  ["filter", "archived"]
];
function nativeChoice(labels, index) {
  if (labels.length !== choices.length || !choices[index]) return null;
  if (!/^(按工作区树|Workspace Tree)$/i.test(labels[1]) || !/^(手动排序|Manual)$/i.test(labels[3]) || !/^(最近更新|Last updated)$/i.test(labels[4])) return null;
  return choices[index];
}

// client/workspace-groups.js
function workspaceGroups(groups, orderedRows, order) {
  const catalog = /* @__PURE__ */ new Map();
  const keyFor2 = (peer, id) => JSON.stringify([peer.id, peer.instance, id]);
  for (const group2 of groups) {
    const { peer } = group2;
    if (group2.error || !peer.online || !peer.capable || !peer.local && peer.mutual === false) continue;
    const byName = /* @__PURE__ */ new Map();
    for (const workspace of group2.workspaces || []) {
      if (!workspace?.id) continue;
      const key = keyFor2(peer, workspace.id);
      if (catalog.has(key)) continue;
      const name2 = workspace.name || workspace.id;
      const entry = { key, peer, workspace, label: name2, rows: [], loading: group2.loading, hasMore: !!group2.next };
      catalog.set(key, entry);
      if (!byName.has(name2)) byName.set(name2, []);
      byName.get(name2).push(entry);
    }
    for (const sameName of byName.values()) {
      if (sameName.length > 1) sameName.forEach((entry, i) => {
        entry.label += " \xB7 " + (i + 1);
      });
    }
  }
  const result = [];
  for (const row of orderedRows) {
    const entry = catalog.get(keyFor2(row.peer, row.workspaceId));
    if (!entry) continue;
    if (!entry.rows.length) result.push(entry);
    entry.rows.push(row);
  }
  for (const entry of catalog.values()) if (!entry.rows.length) result.push(entry);
  if (order === "workspace") result.sort((a, b) => compareLabels(a.workspace.name || a.workspace.id, b.workspace.name || b.workspace.id) || compareLabels(a.peer.name || a.peer.id, b.peer.name || b.peer.id));
  return result;
}

// client/session-sort.jsx
var React8 = __toESM(require("react"), 1);
function useSessionSort(scope, area, active, rows = []) {
  const [pref, setPref] = React8.useState(() => ({ scope, ...orderPreference(scope) }));
  const current = pref.scope === scope ? pref : orderPreference(scope);
  const memo = React8.useRef(null);
  const drag = React8.useRef(null);
  const save = (mode, keys2 = []) => {
    saveOrder(scope, mode, keys2);
    setPref({ scope, mode, keys: keys2 });
  };
  const choose = (mode) => {
    const keys2 = mode === "manual" && !current.keys.length ? manualKeys(rows, [], nativeView()) : current.keys;
    save(mode, keys2);
  };
  if (current.mode !== "manual" || !active || !area) return [current.mode, choose];
  if (memo.current?.rows !== rows || memo.current?.saved !== current.keys) {
    const keys2 = manualKeys(rows, current.keys, current.keys.length ? {} : nativeView());
    const ranks2 = new Map(keys2.map((id, i) => [id, i]));
    memo.current = { rows, saved: current.keys, keys: keys2, ranks: ranks2 };
  }
  const { keys, ranks } = memo.current;
  const move = (from, to, before) => {
    const next = moveWithinVisible(current.keys, keys, from, to, before);
    if (next !== current.keys) save("manual", next);
  };
  return [{ mode: "manual", ranks, drag, move }, choose];
}
function SortableSession({ row, order, text, children }) {
  if (order?.mode !== "manual") return Array.isArray(children) ? children[0] : children;
  const id = rowKey(row);
  const compatible = (from, to) => from && to && from !== to && from.parentElement === to.parentElement && from.dataset.rmPinned === to.dataset.rmPinned && to.hasAttribute("data-rm-move-row");
  const step2 = (item, up) => {
    const neighbor = up ? item.previousElementSibling : item.nextElementSibling;
    if (compatible(item, neighbor)) order.move(id, neighbor.dataset.rmMoveRow, up);
  };
  const arrow = (up) => {
    const title = text(up ? "\u4E0A\u79FB" : "\u4E0B\u79FB", up ? "Move up" : "Move down");
    return /* @__PURE__ */ React8.createElement(
      "button",
      {
        type: "button",
        "data-rm-move": up ? "up" : "down",
        "aria-label": title + " \xB7 " + row.title,
        title: title + " (Alt + " + (up ? "\u2191" : "\u2193") + ")",
        style: { padding: "2px 4px", justifyContent: "center" },
        onClick: (event) => step2(event.currentTarget.parentElement, up)
      },
      /* @__PURE__ */ React8.createElement(
        "svg",
        {
          width: "13",
          height: "13",
          viewBox: "0 0 16 16",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "1.75",
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true"
        },
        /* @__PURE__ */ React8.createElement("path", { d: up ? "M3 10L8 5l5 5" : "M3 6l5 5 5-5" })
      )
    );
  };
  return /* @__PURE__ */ React8.createElement(
    "div",
    {
      "data-rm-move-row": id,
      "data-rm-pinned": row.pinned ? "1" : "0",
      draggable: true,
      style: { display: "flex", alignItems: "center" },
      onKeyDown: (event) => {
        if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        step2(event.currentTarget, event.key === "ArrowUp");
      },
      onDragStart: (event) => {
        order.drag.current = event.currentTarget;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", "");
      },
      onDragOver: (event) => {
        if (compatible(order.drag.current, event.currentTarget)) event.preventDefault();
      },
      onDrop: (event) => {
        const item = event.currentTarget;
        const from = order.drag.current;
        order.drag.current = null;
        if (!compatible(from, item)) return;
        event.preventDefault();
        const rect = item.getBoundingClientRect();
        order.move(from.dataset.rmMoveRow, id, event.clientY < rect.top + rect.height / 2);
      },
      onDragEnd: () => {
        order.drag.current = null;
      }
    },
    children,
    arrow(true),
    arrow(false)
  );
}

// client/workspace-menu.jsx
var React9 = __toESM(require("react"), 1);
var import_client = require("@deepseek-ai/dsh-client-ui-primitives/client");
var paths2 = {
  machines: "M4 4h16a2 2 0 0 1 2 2v10H2V6a2 2 0 0 1 2-2ZM12 16v4M7 20h10",
  oldest: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2",
  title: "M4 18 9 5l5 13M6 14h6M16 9h5M16 13h4M16 17h3",
  workspace: "M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v10H2zM2 10h20"
};
function options(text) {
  return {
    group: { machines: text("\u6309\u673A\u5668", "By device"), workspaces: text("\u6309\u5DE5\u4F5C\u533A", "By workspace"), flat: text("\u5355\u5217\u8868", "In one list") },
    order: {
      manual: text("\u624B\u52A8\u6392\u5E8F", "Manual"),
      updated: text("\u6700\u8FD1\u66F4\u65B0", "Last updated"),
      oldest: text("\u6700\u65E9\u66F4\u65B0", "Oldest first"),
      title: text("\u4F1A\u8BDD\u6807\u9898", "Session title"),
      workspace: text("\u5DE5\u4F5C\u533A\u540D", "Workspace name")
    },
    filter: { active: text("\u9690\u85CF\u5DF2\u5F52\u6863", "Hide archived"), all: text("\u5168\u90E8\u5BF9\u8BDD\uFF08\u663E\u793A\u5DF2\u5F52\u6863\uFF09", "Show archived"), archived: text("\u4EC5\u663E\u793A\u5DF2\u5F52\u6863", "Archived only") }
  };
}
function extend(menu, trigger, read) {
  const buttons = [...menu.querySelectorAll('button[role="menuitem"]')];
  const labels = buttons.map((b) => b.textContent.trim());
  const choices2 = buttons.map((_, i) => nativeChoice(labels, i));
  const viewport = buttons[0]?.parentElement?.parentElement;
  const sample = buttons.find((b) => !b.querySelector(":scope > svg"));
  const check = menu.querySelector('button > svg[data-icon*="check"]');
  if (!buttons.length || !choices2.every(Boolean) || !check || !sample || !buttons.every((b) => b.parentElement.parentElement === viewport) || sample.querySelectorAll(":scope > span").length !== 2) return null;
  const dividers = viewport.querySelectorAll(':scope > [role="separator"]');
  if (dividers.length !== 2) return null;
  const { mode, order, filter, text } = read();
  const active = mode !== "native";
  const names2 = options(text);
  const current = { group: mode, order, filter };
  const additions = [];
  const actions = /* @__PURE__ */ new Map();
  const mark = (button, kind, key) => {
    button.dataset.rmChoice = kind + "-" + key;
    const checked = current[kind] === key;
    button.setAttribute("aria-current", String(checked));
    const original = button.querySelector(":scope > svg");
    if (checked && !original) {
      const icon = check.cloneNode(true);
      icon.style.removeProperty("display");
      button.append(icon);
      additions.push(icon);
    } else if (!checked && original) {
      original.style.display = "none";
    }
  };
  const insert = (kind, key, before) => {
    const wrap = sample.parentElement.cloneNode(false);
    const button = sample.cloneNode(false);
    const [icon, label] = Array.from(sample.children, (el) => el.cloneNode(false));
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = document.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("stroke-linecap", "round");
    path.setAttribute("d", paths2[key]);
    svg.append(path);
    icon.append(svg);
    label.textContent = names2[kind][key];
    button.append(icon, label);
    wrap.append(button);
    before.before(wrap);
    additions.push(wrap);
    actions.set(button, [kind, key, true]);
    mark(button, kind, key);
  };
  buttons.forEach((button, i) => {
    const [kind, value] = choices2[i];
    const key = kind !== "group" ? value : value === "workspace" ? "workspaces" : value === "workspace-tree" ? "native" : value;
    if (active) mark(button, kind, key);
    if (active || kind === "order") actions.set(button, [kind, key, false]);
  });
  insert("group", "machines", buttons[0].parentElement);
  if (active) for (const key of ["oldest", "title", "workspace"]) insert("order", key, dividers[1]);
  const select = (event) => {
    const button = event.target.closest?.("button");
    const action = actions.get(button);
    if (!action || button.disabled || button.getAttribute("aria-disabled") === "true") return;
    const [kind, key, added] = action;
    read().pick(kind, key);
    if (added && trigger.isConnected) {
      trigger.click();
      trigger.focus({ preventScroll: true });
    }
  };
  menu.addEventListener("click", select, true);
  return () => {
    menu.removeEventListener("click", select, true);
    for (const el of additions) el.remove();
    for (const button of buttons) if (button.hasAttribute("data-rm-choice")) {
      button.removeAttribute("data-rm-choice");
      button.removeAttribute("aria-current");
      button.querySelector(":scope > svg")?.style.removeProperty("display");
    }
  };
}
function useViewMenu(button, area, view) {
  const latest2 = React9.useRef(view);
  latest2.current = view;
  const [fallback, setFallback] = React9.useState(false);
  React9.useLayoutEffect(() => {
    const header = button.current?.closest("[data-sidebar-workspace-header]");
    if (!area || !header) return;
    const trigger = header.querySelector('button[aria-label="\u89C6\u56FE\u9009\u9879"],button[aria-label="View options" i]') || header.querySelector('[data-icon*="sliders-two"]')?.closest("button");
    if (!trigger) {
      setFallback(true);
      return;
    }
    let popup, dispose;
    const observer = new MutationObserver((records) => {
      if (popup && !popup.isConnected) {
        dispose?.();
        popup = dispose = null;
      }
      for (const record of records) for (const menu of record.addedNodes) {
        if (popup || !menu.matches?.('[role="menu"]')) continue;
        const anchor = trigger.closest('[style*="anchor-name"]')?.style.anchorName;
        if (!anchor || menu.style.positionAnchor !== anchor) continue;
        popup = menu;
        dispose = extend(menu, trigger, () => latest2.current);
        setFallback(!dispose);
      }
    });
    observer.observe(document.body, { childList: true });
    setFallback(!trigger.closest('[style*="anchor-name"]')?.style.anchorName);
    return () => {
      observer.disconnect();
      dispose?.();
    };
  }, [area, button]);
  return fallback;
}
function WorkspaceMenu({ button, area, busy, text, mode, order, filter, group: group2, sort, archive, batch, review, manage, settingsIcon }) {
  const [open, setOpen] = React9.useState(false);
  const active = mode !== "native";
  const pick = (kind, key) => ({ group: group2, order: sort, filter: archive })[kind](key);
  const fallback = useViewMenu(button, area, { mode, order, filter, text, pick });
  const label = text("\u66F4\u591A\u4F1A\u8BDD\u9009\u9879", "More session options");
  const items = [];
  const selectedIds = [];
  if (area && fallback) {
    const names2 = options(text);
    for (const [kind, title, selected] of [
      ["group", text("\u5206\u7EC4\u65B9\u5F0F", "Group by"), mode],
      ["order", text("\u6392\u5E8F\u65B9\u5F0F", "Sort by"), order],
      ["filter", text("\u7B5B\u9009\u4F1A\u8BDD", "Filter sessions"), filter]
    ]) {
      if (!active && kind !== "group") continue;
      selectedIds.push(kind + ":" + selected);
      items.push({ type: "label", id: kind, text: title });
      for (const [key, label2] of Object.entries(names2[kind])) items.push({ id: kind + ":" + key, label: label2 });
    }
    items.push({ type: "separator", id: "tools" });
  }
  if (review) items.push({ id: "idle", label: text("\u5F52\u6863\u63D0\u9192", "Archive reminders"), icon: /* @__PURE__ */ React9.createElement(Icon, { name: "archive" }) });
  if (batch) items.push({ id: "batch", label: text("\u6279\u91CF\u5F52\u6863", "Bulk archive"), icon: /* @__PURE__ */ React9.createElement(Icon, { name: "archive" }), disabled: batch.disabled });
  if (area) items.push({
    id: "toggle",
    label: active ? text("\u4EC5\u770B\u672C\u673A\u4F1A\u8BDD", "Local sessions only") : text("\u6309\u673A\u5668\u67E5\u770B\u4F1A\u8BDD", "View by device"),
    icon: /* @__PURE__ */ React9.createElement("svg", { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.7", "aria-hidden": "true" }, /* @__PURE__ */ React9.createElement("path", { d: paths2.machines }))
  });
  items.push({ id: "settings", label: text("\u8BBE\u5907\u7BA1\u7406", "Device management"), icon: settingsIcon });
  const select = (id) => {
    setOpen(false);
    if (id === "settings") return manage();
    if (id === "idle") return review?.();
    if (id === "batch") return batch?.start();
    if (id === "toggle") return group2(active ? "native" : "machines");
    const [kind, key] = id.split(":");
    if (key) pick(kind, key);
  };
  return /* @__PURE__ */ React9.createElement(
    import_client.Menu,
    {
      dense: true,
      portal: true,
      align: "end",
      open,
      onClose: () => setOpen(false),
      onSelect: select,
      items,
      selectedIds,
      listClassName: "rmWorkspaceMenu",
      anchor: /* @__PURE__ */ React9.createElement(
        "button",
        {
          type: "button",
          ref: button,
          disabled: !!busy,
          "aria-label": label,
          title: label,
          "aria-expanded": open,
          "aria-haspopup": "menu",
          "data-rm-more": "",
          onClick: () => setOpen((value) => !value)
        },
        /* @__PURE__ */ React9.createElement(Icon, { name: "menu" })
      )
    }
  );
}

// client/session-desk.jsx
var React11 = __toESM(require("react"), 1);

// client/session-tabs.jsx
var React10 = __toESM(require("react"), 1);
function step(event, items, current) {
  const count = items.length;
  if (!count || event.altKey || event.ctrlKey || event.metaKey) return;
  const next = {
    ArrowLeft: (current + count - 1) % count,
    ArrowRight: (current + 1) % count,
    ArrowUp: (current + count - 1) % count,
    ArrowDown: (current + 1) % count,
    Home: 0,
    End: count - 1
  }[event.key];
  if (next === void 0) return;
  event.preventDefault();
  event.stopPropagation();
  items[next].focus();
  return next;
}
function PinIcon({ style }) {
  return /* @__PURE__ */ React10.createElement(
    "svg",
    {
      className: "rdPinIcon",
      style,
      width: "16",
      height: "16",
      viewBox: "0 0 24 24",
      "aria-hidden": "true",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      strokeLinejoin: "round"
    },
    /* @__PURE__ */ React10.createElement("path", { d: "M8 4h8l-1 7 3 3v1H6v-1l3-3z" }),
    /* @__PURE__ */ React10.createElement("path", { d: "M12 15v6" })
  );
}
function shouldCloseTab(tab, index, anchor, which) {
  if (tab.pending) return false;
  if (which === "one" || which === "duplicate") return index === anchor;
  if (tab.pinned) return false;
  return which === "all" || which === "others" && index !== anchor || which === "left" && index < anchor || which === "right" && index > anchor;
}
function CloseMenu({ anchor, tabs, text, onClose, onTogglePin, dismiss }) {
  const menu = React10.useRef(null);
  const index = tabs.findIndex((p2) => p2.key === anchor.key);
  const p = index < 0 ? null : tabs[index];
  const disabled = (which) => !tabs.some((t, i) => shouldCloseTab(t, i, index, which));
  const pinLabel = p?.pinned ? text("\u53D6\u6D88\u56FA\u5B9A", "Unpin Tab") : text("\u56FA\u5B9A\u6807\u7B7E", "Pin Tab");
  const actions = [
    ["pin", pinLabel, !p || !onTogglePin],
    ["one", text("\u5173\u95ED", "Close"), disabled("one")],
    ["others", text("\u5173\u95ED\u5176\u4ED6", "Close Others"), disabled("others")],
    ["left", text("\u5173\u95ED\u5DE6\u4FA7", "Close to the Left"), disabled("left")],
    ["right", text("\u5173\u95ED\u53F3\u4FA7", "Close to the Right"), disabled("right")],
    ["all", text("\u5168\u90E8\u5173\u95ED", "Close All"), disabled("all")]
  ];
  React10.useLayoutEffect(() => {
    const el = menu.current;
    if (!el || index < 0) {
      dismiss();
      return;
    }
    el.style.left = Math.max(6, Math.min(anchor.x, window.innerWidth - el.offsetWidth - 6)) + "px";
    el.style.top = Math.max(6, Math.min(anchor.y, window.innerHeight - el.offsetHeight - 6)) + "px";
    el.querySelector("button:enabled")?.focus({ preventScroll: true });
    const outside = (e) => {
      if (!el.contains(e.target)) dismiss();
    };
    const stop = () => dismiss();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    window.addEventListener("blur", stop);
    window.addEventListener("resize", stop);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("blur", stop);
      window.removeEventListener("resize", stop);
    };
  }, [anchor, index]);
  if (index < 0) return null;
  return /* @__PURE__ */ React10.createElement(
    "div",
    {
      ref: menu,
      className: "rdTabMenu",
      role: "menu",
      "aria-label": text("\u6807\u7B7E\u64CD\u4F5C", "Tab actions"),
      onContextMenu: (e) => e.preventDefault(),
      onKeyDown: (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          dismiss();
          anchor.button?.focus();
        } else {
          const items = Array.from(menu.current.querySelectorAll("button:enabled"));
          step(e, items, items.indexOf(e.target));
        }
      }
    },
    actions.map(([which, label, disabled2]) => /* @__PURE__ */ React10.createElement(
      "button",
      {
        key: which,
        type: "button",
        role: "menuitem",
        tabIndex: -1,
        "data-tab-close": which === "pin" ? void 0 : which,
        "data-tab-pin": which === "pin" ? "" : void 0,
        disabled: disabled2,
        onClick: () => {
          dismiss();
          if (which === "pin") {
            onTogglePin(anchor.key);
          } else onClose(anchor.key, which);
        }
      },
      label
    ))
  );
}
function SessionTabs({ tabs, active, split, onActivate, onClose, onSplit, onTogglePin, text, colors, switching }) {
  const strip = React10.useRef(null);
  const [menu, setMenu] = React10.useState(null);
  const restoreFocus = React10.useRef(null);
  const toggle = (key) => {
    restoreFocus.current = key;
    onTogglePin(key);
  };
  const current = tabs.findIndex((p) => p.key === active);
  const idle = switching || current < 0;
  const title = (p) => (p.name || p.target || text("\u672C\u673A", "Local")) + " \xB7 " + p.title;
  const pinnedBadge = text("\u5DF2\u56FA\u5B9A", "Pinned");
  const pinnedTitle = (p) => title(p) + " \xB7 " + pinnedBadge;
  const splitLabel = split ? text("\u5408\u5E76\u4E3A\u6807\u7B7E", "Merge into Tabs") : text("\u5411\u53F3\u62C6\u5206", "Split Right");
  const closeLabel = text("\u5173\u95ED\u6807\u7B7E", "Close Tab");
  const pinLabel = text("\u56FA\u5B9A\u6807\u7B7E", "Pin Tab");
  const unpinLabel = text("\u53D6\u6D88\u56FA\u5B9A", "Unpin Tab");
  const dismissMenu = () => {
    if (menu) setMenu(null);
  };
  const pinnedCount = tabs.filter((p) => p.pinned).length;
  React10.useLayoutEffect(() => {
    if (restoreFocus.current === null) return;
    const index = tabs.findIndex((p) => p.key === restoreFocus.current);
    restoreFocus.current = null;
    strip.current?.querySelectorAll(".rdTabLabel")[index]?.focus({ preventScroll: true });
  }, [tabs]);
  React10.useLayoutEffect(() => {
    const tab = strip.current?.querySelectorAll(".rdTab")[current];
    const scroller = tab?.parentElement;
    if (!tab || !scroller || idle) return;
    const visible = scroller.getBoundingClientRect(), box = tab.getBoundingClientRect();
    if (box.left < visible.left) scroller.scrollLeft += box.left - visible.left;
    else if (box.right > visible.right) scroller.scrollLeft += box.right - visible.right;
  }, [current, active, idle, tabs.length, pinnedCount, tabs[current]?.title]);
  const show = (event, p, button) => {
    event.preventDefault();
    event.stopPropagation();
    const box = button.getBoundingClientRect();
    const pointer = event.type === "contextmenu" && (event.clientX || event.clientY);
    setMenu({ key: p.key, button, x: pointer ? event.clientX : box.left, y: pointer ? event.clientY : box.bottom });
  };
  const renderTab = (p, i) => {
    const selected = !idle && i === current;
    const close = () => {
      if (!p.pending) onClose(p.key, "one");
    };
    const label = p.pinned ? pinnedTitle(p) : title(p);
    return /* @__PURE__ */ React10.createElement(
      "div",
      {
        className: "rdTab",
        key: p.key,
        "data-pinned": p.pinned ? "true" : void 0,
        "data-active": selected || void 0,
        onContextMenu: (e) => show(e, p, e.currentTarget.firstElementChild),
        onMouseDown: (e) => {
          if (e.button === 1) e.preventDefault();
        },
        onAuxClick: (e) => {
          if (e.button === 1) {
            e.preventDefault();
            close();
          }
        }
      },
      /* @__PURE__ */ React10.createElement(
        "button",
        {
          className: "rdTabLabel",
          type: "button",
          title: label,
          "aria-label": label,
          "aria-pressed": selected,
          tabIndex: selected || idle && i === 0 ? 0 : -1,
          onClick: () => onActivate(p.key),
          onKeyDown: (e) => {
            if (e.key === "ContextMenu" || e.key === "F10" && e.shiftKey) return show(e, p, e.currentTarget);
            if (e.key === "Delete") {
              e.preventDefault();
              e.stopPropagation();
              close();
              return;
            }
            const next = step(e, strip.current.querySelectorAll(".rdTabLabel"), i);
            if (next !== void 0) onActivate(tabs[next].key);
          }
        },
        p.pinned ? /* @__PURE__ */ React10.createElement(PinIcon, { style: colors?.get(p.target) }) : /* @__PURE__ */ React10.createElement(
          "svg",
          {
            style: colors?.get(p.target),
            width: "14",
            height: "14",
            viewBox: "0 0 24 24",
            "aria-hidden": "true",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: "1.8",
            strokeLinecap: "round"
          },
          /* @__PURE__ */ React10.createElement("rect", { x: "2.5", y: "3.5", width: "19", height: "13", rx: "2" }),
          /* @__PURE__ */ React10.createElement("path", { d: "M8 20.5h8M12 17v3" })
        ),
        /* @__PURE__ */ React10.createElement("span", null, p.title)
      ),
      !p.pinned && /* @__PURE__ */ React10.createElement(
        "button",
        {
          className: "rdTabClose",
          type: "button",
          "aria-label": closeLabel + " \xB7 " + title(p),
          title: closeLabel,
          disabled: !!p.pending,
          onClick: close
        },
        "\xD7"
      )
    );
  };
  const cur = !idle ? tabs[current] : null;
  return /* @__PURE__ */ React10.createElement(React10.Fragment, null, /* @__PURE__ */ React10.createElement(
    "div",
    {
      className: "rdTabs",
      ref: strip,
      role: "group",
      "aria-label": text("\u4F1A\u8BDD\u6807\u7B7E", "Session tabs"),
      onScroll: dismissMenu
    },
    pinnedCount > 0 && /* @__PURE__ */ React10.createElement(
      "div",
      {
        className: "rdPinnedTabs",
        role: "group",
        "aria-label": text("\u56FA\u5B9A\u6807\u7B7E", "Pinned tabs"),
        onScroll: dismissMenu
      },
      tabs.slice(0, pinnedCount).map(renderTab)
    ),
    pinnedCount < tabs.length && /* @__PURE__ */ React10.createElement("div", { className: "rdScrollTabs", onScroll: dismissMenu }, tabs.slice(pinnedCount).map((p, i) => renderTab(p, i + pinnedCount)))
  ), /* @__PURE__ */ React10.createElement("div", { className: "rdCompact" }, tabs.length > 0 && /* @__PURE__ */ React10.createElement("label", null, /* @__PURE__ */ React10.createElement("span", { className: idle ? void 0 : "rdCountLabel" }, text("\u4F1A\u8BDD", "Chats")), !idle && current + 1 + "/" + tabs.length, /* @__PURE__ */ React10.createElement("svg", { width: "13", height: "13", viewBox: "0 0 16 16", "aria-hidden": "true" }, /* @__PURE__ */ React10.createElement("path", { d: "M3 6l5 5 5-5", fill: "none", stroke: "currentColor", strokeWidth: "1.6" })), /* @__PURE__ */ React10.createElement(
    "select",
    {
      "data-desk-switch": "",
      "aria-label": text("\u5207\u6362\u4F1A\u8BDD", "Switch chat"),
      value: idle ? "" : active,
      onChange: (e) => {
        if (e.target.value) onActivate(e.target.value);
      }
    },
    idle && /* @__PURE__ */ React10.createElement("option", { disabled: true, value: "" }, text("\u9009\u62E9\u4F1A\u8BDD", "Choose a chat")),
    tabs.map((p) => /* @__PURE__ */ React10.createElement("option", { key: p.key, value: p.key }, p.pinned ? pinnedTitle(p) : title(p)))
  )), !idle && /* @__PURE__ */ React10.createElement("span", { className: "rdCompactActions" }, onTogglePin && /* @__PURE__ */ React10.createElement(
    "button",
    {
      type: "button",
      className: "rdTabPin",
      "data-compact-pin": "",
      "aria-label": (cur.pinned ? unpinLabel : pinLabel) + " \xB7 " + title(cur),
      title: cur.pinned ? unpinLabel : pinLabel,
      "aria-pressed": !!cur.pinned,
      onClick: () => onTogglePin(cur.key)
    },
    /* @__PURE__ */ React10.createElement(PinIcon, { style: colors?.get(cur.target) })
  ), !cur.pinned && /* @__PURE__ */ React10.createElement(
    "button",
    {
      type: "button",
      className: "rdTabClose",
      "aria-label": closeLabel,
      disabled: !!cur.pending,
      onClick: () => onClose(active, "one")
    },
    "\xD7"
  ))), tabs.length > 0 && /* @__PURE__ */ React10.createElement(
    "button",
    {
      type: "button",
      className: "rdTabSplit",
      disabled: idle || !split && tabs.length < 2,
      title: splitLabel,
      "aria-label": splitLabel,
      "aria-pressed": !!split,
      onClick: () => onSplit()
    },
    /* @__PURE__ */ React10.createElement("svg", { width: "17", height: "17", viewBox: "0 0 20 20", "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round" }, /* @__PURE__ */ React10.createElement("rect", { x: "2", y: "3", width: "16", height: "14", rx: "2" }), /* @__PURE__ */ React10.createElement("path", { d: split ? "M6 8l2 2-2 2M14 8l-2 2 2 2" : "M10 3v14" }))
  ), menu && /* @__PURE__ */ React10.createElement(
    CloseMenu,
    {
      anchor: menu,
      tabs,
      text,
      onClose,
      onTogglePin: onTogglePin && toggle,
      dismiss: () => setMenu(null)
    }
  ));
}
var tabCss = `
.rdTop .rdTabs{gap:3px;overflow:hidden;overscroll-behavior-x:contain;min-width:0}
.rdTop .rdPinnedTabs,.rdTop .rdScrollTabs{
  display:flex;align-items:center;gap:3px;min-width:0;overflow-x:auto;overflow-y:hidden;
  overscroll-behavior-x:contain;scrollbar-width:thin
}
.rdTop .rdPinnedTabs{flex:none;max-width:60%;padding-right:3px;border-right:1px solid var(--rd-line)}
.rdTop .rdPinnedTabs:only-child{max-width:100%;border:0}
.rdTop .rdScrollTabs{flex:1 1 auto}
.rdTop .rdTab{display:flex;flex:none;align-items:center;max-width:min(226px,100%);border-radius:7px;padding-right:4px}
.rdTop .rdTab[data-pinned]{max-width:min(132px,100%);padding-right:0}
.rdTop .rdTab:hover,.rdTop .rdTab:focus-within{background:var(--dsw-alias-interactive-bg-hover,var(--rd-bg))}
.rdTop .rdTab[data-active]{background:var(--rd-highlight);color:var(--rd-blue)}
.rdTop .rdTab button.rdTabLabel,.rdTop .rdTab button.rdTabLabel:enabled:hover{
  display:flex;align-items:center;gap:7px;flex:1 1 auto;min-width:0;max-width:none;
  padding:7px 6px 7px 10px;background:transparent;color:inherit;font-size:13px
}
.rdTop .rdTab[data-pinned] button.rdTabLabel{padding:7px 8px;gap:6px;flex:0 1 auto;max-width:none}
.rdTop .rdTabLabel span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rdTop .rdTabLabel svg{flex:none;color:var(--rm-light,var(--rd-blue))}
body[data-ds-dark-theme] .rdTop .rdTabLabel svg{color:var(--rm-dark,var(--rd-blue))}
.rdTop .rdTab button:focus-visible{outline-offset:-2px}
.rdTop .rdTab button.rdTabClose,.rdTop .rdCompact button.rdTabClose,.rdTop button.rdTabSplit{
  display:grid;place-items:center;flex:none;padding:0;color:var(--rd-muted);font-size:18px;line-height:1
}
.rdTop .rdTab button.rdTabClose{width:22px;height:22px;border-radius:5px}
.rdTop .rdTab button.rdTabClose:enabled:hover{color:var(--rd-ink);background:color-mix(in srgb,var(--rd-ink) 10%,transparent)}
.rdTop button.rdTabSplit{width:32px;height:32px}
.rdTop .rdCompact{min-width:0;gap:2px}
.rdTop .rdCompact>label{min-width:0;flex:1 1 auto;overflow:hidden}
.rdTop .rdCompactActions{display:flex;align-items:center;flex:none}
.rdTop .rdCompact button.rdTabClose{width:44px;height:44px}
.rdTop .rdCompact button.rdTabPin{
  display:grid;place-items:center;flex:none;width:44px;height:44px;padding:0;color:var(--rd-muted)
}
.rdTop .rdCompact button.rdTabPin svg{flex:none;color:var(--rd-muted)}
.rdTop .rdCompact button.rdTabPin[aria-pressed=true] svg{color:var(--rm-light,var(--rd-blue))}
body[data-ds-dark-theme] .rdTop .rdCompact button.rdTabPin[aria-pressed=true] svg{color:var(--rm-dark,var(--rd-blue))}
.rdTop .rdCompact button.rdTabPin:enabled:hover{color:var(--rd-ink);background:color-mix(in srgb,var(--rd-ink) 10%,transparent)}
.rdTop .rdTabMenu{
  position:fixed;z-index:1100;display:grid;min-width:160px;max-height:calc(100dvh - 12px);overflow:auto;
  padding:4px;border:1px solid var(--rd-line);border-radius:10px;box-shadow:0 6px 24px #0003;
  background:var(--dsw-alias-bg-layer-2,var(--rd-base));color:var(--rd-ink);-webkit-app-region:no-drag
}
.rdTop .rdTabMenu button[role=menuitem]{font-size:13px;line-height:20px;padding:5px 12px;text-align:left;border-radius:6px}
.rdTop .rdTabMenu button[role=menuitem]:focus-visible{outline:none;background:var(--rd-highlight);color:var(--rd-blue)}
.rdTop .rdTabMenu button:last-child{margin-top:5px;position:relative}
.rdTop .rdTabMenu button:last-child:before{content:'';position:absolute;inset:-3px 5px auto;border-top:1px solid var(--rd-line)}
@media (max-width:767px), (max-width:1023px) and (pointer:coarse){.rdTop button.rdTabSplit{display:none}}
@media (pointer:coarse){
  .rdTop .rdTab button.rdTabClose,.rdTop button.rdTabSplit{width:44px;height:44px}
  .rdTop .rdTabMenu button[role=menuitem],.rdTop .rdTab button.rdTabLabel{min-height:44px}
}
`;

// client/native-warm.js
var generation = (value) => /^[a-f0-9]{32}$/.test(value);
var allowed = (p) => p && !p.local && p.native && p.online && p.capable && p.mutual === true && generation(p.instance);
var touch = (win) => !!win.matchMedia?.("(any-pointer: coarse)")?.matches;
var fixedRoot = (win) => win?.document?.body && !win.document.body.moveBefore && win.ResizeObserver && win.MutationObserver ? win.document.body : null;
function missingCatalog(group2, item) {
  if (!group2 || group2.error || group2.peer.instance !== item.instance) return true;
  if (group2.loading && !group2.workspaces?.length) return false;
  return item.workspaceId ? !group2.workspaces?.some((w) => w.id === item.workspaceId) : !group2.workspaces?.length;
}
function nativePage(doc, origin, route2) {
  if (!route2.local && !generation(route2.instance)) return null;
  const url = new URL(route2.local ? "index.html" : "dsh-native/" + route2.instance + "/", doc.baseURI);
  if (!origin || origin === "null" || url.origin !== origin) return null;
  return url.href + "#dsh-relay-native=1";
}
function createNativeWarmup(win = globalThis.window) {
  const slots = /* @__PURE__ */ new Map();
  const doc = win?.document;
  const inlineOnly = !!doc?.body && !doc.body.moveBefore && !fixedRoot(win) && touch(win);
  const now = () => win.performance?.now?.() ?? Date.now();
  let reserved, changed, opening = 0;
  function foreground() {
    opening++;
    let finished = false;
    return () => {
      if (finished) return;
      finished = true;
      if (!--opening) changed?.();
    };
  }
  const startupLimit = () => win.navigator?.deviceMemory <= 2 ? 1 : win.navigator?.deviceMemory <= 4 ? 2 : 4;
  function reserve(mount2) {
    reserved = mount2;
    return () => {
      if (reserved === mount2) reserved = null;
    };
  }
  function inPlace(route2) {
    const item = slots.get(route2.target);
    return !!item?.inline && item.instance === route2.instance && item.resumeId === route2.resumeId;
  }
  function release(item, notify = true) {
    if (slots.get(item.target) !== item) return;
    slots.delete(item.target);
    if (item.inspect) item.frame.removeEventListener?.("load", item.inspect);
    win.clearTimeout(item.timer);
    if (!slots.size) win.removeEventListener("message", receive);
    if (notify) changed?.();
  }
  function drop(target) {
    const item = slots.get(target);
    if (!item) return;
    release(item);
    item.frame.remove();
  }
  function clear() {
    for (const target of slots.keys()) drop(target);
  }
  function check(devices, groups) {
    for (const [target, item] of slots) {
      const peer = devices?.peers?.find((p) => p.id === target);
      const group2 = groups?.find((g) => g.peer.id === target);
      if (groups && missingCatalog(group2, item) || item.prime && devices?.nativeStandby !== true || !allowed(peer) || peer.instance !== item.instance || peer.resumeId !== item.resumeId || devices.self !== item.self || devices.instance !== item.source) drop(target);
    }
  }
  const validId2 = (id) => typeof id === "string" && /^[A-Za-z0-9_.-]{1,256}$/.test(id);
  function guarded(frame) {
    try {
      return frame.isConnected && frame.parentElement === doc.body && frame.inert && frame.dataset.nativeStandby === "1" && frame.contentWindow[Symbol.for("dsh.hopper.standby")] === true;
    } catch {
      return false;
    }
  }
  function prime(devices, pane, retained) {
    if (opening || !pane?.savedTab || !pane.native || pane.local || pane.retired || pane.deviceSettings || pane.pending || pane.draft || pane.blocked !== "HIDDEN" || !pane.resumeId || !validId2(pane.key) || !validId2(pane.sessionId) || !validId2(pane.workspaceId) || doc.hidden || win.navigator?.connection?.saveData || devices?.nativeStandby !== true || retained.has(pane)) return false;
    check(devices);
    const { target, instance, workspaceId, sessionId, key, resumeId } = pane;
    const item = slots.get(target);
    if (!item?.startup || !item.ready || item.prime || item.instance !== instance || item.resumeId !== resumeId || target === devices.self || !guarded(item.frame)) return false;
    try {
      const nonce = globalThis.crypto.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
      const route2 = { target, instance, workspaceId, sessionId };
      item.workspaceId = workspaceId;
      item.prime = {
        nonce,
        retained,
        devices,
        document: item.frame.contentDocument,
        tab: { ...route2, key, resumeId, native: true, blocked: "HIDDEN" }
      };
      win.clearTimeout(item.timer);
      item.timer = win.setTimeout(item.expire, 4e4);
      item.frame.contentWindow.postMessage({ type: "relay-native-open", nonce, ...route2 }, win.location.origin);
      return true;
    } catch {
      drop(target);
      return false;
    }
  }
  function cancelPrime(key) {
    for (const item of slots.values()) if (item.prime && item.prime.tab.key === key) drop(item.target);
  }
  function complete(item, data) {
    const { frame, prime: { nonce, devices, retained, tab, document: document2 } } = item;
    if (data.nonce !== nonce || data.instance !== tab.instance || data.target !== tab.target || data.sessionId !== tab.sessionId || data.workspaceId !== tab.workspaceId || item.self !== devices.self || item.source !== devices.instance || devices.nativeStandby !== true || !guarded(frame) || !document2 || frame.contentDocument !== document2 || retained.has(tab)) return drop(item.target);
    release(item, false);
    if (!retained.park(devices, tab, frame, { nonce, closed: false })) frame.remove();
    changed?.();
  }
  function receive(e) {
    if (e.origin !== win.location.origin || !e.source) return;
    for (const item of slots.values()) {
      if (e.source !== item.frame.contentWindow) continue;
      if (e.data?.type === "relay-native-error") return drop(item.target);
      if (item.prime) {
        if (e.data?.type === "relay-native-opened") return complete(item, e.data);
        if (["relay-native-ready", "relay-native-navigated"].includes(e.data?.type)) drop(item.target);
        return;
      }
      if (e.data?.type !== "relay-native-ready") return;
      if (e.data.instance !== item.instance || e.data.target !== item.target) return drop(item.target);
      if (item.ready) return;
      item.ready = true;
      win.clearTimeout(item.timer);
      item.timer = win.setTimeout(item.expire, e.data.standbyMs === 33e4 ? 3e5 : e.data.idleMs === 9e4 ? 6e4 : 15e3);
      changed?.();
      return;
    }
  }
  function prepare(devices, peer, budget = 2, startup = false) {
    const fixed = !!fixedRoot(win);
    const inline = !fixed && !doc?.body?.moveBefore;
    if (inline && (startup || !touch(win) || !reserved?.isConnected) || doc.hidden || win.navigator?.connection?.saveData || !devices?.self || !generation(devices.instance) || !allowed(peer)) return;
    check(devices);
    const current = devices.peers.find((p) => p.id === peer.id);
    if (!allowed(current) || peer.instance !== current.instance || peer.resumeId !== current.resumeId) return;
    const wave = startup || [...slots.values()].some((item2) => item2.startup);
    const capacity = Math.min(wave ? startupLimit() : touch(win) || win.navigator?.deviceMemory <= 4 ? 1 : 2, Math.floor(budget));
    if (!(capacity > 0)) return clear();
    const existing = slots.get(peer.id);
    if (existing) {
      slots.delete(peer.id);
      slots.set(peer.id, existing);
    }
    while (slots.size > (existing ? capacity : capacity - 1)) drop(slots.keys().next().value);
    if (existing) return;
    const src = nativePage(doc, win.location.origin, peer);
    if (!src) return;
    const frame = doc.createElement("iframe");
    frame.referrerPolicy = "no-referrer";
    frame.tabIndex = -1;
    frame.inert = true;
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;visibility:hidden;pointer-events:none;border:0";
    if (startup) frame.dataset.nativePreload = "startup";
    if (devices.nativeStandby) frame.dataset.nativeStandby = "1";
    const item = {
      frame,
      inline,
      fixed,
      startup,
      started: now(),
      ready: false,
      self: devices.self,
      source: devices.instance,
      target: peer.id,
      instance: peer.instance,
      resumeId: peer.resumeId
    };
    item.expire = () => {
      if (slots.get(peer.id) === item) drop(peer.id);
    };
    item.timer = win.setTimeout(item.expire, 45e3);
    if (!slots.size) win.addEventListener("message", receive);
    slots.set(peer.id, item);
    if (startup) {
      item.inspect = () => {
        try {
          const child = frame.contentWindow;
          if (child.location.href !== "about:blank" && !child[Symbol.for("dsh.hopper.standby")]) item.expire();
        } catch {
          item.expire();
        }
      };
      frame.addEventListener?.("load", item.inspect);
    }
    frame.src = startup ? src.replace("#dsh-relay-native=1", "?hopperStandby=1#dsh-relay-native=1") : src;
    try {
      (inline ? reserved : doc.body).append(frame);
    } catch {
      drop(peer.id);
    }
  }
  function take(devices, pane, container) {
    check(devices);
    const item = slots.get(pane.target);
    if (item?.prime) {
      const { tab, document: document2 } = item.prime;
      if (!pane.native || pane.local || pane.retired || pane.blocked || pane.deviceSettings || doc.hidden || tab.key !== pane.key || tab.workspaceId !== pane.workspaceId || tab.sessionId !== pane.sessionId || tab.target !== pane.target || tab.instance !== pane.instance || tab.resumeId !== pane.resumeId || !guarded(item.frame) || !document2 || item.frame.contentDocument !== document2) {
        drop(item.target);
        return null;
      }
    }
    if (!item || pane.local || item.instance !== pane.instance || item.resumeId !== pane.resumeId) return null;
    release(item);
    const el = item.frame;
    try {
      if (item.inline) {
        if (!el.isConnected || el.parentElement !== container) {
          el.remove();
          return null;
        }
      } else if (!item.fixed) container.moveBefore(el, null);
      else if (!el.isConnected || !fixedRoot(win) || el.parentElement !== doc.body) {
        el.remove();
        return null;
      }
      delete el.dataset.nativePreload;
      el.removeAttribute("aria-hidden");
      el.removeAttribute("tabindex");
      el.inert = false;
      el.style.cssText = "visibility:hidden";
      const age = now() - item.started;
      const bootMs = !item.ready && age >= 1e3 ? Math.max(8e3, 18e3 - age) : 45e3;
      return {
        frame: el,
        ready: item.ready,
        bootMs,
        fixed: item.fixed,
        ...item.prime ? { pendingNonce: item.prime.nonce } : {}
      };
    } catch {
      el.remove();
      return null;
    }
  }
  function trim(budget) {
    while (slots.size > Math.max(0, budget)) drop(slots.keys().next().value);
  }
  return {
    prepare,
    prime,
    cancelPrime,
    take,
    check,
    clear,
    drop,
    trim,
    inlineOnly,
    reserve,
    inPlace,
    startupLimit,
    fixedRoot: () => fixedRoot(win),
    hasSlot: (target) => slots.has(target),
    size: () => slots.size,
    pending: () => [...slots.values()].filter((item) => !item.ready || item.prime).length,
    foreground,
    busy: () => opening > 0,
    onChange(fn) {
      changed = fn;
    }
  };
}
function bindFixedFrame(frame, mount2, win = window) {
  const host = mount2.closest(".rdNative");
  const pane = mount2.closest(".rdPane");
  let opened = false, stopped = false;
  const sync = () => {
    if (stopped) return;
    const rect = host.getBoundingClientRect();
    const show = opened && host.isConnected && rect.width > 0 && rect.height > 0 && !host.closest('[hidden],[inert],[aria-hidden="true"]');
    frame.inert = !show;
    if (!show) {
      frame.setAttribute("aria-hidden", "true");
      frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;visibility:hidden;pointer-events:none;border:0";
      return;
    }
    frame.removeAttribute("aria-hidden");
    Object.assign(frame.style, {
      position: "fixed",
      left: rect.left + "px",
      top: rect.top + "px",
      right: "auto",
      bottom: "auto",
      width: rect.width + "px",
      height: rect.height + "px",
      border: "0",
      zIndex: pane.hasAttribute("data-expanded") ? "1051" : "auto",
      visibility: "visible",
      pointerEvents: "auto"
    });
  };
  const size = new win.ResizeObserver(sync);
  size.observe(host);
  const changed = new win.MutationObserver(sync);
  for (let el = pane; el; el = el.parentElement)
    changed.observe(el, { attributes: true, attributeFilter: ["hidden", "inert", "aria-hidden", "data-expanded", "data-focused", "class", "style"] });
  const sources = [win, win.visualViewport].filter(Boolean);
  const motion = ["transitionend", "transitioncancel", "animationend", "animationcancel"];
  for (const event of motion) win.addEventListener(event, sync, true);
  for (const source of sources) {
    source.addEventListener("resize", sync);
    source.addEventListener("scroll", sync, true);
  }
  sync();
  return { show() {
    opened = true;
    sync();
  }, stop() {
    stopped = true;
    size.disconnect();
    changed.disconnect();
    for (const event of motion) win.removeEventListener(event, sync, true);
    for (const source of sources) {
      source.removeEventListener("resize", sync);
      source.removeEventListener("scroll", sync, true);
    }
  } };
}
function createRetainedViews(win = globalThis.window) {
  const doc = win?.document, saved = /* @__PURE__ */ new Map();
  function drop(key) {
    const item = saved.get(key);
    if (!item) return;
    saved.delete(key);
    item.stop();
    item.frame.remove();
  }
  function clear() {
    for (const key of saved.keys()) drop(key);
  }
  function dropTarget(target) {
    for (const [key, item] of saved) if (item.target === target) drop(key);
  }
  function trimClosed(budget) {
    const recent2 = [...saved.values()].filter((item) => item.closed);
    while (recent2.length > Math.max(0, budget)) drop(recent2.shift().key);
    return recent2.length;
  }
  function matches(devices, route2) {
    const peer = devices?.peers?.find((p) => p.id === route2.target);
    return allowed(peer) && peer.instance === route2.instance && peer.resumeId === route2.resumeId && devices.self === route2.self && devices.instance === route2.source && generation(route2.source);
  }
  function check(devices, groups) {
    for (const [key, item] of saved) {
      const g = groups?.find((g2) => g2.peer.id === item.target);
      if (!matches(devices, item) || groups && missingCatalog(g, item)) drop(key);
    }
  }
  function valid2(frame, id) {
    try {
      const child = frame.contentDocument;
      return frame.isConnected && !!id && child && !child.documentElement.inert && child.querySelector("[data-composer-card][data-composer-session]")?.getAttribute("data-composer-session") === id;
    } catch {
      return false;
    }
  }
  function cleanBlank(frame, sessionId) {
    try {
      const child = frame.contentDocument;
      const hero = child.querySelector('[data-content-phase="hero"]');
      const input = hero?.querySelector("[data-composer-input]");
      return !!input && hero.getAttribute("data-conversation-session") === sessionId && !!hero.querySelector("[data-composer-placeholder]") && !input.textContent.trim() && !child.querySelector('[role="dialog"],[data-composer-quote],[data-composer-chip]');
    } catch {
      return false;
    }
  }
  function park(devices, pane, frame, { nonce, workspaceSwitch, closed = false }) {
    const fixed = !!fixedRoot(win) && frame.parentElement === doc.body;
    if (!fixed && !doc?.body?.moveBefore || doc.hidden || win.navigator?.connection?.saveData || !pane?.native || pane.local || pane.retired || pane.blocked && pane.blocked !== "HIDDEN" || !valid2(frame, pane.sessionId)) return false;
    const { key, target, instance, workspaceId, sessionId } = pane;
    const route2 = { key, target, instance, workspaceId, sessionId, resumeId: pane.resumeId, self: devices?.self, source: devices?.instance };
    if (!matches(devices, route2)) return false;
    drop(key);
    if (closed) {
      for (const [id, item] of saved) if (item.closed && item.target === target) drop(id);
      const limit = win.navigator?.deviceMemory <= 4 ? 1 : 2;
      trimClosed(limit - 1);
    }
    const invalidate = () => drop(key);
    const message = (e) => {
      if (e.source === frame.contentWindow && e.origin === win.location.origin && ["relay-native-ready", "relay-native-navigated", "relay-native-error"].includes(e.data?.type)) invalidate();
    };
    try {
      frame.inert = true;
      frame.setAttribute("aria-hidden", "true");
      frame.style.cssText = "display:none!important;visibility:hidden!important";
      delete frame.dataset.nativeView;
      if (!fixed) doc.body.moveBefore(frame, null);
    } catch {
      return false;
    }
    win.addEventListener("message", message);
    frame.addEventListener("load", invalidate);
    const timer = win.setTimeout(invalidate, 9e4);
    saved.set(key, { ...route2, frame, fixed, nonce, workspaceSwitch, closed, newChat: !!pane.workspaceChoices, stop() {
      win.clearTimeout(timer);
      win.removeEventListener("message", message);
      frame.removeEventListener("load", invalidate);
    } });
    return true;
  }
  function has(p) {
    const item = saved.get(p.key);
    return !!item && item.target === p.target && item.instance === p.instance && item.workspaceId === p.workspaceId && item.sessionId === p.sessionId;
  }
  function recent(p) {
    for (const [key, item] of saved) {
      if (!item.closed || item.target !== p.target || item.instance !== p.instance || item.workspaceId !== p.workspaceId) continue;
      if (p.sessionId ? item.sessionId === p.sessionId : item.newChat && cleanBlank(item.frame, item.sessionId))
        return key;
    }
  }
  function take(devices, pane, container) {
    const key = saved.has(pane.key) && !saved.get(pane.key).closed ? pane.key : recent(pane);
    const item = saved.get(key);
    if (!item) return null;
    const { frame, fixed, nonce, workspaceSwitch } = item;
    if (doc.hidden || pane.local || pane.blocked || pane.retired || item.resumeId !== pane.resumeId || !item.closed && !has(pane) || fixed && (!fixedRoot(win) || frame.parentElement !== doc.body) || !matches(devices, item) || !valid2(frame, item.sessionId)) {
      drop(key);
      return null;
    }
    saved.delete(key);
    item.stop();
    try {
      if (!fixed) container.moveBefore(frame, null);
      if (frame.dataset.nativePreload === "startup") {
        delete frame.dataset.nativeStandby;
        delete frame.dataset.nativePreload;
        frame.removeAttribute("tabindex");
      }
      frame.removeAttribute("aria-hidden");
      frame.style.cssText = "visibility:hidden";
      frame.inert = false;
      return { frame, fixed, nonce, workspaceSwitch, sessionId: item.sessionId };
    } catch {
      frame.remove();
      return null;
    }
  }
  return { park, take, check, drop, dropTarget, trimClosed, clear, has, recent, closedCount: () => [...saved.values()].filter((item) => item.closed).length };
}

// client/native-child.js
var validId = (x) => typeof x === "string" && !!x.trim() && x.length <= 256 && !/[\0-\x1f]/.test(x);
var settingsNonce = /^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i;
var settingsDialog = 'body > [data-document-portal] [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"]';
var settingsCss = `
html[inert] body,html body > #root {visibility:hidden!important;opacity:0!important;pointer-events:none!important}
`;
function blankWorkspaceChip(doc, id, expanded = false) {
  const selector = 'button[aria-haspopup="menu"]:is([aria-label="\u9009\u62E9\u5DE5\u4F5C\u533A"],[aria-label="Choose workspace"])';
  const chip = doc.querySelector(selector + (expanded ? '[aria-expanded="true"]' : ""));
  if (chip?.closest('[data-content-phase="hero"]')?.getAttribute("data-conversation-session") === id) return chip;
}
function workspaceLabelMatches(name2, label) {
  return name2 === label || name2 === "default-workspace" && ["\u9ED8\u8BA4\u5DE5\u4F5C\u533A", "Default workspace"].includes(label);
}
var frameCss = `
html[inert] body {visibility:hidden!important}
/* Span the left and center tracks without disturbing the native right panel. */
html :has(> [data-rightbar-col]) > :has(+ [data-rightbar-col]) {grid-column:1/3!important}
html :has(> [data-rightbar-col]) {--dsh-frame-leading-clearance:0px!important}
html :has(> [data-rightbar-col]) > :is(:first-child,[data-sidebar-mask]+*,[data-shell-leading],[data-side="sidebar"]),
html [data-mobile-nav-fab-mode="open-drawer"],html [data-sidebar-toggle] {display:none!important}
`;
function installNativeChild(ctx, call) {
  if (typeof window === "undefined" || window.parent === window || window.location?.hash !== "#dsh-relay-native=1") return false;
  const { parent, document: doc, location: { origin } } = window;
  try {
    if (!origin || origin === "null" || parent.location.origin !== origin) return false;
  } catch {
    return false;
  }
  doc.documentElement.inert = true;
  ctx.inject(["sessions", "workspaces", "uiSession"], (scope) => {
    scope.effect(() => mount(scope, call, parent, origin, doc), "dsh-relay: native conversation");
  });
  return true;
}
function mount(ctx, call, parent, origin, doc) {
  const { sessions, workspaces, uiWorkspace, uiSession, layout } = ctx;
  const current = uiSession.adapter.current;
  const style = doc.createElement("style");
  style.textContent = frameCss;
  doc.head.append(style);
  let device, request, selected, stopped = false, navigating = false, opened = false, lastTitle;
  const cleanups = [];
  const observer = new window.MutationObserver(check);
  let switching, intentUntil = 0, startupRetry, retries = 0;
  let picked;
  function intent(event) {
    if (!opened || switching) return;
    intentUntil = Date.now() + 8e3;
    picked = void 0;
    if (request.workspaceSwitch !== true || event?.type !== "click" || !event.isTrusted || sessions.list.getSnapshot().byId[selected]?.blank !== true) return;
    const item = event.target.closest?.('button[role="menuitem"]');
    if (!item || !blankWorkspaceChip(doc, selected, true)) return;
    const qualifier = item.querySelector?.("span[title]");
    picked = { label: (qualifier?.firstElementChild ?? item).textContent.trim(), path: qualifier?.title };
  }
  let pendingBlank = false, phase = "CATALOG_TIMEOUT";
  let timeout = window.setTimeout(() => fail("TIMEOUT"), 25e3);
  const post = (data) => parent.postMessage(data, origin);
  const matches = (d) => d?.self === device.target && d.instance === device.instance;
  async function readIdentity() {
    try {
      return await call({ op: "devices" });
    } catch (error) {
      if (stopped || error?.code) throw error;
      await new Promise((resolve) => window.setTimeout(resolve, 500));
      if (stopped) throw error;
      return call({ op: "devices" });
    }
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    doc.documentElement.inert = true;
    if (request?.type === "relay-native-settings") doc.documentElement.hidden = true;
    window.clearTimeout(timeout);
    window.clearTimeout(switching);
    window.clearTimeout(startupRetry);
    window.removeEventListener("click", intent, true);
    window.removeEventListener("keydown", intent, true);
    window.removeEventListener("message", receive);
    observer.disconnect();
    for (const dispose of cleanups) dispose();
    style.remove();
  }
  function fail(code) {
    if (stopped) return;
    stop();
    post({ type: "relay-native-error", code, nonce: request?.nonce || "" });
  }
  function receive(event) {
    const data = event.data;
    if (!device || request || event.source !== parent || event.origin !== origin || !validId(data?.nonce)) return;
    const settings = data.type === "relay-native-settings";
    if (settings ? !settingsNonce.test(data.nonce) : data.type !== "relay-native-open") return;
    request = data;
    if (data.target !== device.target || data.instance !== device.instance) return fail("OFFLINE");
    if (settings) {
      if (Object.keys(data).some((key) => !["type", "nonce", "target", "instance"].includes(key))) return fail("INVALID");
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => fail("OPEN_TIMEOUT"), 4e4);
      style.textContent = settingsCss;
      try {
        const fiber = ctx.inject(["settingsNavigation"], (scope) => {
          if (stopped || navigating) return;
          navigating = true;
          void openSettings(scope).catch(() => fail("HOST_UNAVAILABLE"));
        });
        if (fiber?.dispose) cleanups.push(() => fiber.dispose());
      } catch {
        fail("HOST_UNAVAILABLE");
      }
      return;
    }
    if (!validId(data.workspaceId) || data.sessionId !== void 0 && !validId(data.sessionId)) return fail("INVALID");
    window.clearTimeout(timeout);
    timeout = window.setTimeout(() => fail(phase), 4e4);
    check();
  }
  async function openSettings(scope) {
    const actual = await call({ op: "devices" });
    if (stopped) return;
    if (!matches(actual)) return fail("OFFLINE");
    let shown = false, confirming = false, sawShell = false, retried = false;
    const openModels = () => scope.settingsNavigation.open({ section: "models" });
    const notify = (type) => post({ type, ...device, nonce: request.nonce });
    const modal = () => doc.querySelector(settingsDialog);
    const inspect = async () => {
      if (stopped) return;
      const panel = modal();
      if (shown) {
        if (!panel) {
          stop();
          notify("relay-native-settings-closed");
        }
        return;
      }
      if (confirming) return;
      if (!panel) {
        if (!sawShell) return;
        if (retried) return fail("HOST_UNAVAILABLE");
        retried = true;
        sawShell = false;
        const live = await call({ op: "devices" });
        if (stopped || shown || confirming) return;
        if (!matches(live)) return fail("OFFLINE");
        if (!modal()) openModels();
        return;
      }
      sawShell = true;
      if (!panel.querySelector('[data-slot="settings.models.footer"]')) return;
      confirming = true;
      const currentDevice = await call({ op: "devices" });
      if (stopped) return;
      if (!matches(currentDevice)) return fail("OFFLINE");
      const current2 = modal();
      if (!current2) return fail("HOST_UNAVAILABLE");
      if (!current2.querySelector('[data-slot="settings.models.footer"]')) {
        confirming = false;
        return;
      }
      shown = true;
      window.clearTimeout(timeout);
      doc.documentElement.inert = false;
      notify("relay-native-settings-opened");
    };
    const watcher = new window.MutationObserver(() => void inspect().catch(() => fail("HOST_UNAVAILABLE")));
    cleanups.push(() => watcher.disconnect());
    watcher.observe(doc.body, { childList: true, subtree: true });
    openModels();
    await inspect();
  }
  function check() {
    if (stopped || !request || request.type === "relay-native-settings") return;
    const list = sessions.list.getSnapshot();
    const catalog = workspaces.list.getSnapshot();
    if (list.phase !== "ready" || catalog.phase !== "ready") return;
    const ws = catalog.items.find((w) => w.workspaceId === request.workspaceId);
    if (!ws) return fail("WORKSPACE_NOT_FOUND");
    const next = current.getSnapshot().key;
    if (opened && next !== selected) {
      doc.documentElement.inert = true;
      if (!switching && Date.now() > intentUntil) return fail("SESSION_NOT_FOUND");
      if (!switching) {
        switching = window.setTimeout(() => fail("SESSION_NOT_FOUND"), 8e3);
        observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-composer-session"] });
      }
      const card2 = doc.querySelector("[data-composer-card][data-composer-session]");
      if (!validId(next) || !Object.hasOwn(list.byId, next) || catalog.archivedSessionIds.includes(next) || card2?.getAttribute("data-composer-session") !== next) return;
      const previousWorkspaceId = request.workspaceId;
      if (!ws.sessionIds.includes(next)) {
        if (!picked?.label || list.byId[next].blank !== true) return;
        const dest = catalog.items.find((w) => w.sessionIds.includes(next));
        if (!validId(dest?.workspaceId) || !workspaceLabelMatches(dest.title, picked.label) || picked.path && picked.path !== dest.path) return;
        request = { ...request, workspaceId: dest.workspaceId };
      }
      const previous = selected;
      selected = next;
      lastTitle = list.byId[next].title;
      post({
        type: "relay-native-navigated",
        ...device,
        previousWorkspaceId,
        workspaceId: request.workspaceId,
        nonce: request.nonce,
        previous,
        sessionId: selected,
        title: lastTitle?.slice(0, 200)
      });
    }
    if (switching) {
      window.clearTimeout(switching);
      switching = null;
      intentUntil = 0;
      picked = void 0;
      observer.disconnect();
      doc.documentElement.inert = false;
      return;
    }
    const id = selected ?? request.sessionId;
    if (id && (!ws.sessionIds.includes(id) || !Object.hasOwn(list.byId, id) || catalog.archivedSessionIds.includes(id))) {
      if (request.sessionId || opened || catalog.archivedSessionIds.includes(id)) fail("SESSION_NOT_FOUND");
      return;
    }
    const title = selected && list.byId[selected]?.title;
    if (opened && typeof title === "string" && title && title !== lastTitle) {
      lastTitle = title;
      post({ type: "relay-native-title", ...device, workspaceId: request.workspaceId, sessionId: selected, nonce: request.nonce, title: title.slice(0, 200) });
    }
    if (!navigating) {
      navigating = true;
      void navigate().catch(() => fail("HOST_UNAVAILABLE"));
      return;
    }
    if (!selected || opened) return;
    if (pendingBlank) {
      if (list.byId[selected].blank !== true) return fail("BLANK_INTERRUPTED");
      pendingBlank = false;
      phase = "COMPOSER_TIMEOUT";
      try {
        uiWorkspace.openSession(selected);
      } catch {
        return fail("HOST_UNAVAILABLE");
      }
      if (stopped || opened) return;
    }
    phase = "COMPOSER_TIMEOUT";
    const card = doc.querySelector("[data-composer-card][data-composer-session]");
    if (current.getSnapshot().key !== selected || layout.panelInfo.getSnapshot().activePanelId !== null || card?.getAttribute("data-composer-session") !== selected) {
      if (!startupRetry && retries < 4) {
        startupRetry = window.setTimeout(async () => {
          if (stopped || opened) return;
          try {
            const actual = await readIdentity();
            if (stopped || opened) return;
            if (!matches(actual)) return fail("OFFLINE");
            check();
            if (stopped || opened) return;
            const ws2 = workspaces.list.getSnapshot();
            const rows = sessions.list.getSnapshot();
            if (rows.phase === "ready" && ws2.phase === "ready" && Object.hasOwn(rows.byId, selected) && !ws2.archivedSessionIds.includes(selected) && ws2.items.some((w) => w.workspaceId === request.workspaceId && w.sessionIds.includes(selected))) {
              uiWorkspace.openSession(selected);
            }
            startupRetry = null;
            check();
          } catch {
            fail("HOST_UNAVAILABLE");
          }
        }, [450, 1200, 2400, 4500][retries++]);
      }
      return;
    }
    opened = true;
    window.clearTimeout(startupRetry);
    window.clearTimeout(timeout);
    observer.disconnect();
    doc.documentElement.inert = false;
    post({
      type: "relay-native-opened",
      ...device,
      workspaceId: request.workspaceId,
      ...request.workspaceSwitch === true ? { workspaceSwitch: true } : {},
      sessionId: selected,
      nonce: request.nonce
    });
  }
  async function navigate() {
    let id = request.sessionId;
    phase = "OPEN_TIMEOUT";
    if (id) uiWorkspace.openSession(id);
    else if (typeof uiWorkspace.connectWorkspace === "function") {
      pendingBlank = true;
      id = await uiWorkspace.connectWorkspace(request.workspaceId);
    } else await uiWorkspace.openWorkspace(request.workspaceId, (blank) => {
      id = blank;
    });
    if (stopped) return;
    if (!validId(id)) return fail("BLANK_INTERRUPTED");
    const actual = await readIdentity();
    if (stopped) return;
    if (!matches(actual)) return fail("OFFLINE");
    phase = "CATALOG_TIMEOUT";
    selected = id;
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-composer-session"] });
    check();
  }
  for (const store of [sessions.list, workspaces.list, current, layout.panelInfo]) cleanups.push(store.subscribe(check));
  window.addEventListener("click", intent, true);
  window.addEventListener("keydown", intent, true);
  window.addEventListener("message", receive);
  void readIdentity().then(({ self, instance }) => {
    if (stopped) return;
    if (!validId(self) || !validId(instance)) return fail("OFFLINE");
    device = { target: self, instance };
    window.clearTimeout(timeout);
    timeout = window.setTimeout(() => fail("TIMEOUT"), 33e4);
    post({ type: "relay-native-ready", ...device, settings: true, idleMs: 9e4, standbyMs: 33e4 });
  }).catch(() => fail("HOST_UNAVAILABLE"));
  return stop;
}

// client/session-desk.jsx
var failure2 = (e) => /^[A-Z_]{2,40}$/.test(e?.code) ? e.code : "UNAVAILABLE";
var blocked = (code) => ["DENIED", "OFFLINE", "UNAVAILABLE", "NOT_FOUND", "HOST_UNAVAILABLE", "SESSION_NOT_FOUND", "WORKSPACE_NOT_FOUND"].includes(code);
var transient = (code) => [
  "OFFLINE",
  "UNAVAILABLE",
  "HOST_UNAVAILABLE",
  "HOST_TIMEOUT",
  "TIMEOUT",
  "CATALOG_TIMEOUT",
  "COMPOSER_TIMEOUT",
  "OPEN_TIMEOUT",
  "PAGE_TIMEOUT",
  "PAGE_FAILED"
].includes(code);
var resumable = (p) => p.native && !p.deviceSettings && !p.retired && p.sessionId && p.workspaceId && !p.pending && !p.draft && (p.local ? !p.workspaceChoices && !p.resumeId : !!p.resumeId);
var owner = (d, devices) => d.local === true && d.id === devices.self && d.instance === devices.instance;
var sameRegistration = (p, d, devices) => p.local ? owner(d, devices) : !d.local && d.native && d.mutual === true && d.resumeId === p.resumeId;
var reconnecting = (p) => resumable(p) && transient(p.blocked);
var pauseReason = (p, reason) => p.blocked && p.blocked !== "HIDDEN" && !transient(p.blocked) ? p.blocked : reason;
var address = ({ target, instance, workspaceId }) => ({ target, instance, workspaceId });
var sameDevice = (a, b) => a.target === b.target && a.instance === b.instance;
var sameWorkspace = (a, b) => sameDevice(a, b) && a.workspaceId === b.workspaceId;
function requestId() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
function createSessionDesk(call, navigate) {
  const registry = createRegistryFilter();
  const warmup = createNativeWarmup();
  const retained = createRetainedViews();
  const listeners = /* @__PURE__ */ new Set();
  const emptyPages = () => ({ sessions: [], cursors: /* @__PURE__ */ new Set(), next: null, loadingMore: false, refreshing: false, moreError: null });
  let state = { devices: null, panes: [], pinnedKeys: [], ...emptyPages(), workspaces: [], visible: [], selection: null };
  let active = false, clock = 0, sequence = 0, scan = 0, selection = 0, listing = 0;
  const reads = /* @__PURE__ */ new Map();
  const writes = /* @__PURE__ */ new Map();
  let recent = [], closing;
  let intent = 0;
  const update = (fields) => {
    state = { ...state, ...fields };
    if (fields.visible?.length || fields.inView === false) state.switchLayout = null;
    if (fields.panes) {
      const keys = new Set(state.panes.map((p) => p.key));
      recent = recent.filter((key) => keys.has(key));
      const pinnedKeys = state.pinnedKeys.filter((key) => keys.has(key));
      if (pinnedKeys.length !== state.pinnedKeys.length) state = { ...state, pinnedKeys };
    }
    if (fields.focused) recent = [fields.focused, ...recent.filter((k) => k !== fields.focused)];
    listeners.forEach((fn) => fn());
  };
  const pane = (key) => state.panes.find((p) => p.key === key);
  const patch = (key, fields) => update({ panes: state.panes.map((p) => p.key === key ? { ...p, ...fields } : p) });
  const peer = (id) => state.devices?.peers.find((d) => d.id === id);
  function unavailable(route2) {
    const d = peer(route2.target);
    if (!d?.online || !d.instance) return "OFFLINE";
    if (route2.local && !owner(d, state.devices)) return "DENIED";
    if (route2.resumeId && (route2.resumeId !== d.resumeId || !d.mutual || d.local)) return "DENIED";
    if (d.instance !== route2.instance) return "OFFLINE";
    if (route2.deviceSettings && (d.local || !d.native || d.mutual !== true)) return "DENIED";
    if (!d.capable || route2.native && !route2.local && !d.native) return "UNAVAILABLE";
    if (!d.local && (d.mutual === false || d.pairing && !d.mutual)) return "DENIED";
    return null;
  }
  const enabled = (route2) => active && !state.problem && !unavailable(route2);
  function lock(route2, reason) {
    warmup.drop(route2.target);
    retained.dropTarget(route2.target);
    if (reason === "SESSION_NOT_FOUND" && route2.key) {
      reads.delete(route2.key);
      writes.delete(route2.key);
      patch(route2.key, { title: "", messages: [], blocked: reason, busy: false, loading: false });
      if (state.selection && sameWorkspace(route2, state.selection)) {
        update({ sessions: state.sessions.filter((row) => row.id !== route2.sessionId) });
      }
      return;
    }
    const fields = {};
    if (state.selection && sameDevice(state.selection, route2)) {
      selection++;
      listing++;
      Object.assign(fields, { ...emptyPages(), workspaces: [], loading: false, error: reason });
    }
    fields.panes = state.panes.map((p) => {
      if (!sameDevice(p, route2)) return p;
      reads.delete(p.key);
      return { ...p, title: "", workspace: "", messages: [], busy: false, loading: false, blocked: pauseReason(p, reason) };
    });
    update(fields);
  }
  function prune(snapshot) {
    const previous = state.devices;
    const ids = registry.observe(snapshot);
    if (!ids || previous?.self !== snapshot.self) return;
    const peers = previous.peers.filter((d) => ids.has(d.id));
    const removed = new Set(state.panes.filter((p) => !ids.has(p.target)).map((p) => p.key));
    const deselect = state.selection && !ids.has(state.selection.target);
    if (!removed.size && !deselect && peers.length === previous.peers.length) return;
    const devices = { ...previous, peers };
    warmup.check(devices);
    retained.check(devices);
    for (const key of removed) {
      reads.delete(key);
      writes.delete(key);
    }
    const fields = { devices };
    if (deselect) {
      selection++;
      listing++;
      Object.assign(fields, emptyPages(), { selection: null, workspaces: [], loading: false, error: null, indexed: false });
    }
    if (removed.size) {
      fields.panes = state.panes.filter((p) => !removed.has(p.key));
      fields.visible = state.visible.filter((key) => !removed.has(key));
      if (removed.has(state.focused)) fields.focused = fields.visible[0];
      fields.atLimit = false;
    }
    update(fields);
  }
  async function recoverRoster(ticket) {
    update({ rechecking: true });
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (ticket !== scan || !active) return;
    return call({ op: "devices" });
  }
  const interrupted = (e) => !e?.code && !state.rechecking && state.devices && !state.problem && state.panes.some((p) => resumable(p) && !p.blocked);
  async function sync(started, filterDevices = registry.begin(), recover = false, destination) {
    if (!active) return;
    const ticket = ++scan;
    let deadline;
    const bounded = (promise) => Promise.race([promise, new Promise((_, reject) => {
      clearTimeout(deadline);
      deadline = setTimeout(() => reject(Object.assign(new Error("TIMEOUT"), { code: "TIMEOUT" })), 1e4);
    })]);
    try {
      let roster;
      try {
        const read = recover ? recoverRoster(ticket) : started ?? call({ op: "devices" });
        roster = await (state.rechecking ? bounded(read) : read);
      } catch (e) {
        if (ticket !== scan || !active) return;
        if (!interrupted(e)) throw e;
        roster = await bounded(recoverRoster(ticket));
      }
      if (ticket !== scan || !active) return;
      const devices = filterDevices(roster);
      if (ticket !== scan || !active) return;
      warmup.check(devices);
      retained.check(devices);
      prune(devices);
      const previous = state.devices;
      if (previous && (previous.self !== devices.self || previous.instance !== devices.instance)) {
        reads.clear();
        writes.clear();
        selection++;
        listing++;
        const panes = previous.self === devices.self ? state.panes.map((p) => ({
          ...p,
          title: "",
          workspace: "",
          messages: [],
          blocked: pauseReason(p, "OFFLINE"),
          retired: !resumable(p),
          pending: false,
          busy: false,
          loading: false
        })) : [];
        update({
          devices,
          problem: null,
          rechecking: false,
          panes,
          visible: panes.length ? state.visible : [],
          selection: null,
          loading: false,
          ...emptyPages(),
          workspaces: [],
          error: "OFFLINE"
        });
        return;
      }
      update({ devices, problem: null });
      for (const route2 of [state.selection, ...state.panes]) {
        if (route2 && !enabled(route2)) lock(route2, unavailable(route2));
      }
      if (state.rechecking) {
        for (const p of state.panes) {
          if (p.native && !p.local && !p.retired && !p.blocked && !p.resumeId) lock(p, "DENIED");
        }
        const checked = await bounded(verifyNative(true, destination));
        if (ticket === scan && active) {
          update({ rechecking: false });
          return checked;
        }
      }
    } catch (e) {
      if (ticket !== scan || !active) return;
      warmup.clear();
      retained.clear();
      update({ problem: failure2(e) });
      for (const route2 of [state.selection, ...state.panes]) if (route2) lock(route2, failure2(e));
      if (state.rechecking) update({ rechecking: false });
    } finally {
      clearTimeout(deadline);
    }
  }
  async function list(workspaceId, background = false, after = null) {
    const current = state.selection;
    if (!current || !enabled(current) || !state.workspaces.some((w) => w.id === workspaceId)) return;
    if (background && (state.loading || state.loadingMore || state.refreshing || current.workspaceId !== workspaceId)) return;
    if (after && (state.loadingMore || state.loading || state.next !== after || current.workspaceId !== workspaceId)) return;
    const ticket = ++listing;
    const route2 = { ...current, workspaceId };
    if (after) update({ loadingMore: true, refreshing: false, moreError: null });
    else if (background) update({ refreshing: true });
    else update({ ...emptyPages(), selection: route2, loading: true, error: null });
    try {
      const result = await call({ op: "list", ...route2, page: true, ...after ? { after } : {} });
      if (ticket !== listing || !enabled(route2)) return;
      const page = Array.isArray(result) ? { items: result, next: null } : result;
      const rows = page.items.filter((s) => s.workspaceId === workspaceId);
      const keepTail = background && state.cursors.size > 0;
      const all = after ? [...state.sessions, ...rows] : keepTail ? [...rows, ...state.sessions] : rows;
      const unique = /* @__PURE__ */ new Map();
      for (const item of all) if (!unique.has(item.id)) unique.set(item.id, item);
      const cursors = new Set(state.cursors);
      if (after) cursors.add(after);
      const next = keepTail ? state.next : page.next;
      update({
        loading: false,
        refreshing: false,
        loadingMore: false,
        error: null,
        moreError: null,
        sessions: [...unique.values()],
        cursors,
        next: typeof next === "string" && next && !cursors.has(next) ? next : null
      });
    } catch (e) {
      if (ticket !== listing || !active) return;
      if (blocked(failure2(e))) lock(route2, failure2(e));
      else if (after || background) update({ loadingMore: false, refreshing: false, moreError: failure2(e) });
      else update({ loading: false, error: failure2(e) });
    }
  }
  function more() {
    if (state.next && state.selection) return list(state.selection.workspaceId, false, state.next);
  }
  async function select(id, preferred, indexed = false, pendingCatalog) {
    const d = peer(id);
    if (!d) return;
    const route2 = { target: id, instance: d.instance };
    const ticket = ++selection;
    listing++;
    update({ selection: route2, ...emptyPages(), workspaces: [], loading: false, error: null });
    if (!enabled(route2)) return lock(route2, unavailable(route2));
    update({ loading: true });
    try {
      const catalog = pendingCatalog && await pendingCatalog;
      if (catalog?.error) throw catalog.error;
      const { workspaces, all } = catalog ? catalog.result : await call({ op: "catalog", ...route2 });
      if (ticket !== selection || !enabled(route2)) return;
      const first = workspaces.find((w) => w.id === preferred) ?? workspaces[0];
      if (!first) return lock(route2, all === true ? "WORKSPACE_NOT_FOUND" : "DENIED");
      if (indexed && d.native && !d.local) {
        if (first.id !== preferred) return lock(route2, "DENIED");
        update({ workspaces, selection: { ...route2, workspaceId: first.id }, loading: false, indexed: true });
      } else {
        update({ workspaces, indexed: false });
        await list(first.id);
      }
      if (ticket !== selection || state.error || !enabled(route2)) return;
      for (const p of state.panes) {
        const w = workspaces.find((w2) => w2.id === p.workspaceId);
        if (!state.preview && !p.retired && state.visible.includes(p.key) && sameDevice(p, route2) && w && p.blocked && p.blocked !== "SESSION_NOT_FOUND") {
          patch(p.key, { blocked: null, error: null, workspace: w.name });
          void refresh(p.key);
        }
      }
    } catch (e) {
      if (ticket === selection && active) lock(route2, failure2(e));
    }
  }
  const checking = /* @__PURE__ */ new Set();
  function postpone(p, reason) {
    const retries = (p.retries || 0) + 1;
    patch(p.key, {
      blocked: reason,
      retries,
      retryAt: Date.now() + Math.min(3e4, 1200 * 2 ** Math.min(retries, 5)),
      title: "",
      workspace: "",
      messages: [],
      busy: false,
      loading: false
    });
  }
  function nativeInterrupted(route2, reason) {
    const p = pane(route2.key);
    if (!p || p.blocked || p.generation !== route2.generation || !sameDevice(p, route2) || !resumable(p)) return false;
    if (!transient(reason) && !["DENIED", "PAGE_DENIED", "SESSION_NOT_FOUND", "WORKSPACE_NOT_FOUND"].includes(reason)) return false;
    retained.drop(p.key);
    postpone(p, reason);
    return true;
  }
  async function reconnect(manualKey) {
    if (!active || state.problem || state.preferences || state.preview) return;
    const ticket = clock, source = state.devices?.instance;
    const catalogs = /* @__PURE__ */ new Map();
    await Promise.all(state.visible.map(async (key) => {
      const p = pane(key);
      if (!p || !reconnecting(p) || checking.has(key) || (manualKey ? key !== manualKey : p.retryAt > Date.now())) return;
      const d = peer(p.target);
      if (!d?.online || !d.instance || !d.capable) return;
      if (!sameRegistration(p, d, state.devices)) return patch(key, { blocked: "DENIED" });
      const current = () => {
        const tab = pane(key), live = peer(p.target);
        return active && clock === ticket && !state.preferences && !state.problem && source === state.devices?.instance && state.visible.includes(key) && tab && reconnecting(tab) && tab.generation === p.generation && sameWorkspace(tab, p) && tab.sessionId === p.sessionId && tab.resumeId === p.resumeId && live?.instance === d.instance && live.capable && live.online && sameRegistration(p, live, state.devices);
      };
      checking.add(key);
      try {
        if (!catalogs.has(d.id)) catalogs.set(d.id, call({ op: "catalog", target: d.id, instance: d.instance }));
        const { workspaces } = await catalogs.get(d.id);
        if (!current()) return;
        const workspace = workspaces.find((w) => w.id === p.workspaceId);
        if (!workspace) return patch(key, { blocked: "DENIED" });
        if (state.panes.some((q) => q.key !== key && !q.retired && !q.blocked && q.target === p.target && q.workspaceId === p.workspaceId && q.sessionId === p.sessionId)) return patch(key, { blocked: "SESSION_NOT_FOUND" });
        patch(key, {
          instance: d.instance,
          generation: (p.generation || 0) + 1,
          name: d.name,
          workspace: workspace.name,
          workspaceChoices: p.workspaceChoices ? workspaces : void 0,
          blocked: null,
          error: null,
          retryAt: 0
        });
      } catch (e) {
        if (current()) postpone(p, failure2(e));
      } finally {
        checking.delete(key);
      }
    }));
  }
  async function verifyNative(recovering = false, destination) {
    const ticket = clock, roster = scan;
    const current = () => active && roster === scan && (recovering ? state.rechecking : ticket === clock);
    const hosts = new Map(state.panes.filter((p) => p.native && !p.local && !p.blocked && enabled(p)).map((p) => [p.target, p]));
    let checked;
    if (destination && enabled(destination)) hosts.set(destination.target, destination);
    await Promise.all([...hosts.values()].map(async (p) => {
      try {
        const result = await call({ op: "catalog", target: p.target, instance: p.instance });
        const { workspaces, all } = result;
        if (p === destination && current()) checked = { result };
        if (current() && state.panes.some((x) => !x.blocked && !x.retired && sameDevice(x, p) && (x.deviceSettings ? all !== true : !workspaces.some((w) => w.id === x.workspaceId)))) lock(p, "DENIED");
      } catch (e) {
        if (!current()) return;
        if (p === destination) checked = { error: e };
        if (!recovering && interrupted(e)) return sync(void 0, registry.begin(), true);
        if (recovering || blocked(failure2(e))) lock(p, failure2(e));
      }
    }));
    return checked;
  }
  async function refresh(key) {
    const p = pane(key);
    if (p?.native || !p?.sessionId || p.blocked || p.pending || !enabled(p) || reads.has(key)) return;
    const ticket = ++sequence;
    reads.set(key, ticket);
    try {
      const result = await call({ op: "read", ...address(p), sessionId: p.sessionId });
      if (reads.get(key) !== ticket || !enabled(p)) return;
      if (result.id !== p.sessionId || result.workspaceId !== p.workspaceId) return lock(p, "DENIED");
      patch(key, { title: result.title, messages: result.messages, truncated: !!result.truncated, busy: !!result.busy, loading: false, readError: null });
    } catch (e) {
      if (reads.get(key) !== ticket || !active) return;
      if (blocked(failure2(e))) lock(p, failure2(e));
      else patch(key, { readError: failure2(e), loading: false });
    } finally {
      if (reads.get(key) === ticket) reads.delete(key);
    }
  }
  function focus(key, split2 = false) {
    if (!pane(key)) return;
    const layout = state.switchLayout ?? state;
    const before = layout.visible.filter((k) => pane(k) && !pane(k).retired);
    const previous = before.includes(layout.focused) ? layout.focused : before[0];
    const visible = before.includes(key) ? before : split2 && previous && previous !== key && pane(previous) ? [previous, key] : before.length === 2 ? before.map((k) => k === previous ? key : k) : [key];
    const panes = state.panes.map((p) => {
      if (p.native || visible.includes(p.key) || p.blocked) return p;
      reads.delete(p.key);
      return { ...p, messages: [], title: "", workspace: "", busy: false, blocked: "HIDDEN" };
    });
    update({ panes, visible, focused: key, empty: false });
    return resume(key);
  }
  async function show(row, indexed = false, split2 = false) {
    const route2 = state.selection;
    if (!route2 || !enabled(route2) || state.error || state.loading || !route2.workspaceId) return;
    if (row && (!indexed && !state.sessions.some((r) => r.id === row.id) || row.workspaceId !== route2.workspaceId)) return;
    const found = state.panes.find((p) => !p.retired && sameWorkspace(p, route2) && p.sessionId === row?.id);
    if (found) {
      if (row?.title && !found.blocked && found.title !== row.title) patch(found.key, { title: row.title });
      return focus(found.key, split2);
    }
    const key = String(++sequence);
    const machine = peer(route2.target);
    const native = !!(machine.native || machine.local);
    const layout = state.switchLayout ?? state;
    if (native && state.panes.filter((p) => p.native && !p.retired && (!p.local || layout.visible.includes(p.key))).length >= 6) {
      update({ atLimit: true });
      return;
    }
    const item = {
      ...route2,
      key,
      native,
      resumeId: machine.resumeId,
      local: !!machine.local,
      title: row?.title,
      sessionId: row?.id,
      loading: !!row && !native,
      name: peer(route2.target).name,
      workspace: state.workspaces.find((w) => w.id === route2.workspaceId)?.name,
      // A second pane may point at another host. Never borrow its catalog.
      workspaceChoices: native && !row ? state.workspaces : void 0,
      messages: [],
      draft: ""
    };
    const promote = native && !item.local && warmup.inPlace(item);
    if (promote) item.runtimeKey = "reserve-" + (state.reserveId ?? 0);
    update({ panes: [...state.panes, item], ...promote ? { reserveId: (state.reserveId ?? 0) + 1 } : {} });
    return focus(key, split2);
  }
  function rememberLocal(devices, { sessionId, workspaceId, title }) {
    const here = devices?.peers.find((d) => owner(d, devices));
    if (active || !here?.instance || !sessionId || !workspaceId) return;
    const route2 = { target: here.id, instance: here.instance, workspaceId };
    const prior = state.panes.find((p) => p.local && !p.retired && p.target === here.id && p.sessionId === sessionId && (p.instance === here.instance || p.workspaceId === workspaceId));
    if (prior?.workspaceId === workspaceId && title === void 0) title = prior.title;
    if (prior && prior.instance === here.instance && state.focused === prior.key && title === prior.title && workspaceId === prior.workspaceId && !state.visible.length) return;
    const tab = {
      ...route2,
      key: prior?.key ?? String(++sequence),
      name: here.name,
      sessionId,
      title,
      local: true,
      native: true,
      messages: [],
      draft: "",
      blocked: "HIDDEN"
    };
    const panes = prior ? state.panes.map((p) => p === prior ? tab : p) : [...state.panes, tab];
    update({ devices: state.devices ?? devices, panes, visible: [], focused: tab.key, empty: false });
  }
  function activate(key) {
    const tab = pane(key);
    if (!tab) return;
    intent++;
    if (!active || tab.local && state.visible.length < 2 && tab.sessionId && !tab.retired) return navigate?.(tab);
    if (state.preferences) update({ preferences: false });
    return focus(key);
  }
  async function split() {
    const key = state.focused;
    const other = recent.find((k) => k !== key && !pane(k)?.retired) ?? state.panes.find((p) => p.key !== key && !p.retired)?.key;
    if (!key || !other) return;
    intent++;
    if (state.visible.length === 2) {
      update({ visible: [key] });
      return activate(key);
    }
    if (!active) return navigate?.(pane(key), other);
    update({ visible: [other, key] });
    await resume(other);
  }
  function restorePins(entries, { devices, rows, groups = [], filter }, order = []) {
    if (!devices || state.devices && (devices.self !== state.devices.self || devices.instance !== state.devices.instance)) return;
    const panes = [...state.panes], pins = /* @__PURE__ */ new Set(), restored = [];
    const matches = (p, item) => !p.retired && p.target === item.target && p.workspaceId === item.workspaceId && p.sessionId === item.sessionId;
    for (const entry of [...order, ...entries]) {
      if (panes.some((p) => matches(p, entry))) continue;
      const row = rows.find((r) => r.id === entry.sessionId && r.peer.id === entry.target && r.workspaceId === entry.workspaceId);
      const group2 = groups.find((g) => g.peer.id === entry.target);
      const d = devices.peers.find((p) => p.id === entry.target);
      if (row?.archived || group2?.error || group2?.loading || entry.resumeId && entry.resumeId !== d?.resumeId) continue;
      if (row ? row.peer.instance !== d?.instance : !order.includes(entry) || !(group2?.next || filter === "archived") || !group2?.workspaces.some((w) => w.id === entry.workspaceId)) continue;
      if (!d?.online || !d.capable || !d.instance || !d.local && (d.mutual === false || d.pairing && !d.mutual)) continue;
      if (d.native && !d.local && panes.filter((p) => p.native && !p.retired && !p.local).length >= 6) continue;
      panes.push({
        key: String(++sequence),
        target: d.id,
        instance: d.instance,
        resumeId: d.resumeId,
        workspaceId: entry.workspaceId,
        sessionId: entry.sessionId,
        title: row?.title,
        name: d.name,
        native: !!(d.native || d.local),
        local: !!d.local,
        savedTab: !!(row && entry.resumeId && entry.resumeId === d.resumeId && order.includes(entry)),
        unopened: !entry.resumeId || !order.includes(entry),
        messages: [],
        draft: "",
        blocked: "HIDDEN"
      });
    }
    for (const entry of entries) {
      const tab = panes.find((p) => matches(p, entry));
      if (tab && (order.some((p) => matches(p, entry)) || rows.some((r) => !r.archived && r.peer.id === tab.target && r.peer.instance === tab.instance && r.workspaceId === tab.workspaceId && r.id === tab.sessionId))) pins.add(tab.key);
    }
    for (const entry of order) {
      const tab = panes.find((p) => matches(p, entry));
      if (tab && !restored.includes(tab)) restored.push(tab);
    }
    for (const tab of panes) if (!restored.includes(tab)) restored.push(tab);
    for (const key of state.pinnedKeys) pins.add(key);
    const pinnedKeys = [...pins];
    if (restored.length === state.panes.length && restored.every((p, i) => p === state.panes[i]) && pinnedKeys.length === state.pinnedKeys.length && pinnedKeys.every((k, i) => state.pinnedKeys[i] === k)) return;
    update({ devices: state.devices ?? devices, panes: restored, pinnedKeys });
  }
  function togglePin(key) {
    if (!pane(key)) return;
    const pinned = state.pinnedKeys;
    update({ pinnedKeys: pinned.includes(key) ? pinned.filter((k) => k !== key) : [...pinned, key] });
  }
  function close(key, which = "one", confirmDraft = () => true) {
    const order = orderedTabs(state);
    const at = order.findIndex((p) => p.key === key);
    if (at < 0) return;
    const remove = order.filter((p, i) => shouldCloseTab(p, i, at, which));
    if (!remove.length || remove.some((p) => !p.native && p.draft) && !confirmDraft()) return;
    intent++;
    const keys = new Set(remove.map((p) => p.key));
    const current = pane(state.focused);
    closing = which === "one" && active && !remove[0].blocked && remove[0].native ? remove[0] : void 0;
    for (const k of keys) {
      warmup.cancelPrime(k);
      retained.drop(k);
      reads.delete(k);
      writes.delete(k);
    }
    const panes = state.panes.filter((p) => !keys.has(p.key));
    const visible = state.visible.filter((k) => !keys.has(k));
    const change = !current || keys.has(current.key);
    const focused = change ? visible[0] ?? recent.find((k) => !keys.has(k)) ?? panes[0]?.key : current.key;
    const next = panes.find((p) => p.key === focused);
    const leave = change && (!active || next?.local && next.sessionId && !next.retired);
    if (!leave && !visible.length && focused && active) visible.push(focused);
    if (!panes.length) {
      clock++;
      selection++;
      listing++;
      warmup.clear();
    }
    update({
      panes,
      visible,
      atLimit: false,
      focused,
      empty: !panes.length,
      ...!panes.length ? { selection: null, loading: false, error: null, ...emptyPages() } : {}
    });
    if (leave) navigate?.(next);
    else if (change && focused) void resume(focused);
  }
  function draft(key, text) {
    const p = pane(key);
    if (!p || p.native || p.pending || p.draft === text) return;
    if (writes.get(key)?.op !== "cancel") writes.delete(key);
    patch(key, { draft: text, error: null });
  }
  async function submit(key, kind = "send") {
    const p = pane(key);
    if (!p || p.native || !state.visible.includes(key) || p.blocked || p.pending || p.loading || !enabled(p)) return;
    const op = kind === "cancel" ? "cancel" : p.sessionId ? "send" : "create";
    if (op === "cancel" ? !p.busy : p.busy || !p.draft.trim()) return;
    if (op !== "cancel" && new TextEncoder().encode(p.draft).length > 12 * 1024) {
      return patch(key, { error: "TOO_LARGE" });
    }
    let req = writes.get(key);
    if (req?.op !== op) {
      req = { op, ...address(p), requestId: requestId() };
      if (p.sessionId) req.sessionId = p.sessionId;
      if (op !== "cancel") req.text = p.draft;
      writes.set(key, req);
    }
    reads.delete(key);
    patch(key, { pending: true, error: null });
    try {
      const value = await call(req);
      if (!pane(key) || pane(key).retired) return;
      writes.delete(key);
      const fields = { pending: false, draft: op === "cancel" ? p.draft : "" };
      if (op === "create") {
        if (!value?.id || value.workspaceId !== p.workspaceId) {
          patch(key, { pending: false });
          return lock(p, "DENIED");
        }
        fields.sessionId = value.id;
      }
      patch(key, fields);
      if (pane(key).blocked || !enabled(p)) return;
      await refresh(key);
      if (op === "create" && state.selection && sameWorkspace(p, state.selection)) void list(p.workspaceId, true);
    } catch (e) {
      if (!pane(key) || pane(key).retired) return;
      patch(key, { pending: false, error: failure2(e) });
      if (blocked(failure2(e))) lock(p, failure2(e));
    }
  }
  async function resume(key, started) {
    const p = pane(key);
    if (!p || !enabled(p) || p.blocked !== "HIDDEN") return refresh(key);
    const ticket = clock;
    try {
      const catalog = started && await started;
      if (catalog?.error) throw catalog.error;
      const { workspaces, all } = catalog ? catalog.result : await call({ op: "catalog", target: p.target, instance: p.instance });
      if (clock !== ticket || !enabled(p) || pane(key)?.blocked !== "HIDDEN") return;
      if (p.deviceSettings) {
        if (all !== true) return lock(p, "DENIED");
        return patch(key, { blocked: null, error: null });
      }
      const w = workspaces.find((entry) => entry.id === p.workspaceId);
      if (!w) return lock(p, "DENIED");
      patch(key, { workspace: w.name, blocked: null, loading: !!p.sessionId });
      await refresh(key);
    } catch (e) {
      if (clock === ticket && active) lock(p, failure2(e));
    }
  }
  async function restore(position, ticket) {
    const original = selection;
    const catalogs = /* @__PURE__ */ new Map();
    const current = () => ticket === clock && original === selection && active && !state.preferences && !state.panes.length && position.self === state.devices?.self && position.instance === state.devices.instance;
    if (!current() || !Array.isArray(position.entries)) return;
    const verified = await Promise.all(position.entries.slice(0, 2).map(async (item) => {
      if (!item?.sessionId || !item.workspaceId || !enabled(item)) return null;
      try {
        const { target, instance, workspaceId, sessionId } = item;
        if (!catalogs.has(target)) catalogs.set(target, call({ op: "catalog", target, instance }));
        const { workspaces } = await catalogs.get(target);
        const workspace = workspaces.find((w) => w.id === workspaceId);
        if (!workspace || !current() || !enabled(item)) return null;
        const indexed = item.indexed && item.resumeId && peer(target).native && !peer(target).local;
        const view = indexed ? { id: sessionId, workspaceId, title: item.indexed.title, messages: [] } : await call({ op: "read", target, instance, workspaceId, sessionId });
        if (!current() || !enabled(item) || view.id !== sessionId || view.workspaceId !== workspaceId) return null;
        return {
          target,
          instance,
          workspaceId,
          sessionId,
          key: String(++sequence),
          draft: "",
          resumeId: peer(target).resumeId,
          native: !!(peer(target).native || peer(target).local),
          local: !!peer(target).local,
          title: view.title,
          messages: view.messages,
          busy: !!view.busy,
          truncated: !!view.truncated,
          workspace: workspace.name,
          name: peer(target).name
        };
      } catch {
        return null;
      }
    }));
    if (!current()) return;
    const panes = verified.filter((p) => p && enabled(p));
    const focused = verified[position.focus ?? 0];
    if (!panes.includes(focused)) return update({ empty: true, error: "OPEN_FAILED", visible: [], focused: void 0 });
    update({ panes, visible: panes.map((p) => p.key), focused: focused.key });
  }
  const opening = /* @__PURE__ */ new WeakMap();
  const fetchCatalog = (candidate) => call({ op: "catalog", target: candidate.id, instance: candidate.instance }).then((result) => ({ result }), (error) => ({ error }));
  const nativeEntry = (entry) => entry?.source && entry.peer?.native && entry.peer.mutual && !entry.peer.local && entry.peer.instance;
  function begin(entry) {
    if (!nativeEntry(entry)) return;
    if (globalThis.window?.setTimeout) window.setTimeout(warmup.foreground(), 650);
    const devices = call({ op: "devices" });
    devices.catch(() => {
    });
    opening.set(entry, { at: Date.now(), devices, filterDevices: registry.begin(), catalog: fetchCatalog(entry.peer) });
  }
  async function open(target, { preview = false, preferences = false, entry = null, resume: position = null } = {}) {
    active = true;
    const requested = ++intent;
    const indexed = entry && !entry.tab && !entry.empty && !entry.deviceSettings && !preferences;
    if (indexed) {
      selection++;
      listing++;
    }
    update({
      inView: true,
      restoring: !!position,
      preview,
      preferences,
      empty: !!entry?.empty || !!indexed,
      switchLayout: indexed ? state.switchLayout ?? { visible: state.visible, focused: state.focused } : null,
      ...indexed ? {
        visible: [],
        focused: void 0,
        selection: null,
        error: null,
        atLimit: false,
        ...emptyPages(),
        workspaces: [],
        loading: false,
        indexed: false
      } : {}
    });
    const ticket = ++clock;
    if (entry?.empty) {
      update({ visible: [], focused: void 0, selection: null });
      return;
    }
    const started = opening.get(entry);
    opening.delete(entry);
    const early = started && !preferences && Date.now() - started.at < 500 ? started : null;
    const previous = indexed && entry.id && nativeEntry(entry) && peer(entry.peer.id);
    const destination = previous?.resumeId && previous.instance === entry.peer.instance && {
      target: previous.id,
      instance: previous.instance,
      resumeId: previous.resumeId,
      native: true
    };
    const syncing = sync(early?.devices, early?.filterDevices, false, destination);
    let pendingCatalog = nativeEntry(entry) && !preferences ? early?.catalog ?? fetchCatalog(entry.peer) : null;
    const checked = await syncing;
    if (ticket !== clock || requested !== intent || !active || preferences) return;
    if (state.problem) {
      if (indexed) update({ error: state.problem });
      return;
    }
    if (entry?.source && (entry.source.self !== state.devices?.self || entry.source.instance !== state.devices?.instance)) {
      warmup.clear();
      retained.clear();
      update({ error: "OFFLINE" });
      return;
    }
    if (position && !target && !entry && !preview && !state.panes.length) {
      try {
        return await restore(position, ticket);
      } finally {
        if (ticket === clock) update({ restoring: false });
      }
    }
    if (entry?.tab) {
      const current = pane(entry.tab);
      if (!current) return;
      const visible = pane(entry.splitWith) ? [entry.splitWith, current.key] : [current.key];
      update({ visible, focused: current.key });
      await Promise.all(visible.map((k) => {
        const p = pane(k);
        return resume(k, p?.target === entry.peer?.id && p?.instance === entry.peer?.instance ? pendingCatalog : void 0);
      }));
      return;
    }
    if (entry?.deviceSettings) {
      const route2 = { target: entry.peer.id, instance: entry.peer.instance, deviceSettings: true, native: true };
      const catalog = await pendingCatalog;
      if (ticket !== clock || requested !== intent || !active) return;
      if (!enabled(route2) || !entry.source || catalog?.result?.all !== true) {
        update({ error: unavailable(route2) || catalog?.error && failure2(catalog.error) || "DENIED" });
        return;
      }
      const existing = state.panes.find((p) => p.deviceSettings && sameDevice(p, route2) && !p.retired);
      if (!existing && state.panes.filter((p) => p.native && !p.retired && (!p.local || state.visible.includes(p.key))).length >= 6) {
        update({ atLimit: true });
        return;
      }
      const key = existing?.key ?? String(++sequence);
      const tab = { ...route2, key, name: peer(route2.target).name, resumeId: peer(route2.target).resumeId, messages: [], draft: "" };
      selection++;
      listing++;
      update({
        error: null,
        selection: null,
        workspaces: [],
        ...emptyPages(),
        loading: false,
        atLimit: false,
        panes: existing ? state.panes.map((p) => p === existing ? tab : p) : [...state.panes, tab]
      });
      return focus(key);
    }
    if (target) {
      const match = state.panes.find((p) => !p.retired && p.target === target && p.instance === peer(target)?.instance);
      const visible = match ? state.visible.includes(match.key) ? state.visible : [match.key] : [];
      update({ visible, focused: match?.key });
    }
    if (entry) {
      const route2 = { target: entry.peer.id, instance: entry.peer.instance, workspaceId: entry.workspaceId };
      if (!enabled(route2)) {
        const reason = unavailable(route2);
        lock(route2, reason);
        update({ error: reason });
        return;
      }
      if (checked && pendingCatalog) {
        pendingCatalog = pendingCatalog.then((first) => {
          if (!enabled(destination)) return { error: { code: "DENIED" } };
          if (first.error?.code || first.result && !first.result.workspaces.some((w) => w.id === route2.workspaceId)) return first;
          return checked;
        });
      }
      await select(route2.target, route2.workspaceId, true, pendingCatalog);
      if (ticket !== clock || requested !== intent || !active || state.error) return;
      if (!enabled(route2) || !state.selection || !sameWorkspace(route2, state.selection)) {
        const reason = unavailable(route2) || "DENIED";
        lock(route2, reason);
        update({ error: reason });
        return;
      }
      const returning = state.panes.find((p) => p.native && p.blocked === "HIDDEN" && !p.retired && sameWorkspace(p, route2) && p.sessionId === entry.id);
      if (returning) patch(returning.key, {
        blocked: null,
        error: null,
        workspace: state.workspaces.find((w) => w.id === route2.workspaceId)?.name,
        title: entry.title || returning.title
      });
      const row = entry.id ? { id: entry.id, workspaceId: route2.workspaceId, title: entry.title } : void 0;
      await show(row, true, entry.split);
      if (ticket === clock && requested === intent && active) await Promise.all(state.visible.map((k) => resume(k)));
      return;
    }
    const selected = state.selection;
    if (target || selected) await select(target || selected.target, selected?.workspaceId);
    if (!preview && ticket === clock && requested === intent && active) await Promise.all(state.visible.map((k) => resume(k)));
  }
  function hide() {
    if (warmup.inlineOnly) warmup.clear();
    active = false;
    clock++;
    scan++;
    selection++;
    listing++;
    reads.clear();
    update({ inView: false, restoring: false, preview: false, preferences: false, ...emptyPages(), workspaces: [], panes: state.panes.map((p) => ({
      ...p,
      title: p.native ? p.title : "",
      workspace: "",
      messages: [],
      busy: false,
      blocked: p.blocked || "HIDDEN",
      loading: false
    })), rechecking: false });
  }
  function browse() {
    if (!state.sidebar && active && state.indexed && state.selection?.workspaceId) {
      update({ indexed: false });
      void list(state.selection.workspaceId);
    }
  }
  function spareCapacity() {
    const layout = state.switchLayout ?? state;
    return Math.max(0, 6 - state.panes.filter((p) => p.native && !p.retired && (p.blocked !== "HIDDEN" || retained.has(p)) && (!p.local || layout.visible.includes(p.key))).length);
  }
  function trimSpare() {
    const free = spareCapacity();
    warmup.trim(free - retained.trimClosed(free));
  }
  return {
    warmup,
    retained,
    spareCapacity,
    trimSpare,
    begin,
    browse,
    get: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    verifyNative,
    reconnect,
    nativeInterrupted,
    rememberLocal,
    activate,
    split,
    togglePin,
    restorePins,
    consumeClosed(key) {
      if (closing?.key === key) {
        const p = closing;
        closing = void 0;
        return p;
      }
    },
    nativeOpened(key, data) {
      const p = pane(key);
      if (!p?.native || p.deviceSettings || p.blocked || !enabled(p) || !sameDevice(p, data) || typeof data.sessionId !== "string" || !data.sessionId || data.sessionId.length > 256) return false;
      const moved = data.type === "relay-native-navigated";
      if (moved ? !p.sessionId || data.previous !== p.sessionId : p.sessionId && p.sessionId !== data.sessionId) return false;
      if (!p.sessionId && data.workspaceId === p.workspaceId) {
        const existing = state.panes.find((q) => q.key !== key && !q.retired && sameWorkspace(q, p) && q.sessionId === data.sessionId && (!q.blocked || q.blocked === "HIDDEN"));
        if (existing) {
          const selected = state.focused === key;
          const pins = state.pinnedKeys;
          if (pins.includes(key) && !pins.includes(existing.key))
            update({ pinnedKeys: pins.map((k) => k === key ? existing.key : k) });
          if (selected) void focus(existing.key);
          close(key, "duplicate");
          return true;
        }
      }
      if (data.workspaceId !== p.workspaceId) {
        if (!moved || data.previousWorkspaceId !== p.workspaceId || data.sessionId === p.sessionId) return false;
        const workspace = p.workspaceChoices?.find((w) => w.id === data.workspaceId);
        if (!workspace) return false;
        patch(key, {
          sessionId: data.sessionId,
          workspaceId: workspace.id,
          workspace: workspace.name,
          title: void 0,
          loading: false
        });
        return true;
      }
      patch(key, {
        sessionId: data.sessionId,
        loading: false,
        retries: 0,
        retryAt: 0,
        ...p.unopened ? { unopened: false } : {},
        ...typeof data.title === "string" && data.title.trim() ? { title: data.title.slice(0, 200) } : {}
      });
      return true;
    },
    markFocused(key) {
      if (state.focused !== key && state.visible.includes(key)) update({ focused: key });
    },
    sidebar(wide) {
      update({ sidebar: wide });
      if (!wide) browse();
    },
    preferences: (preferences) => update({ preferences }),
    open,
    hide,
    select,
    list,
    more,
    show,
    focus,
    close,
    draft,
    submit,
    refresh,
    sync,
    prune
  };
}
function orderedTabs({ panes, pinnedKeys = [] }) {
  const byKey = new Map(panes.map((p) => [p.key, p]));
  const tabs = [];
  for (const key of pinnedKeys) {
    if (byKey.has(key)) tabs.push({ ...byKey.get(key), pinned: true });
    byKey.delete(key);
  }
  return tabs.concat(Array.from(byKey.values(), (p) => ({ ...p, pinned: false })));
}
function machineGroups(peers) {
  const groups = { local: [], online: [], upgrade: [], offline: [] };
  for (const p of peers) {
    const kind = p.local ? "local" : !p.online ? "offline" : p.capable ? "online" : "upgrade";
    groups[kind].push(p);
  }
  return Object.entries(groups).filter(([, rows]) => rows.length).map(([kind, peers2]) => ({ kind, peers: peers2 }));
}
var translate = (t) => t?.("localeTag") === "en" ? (_, en2) => en2 : (zh2) => zh2;
function errorRenderer(text) {
  const errors = {
    DENIED: text("\u5C1A\u672A\u8FDE\u63A5\uFF0C\u8BF7\u5728\u8BBE\u5907\u7BA1\u7406\u4E2D\u8F93\u5165\u8BBE\u5907\u7801\u3002", "Enter the device code under Device management to connect."),
    OFFLINE: text("\u8FDE\u63A5\u5DF2\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u8BBE\u5907\u3002", "Connection changed. Select the device again."),
    UNAVAILABLE: text("\u670D\u52A1\u4E0D\u53EF\u7528\uFF0C\u8BF7\u786E\u8BA4\u4E2D\u7EE7\u548C\u4E24\u7AEF\u63D2\u4EF6\u90FD\u652F\u6301\u591A\u7AEF\u4F1A\u8BDD\u3002", "Check that the relay and both plugins support device sessions."),
    TIMEOUT: text("\u8BF7\u6C42\u8D85\u65F6\uFF0C\u8BF7\u5148\u6838\u5BF9\u7ED3\u679C\u518D\u91CD\u8BD5\u3002", "Timed out. Check the result before retrying."),
    TOO_LARGE: text("\u4F1A\u8BDD\u6570\u636E\u8FC7\u5927\uFF0C\u8BF7\u524D\u5F80\u76EE\u6807\u673A\u67E5\u770B\u8BB0\u5F55\u5E76\u6838\u5BF9\u7ED3\u679C\u3002", "Response too large. Check the original chat on the host."),
    MESSAGE_TOO_LARGE: text("\u6D88\u606F\u8FC7\u957F\uFF0C\u8BF7\u6838\u5BF9\u4F1A\u8BDD\u540E\u62C6\u5206\u53D1\u9001\u3002\u6BCF\u6761\u4E0A\u9650 12 KiB\u3002", "Check the chat and split long messages into parts under 12 KiB."),
    REQUEST_CONFLICT: text("\u8BF7\u6C42\u51B2\u7A81\uFF0C\u8BF7\u5148\u6838\u5BF9\u4F1A\u8BDD\uFF0C\u907F\u514D\u91CD\u590D\u53D1\u9001\u3002", "Request conflict. Check the chat to avoid sending twice."),
    HOST_ERROR: text("\u76EE\u6807\u8BBE\u5907\u5904\u7406\u5931\u8D25\uFF0C\u8BF7\u5148\u6838\u5BF9\u4F1A\u8BDD\u518D\u91CD\u8BD5\u3002", "Host error. Check the chat before retrying."),
    SESSION_NOT_FOUND: text("\u4F1A\u8BDD\u4E0D\u53EF\u7528\uFF0C\u8BF7\u4ECE\u5217\u8868\u91CD\u65B0\u9009\u62E9\u3002", "Session unavailable. Select it from the list again."),
    WORKSPACE_NOT_FOUND: text("\u5DE5\u4F5C\u533A\u4E0D\u53EF\u7528\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u3002", "Workspace unavailable. Select another workspace."),
    HOST_UNAVAILABLE: text("\u76EE\u6807\u8BBE\u5907\u6682\u65F6\u65E0\u6CD5\u5904\u7406\u4F1A\u8BDD\u3002", "Session service unavailable on this device."),
    HOST_TIMEOUT: text("\u76EE\u6807\u8BBE\u5907\u54CD\u5E94\u8D85\u65F6\uFF0C\u8BF7\u5148\u6838\u5BF9\u4F1A\u8BDD\u3002", "Host timed out. Check the chat before retrying."),
    HIDDEN: text("\u6B63\u5728\u6838\u5BF9\u8BBF\u95EE\u6743\u9650\u2026", "Checking access\u2026"),
    PAGE_TIMEOUT: text("\u76EE\u6807\u673A\u7684 DSH \u9875\u9762\u52A0\u8F7D\u8D85\u65F6\uFF0C\u5C1A\u672A\u6253\u5F00\u4F1A\u8BDD\u3002", "The DSH page timed out before starting a chat."),
    PAGE_FAILED: text("\u672A\u80FD\u52A0\u8F7D\u76EE\u6807\u673A\u7684 DSH \u9875\u9762\uFF0C\u8BF7\u68C0\u67E5\u76EE\u6807\u673A\u7684 DSH \u662F\u5426\u5728\u8FD0\u884C\u3002", "Could not load DSH. Check that the app is running on the target."),
    PAGE_DENIED: text("\u76EE\u6807\u673A\u62D2\u7EDD\u4E86\u9875\u9762\u8BBF\u95EE\uFF0C\u8BF7\u68C0\u67E5\u8BBE\u5907\u7BA1\u7406\u4E2D\u7684\u8FDE\u63A5\u72B6\u6001\u3002", "Page access was denied. Check the connection in Device management."),
    CATALOG_TIMEOUT: text("\u76EE\u6807\u673A\u7684\u5DE5\u4F5C\u533A\u6216\u4F1A\u8BDD\u5217\u8868\u540C\u6B65\u8D85\u65F6\u3002", "The target workspace or session list did not sync in time."),
    COMPOSER_TIMEOUT: text("\u5DF2\u9009\u4E2D\u76EE\u6807\u4F1A\u8BDD\uFF0C\u4F46\u539F\u751F\u8F93\u5165\u6846\u672A\u5C31\u7EEA\u3002", "The session was selected but its native composer did not load."),
    BLANK_INTERRUPTED: text("\u76EE\u6807\u673A\u672A\u80FD\u9009\u4E2D\u65B0\u4F1A\u8BDD\uFF0C\u8BF7\u5148\u67E5\u770B\u5DE5\u4F5C\u533A\u4E2D\u662F\u5426\u5DF2\u521B\u5EFA\u3002", "The new conversation was not selected. Check the workspace before trying again."),
    OPEN_TIMEOUT: text("\u76EE\u6807\u673A\u6253\u5F00\u4F1A\u8BDD\u8D85\u65F6\uFF0C\u8BF7\u5148\u67E5\u770B\u5DE5\u4F5C\u533A\u518D\u91CD\u8BD5\u3002", "Opening the chat timed out. Check the workspace before retrying."),
    OPEN_FAILED: text("\u76EE\u6807\u673A\u672A\u80FD\u6253\u5F00\u4F1A\u8BDD\uFF0C\u8BF7\u4ECE\u5217\u8868\u91CD\u65B0\u9009\u62E9\u3002", "The chat could not be opened. Select it from the list again."),
    BUSY: text("\u4F1A\u8BDD\u6B63\u5728\u8FD0\u884C\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002", "This session is busy. Try again shortly.")
  };
  const error = (code) => code ? /* @__PURE__ */ React11.createElement("div", { className: "rdError", role: "alert" }, errors[code] || text("\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8BF7\u91CD\u8BD5\u3002", "Request failed. Please retry.")) : null;
  return error;
}
function Computer({ size = 16 }) {
  return /* @__PURE__ */ React11.createElement(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.7",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true"
    },
    /* @__PURE__ */ React11.createElement("rect", { x: "2.5", y: "4", width: "19", height: "13.5", rx: "2.2" }),
    /* @__PURE__ */ React11.createElement("path", { d: "M12 17.5V21M8 21h8" })
  );
}
function DeviceTree({ desk, state, text, onShow, colors }) {
  const route2 = state.selection;
  const peers = state.devices?.peers || [];
  const active = peers.find((p) => p.id === route2?.target);
  const error = errorRenderer(text);
  const [folded, fold] = React11.useState({ offline: true });
  const [collapsed, collapse] = React11.useState(null);
  const names2 = {
    local: text("\u672C\u673A", "Here"),
    online: text("\u5728\u7EBF\u8BBE\u5907", "Online"),
    upgrade: text("\u9700\u5347\u7EA7", "Update required"),
    offline: text("\u79BB\u7EBF", "Offline")
  };
  const show = (row) => {
    desk.preferences(false);
    void desk.show(row);
    onShow?.();
  };
  return /* @__PURE__ */ React11.createElement("nav", { className: "rdTree", "data-dsh-session-tree": "", "aria-label": text("\u6309\u673A\u5668\u5206\u7EC4", "By device") }, !peers.length && /* @__PURE__ */ React11.createElement("p", null, state.devices ? text("\u6682\u65E0\u8BBE\u5907", "No devices") : text("\u8FDE\u63A5\u4E2D\u2026", "Connecting\u2026")), machineGroups(peers).map(({ kind, peers: rows }) => /* @__PURE__ */ React11.createElement("div", { className: "rdCluster", "data-device-group": kind, key: kind }, /* @__PURE__ */ React11.createElement(
    "button",
    {
      className: "rdCategory",
      "aria-expanded": !folded[kind],
      onClick: () => fold({ ...folded, [kind]: !folded[kind] })
    },
    /* @__PURE__ */ React11.createElement("i", { className: "rdCaret" }),
    names2[kind],
    /* @__PURE__ */ React11.createElement("span", null, rows.length)
  ), !folded[kind] && rows.map((peer) => {
    const expanded = peer === active && collapsed !== peer.id && peer.capable && peer.online;
    const opened = state.panes.filter((p) => p.target === peer.id && state.visible.includes(p.key) && !p.blocked);
    return /* @__PURE__ */ React11.createElement("div", { key: peer.id, className: "rdMachine" }, /* @__PURE__ */ React11.createElement(
      "button",
      {
        type: "button",
        "data-desk-device": peer.id,
        className: "rdItem rdDevice",
        title: peer.id,
        disabled: !!state.problem || !peer.online || !peer.capable,
        "aria-expanded": expanded,
        "aria-pressed": expanded,
        onClick: () => {
          if (state.preferences) desk.preferences(false);
          else if (expanded) {
            collapse(peer.id);
            return;
          }
          collapse(null);
          desk.warmup.prepare(state.devices, peer, desk.spareCapacity() - desk.retained.closedCount());
          void desk.select(peer.id);
        }
      },
      /* @__PURE__ */ React11.createElement("span", { className: "rdGlyph", style: colors.get(peer.id) }, /* @__PURE__ */ React11.createElement(Computer, { size: 15 })),
      /* @__PURE__ */ React11.createElement("span", null, peer.name || peer.id),
      /* @__PURE__ */ React11.createElement("i", { className: "rdDot" })
    ), !expanded && opened.map((p) => /* @__PURE__ */ React11.createElement(
      "button",
      {
        key: p.key,
        className: "rdItem rdShortcut",
        onClick: () => {
          desk.preferences(false);
          onShow?.();
          void desk.focus(p.key);
        }
      },
      /* @__PURE__ */ React11.createElement("span", null, p.title || text("\u65B0\u4F1A\u8BDD", "New session"))
    )), expanded && route2 && !state.preferences && /* @__PURE__ */ React11.createElement("div", { className: "rdGroup" }, /* @__PURE__ */ React11.createElement("div", { className: "rdLabel" }, text("\u5DE5\u4F5C\u533A", "Workspace")), state.workspaces.length > 0 && /* @__PURE__ */ React11.createElement(
      "select",
      {
        "aria-label": text("\u5DE5\u4F5C\u533A", "Workspace"),
        value: route2.workspaceId || "",
        onChange: (event) => desk.list(event.target.value)
      },
      state.workspaces.map((w) => /* @__PURE__ */ React11.createElement("option", { key: w.id, value: w.id }, w.name || w.id))
    ), error(state.error), state.error && active?.capable && active.online && /* @__PURE__ */ React11.createElement("button", { onClick: () => desk.select(active.id) }, text("\u91CD\u65B0\u68C0\u67E5", "Check again")), !state.error && route2.workspaceId && /* @__PURE__ */ React11.createElement("button", { className: "rdNew", "data-desk-new": "", disabled: state.loading, onClick: () => show() }, "\uFF0B ", text("\u65B0\u5EFA\u4F1A\u8BDD", "New session")), /* @__PURE__ */ React11.createElement("div", { className: "rdList" }, state.loading && /* @__PURE__ */ React11.createElement("p", null, text("\u52A0\u8F7D\u4E2D\u2026", "Loading\u2026")), state.sessions.map((row) => /* @__PURE__ */ React11.createElement(
      "button",
      {
        className: "rdItem",
        key: row.id,
        "data-desk-session": row.id,
        title: row.title,
        "aria-pressed": state.panes.some((p) => state.visible.includes(p.key) && p.sessionId === row.id && sameWorkspace(p, route2)),
        onClick: () => show(row)
      },
      /* @__PURE__ */ React11.createElement("span", null, row.title || text("\u672A\u547D\u540D\u4F1A\u8BDD", "Untitled"))
    )), error(state.moreError), state.next && /* @__PURE__ */ React11.createElement("button", { "data-desk-more": "", className: "rdItem", disabled: state.loadingMore, onClick: () => desk.more() }, state.loadingMore ? text("\u52A0\u8F7D\u4E2D\u2026", "Loading\u2026") : text("\u52A0\u8F7D\u66F4\u591A", "Load more")))));
  }))));
}
function tabTitle(p, text) {
  return reconnecting(p) ? text("\u6B63\u5728\u91CD\u8FDE\u2026", "Reconnecting\u2026") : p.blocked && p.blocked !== "HIDDEN" ? text("\u6682\u505C\u8BBF\u95EE", "Access paused") : p.deviceSettings ? text("DSH \u8BBE\u7F6E", "DSH settings") : p.title || (p.sessionId ? text("\u672A\u547D\u540D\u4F1A\u8BDD", "Untitled") : text("\u65B0\u4F1A\u8BDD", "New session"));
}
function ChatTabs({ desk, state, text, colors, switching, onPick, available }) {
  const close = (key, which) => desk.close(key, which, () => window.confirm(text(
    "\u5173\u95ED\u6240\u9009\u6807\u7B7E\u5E76\u4E22\u5F03\u5176\u4E2D\u672A\u53D1\u9001\u7684\u65E7\u7248\u8349\u7A3F\uFF1F",
    "Close the selected tabs and discard their unsent legacy drafts?"
  )));
  const tabs = orderedTabs(state).map((p) => ({ ...p, title: available && !available(p) ? text("\u6682\u505C\u8BBF\u95EE", "Access paused") : tabTitle(p, text) }));
  return /* @__PURE__ */ React11.createElement(
    SessionTabs,
    {
      tabs,
      active: state.focused,
      split: state.visible.length === 2,
      switching,
      text,
      colors,
      onSplit: () => void desk.split(),
      onClose: close,
      onTogglePin: desk.togglePin,
      onActivate: (key) => {
        onPick?.();
        void desk.activate(key);
      }
    }
  );
}
function SessionDesk({ desk, t, request, onClose, policy }) {
  const text = translate(t);
  const state = React11.useSyncExternalStore(desk.subscribe, desk.get);
  const preferences = !!state.preferences;
  const colors = deviceColors(state.devices?.peers || []);
  const panel = React11.useRef(null);
  React11.useEffect(() => {
    const el = panel.current;
    const vp = window.visualViewport;
    if (!el || !vp) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top;
      const available = Math.floor(vp.height + vp.offsetTop - top);
      if (available > 0) el.style.setProperty("--rd-available-height", available + "px");
    };
    fit();
    vp.addEventListener("resize", fit);
    vp.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    return () => {
      vp.removeEventListener("resize", fit);
      vp.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);
  const [browse, setBrowse] = React11.useState(!request?.entry && !request?.resume);
  React11.useLayoutEffect(() => {
    let stopped = false, timer, tick = 0, polling = false;
    const poll = async () => {
      if (stopped || polling) return;
      polling = true;
      clearTimeout(timer);
      if (!document.hidden && !desk.get().preferences) {
        await desk.sync();
        if (stopped) return;
        void desk.reconnect();
        const s = desk.get();
        if (++tick % 2 === 0) void desk.verifyNative();
        if (tick % 5 === 0 && !s.indexed && !s.loading && !s.error && s.selection?.workspaceId) {
          void desk.list(s.selection.workspaceId, true);
        }
        for (const key of s.visible) {
          const p = s.panes.find((item) => item.key === key);
          if (p?.busy || tick % 3 === 0) void desk.refresh(key);
        }
      }
      polling = false;
      if (!stopped) timer = setTimeout(poll, 2400);
    };
    const wake = () => {
      if (!document.hidden) void poll();
    };
    setBrowse(!request?.entry && !request?.resume);
    void desk.open(request?.target, { preferences: !!request?.preferences, entry: request?.entry, resume: request?.resume }).then(() => {
      if (stopped) return;
      document.addEventListener("visibilitychange", wake);
      window.addEventListener("online", wake);
      window.addEventListener("pageshow", wake);
      timer = setTimeout(poll, 2400);
    });
    return () => {
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("pageshow", wake);
      stopped = true;
      clearTimeout(timer);
    };
  }, [request, desk]);
  React11.useLayoutEffect(() => () => desk.hide(), [desk]);
  React11.useEffect(() => {
    if (browse && !state.sidebar && state.indexed) desk.browse();
  }, [browse, state.sidebar, state.indexed, desk]);
  const error = errorRenderer(text);
  const paneName = (p) => tabTitle(p, text);
  const current = state.panes.findIndex((p) => p.key === state.focused);
  const switching = preferences || !state.sidebar && browse || current < 0;
  const renderPanes = desk.warmup?.inlineOnly ? [
    ...state.panes,
    { key: "reserve-" + (state.reserveId ?? 0), native: true, reserve: true }
  ] : state.panes;
  return /* @__PURE__ */ React11.createElement(
    "section",
    {
      ref: panel,
      "data-dsh-session-desk": "",
      "aria-label": text("\u591A\u7AEF\u4F1A\u8BDD", "Device sessions"),
      onKeyDown: (event) => {
        if (event.target.tagName === "TEXTAREA") event.stopPropagation();
      }
    },
    /* @__PURE__ */ React11.createElement("style", null, deskCss),
    /* @__PURE__ */ React11.createElement("header", { className: "rdTop" }, /* @__PURE__ */ React11.createElement("button", { className: "rdClose", "aria-label": text("\u8FD4\u56DE\u672C\u673A\u4F1A\u8BDD", "Back to local chat"), title: text("\u8FD4\u56DE\u672C\u673A\u4F1A\u8BDD", "Back to local chat"), onClick: onClose }, "\u2190"), !state.sidebar && /* @__PURE__ */ React11.createElement("button", { className: "rdBrowseToggle", "aria-pressed": browse, onClick: () => {
      desk.preferences(false);
      setBrowse((v) => !v);
    } }, /* @__PURE__ */ React11.createElement(Computer, null), text("\u8BBE\u5907", "Devices")), /* @__PURE__ */ React11.createElement(
      ChatTabs,
      {
        desk,
        state,
        text,
        colors,
        switching,
        onPick: () => {
          desk.preferences(false);
          setBrowse(false);
        }
      }
    ), /* @__PURE__ */ React11.createElement("button", { "data-desk-settings": "", "aria-pressed": preferences, onClick: () => desk.preferences(!preferences) }, text("\u8BBE\u5907\u7BA1\u7406", "Device management"))),
    error(state.problem),
    state.atLimit && /* @__PURE__ */ React11.createElement("div", { className: "rdError", role: "alert" }, text("\u5DF2\u6253\u5F00 6 \u4E2A\u539F\u751F\u4F1A\u8BDD\uFF0C\u8BF7\u5148\u5173\u95ED\u4E00\u4E2A\u4F1A\u8BDD\u9762\u677F\u3002", "Six native chats are open. Close a pane to open another.")),
    preferences ? /* @__PURE__ */ React11.createElement("section", { className: "rdPreferences" }, /* @__PURE__ */ React11.createElement("h2", null, text("\u8BBE\u5907\u7BA1\u7406", "Device management")), policy?.(text)) : null,
    state.rechecking && /* @__PURE__ */ React11.createElement("div", { role: "status" }, text("\u6B63\u5728\u6062\u590D\u8FDE\u63A5\u2026", "Restoring connection\u2026")),
    /* @__PURE__ */ React11.createElement("div", { hidden: preferences || state.rechecking, className: "rdBody" + (!state.sidebar && (browse || !state.empty && !state.visible.length) ? " rdBrowse" : "") }, !state.sidebar && (browse || !state.empty && !state.visible.length) && /* @__PURE__ */ React11.createElement("aside", { className: "rdNav" }, /* @__PURE__ */ React11.createElement(DeviceTree, { desk, state, colors, text, onShow: () => setBrowse(false) })), /* @__PURE__ */ React11.createElement("div", { className: "rdMain" }, !state.visible.length && /* @__PURE__ */ React11.createElement("div", { className: "rdEmpty" }, state.error ? !state.problem && error(state.error) : state.switchLayout && !state.atLimit ? /* @__PURE__ */ React11.createElement("strong", { role: "status" }, text("\u6B63\u5728\u6838\u5BF9\u4F1A\u8BDD\u2026", "Checking chat\u2026")) : /* @__PURE__ */ React11.createElement(React11.Fragment, null, /* @__PURE__ */ React11.createElement(Computer, { size: 30 }), /* @__PURE__ */ React11.createElement("strong", null, text("\u9009\u62E9\u4F1A\u8BDD", "Choose a chat")), /* @__PURE__ */ React11.createElement("p", null, state.sidebar ? text("\u4ECE\u4FA7\u680F\u6253\u5F00\u5DF2\u6709\u4F1A\u8BDD\uFF0C\u6216\u70B9\u300C\uFF0B\u300D\u65B0\u5EFA\u3002", "Select a chat in the sidebar or use + to start one.") : text("\u70B9\u300C\u8BBE\u5907\u300D\u67E5\u770B\u4F1A\u8BDD\u3002", "Open Devices to browse chats.")))), /* @__PURE__ */ React11.createElement("div", { className: "rdPanes" }, renderPanes.filter((p) => state.visible.includes(p.key) || p.native && !p.blocked && (!p.local || state.switchLayout?.visible.includes(p.key))).map((p) => {
      const Component = p.native ? NativePane : Pane;
      return /* @__PURE__ */ React11.createElement(
        Component,
        {
          key: p.runtimeKey ?? p.key,
          p,
          title: paneName(p),
          desk,
          text,
          error,
          hidden: !state.visible.includes(p.key),
          focused: state.focused === p.key,
          color: colors.get(p.target)
        }
      );
    }))))
  );
}
function nativeFailure(code, sent, existing) {
  if (code === "TIMEOUT") return sent ? "OPEN_TIMEOUT" : "PAGE_TIMEOUT";
  if (code === "SESSION_NOT_FOUND" && !existing) return "BLANK_INTERRUPTED";
  if ([
    "OFFLINE",
    "SESSION_NOT_FOUND",
    "WORKSPACE_NOT_FOUND",
    "HOST_UNAVAILABLE",
    "CATALOG_TIMEOUT",
    "COMPOSER_TIMEOUT",
    "BLANK_INTERRUPTED",
    "OPEN_TIMEOUT",
    "PAGE_DENIED"
  ].includes(code)) return code;
  return sent ? "OPEN_FAILED" : "PAGE_FAILED";
}
function followLegacyPicker(doc, choices2, from, reopen) {
  let observer, timer;
  function clear() {
    observer?.disconnect();
    clearTimeout(timer);
  }
  function click(e) {
    if (!e.isTrusted || !blankWorkspaceChip(doc, from.sessionId, true)) return;
    const item = e.target.closest?.('button[role="menuitem"]');
    if (!item) return;
    clear();
    const label = item.textContent.trim();
    const matches = choices2.filter((w) => workspaceLabelMatches(w.name, label));
    if (!label || matches.length !== 1 || matches[0].id === from.workspaceId) return;
    observer = new doc.defaultView.MutationObserver(() => {
      if (!doc.documentElement.inert) return;
      const sessionId = doc.querySelector("[data-composer-card][data-composer-session]")?.getAttribute("data-composer-session");
      if (!sessionId || sessionId.length > 256 || sessionId === from.sessionId || blankWorkspaceChip(doc, sessionId)?.textContent.trim() !== label) return;
      clear();
      reopen({ workspaceId: matches[0].id, sessionId, previous: from.sessionId, previousWorkspaceId: from.workspaceId });
    });
    observer.observe(doc.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["inert", "data-composer-session", "data-conversation-session", "data-content-phase"],
      characterData: true
    });
    timer = setTimeout(clear, 7500);
  }
  doc.addEventListener("click", click, true);
  return () => {
    clear();
    doc.removeEventListener("click", click, true);
  };
}
function NativePane({ p, title, desk, text, error, focused, color, hidden }) {
  const mount2 = React11.useRef(null);
  const [large, enlarge] = React11.useState(false);
  const [state, setState] = React11.useState("loading");
  const [attempt, retry] = React11.useState(0);
  const pendingSwitch = React11.useRef(null);
  React11.useEffect(() => {
    if (hidden || state !== "visible" || p.local || p.deviceSettings || !p.sessionId || !window.matchMedia?.("(any-pointer: coarse)").matches) return;
    const timer = window.setTimeout(() => {
      const s = desk.get();
      const peer = s.devices?.peers.find((d) => d.id === p.target && d.instance === p.instance && d.resumeId === p.resumeId);
      if (!s.inView || s.preferences || s.problem || s.rechecking || s.focused !== p.key || s.visible.length !== 1 || !peer || !s.panes.some((v) => v.key === p.key && !v.blocked && !v.retired) || s.panes.some((v) => v.key !== p.key && v.native && !v.blocked && !v.retired && sameDevice(v, p))) return;
      if (!desk.warmup.busy() && !s.panes.some((v) => v.savedTab && v.blocked === "HIDDEN" && v.target === peer.id)) {
        const spare = desk.warmup.startupLimit() - (6 - desk.spareCapacity()) - desk.retained.closedCount();
        if (spare > desk.warmup.size()) desk.warmup.prepare(s.devices, peer, spare);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [hidden, state, desk, p.key, p.target, p.instance, p.resumeId, p.sessionId, p.local, p.deviceSettings]);
  React11.useLayoutEffect(() => {
    if (p.reserve) return desk.warmup.reserve(mount2.current);
    if (p.blocked || !mount2.current) {
      pendingSwitch.current = null;
      return;
    }
    const switching = pendingSwitch.current;
    let stopPicker;
    const origin = location.origin;
    const url = nativePage(document, origin, p);
    if (!url) {
      setState("PAGE_FAILED");
      return;
    }
    if (attempt) desk.warmup.clear();
    const finish = desk.warmup.foreground();
    const retained = !p.deviceSettings && !attempt && desk.retained.take(desk.get().devices, p, mount2.current);
    const spare = !p.deviceSettings && !retained && !attempt && desk.warmup.take(desk.get().devices, p, mount2.current);
    desk.trimSpare();
    const el = retained?.frame ?? spare?.frame ?? document.createElement("iframe");
    if (!p.local && !retained && desk.get().devices?.nativeStandby) el.dataset.nativeStandby = "1";
    el.referrerPolicy = "no-referrer";
    el.dataset.nativeView = p.target;
    el.dataset.nativeCache = retained ? "return" : spare?.ready ? "ready" : spare ? "starting" : "cold";
    el.style.visibility = "hidden";
    el.title = (p.name || p.target) + " \xB7 " + title;
    const root = !spare && !retained && !p.local && !p.deviceSettings && desk.warmup.fixedRoot();
    const fixed = root || retained?.fixed || spare?.fixed ? bindFixedFrame(el, mount2.current) : null;
    const nonce = retained?.nonce ?? spare?.pendingNonce ?? requestId();
    let done = false, sent = !!spare?.pendingNonce, failed = false, workspaceSwitch = false;
    const fail = (code) => {
      if (failed) return;
      failed = true;
      dispose();
      const reason = code === "SETTINGS_UNSUPPORTED" ? code : nativeFailure(code, sent, done || !!p.sessionId);
      if (!pendingSwitch.current && desk.nativeInterrupted(p, reason)) return;
      setState(reason);
    };
    let standbyTimer;
    const send = () => {
      if (sent || failed || !el.contentWindow) return;
      sent = true;
      window.clearTimeout(standbyTimer);
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => fail("TIMEOUT"), 45e3);
      if (p.deviceSettings) {
        el.contentWindow.postMessage({ type: "relay-native-settings", nonce, target: p.target, instance: p.instance }, origin);
        return;
      }
      if (!p.sessionId && !switching) delete el.dataset.nativeStandby;
      el.contentWindow.postMessage({
        type: "relay-native-open",
        nonce,
        ...address(p),
        workspaceId: switching?.workspaceId ?? p.workspaceId,
        sessionId: switching?.sessionId ?? p.sessionId,
        workspaceSwitch: !!p.workspaceChoices
      }, origin);
    };
    const restartUnused = () => {
      failed = true;
      retry((v) => v + 1);
    };
    let timeout = window.setTimeout(() => {
      if (failed || done) return;
      if (sent) return fail("OPEN_TIMEOUT");
      if (spare?.bootMs < 45e3 && !attempt) return restartUnused();
      fail("TIMEOUT");
    }, spare?.bootMs ?? 45e3);
    const matches = (data) => data?.target === p.target && data.instance === p.instance;
    const watchPicker = (data) => {
      stopPicker?.();
      stopPicker = followLegacyPicker(el.contentDocument, p.workspaceChoices, data, (next) => {
        if (failed || !done || !el.isConnected) return;
        pendingSwitch.current = next;
        retry((n) => n + 1);
      });
    };
    const receive = (event) => {
      if (failed || event.origin !== origin || !el.contentWindow || event.source !== el.contentWindow) return;
      const data = event.data;
      if (data?.type === "relay-native-error" && (!data.nonce || data.nonce === nonce)) return fail(data.code);
      if (!matches(data)) return;
      if (p.deviceSettings) {
        if (!done && data.type === "relay-native-ready") {
          if (data.settings !== true) return fail("SETTINGS_UNSUPPORTED");
          send();
        } else if (sent && data.nonce === nonce) {
          if (data.type === "relay-native-settings-opened" && !done) {
            done = true;
            finish();
            window.clearTimeout(timeout);
            el.style.visibility = "visible";
            setState("visible");
          } else if (data.type === "relay-native-settings-closed" && done) {
            el.style.visibility = "hidden";
            desk.close(p.key);
          }
        }
        return;
      }
      if (["relay-native-title", "relay-native-navigated"].includes(data.type) && data.nonce === nonce && done) {
        if (!desk.nativeOpened(p.key, data)) fail();
        else if (stopPicker && data.type === "relay-native-navigated") watchPicker(data);
        return;
      }
      if (done) return;
      if (data.type === "relay-native-ready") {
        send();
      } else if (sent && data.type === "relay-native-opened" && data.nonce === nonce) {
        if (switching && (data.sessionId !== switching.sessionId || data.workspaceId !== switching.workspaceId)) return fail();
        if (!desk.nativeOpened(p.key, switching ? { ...data, ...switching, type: "relay-native-navigated" } : data)) return fail();
        pendingSwitch.current = null;
        workspaceSwitch = data.workspaceSwitch === true;
        if (p.workspaceChoices && !workspaceSwitch && el.contentDocument) {
          watchPicker(data);
        }
        done = true;
        window.clearTimeout(timeout);
        delete el.dataset.nativeStandby;
        finish();
        if (fixed) fixed.show();
        else el.style.visibility = "visible";
        setState("visible");
      }
    };
    const focus = () => desk.markFocused(p.key);
    const blankStandby = () => {
      const child = el.contentWindow, doc = el.contentDocument;
      if (!el.isConnected || !doc || doc.readyState !== "complete" || child.location.href !== el.src || !child[Symbol.for("dsh.hopper.standby")] || doc.documentElement?.inert || doc.querySelector("#root > *,[data-composer-card]")) return;
      return child.performance?.getEntriesByType?.("resource")?.length;
    };
    const loaded = () => {
      try {
        const status = el.contentWindow.performance?.getEntriesByType?.("navigation")?.[0]?.responseStatus;
        if (status === 401 || status === 403) return fail("PAGE_DENIED");
        if (status >= 400) return fail();
        el.contentWindow.addEventListener("focus", focus);
        if (!spare || spare.ready || sent || failed || attempt) return;
        const progress = blankStandby();
        if (progress === void 0) return;
        const doc = el.contentDocument;
        window.clearTimeout(standbyTimer);
        standbyTimer = window.setTimeout(() => {
          if (sent || failed || done) return;
          try {
            if (el.contentDocument === doc && blankStandby() === progress) restartUnused();
          } catch {
            fail();
          }
        }, 1500);
      } catch {
        fail();
      }
    };
    setState("loading");
    window.addEventListener("message", receive);
    el.addEventListener("load", loaded);
    if (retained) {
      finish();
      sent = done = true;
      window.clearTimeout(timeout);
      workspaceSwitch = retained.workspaceSwitch;
      const resumed = { ...p, sessionId: retained.sessionId };
      if (!p.sessionId && !desk.nativeOpened(p.key, { ...address(p), sessionId: retained.sessionId })) {
        fail("SESSION_NOT_FOUND");
        return;
      }
      loaded();
      if (!failed) {
        if (p.workspaceChoices && !workspaceSwitch) watchPicker(resumed);
        if (fixed) fixed.show();
        else el.style.visibility = "visible";
        setState("visible");
      }
    } else if (!spare) {
      el.src = url;
      (root || mount2.current).append(el);
    } else {
      loaded();
      if (!failed && spare.ready) send();
    }
    function dispose() {
      finish();
      fixed?.stop();
      stopPicker?.();
      window.clearTimeout(standbyTimer);
      window.clearTimeout(timeout);
      window.removeEventListener("message", receive);
      el.removeEventListener("load", loaded);
      try {
        el.contentWindow?.removeEventListener("focus", focus);
      } catch {
      }
      const snapshot = desk.get();
      const closed = desk.consumeClosed(p.key);
      const tab = closed || snapshot.panes.find((item) => item.key === p.key);
      if (!p.deviceSettings && done && !failed && !snapshot.problem && !pendingSwitch.current && tab && (closed || !snapshot.inView) && desk.retained.park(
        snapshot.devices,
        tab,
        el,
        { nonce, workspaceSwitch, closed: !!closed }
      )) {
        desk.trimSpare();
        return;
      }
      el.remove();
    }
    return dispose;
  }, [desk, p.key, p.blocked, p.instance, p.generation, attempt]);
  const name2 = p.name || p.target;
  React11.useEffect(() => {
    if (hidden || !focused) enlarge(false);
  }, [hidden, focused]);
  React11.useLayoutEffect(() => {
    if (!p.deviceSettings || p.blocked || hidden || !focused || state !== "visible") return;
    const frame = mount2.current?.querySelector("iframe");
    if (frame?.isConnected && !frame.contentDocument?.hasFocus()) frame.focus({ preventScroll: true });
  }, [p.deviceSettings, p.blocked, hidden, focused, state]);
  return /* @__PURE__ */ React11.createElement("section", { hidden, className: "rdPane", style: { order: desk.get().visible.indexOf(p.key) }, "data-expanded": large || void 0, "data-desk-pane": p.target, "data-session-id": p.sessionId, "data-focused": focused || void 0 }, /* @__PURE__ */ React11.createElement("div", { className: "rdPaneTop rdNativeTop" }, /* @__PURE__ */ React11.createElement("span", null, /* @__PURE__ */ React11.createElement("i", { className: "rdMarker", style: color }), name2, p.deviceSettings ? " \xB7 " + title : p.workspace && p.workspace !== name2 ? " \xB7 " + p.workspace : ""), /* @__PURE__ */ React11.createElement(
    "button",
    {
      className: "rdExpand",
      "aria-label": large ? text("\u8FD8\u539F\u4F1A\u8BDD", "Restore pane") : text("\u5C55\u5F00\u4F1A\u8BDD", "Expand pane"),
      title: large ? text("\u8FD8\u539F\u4F1A\u8BDD", "Restore pane") : text("\u5C55\u5F00\u4F1A\u8BDD", "Expand pane"),
      onClick: () => {
        desk.markFocused(p.key);
        enlarge(!large);
      }
    },
    /* @__PURE__ */ React11.createElement("svg", { width: "15", height: "15", viewBox: "0 0 16 16", stroke: "currentColor", strokeWidth: "1.5", fill: "none", "aria-hidden": "true" }, /* @__PURE__ */ React11.createElement("path", { d: large ? "M6 1v5H1M10 15v-5h5M1 6l5-5m9 9-5 5" : "M2 7V2h5M14 9v5H9M2 2l5 5m7 7-5-5" }))
  ), /* @__PURE__ */ React11.createElement("button", { "aria-label": text("\u5173\u95ED\u4F1A\u8BDD\u9762\u677F", "Close pane"), onClick: () => desk.close(p.key) }, "\xD7")), /* @__PURE__ */ React11.createElement("div", { className: "rdNative" }, reconnecting(p) ? /* @__PURE__ */ React11.createElement("div", { className: "rdWait", role: "status", "data-reconnecting": "" }, /* @__PURE__ */ React11.createElement("span", null, text("\u8FDE\u63A5\u4E2D\u65AD\uFF0C\u6B63\u5728\u81EA\u52A8\u91CD\u8FDE\u2026", "Connection lost. Reconnecting\u2026")), /* @__PURE__ */ React11.createElement("button", { onClick: () => void desk.sync().then(() => desk.reconnect(p.key)) }, text("\u7ACB\u5373\u91CD\u8BD5", "Retry now"))) : p.blocked ? error(p.blocked) : /* @__PURE__ */ React11.createElement(React11.Fragment, null, /* @__PURE__ */ React11.createElement("div", { ref: mount2, style: { display: "contents" } }), state !== "visible" && /* @__PURE__ */ React11.createElement("div", { className: "rdWait", role: "status" }, state === "loading" ? p.deviceSettings ? text("\u6B63\u5728\u6253\u5F00\u8BBE\u5907\u8BBE\u7F6E\u2026", "Opening device settings\u2026") : text("\u6B63\u5728\u6253\u5F00\u539F\u751F\u4F1A\u8BDD\u2026", "Opening original conversation\u2026") : state === "SETTINGS_UNSUPPORTED" ? text("\u8BF7\u5148\u5728\u8FD9\u53F0\u8BBE\u5907\u66F4\u65B0\u4E32\u95E8\uFF0C\u518D\u6253\u5F00 DSH \u8BBE\u7F6E\u3002", "Update Hopper on this device to open DSH settings.") : /* @__PURE__ */ React11.createElement(React11.Fragment, null, error(state), /* @__PURE__ */ React11.createElement("small", null, state), /* @__PURE__ */ React11.createElement("button", { onClick: () => retry((v) => v + 1) }, text("\u91CD\u65B0\u6253\u5F00", "Try again")))))));
}
function Pane({ p, title, desk, text, error, focused, color }) {
  const log = React11.useRef(null);
  const following = React11.useRef(true);
  React11.useEffect(() => {
    if (log.current && following.current) log.current.scrollTop = log.current.scrollHeight;
  }, [p.messages, focused]);
  const disabled = !!p.blocked || !!p.pending || p.loading;
  React11.useEffect(() => {
    const el = log.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (following.current && el.clientHeight) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const submit = () => {
    following.current = true;
    void desk.submit(p.key);
  };
  const destination = p.name || p.target;
  return /* @__PURE__ */ React11.createElement("section", { className: "rdPane", style: { order: desk.get().visible.indexOf(p.key) }, "data-desk-pane": p.target, "data-session-id": p.sessionId, "data-focused": focused || void 0 }, /* @__PURE__ */ React11.createElement("div", { className: "rdPaneTop" }, /* @__PURE__ */ React11.createElement("div", null, /* @__PURE__ */ React11.createElement("strong", null, /* @__PURE__ */ React11.createElement("span", { "aria-hidden": "true", className: "rdMarker", style: color }), destination), /* @__PURE__ */ React11.createElement("div", { title }, p.workspace && p.workspace + " / ", title)), /* @__PURE__ */ React11.createElement("button", { "aria-label": text("\u5173\u95ED\u4F1A\u8BDD\u9762\u677F", "Close pane"), disabled: p.pending, onClick: () => {
    if (!p.draft || window.confirm(text("\u5173\u95ED\u6B64\u9762\u677F\u5E76\u4E22\u5F03\u672A\u53D1\u9001\u7684\u8349\u7A3F\uFF1F", "Close this pane and discard its draft?"))) desk.close(p.key);
  } }, "\xD7")), /* @__PURE__ */ React11.createElement("div", { className: "rdLog", ref: log, onScroll: ({ currentTarget: el }) => {
    following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  } }, p.loading && /* @__PURE__ */ React11.createElement("p", null, text("\u8BFB\u53D6\u4F1A\u8BDD\u2026", "Loading messages\u2026")), error(p.blocked), !p.blocked && p.truncated && /* @__PURE__ */ React11.createElement("p", null, text("\u4EC5\u5C55\u793A\u6700\u8FD1\u7684\u6D88\u606F\uFF0C\u5B8C\u6574\u8BB0\u5F55\u8BF7\u5728\u76EE\u6807\u673A\u67E5\u770B\u3002", "Recent messages only. Open the original session for its full history.")), !p.blocked && p.messages.map((m, i) => /* @__PURE__ */ React11.createElement("div", { className: "rdMessage " + (m.role === "user" ? "rdMine" : ""), key: i }, /* @__PURE__ */ React11.createElement("small", null, m.role === "user" ? text("\u4F60", "You") : destination), /* @__PURE__ */ React11.createElement("div", null, m.text))), !p.sessionId && !p.blocked && /* @__PURE__ */ React11.createElement("p", null, text("\u9996\u6761\u6D88\u606F\u5C06\u5728\u6240\u9009\u5DE5\u4F5C\u533A\u521B\u5EFA\u4F1A\u8BDD\u3002", "Your first message starts a session in this workspace.")), p.busy && /* @__PURE__ */ React11.createElement("p", { role: "status" }, text("\u6B63\u5728\u8FD0\u884C\u2026", "Running\u2026"))), /* @__PURE__ */ React11.createElement("div", { className: "rdCompose" }, !p.blocked && error(p.error === "TOO_LARGE" ? "MESSAGE_TOO_LARGE" : p.error || p.readError), /* @__PURE__ */ React11.createElement(
    "textarea",
    {
      rows: "3",
      onFocus: () => desk.markFocused(p.key),
      readOnly: disabled,
      value: p.draft,
      "aria-label": text("\u53D1\u9001\u5230 ", "Send to ") + destination,
      placeholder: text("\u53D1\u9001\u5230 ", "Send to ") + destination,
      onChange: (event) => desk.draft(p.key, event.target.value),
      onKeyDown: (event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
          event.preventDefault();
          if (!p.busy && !disabled) submit();
        }
      }
    }
  ), /* @__PURE__ */ React11.createElement("div", { className: "rdComposeBar" }, /* @__PURE__ */ React11.createElement("small", null, p.target), p.busy ? /* @__PURE__ */ React11.createElement("button", { "data-desk-cancel": "", disabled, onClick: () => desk.submit(p.key, "cancel") }, text("\u505C\u6B62", "Stop")) : /* @__PURE__ */ React11.createElement("button", { "data-desk-send": "", className: "rdPrimary", title: "Ctrl / \u2318 + Enter", disabled: disabled || !p.draft.trim(), onClick: submit }, p.pending ? text("\u53D1\u9001\u4E2D\u2026", "Sending\u2026") : text("\u53D1\u9001", "Send")))));
}
var pickerCss = `
@supports (appearance:base-select) {
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select,
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select::picker(select){appearance:base-select}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select{cursor:pointer;align-items:center;gap:4px}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select::picker-icon{content:"";width:6px;height:6px;flex:none;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);opacity:.72;margin:-3px 4px 0 0}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select:open::picker-icon{transform:rotate(225deg);margin-top:3px}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select::picker(select){
  margin-block:4px;box-sizing:border-box;padding:4px;border:1px solid var(--dsw-alias-border-l2,#8885);border-radius:10px;
  color:var(--dsw-alias-label-primary,CanvasText);background:var(--dsw-alias-bg-layer-1,Canvas);
  box-shadow:0 6px 22px #0003;max-height:min(55dvh,340px);max-width:calc(100vw - 16px);overflow-y:auto;overscroll-behavior:contain}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) option{display:flex;align-items:center;gap:8px;padding:6px 9px;min-height:32px;border-radius:6px;white-space:normal;overflow-wrap:anywhere}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) option:checked{color:var(--dsw-alias-brand-primary,#4584db);background:color-mix(in srgb,currentColor 12%,transparent)}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) option:is(:hover,:focus-visible){background:var(--dsw-alias-interactive-bg-hover,#8882)}
 @media(pointer:coarse){:is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) option{min-height:44px}}
}
`;
var deskCss = pickerCss + `
[data-dsh-session-desk],[data-dsh-session-tree] {
  --rd-base: var(--dsw-alias-bg-layer-1, #fff);
  --rd-ink: var(--dsw-alias-label-primary, #152334);
  --rd-muted: var(--dsw-alias-label-secondary, #616e80);
  --rd-line: var(--dsw-alias-border-l2, #dae0e7);
  --rd-bg: #f5f7fa; --rd-highlight: #e3edfc; --rd-blue: #245bb6; --rd-warn: #a74c19;
  color:var(--rd-ink);font-family:inherit;font-size:14px;line-height:1.5;
}
[data-dsh-session-desk]{display:flex;flex-direction:column;flex:1;min-height:0;min-width:0;overflow:hidden;background:var(--rd-base);padding-top:var(--dsh-frame-top-clearance,0px)}
:is([data-dsh-session-desk],[data-dsh-session-tree]) *{box-sizing:border-box;min-width:0}
:is([data-dsh-session-desk],[data-dsh-session-tree]) :is(button,select,textarea){font:inherit;color:inherit;outline-offset:2px}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button{padding:6px 10px;border:0;border-radius:8px;cursor:pointer;background:transparent;white-space:nowrap}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button:disabled{opacity:.55;cursor:default}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button:enabled:hover{background:var(--dsw-alias-interactive-bg-hover,var(--rd-bg))}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button[aria-pressed=true]{font-weight:550;background:var(--rd-highlight);color:var(--rd-blue)}
[data-dsh-session-desk] button.rdPrimary{background:#2463c9;color:white;font-weight:600;padding:6px 17px}
[data-dsh-session-desk] button.rdPrimary:enabled:hover{background:#2253ac}
:is([data-dsh-session-desk],[data-dsh-session-tree]) select{background:var(--rd-base);width:100%;border:1px solid var(--rd-line);border-radius:8px;padding:6px}
:is([data-dsh-session-desk],[data-dsh-session-tree]) p{color:var(--rd-muted);margin:5px 0;font-size:13px;overflow-wrap:anywhere}
[data-dsh-session-desk] small{color:var(--rd-muted);font-size:12px}
.rdTop,.rdTabs,.rdItem,.rdPaneTop,.rdComposeBar,.rdCategory,.rdBrowseToggle{display:flex;align-items:center;gap:7px}
.rdTop{padding:8px 14px;min-height:52px;border-bottom:1px solid var(--rd-line);flex-shrink:0;-webkit-app-region:drag}
.rdTop button,.rdTabs{-webkit-app-region:no-drag}
.rdTop button.rdClose,.rdPaneTop button{font-size:20px;line-height:1;padding:6px 9px;color:var(--rd-muted)}
.rdTop>[data-desk-settings]{flex-shrink:0;font-size:13px}
@media (min-width:768px) and (pointer:fine){
 .rdTop button.rdClose{order:1}
 .rdTop>[data-desk-settings]{order:2}
}
.rdBody,.rdPanes{display:flex;min-height:0;flex:1}
.rdNav,.rdMain,.rdPane,.rdGroup{display:flex;flex-direction:column;min-height:0}
.rdMain,.rdPane{flex:1}
.rdNav{width:clamp(214px,21vw,270px);background:var(--rd-bg);border-right:1px solid var(--rd-line);padding:12px;overflow:auto}
.rdTree{padding:4px 0 6px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}

.rdTree .rdCategory{display:flex;align-items:center;font-size:12px;line-height:17px;width:100%;color:var(--rd-muted);padding:6px 8px}
.rdCategory span{margin-left:auto;font-variant-numeric:tabular-nums}
.rdCategory[aria-expanded=true] .rdCaret{transform:rotate(45deg) translateY(-1px)}
.rdCaret{height:5px;width:5px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(-45deg);margin:0 4px 0 1px}
.rdTree .rdItem{width:100%;text-align:left;font-size:13px;padding:5px 8px}
.rdTree .rdItem svg{flex-shrink:0}
.rdTree .rdShortcut{color:var(--rd-muted);padding-left:30px;font-size:12px}
.rdItem span,.rdPaneTop>div>div,.rdPaneTop strong,.rdComposeBar small,.rdTabs button{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rdDot,.rdPaneTop button,.rdComposeBar button{margin-left:auto;flex-shrink:0}
.rdDot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#18a379}
.rdItem:disabled .rdDot{background:var(--rd-muted)}
.rdGroup{margin:3px 0 6px 15px;padding:3px 1px 2px 10px;border-left:1px solid var(--rd-line);gap:3px;font-size:13px}
.rdGroup>.rdLabel{display:none}
.rdGroup .rdNew{color:var(--rd-blue);text-align:left;padding:5px 7px}
.rdTree .rdError{font-size:12px;padding:5px}
.rdTabs{overflow:auto;flex:1;scrollbar-width:thin;font-size:13px}
.rdTabs button{max-width:212px;flex-shrink:0}
.rdEmpty{margin:auto;text-align:center;padding:25px;max-width:480px}
.rdEmpty strong{font-size:18px;display:block;margin-bottom:12px}
.rdEmpty+.rdPanes,.rdBody[hidden],.rdPane[hidden]{display:none}
.rdNative{display:flex;flex:1;position:relative;min-height:0}
.rdNative iframe{display:block;flex:1;width:100%;height:100%;border:0}
.rdPane .rdNativeTop{padding:2px 6px 2px 14px;border-bottom:1px solid var(--rd-line);font-size:13px}
.rdNativeTop .rdMarker{display:inline-block;vertical-align:1px;margin-right:7px;border-radius:50%;width:8px;height:8px;background:currentColor;color:var(--rm-light,var(--rd-blue))}
.rdPane[data-expanded]{position:fixed;inset:var(--dsh-frame-top-clearance,0px) 0 0;z-index:1050;background:var(--rd-base)}
.rdNativeTop button+button{margin-left:0}
.rdNativeTop .rdExpand{display:inline-flex;align-items:center;justify-content:center}
.rdNativeTop>span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rdWait{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--rd-base);padding:12px;text-align:center}
.rdPane+.rdPane{border-left:1px solid var(--rd-line)}
.rdPaneTop{padding:14px 18px}
.rdPaneTop>div>div{font-size:12px;color:var(--rd-muted)}
.rdPaneTop strong{display:block;color:var(--rd-blue);font-size:15px}
.rdLog{flex:1;overflow:auto;padding:12px 20px 20px;overscroll-behavior:contain;user-select:text}
.rdMessage{padding:0 0 22px;overflow-wrap:anywhere}
.rdMessage small{display:block;margin-bottom:4px}
.rdMessage>div{white-space:pre-wrap}
.rdMine{text-align:right}
.rdMine>div{display:inline-block;max-width:93%;background:var(--rd-bg);padding:9px 14px;text-align:left;border-radius:14px}
.rdCompose{margin:0 14px 14px;padding:10px 12px;border:1px solid var(--rd-line);border-radius:14px}
.rdCompose:focus-within{border-color:var(--rd-blue)}
.rdCompose textarea{display:block;border:0;background:transparent;width:100%;resize:vertical;max-height:28vh;outline:none}
.rdComposeBar{margin-top:7px}
.rdError{color:var(--rd-warn);font-size:13px;padding:8px;overflow-wrap:anywhere}
.rdPreferences{margin:0 auto;width:min(760px,100%);overflow:auto;padding:22px 18px}
.rdPreferences h2{font-size:18px;margin:0 0 8px}
body[data-ds-dark-theme] :is([data-dsh-session-desk],[data-dsh-session-tree]){
   --rd-base:var(--dsw-alias-bg-layer-1,#171a21);--rd-ink:var(--dsw-alias-label-primary,#eee);
   --rd-muted:var(--dsw-alias-label-secondary,#a0aab8);--rd-line:var(--dsw-alias-border-l2,#373d47);
   --rd-bg:#232830;--rd-highlight:#253d5a;--rd-blue:#91c6ff;--rd-warn:#ffb389;color-scheme:dark
}
.rdCompact,.rdMarker{display:none}
.rdTree .rdGlyph{display:flex;flex:none}
@media (max-width:767px), (max-width:1023px) and (pointer:coarse){
 [data-dsh-session-desk]{max-height:var(--rd-available-height,100dvh);padding-inline:env(safe-area-inset-left,0px) env(safe-area-inset-right,0px)}
 [data-dsh-session-desk] button{min-height:44px;touch-action:manipulation}
 [data-dsh-session-desk] :is(select,textarea){font-size:16px}
 [data-dsh-session-desk] select{min-height:44px}
 .rdTop{padding:3px 7px;gap:4px;min-height:50px}
 .rdTop .rdTabs{display:none}
 .rdTop button.rdClose,.rdPaneTop button{width:44px;flex:none}
 .rdTop .rdBrowseToggle,.rdTop>[data-desk-settings]{padding:4px 7px;font-size:13px;gap:4px}
 .rdCompact{display:flex;flex:1;justify-content:center}
 .rdCompact label{position:relative;display:flex;align-items:center;justify-content:center;min-height:44px;gap:3px;font-size:13px;font-weight:550;white-space:nowrap}
 /* Clip the customizable select's internal label so it can't intercept a tap on \xD7. */
 .rdTop .rdCompact label select{position:absolute;inset:0;opacity:0;cursor:pointer;height:100%;width:100%;overflow:hidden;padding:0}
 .rdCompact label:focus-within{outline:2px solid var(--rd-blue);border-radius:6px}
 .rdBody.rdBrowse .rdNav{width:100%;padding:8px 10px calc(8px + env(safe-area-inset-bottom,0px));border:none;overflow:hidden}
 .rdBody.rdBrowse .rdMain,.rdPane:not([data-focused]){display:none}
 .rdTree{overflow-y:auto;overflow-x:hidden;flex:1}
 .rdTree .rdCategory{font-size:13px}
 .rdTree .rdItem{font-size:15px;gap:10px}
 .rdTree .rdGroup{gap:5px}
 .rdTree .rdGlyph,.rdMarker{color:var(--rm-light,var(--rd-blue))}
 body[data-ds-dark-theme] :is(.rdTree .rdGlyph,.rdMarker){color:var(--rm-dark,var(--rd-blue))}
 .rdMarker{display:inline-block;vertical-align:2px;margin-right:7px;border-radius:50%;width:8px;height:8px;background:currentColor}
 .rdPaneTop{padding:6px 5px 7px 15px;border-bottom:1px solid var(--rd-line)}
 .rdPaneTop strong{color:var(--rd-ink)}
 .rdLog{padding:15px 14px;overflow-wrap:anywhere;line-height:1.6;font-size:15px}
 .rdMessage{padding-bottom:17px}
 .rdCompose{margin:5px 10px max(10px,env(safe-area-inset-bottom,0px));padding:7px 7px 7px 12px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:5px}
 /* DSH's fixed 34px diagnostics launcher sits 16px from the right edge. */
 body:has(button[aria-label*="Host CPU"]) .rdCompose{margin-right:58px}
 .rdCompose .rdError{grid-column:1/-1;max-height:64px;overflow:auto}
 .rdCompose textarea{font-size:16px;height:68px;line-height:22px;resize:none;padding:4px 0;overflow:auto}
 .rdComposeBar{margin:0}
 .rdComposeBar small{display:none}
 .rdPreferences{min-height:0;padding:14px 14px calc(20px + env(safe-area-inset-bottom,0px));overscroll-behavior:contain}
}
@media (max-height:500px) and (max-width:1023px){
 .rdPaneTop{padding-block:0}
 .rdCompose textarea{height:44px}
 .rdCompose{padding-block:3px;margin-block:2px max(4px,env(safe-area-inset-bottom,0px))}
}
@media (max-width:375px){.rdTop .rdBrowseToggle svg,.rdTop .rdCountLabel{display:none}}
` + tabCss;

// client/session-bookmarks.js
var valid = (id) => typeof id === "string" && /^[A-Za-z0-9_.-]{1,256}$/.test(id);
var route = (p) => p && valid(p.target) && valid(p.workspaceId) && valid(p.sessionId) ? { target: p.target, workspaceId: p.workspaceId, sessionId: p.sessionId } : null;
function bookmarkKey(relayOrigin, self) {
  try {
    const url = new URL(relayOrigin);
    if (!valid(self) || !["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    return "dsh-relay.positions.v1." + JSON.stringify([url.origin, self]);
  } catch {
    return null;
  }
}
function capture(state) {
  const panes = state.visible.slice(0, 2).map((key) => state.panes.find((p) => p.key === key)).filter((p) => route(p) && !p.retired && p.blocked !== "SESSION_NOT_FOUND");
  return panes.length ? { entries: panes.map(route), focus: Math.max(0, panes.findIndex((p) => p.key === state.focused)) } : null;
}
function loadPosition(key, storage) {
  if (!key) return null;
  try {
    const raw = (storage || window.localStorage).getItem(key);
    if (!raw || raw.length > 2048) return null;
    const value = JSON.parse(raw);
    if (!Array.isArray(value?.entries) || ![1, 2].includes(value.entries.length)) return null;
    const entries = value.entries.map(route);
    if (entries.some((e) => !e) || new Set(entries.map((e) => JSON.stringify(e))).size !== entries.length) return null;
    return { entries, focus: value.focus === 1 && entries.length === 2 ? 1 : 0 };
  } catch {
    return null;
  }
}
function savePosition(key, value, storage) {
  if (!key) return;
  try {
    const store = storage || window.localStorage;
    if (!value) store.removeItem(key);
    else store.setItem(key, JSON.stringify({ entries: value.entries.slice(0, 2).map(route), focus: value.focus === 1 ? 1 : 0 }));
  } catch {
  }
}
function pinRoutes(items) {
  const unique = /* @__PURE__ */ new Map();
  for (const item of items) {
    const entry = route(item);
    if (entry) unique.set(JSON.stringify(entry), entry);
    if (unique.size >= 100) break;
  }
  return [...unique.values()];
}
function loadPins(scope, storage) {
  if (!scope) return [];
  try {
    const raw = (storage || window.localStorage).getItem(scope + ".pins");
    if (!raw || raw.length > 96 * 1024) return [];
    const items = JSON.parse(raw);
    return Array.isArray(items) ? pinRoutes(items) : [];
  } catch {
    return [];
  }
}
function savePins(scope, panes, storage) {
  if (!scope) return;
  try {
    const store = storage || window.localStorage;
    const pins = pinRoutes(panes);
    if (pins.length) store.setItem(scope + ".pins", JSON.stringify(pins));
    else store.removeItem(scope + ".pins");
  } catch {
  }
}
var identity = (p) => JSON.stringify([p.target, p.workspaceId, p.sessionId]);
var fingerprint = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
function tabRoutes(items) {
  const unique = /* @__PURE__ */ new Map();
  for (const p of items) {
    const entry = route(p);
    if (!entry || p.retired || p.deviceSettings || p.companion || ["DENIED", "SESSION_NOT_FOUND", "WORKSPACE_NOT_FOUND"].includes(p.blocked)) continue;
    if (fingerprint(p.resumeId) && !p.unopened) entry.resumeId = p.resumeId;
    if (p.selected === true) entry.selected = true;
    unique.set(identity(entry), entry);
    if (unique.size >= 100) break;
  }
  return [...unique.values()];
}
function loadTabs(scope, storage) {
  if (!scope) return [];
  try {
    const raw = (storage || window.localStorage).getItem(scope + ".tabs");
    if (!raw || raw.length > 96 * 1024) return [];
    const items = JSON.parse(raw);
    return Array.isArray(items) ? tabRoutes(items) : [];
  } catch {
    return [];
  }
}
function saveTabs(scope, tabs, storage) {
  if (!scope) return;
  try {
    const store = storage || window.localStorage;
    if (tabs.length) store.setItem(scope + ".tabs", JSON.stringify(tabRoutes(tabs)));
    else store.removeItem(scope + ".tabs");
  } catch {
  }
}
function trackTabs(desk, scope, self, storage) {
  let saved = loadTabs(scope, storage), pins = loadPins(scope, storage);
  let position = loadPosition(scope, storage);
  let first = true, opening = false, merging = false, previousLive = /* @__PURE__ */ new Set();
  let lastPins = "[]", previousTabs;
  function storePosition(next) {
    if (JSON.stringify(position) === JSON.stringify(next)) return;
    position = next;
    savePosition(scope, next, storage);
  }
  function persist() {
    const s = desk.get();
    if (opening && (s.inView === false || s.inView && !s.restoring || s.error || s.problem)) opening = false;
    if (!scope || merging || s.devices?.self !== self) return;
    if (opening && !s.panes.length) return;
    if (!s.panes.length && !previousLive.size) return;
    const current = s.panes.find((p) => p.key === s.focused);
    const local = !s.inView && current?.local;
    const live = tabRoutes(s.panes);
    const byId = new Map(live.map((p) => [identity(p), p]));
    const closed = (p) => previousLive.has(identity(p)) && !byId.has(identity(p));
    const cleared = !s.panes.length && s.empty;
    if (local || cleared || position?.entries.some(closed)) storePosition(null);
    if (s.inView && !s.preferences && !s.switchLayout && !s.preview && !s.problem && !s.rechecking) {
      const visible = capture(s);
      if (visible && visible.entries.every((p) => byId.has(identity(p)))) storePosition(visible);
    }
    if (local && byId.has(identity(current))) byId.get(identity(current)).selected = true;
    const signature = JSON.stringify(live);
    if (signature !== previousTabs) {
      const next = [];
      for (const p of saved) {
        const id = identity(p);
        if (byId.has(id)) {
          next.push(byId.get(id));
          byId.delete(id);
        } else if (!previousLive.has(id) && !cleared) next.push(p);
      }
      saved = next.concat([...byId.values()]);
      previousTabs = signature;
      saveTabs(scope, saved, storage);
    }
    const pinned = pinRoutes(s.pinnedKeys.map((key) => s.panes.find((p) => p.key === key)));
    const pinSignature = JSON.stringify(pinned);
    if (lastPins !== pinSignature || cleared) {
      lastPins = pinSignature;
      const remaining = new Set(pinned.map(identity));
      pins = cleared ? [] : pinRoutes([...pins.filter((p) => remaining.has(identity(p)) || !previousLive.has(identity(p)) && !live.some((t) => identity(t) === identity(p))), ...pinned]);
      savePins(scope, pins, storage);
    }
    previousLive = new Set(live.map(identity));
  }
  function prune(ids) {
    pruneBookmarks(scope, ids, storage);
    saved = saved.filter((p) => ids.has(p.target));
    pins = pins.filter((p) => ids.has(p.target));
    if (position?.entries.some((p) => !ids.has(p.target))) position = loadPosition(scope, storage);
  }
  function restore(snap, cancelled, open, openLocal, localStatus2) {
    if (!scope || snap.discovering || snap.error || snap.devices?.self !== self || !snap.devices.instance) return;
    const s = desk.get();
    if (snap.loading && (!first || cancelled || !position || s.inView || s.panes.length || !snap.groups.some((g) => g.loading) || position.entries.some((p) => !snap.groups.some((g) => g.peer.id === p.target && !g.loading)))) return;
    if (opening && !s.panes.length && !s.error && !s.problem) return;
    opening = false;
    const replaced = new Set(saved.filter((p) => {
      const d = snap.devices.peers.find((d2) => d2.id === p.target);
      return p.resumeId && d?.online && d.capable && p.resumeId !== d.resumeId;
    }).map((p) => p.target));
    if (replaced.size) {
      saved = saved.filter((p) => !replaced.has(p.target));
      pins = pins.filter((p) => !replaced.has(p.target));
      saveTabs(scope, saved, storage);
      savePins(scope, pins, storage);
      if (position?.entries.some((p) => replaced.has(p.target))) {
        storePosition(null);
      }
    }
    if (first && !cancelled && !position && !s.inView && !s.panes.length) {
      const local = saved.find((p) => p.target === self && p.selected);
      if (local) {
        const here = snap.groups.find((g) => g.peer.local && g.peer.id === self && g.peer.instance === snap.devices.instance);
        const status = localStatus2 ? localStatus2(local) : here?.error || !here ? "wait" : snap.rows.some((r) => r.peer.local && r.peer.id === self && r.peer.instance === snap.devices.instance && !r.archived && r.workspaceId === local.workspaceId && r.id === local.sessionId) ? "open" : "skip";
        if (status === "wait") return "wait";
        first = false;
        if (status === "open" && here) openLocal(local.sessionId);
      }
    }
    if (first) {
      first = false;
      if (!cancelled && !s.inView && !s.panes.length) {
        const primary = position?.entries[position.focus];
        const ready2 = snap.loading ? { ...snap, loading: false } : snap;
        const resume = resolvePosition(position, ready2, self) || primary && position.entries.length === 2 && resolvePosition({ entries: [primary], focus: 0 }, ready2, self);
        if (resume) {
          for (const entry of resume.entries) {
            const group2 = snap.groups.find((g) => g.peer.id === entry.target);
            const peer = group2.peer;
            if (!peer.native || peer.local || !peer.mutual || !fingerprint(peer.resumeId)) continue;
            entry.resumeId = peer.resumeId;
            const row = group2.rows?.find((r) => (snap.filter === "active" ? !r.archived : r.archived === false) && r.peer.id === entry.target && r.peer.instance === entry.instance && r.peer.resumeId === peer.resumeId && r.workspaceId === entry.workspaceId && r.id === entry.sessionId);
            if (row) entry.indexed = { title: row.title };
          }
          opening = true;
          open(resume);
          return;
        }
      }
    }
    if (snap.loading || !saved.length && !pins.length) return;
    merging = true;
    try {
      desk.restorePins(pins, snap, saved);
    } finally {
      merging = false;
    }
    persist();
  }
  return { scope, restore, prune, stop: desk.subscribe(persist) };
}
function pruneBookmarks(scope, ids, storage) {
  const keep = (entry) => ids.has(entry.target);
  const tabs = loadTabs(scope, storage);
  if (!tabs.every(keep)) saveTabs(scope, tabs.filter(keep), storage);
  const pins = loadPins(scope, storage);
  if (!pins.every(keep)) savePins(scope, pins.filter(keep), storage);
  const position = loadPosition(scope, storage);
  if (!position || position.entries.every(keep)) return;
  const entries = position.entries.filter(keep);
  savePosition(scope, entries.length ? { entries, focus: 0 } : null, storage);
}
function resolvePosition(position, index, self) {
  if (!position || index.loading || index.error || index.devices?.self !== self || !index.devices.instance) return null;
  const entries = [];
  for (const item of position.entries) {
    const group2 = index.groups.find((g) => g.peer.id === item.target);
    if (!group2 || group2.error || group2.loading || !group2.peer.online || !group2.peer.capable || !group2.peer.instance || !group2.workspaces.some((w) => w.id === item.workspaceId)) return null;
    entries.push({ ...item, instance: group2.peer.instance });
  }
  return { self, instance: index.devices.instance, entries, focus: position.focus };
}

// client/workspace-list.jsx
var preference = "dsh-relay.session-list.mode";
function preferredMode(scope) {
  try {
    const mode = window.localStorage.getItem(scope ? scope + ".mode" : preference);
    if (mode === "flat" || mode === "machines" || mode === "workspaces" || mode === "native") return mode;
  } catch {
  }
  return "machines";
}
function nativeListOnly(entries) {
  return preferredMode(bookmarkKey(entries.origin, entries.self)) === "native";
}
function rememberMode(scope, mode) {
  try {
    window.localStorage.setItem(scope ? scope + ".mode" : preference, mode);
  } catch {
  }
}
function createWorkspaceNavigation() {
  const listeners = /* @__PURE__ */ new Set();
  let native = false, scope = null;
  const navigation = {
    cancelled: false,
    interaction: 0,
    get: () => native,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    bindScope(next) {
      if (!next || next === scope) return;
      const initial = !scope;
      scope = next;
      if (initial && native) rememberMode(scope, "native");
      if (!initial && native) navigation.setNative(false);
    },
    setNative(next) {
      navigation.cancelled = true;
      if (native === next) return;
      native = next;
      if (native && scope) rememberMode(scope, "native");
      for (const fn of listeners) fn();
    },
    attach(doc) {
      if (!doc?.addEventListener) return;
      const userAction = (event) => {
        const target = event.target;
        if (event.isTrusted === false && !target?.closest?.("[data-sidebar-list-area]")) return;
        navigation.interaction++;
        navigation.cancelled = true;
        if (target?.closest?.("[data-relay-index]")) return;
        if (event.type === "pointerdown") return;
        const list = target?.closest?.("[data-sidebar-list-area]");
        const enter = event.type === "keydown" && event.key === "Enter" && !event.isComposing;
        if (list && list !== target && (event.type === "click" || enter) || enter && target?.closest?.("[data-sidebar-workspace-header] input")) {
          navigation.setNative(true);
        }
      };
      const events = ["pointerdown", "click", "keydown"];
      for (const type of events) doc.addEventListener(type, userAction, true);
      return () => {
        for (const type of events) doc.removeEventListener(type, userAction, true);
      };
    }
  };
  return navigation;
}
function DeviceTip({ anchor, name: name2, dismiss, touch: touch2 }) {
  const bubble = React12.useRef(null);
  function position() {
    const rect = anchor.getBoundingClientRect();
    const el = bubble.current;
    const { width, height } = el.getBoundingClientRect();
    if (touch2) {
      el.style.left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width)) + "px";
      el.style.top = (rect.top > height + 14 ? rect.top - height - 6 : rect.bottom + 6) + "px";
      return;
    }
    const left = rect.right + 10 + width <= window.innerWidth - 8 ? rect.right + 10 : rect.left - width - 10;
    el.style.left = Math.max(8, left) + "px";
    el.style.top = Math.max(8, Math.min(rect.top + (rect.height - height) / 2, window.innerHeight - height - 8)) + "px";
  }
  React12.useLayoutEffect(position);
  React12.useEffect(() => {
    const hide = () => dismiss(null);
    const key = (e) => {
      if (e.key === "Escape" || e.key === "Tab") hide();
    };
    const outside = (e) => {
      if (!anchor.contains(e.target)) hide();
    };
    const focus = (e) => {
      if (!e.target.contains(anchor)) hide();
    };
    const scroll = () => {
      const list = anchor.closest("[data-sidebar-list-area]");
      if (touch2 || !list || !anchor.closest(":focus-visible")) return hide();
      const box = list.getBoundingClientRect(), rect = anchor.getBoundingClientRect();
      if (rect.bottom <= box.top || rect.top >= box.bottom) return hide();
      position();
    };
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", hide);
    window.addEventListener("blur", hide);
    document.addEventListener("keydown", key);
    const pointer = touch2 ? "pointerdown" : "pointermove";
    document.addEventListener(pointer, outside, true);
    document.addEventListener("focusin", focus);
    return () => {
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("blur", hide);
      document.removeEventListener("keydown", key);
      document.removeEventListener(pointer, outside, true);
      document.removeEventListener("focusin", focus);
    };
  }, [anchor, dismiss, touch2]);
  return (0, import_react_dom4.createPortal)(/* @__PURE__ */ React12.createElement("span", { "data-rm-tooltip": "", role: "tooltip", ref: bubble, dir: "auto" }, name2), document.body);
}
function SessionRow({ row, title, name: name2, flat, selected, open, color, touch: touch2 }) {
  const [anchor, setAnchor] = React12.useState(null);
  const icon = React12.useRef(null);
  const peer = row.peer;
  const hide = () => setAnchor(null);
  const route2 = { "data-desk-session": row.id, "data-session-machine": peer.id };
  const label = flat ? title + " \xB7 " + name2 : void 0;
  const caption = /* @__PURE__ */ React12.createElement("span", { className: "rmTitle" }, title);
  const glyph = flat && (peer.local ? /* @__PURE__ */ React12.createElement(Computer, { size: 15 }) : /* @__PURE__ */ React12.createElement(
    "svg",
    {
      width: "15",
      height: "15",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.7",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true"
    },
    /* @__PURE__ */ React12.createElement("path", { d: "M7 19h10.5a4.5 4.5 0 0 0 .6-8.96A6.5 6.5 0 0 0 5.4 9.3 5 5 0 0 0 7 19Z" })
  ));
  if (flat && touch2) return /* @__PURE__ */ React12.createElement("div", { className: "rmRow", ...route2, "data-selected": selected || void 0 }, /* @__PURE__ */ React12.createElement(
    "button",
    {
      type: "button",
      className: "rmOpen",
      "aria-pressed": selected,
      "aria-label": label,
      onClick: (e) => open(row, e?.altKey)
    },
    caption
  ), /* @__PURE__ */ React12.createElement(
    "button",
    {
      type: "button",
      className: "rmDevice",
      "data-kind": peer.local ? "local" : "remote",
      style: color,
      "aria-label": name2,
      "aria-expanded": !!anchor,
      onBlur: hide,
      onClick: (e) => setAnchor(anchor ? null : e.currentTarget)
    },
    glyph
  ), anchor && /* @__PURE__ */ React12.createElement(DeviceTip, { touch: true, anchor, name: name2, dismiss: setAnchor }));
  return /* @__PURE__ */ React12.createElement(
    "button",
    {
      type: "button",
      className: "rmRow",
      ...route2,
      "aria-pressed": selected,
      "aria-label": label,
      title: [name2, row.workspaceName, title].filter(Boolean).join(" / "),
      onFocus: (e) => {
        if (flat && e.currentTarget.matches(":focus-visible")) setAnchor(icon.current);
      },
      onBlur: hide,
      onClick: (e) => {
        hide();
        open(row, e?.altKey);
      }
    },
    caption,
    flat && /* @__PURE__ */ React12.createElement(
      "span",
      {
        className: "rmDevice",
        style: color,
        "data-kind": peer.local ? "local" : "remote",
        ref: icon,
        "aria-hidden": "true",
        title: "",
        onPointerLeave: hide,
        onPointerMove: (e) => {
          if (!anchor && e.pointerType !== "touch") setAnchor(e.currentTarget);
        }
      },
      glyph
    ),
    flat && anchor && /* @__PURE__ */ React12.createElement(DeviceTip, { anchor, name: name2, dismiss: setAnchor })
  );
}
function WorkspaceHeading({ group: group2, color, touch: touch2, text, expanded, toggle, create }) {
  const { peer, workspace, label } = group2;
  const name2 = peer.name || peer.id;
  const caption = label + " \xB7 " + name2;
  const [anchor, setAnchor] = React12.useState(null);
  const hide = () => setAnchor(null);
  return /* @__PURE__ */ React12.createElement("div", { className: "rmHeading" }, /* @__PURE__ */ React12.createElement(
    "button",
    {
      type: "button",
      className: "rmFold",
      "aria-expanded": expanded,
      title: caption + " / " + workspace.id,
      "aria-label": caption,
      onClick: toggle
    },
    /* @__PURE__ */ React12.createElement("i", null),
    /* @__PURE__ */ React12.createElement("span", null, label)
  ), /* @__PURE__ */ React12.createElement(
    "button",
    {
      type: "button",
      className: "rmDevice",
      "aria-label": name2,
      "aria-expanded": !!anchor,
      "data-kind": peer.local ? "local" : "remote",
      style: color,
      onBlur: hide,
      onFocus: (e) => {
        if (!touch2 && e.currentTarget.matches(":focus-visible")) setAnchor(e.currentTarget);
      },
      onPointerEnter: (e) => {
        if (!touch2 && e.pointerType !== "touch") setAnchor(e.currentTarget);
      },
      onPointerLeave: () => {
        if (!touch2) hide();
      },
      onClick: (e) => setAnchor(touch2 && anchor ? null : e.currentTarget)
    },
    /* @__PURE__ */ React12.createElement(Computer, { size: 15 })
  ), anchor && /* @__PURE__ */ React12.createElement(DeviceTip, { touch: touch2, anchor, name: name2, dismiss: hide }), /* @__PURE__ */ React12.createElement(
    "button",
    {
      type: "button",
      "data-desk-new": peer.id,
      className: "rmPlus",
      "aria-label": text("\u65B0\u4F1A\u8BDD \xB7 ", "New chat \xB7 ") + caption,
      title: text("\u65B0\u4F1A\u8BDD \xB7 ", "New chat \xB7 ") + caption,
      onClick: create
    },
    "\uFF0B"
  ));
}
function LocalTabs({ desk, state, text, colors, snap, onSettings }) {
  const [mount2, setMount] = React12.useState(null);
  React12.useLayoutEffect(() => {
    const node = document.createElement("div");
    node.setAttribute("data-dsh-local-tabs", "");
    node.style.cssText = "flex:none;min-width:0";
    const locate = () => {
      const main = document.querySelector('[data-slot="main"] > [data-slot="main.conversation"]')?.parentElement;
      if (main?.parentElement && node.nextSibling !== main) main.parentElement.insertBefore(node, main);
      if (!main && node.isConnected) node.remove();
    };
    locate();
    setMount(node);
    const observer = new MutationObserver(locate);
    if (node.parentElement) observer.observe(node.parentElement, { childList: true });
    else observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      node.remove();
    };
  }, []);
  const available = (p) => p.local || !snap.error && snap.devices?.self === state.devices?.self && snap.devices?.instance === state.devices?.instance && snap.groups.some((g) => !g.error && g.peer.id === p.target && g.peer.instance === p.instance && (p.deviceSettings ? g.peer.native && g.peer.mutual : g.workspaces.some((w) => w.id === p.workspaceId)));
  return mount2 && (0, import_react_dom4.createPortal)(/* @__PURE__ */ React12.createElement("div", { "data-dsh-session-tree": "", style: { padding: "var(--dsh-frame-top-clearance,0px) 0 0" } }, /* @__PURE__ */ React12.createElement("style", null, deskCss), /* @__PURE__ */ React12.createElement("header", { className: "rdTop" }, /* @__PURE__ */ React12.createElement(ChatTabs, { desk, state, colors, text, available }), /* @__PURE__ */ React12.createElement("button", { "data-desk-settings": "", onClick: onSettings }, text("\u8BBE\u5907\u7BA1\u7406", "Device management")))), mount2);
}
function SettingsIcon() {
  return /* @__PURE__ */ React12.createElement(
    "svg",
    {
      width: "16",
      height: "16",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinejoin: "round",
      "aria-hidden": "true"
    },
    /* @__PURE__ */ React12.createElement("circle", { cx: "12", cy: "12", r: "3.2" }),
    /* @__PURE__ */ React12.createElement("path", { d: "M10 2h4l.6 2.6 2 .9 2.3-1.4 2.7 3-1.5 2.1.7 1.8 2.2.6v3l-2.6.6-.9 1.8 1.3 2-2.7 2.5-2.2-1.4-1.7.6-.5 2h-3.4l-.5-2-1.7-.6-2.2 1.4L3.2 19l1.3-2-.9-1.8-2.6-.6v-3l2.2-.6.7-1.8-1.5-2.1 2.7-3 2.3 1.4 2-.9Z" })
  );
}
function WorkspaceList({ desk, index, t, busy, onOpen, onLocal, onLocalNew, onLocalSettings, self, relayOrigin, registry, renderUpdate, navigation: clientNavigation, onActivateLive }) {
  const text = t?.("localeTag") === "en" ? (_, en2) => en2 : (zh2) => zh2;
  const button = React12.useRef(null);
  const [area, setArea] = React12.useState(null);
  const scope = bookmarkKey(relayOrigin, self);
  const [viewMode, setMode] = React12.useState(() => ({ scope, mode: preferredMode(scope) }));
  const [navigation] = React12.useState(() => clientNavigation ?? createWorkspaceNavigation());
  React12.useEffect(() => navigation.bindScope(scope), [navigation, scope]);
  const native = React12.useSyncExternalStore(navigation.subscribe, navigation.get);
  const mode = native ? "native" : viewMode.scope === scope ? viewMode.mode : preferredMode(scope);
  const [status, setStatus] = React12.useState("");
  const [folded, fold] = React12.useState({});
  const [depth, setDepth] = React12.useState({});
  const [limit, setLimit] = React12.useState(80);
  const snap = React12.useSyncExternalStore(index.subscribe, index.get);
  const state = React12.useSyncExternalStore(desk.subscribe, desk.get);
  const active = !!area && mode !== "native";
  const [order, setOrder] = useSessionSort(scope, area, active, snap.rows);
  const filter = snap.filter || "active";
  const batch = useBatchArchive(index, JSON.stringify([scope, snap.devices?.instance, mode, filter]), text, setStatus);
  const setFilter = (value) => index.setFilter(value);
  React12.useEffect(() => {
    const header2 = button.current?.closest("[data-sidebar-workspace-header]");
    const region = header2?.parentElement?.querySelector(":scope > [data-sidebar-list-area]");
    if (region && region.parentElement === header2.parentElement) setArea(region);
  }, []);
  React12.useEffect(() => {
    const view = window.matchMedia("(min-width: 1024px), (min-width: 901px) and (pointer: fine)");
    const sync = () => desk.sidebar(active && view.matches);
    sync();
    view.addEventListener("change", sync);
    return () => {
      view.removeEventListener("change", sync);
      desk.sidebar(false);
    };
  }, [active, desk]);
  React12.useEffect(() => {
    if (navigation.history?.scope !== scope) {
      navigation.history?.stop();
      navigation.history = scope ? trackTabs(desk, scope, self) : null;
    }
    const history = navigation.history;
    if (!history) return;
    if (registry?.current.known && registry.self === self) {
      const ids = /* @__PURE__ */ new Set([self, ...registry.remotes.map((p) => p.id)]);
      if (!ids.has("")) history.prune(ids);
    }
  }, [scope, self, registry, navigation, desk]);
  React12.useEffect(() => {
    const history = navigation.history;
    if (!history || !active) return;
    const restore = () => {
      if (document.hidden || index.get() !== snap || navigation.history !== history) return;
      const result = history.restore(
        snap,
        navigation.cancelled,
        (resume) => {
          navigation.cancelled = true;
          onOpen("", false, null, resume);
        },
        (id) => {
          navigation.cancelled = true;
          onLocal(id);
        },
        navigation.localStatus
      );
      navigation.retryLocal = result === "wait" ? restore : void 0;
    };
    restore();
    return () => {
      if (navigation.retryLocal === restore) navigation.retryLocal = void 0;
    };
  }, [active, scope, snap, navigation, desk, state.inView, state.panes.length, state.error, state.restoring, onOpen, onLocal]);
  React12.useEffect(() => {
    if (!active || !desk.warmup) return;
    const pool = desk.warmup;
    let timer;
    const check = () => {
      const snapshot = index.get();
      if (snapshot.error) {
        pool.clear();
        desk.retained.clear();
      } else if (snapshot.devices) {
        pool.check(snapshot.devices, snapshot.groups);
        desk.retained.check(snapshot.devices, snapshot.groups);
      }
    };
    const off = index.subscribe(check);
    const cancel = () => clearTimeout(timer);
    const intent = (event) => {
      if (event.type.startsWith("pointer") && (event.pointerType === "touch" || event.isPrimary === false)) return;
      if (event.type === "pointerdown" && event.button !== 0) return;
      if (event.type === "focusin" && !event.target.matches?.(":focus-visible")) return;
      if (event.target.closest?.("button.rmDevice") || event.target.closest?.("[data-rm-archived]")) return;
      const el = event.target.closest?.('[data-desk-new],[data-session-machine],.rmFold[aria-expanded="false"]');
      if (!el || !area.contains(el) || el.contains(event.relatedTarget)) return;
      const target = el.dataset.deskNew || el.dataset.sessionMachine || el.closest("[data-rm-host]")?.dataset.rmHost;
      const begin = () => {
        const snapshot = index.get(), current = desk.get();
        const group2 = snapshot.groups.find((g) => g.peer.id === target);
        if (!el.isConnected || document.hidden || current.rechecking || snapshot.error || group2?.error || !group2?.workspaces?.length || group2.workspaces.some((w) => desk.retained.recent({
          target,
          instance: group2.peer.instance,
          workspaceId: w.id,
          sessionId: el.dataset.deskSession
        })) || current.panes.some((p) => p.native && (!p.blocked || desk.retained.has(p)) && p.target === target && p.instance === group2.peer.instance && p.sessionId === el.dataset.deskSession)) return;
        pool.prepare(snapshot.devices, group2.peer, desk.spareCapacity() - desk.retained.closedCount());
      };
      cancel();
      if (event.type === "pointerdown" || event.type === "click") begin();
      else timer = setTimeout(begin, 200);
    };
    const leave = (event) => {
      const el = event.target.closest?.("[data-desk-new],[data-session-machine],.rmFold");
      if (el && !el.contains(event.relatedTarget)) cancel();
    };
    const events = ["pointerover", "focusin", "pointerdown", "click"];
    for (const name2 of events) area.addEventListener(name2, intent, true);
    area.addEventListener("pointerout", leave, true);
    area.addEventListener("focusout", leave, true);
    document.addEventListener("visibilitychange", check);
    return () => {
      off();
      cancel();
      for (const name2 of events) area.removeEventListener(name2, intent, true);
      area.removeEventListener("pointerout", leave, true);
      area.removeEventListener("focusout", leave, true);
      document.removeEventListener("visibilitychange", check);
    };
  }, [active, desk, index, area]);
  const openIds = JSON.stringify(state.panes.filter((p) => p.sessionId && !p.blocked && !p.retired).map((p) => [p.target, p.instance, p.workspaceId, p.sessionId]));
  React12.useEffect(() => {
    if (!active) return;
    let stopped = false, timer, first = true;
    const refresh = async () => {
      clearTimeout(timer);
      if (!document.hidden) {
        const saved = first && nativeArchiveFilter();
        first = false;
        if (saved && saved !== index.get().filter) await index.setFilter(saved);
        else await index.refresh();
      }
      if (!stopped) timer = setTimeout(refresh, 9e3);
    };
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      index.clear();
    };
  }, [active, index, self, scope]);
  React12.useEffect(() => {
    if (!active || openIds === "[]") return;
    const timer = setTimeout(() => {
      const snap2 = index.get();
      if (document.hidden || snap2.loading || snap2.error || snap2.filter === "archived") return;
      const missing = JSON.parse(openIds).some(([target, instance, workspaceId, id]) => !snap2.rows.some((r) => r.peer.id === target && r.peer.instance === instance && r.workspaceId === workspaceId && r.id === id));
      if (missing) void index.refresh();
    }, 600);
    return () => clearTimeout(timer);
  }, [openIds, active, index]);
  function choose(value) {
    if (value === "native") {
      desk.warmup?.clear();
    }
    setMode({ scope, mode: value });
    rememberMode(scope, value);
    navigation.setNative(value === "native");
    setLimit(80);
    setStatus("");
    if (area) area.scrollTop = 0;
  }
  const alert = text("\u4F1A\u8BDD\u6682\u4E0D\u53EF\u7528\uFF0C\u8BF7\u5237\u65B0\u5217\u8868\u3002", "Session unavailable. Refresh the list.");
  const open = async (row, split = false) => {
    navigation.cancelled = true;
    if (row.archived) {
      setStatus(text("\u8BF7\u5148\u53D6\u6D88\u5F52\u6863\uFF0C\u518D\u6253\u5F00\u4F1A\u8BDD\u3002", "Unarchive the session to open it."));
      return;
    }
    setStatus("");
    try {
      if (row.peer.local && !(split && state.inView)) {
        if (row.id) onLocal(row.id);
        else await onLocalNew(row.workspaceId, row.fallback);
      } else {
        const source = snap.devices && { self: snap.devices.self, instance: snap.devices.instance };
        const peer = row.peer;
        const live = state.inView && !state.preferences && !state.problem && !split && row.id && source && source.self === state.devices?.self && source.instance === state.devices?.instance && peer.online && peer.native && peer.mutual && state.panes.find((p) => p.native && !p.local && !p.blocked && !p.retired && p.target === peer.id && p.instance === peer.instance && p.workspaceId === row.workspaceId && p.sessionId === row.id);
        if (live && live.resumeId === peer.resumeId) {
          onActivateLive?.();
          return desk.activate(live.key);
        }
        onOpen("", false, {
          id: row.id,
          title: row.title,
          split: !!split,
          workspaceId: row.workspaceId,
          source,
          peer: { id: peer.id, instance: peer.instance, native: peer.native, local: peer.local, mutual: peer.mutual }
        });
      }
    } catch {
      setStatus(alert);
    }
  };
  const openSettings = (peer) => {
    navigation.cancelled = true;
    setStatus("");
    try {
      if (peer.local) return onLocalSettings();
      const { self: self2, instance } = snap.devices;
      onOpen("", false, {
        deviceSettings: true,
        source: { self: self2, instance },
        peer: { id: peer.id, instance: peer.instance, native: peer.native, mutual: peer.mutual }
      });
    } catch {
      setStatus(text("\u6682\u65F6\u65E0\u6CD5\u6253\u5F00 DSH \u8BBE\u7F6E\uFF0C\u8BF7\u68C0\u67E5\u8BE5\u8BBE\u5907\u7684\u8BBE\u7F6E\u6743\u9650\u3002", "DSH settings are unavailable. Check access on this device."));
    }
  };
  function newOnMachine({ peer, workspaces, rows: rows2 }, split) {
    const visible = state.panes.filter((p) => !p.blocked && !p.retired && p.target === peer.id && p.instance === peer.instance && state.visible.includes(p.key));
    const active2 = visible.find((p) => p.key === state.focused) ?? visible[0];
    const recent = rows2.reduce((best, row) => !row.archived && (!best || row.updatedAt > best.updatedAt) ? row : best, void 0);
    const workspace = workspaces.find((w) => w.id === active2?.workspaceId) ?? workspaces.find((w) => w.id === recent?.workspaceId) ?? workspaces[0];
    if (peer.local && !(split && state.inView)) return open({ peer, fallback: workspace.id });
    return open({ peer, workspaceId: workspace.id }, split);
  }
  const act = async (row, action, title) => {
    const interaction = navigation.interaction;
    setStatus("");
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(row.id);
        setStatus(text("\u5DF2\u590D\u5236 Session ID", "Session ID copied"));
        return;
      }
      const result = await index.organize(row, action, title);
      if (navigation.get() || index.get().devices?.instance !== snap.devices?.instance) return;
      if (action === "archive") {
        setStatus(/* @__PURE__ */ React12.createElement(React12.Fragment, null, text("\u5DF2\u5F52\u6863", "Archived"), " ", /* @__PURE__ */ React12.createElement("button", { type: "button", onClick: () => act(row, "restore") }, text("\u64A4\u9500", "Undo"))));
      }
      if (action === "restore") setStatus(text("\u5DF2\u53D6\u6D88\u5F52\u6863", "Unarchived"));
      if (action === "fork" && result.sessionId && interaction === navigation.interaction) {
        const clone = index.get().rows.find((r) => r.peer.id === row.peer.id && r.peer.instance === row.peer.instance && r.workspaceId === row.workspaceId && r.id === result.sessionId);
        if (clone) await open(clone);
        else setStatus(text("\u5DF2\u5206\u53C9\uFF0C\u8BF7\u5237\u65B0\u5217\u8868\u3002", "Fork created. Refresh the list."));
      }
    } catch (e) {
      setStatus(e?.code === "BUSY" ? text("\u4F1A\u8BDD\u6B63\u5728\u8FD0\u884C\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002", "Session busy. Try again later.") : alert);
    }
  };
  const machine = (p) => p.name || p.id;
  const touch2 = window.matchMedia?.("(pointer: coarse)").matches;
  const colors = deviceColors((snap.groups || []).map((g) => g.peer));
  const rowButton = (row, flat) => {
    const title = row.title || text("\u672A\u547D\u540D\u4F1A\u8BDD", "Untitled");
    const peer = row.peer;
    const checkbox = batch.entry(row, title, machine(peer));
    if (checkbox) return checkbox;
    const selected = state.panes.some((p) => (state.inView ? state.visible.includes(p.key) : p.local && state.focused === p.key) && p.target === peer.id && p.instance === peer.instance && p.sessionId === row.id && p.workspaceId === row.workspaceId);
    return /* @__PURE__ */ React12.createElement(SortableSession, { key: JSON.stringify([peer.id, peer.instance, row.workspaceId, row.id]), row, order, text }, /* @__PURE__ */ React12.createElement(
      SessionActions,
      {
        row,
        text,
        act,
        split: state.inView && !row.archived ? () => open(row, true) : void 0
      },
      /* @__PURE__ */ React12.createElement(SessionRow, { row, touch: touch2, color: colors.get(peer.id), title, name: machine(peer), flat, selected, open })
    ));
  };
  const more = (g) => g.next && /* @__PURE__ */ React12.createElement(
    "button",
    {
      key: g.peer.id,
      className: "rmMore",
      disabled: g.loading,
      onClick: () => index.more(g.peer.id)
    },
    text("\u52A0\u8F7D\u66F4\u591A", "Load more"),
    " \xB7 ",
    machine(g.peer)
  );
  const info = (g) => !g.peer.online ? text("\u79BB\u7EBF", "Offline") : !g.peer.capable ? text("\u9700\u5347\u7EA7", "Update") : g.error === "DENIED" ? g.peer.mutual ? text("\u5BF9\u65B9\u5DF2\u9650\u5236", "Restricted") : text("\u672A\u8FDE\u63A5", "Not connected") : g.error ? text("\u91CD\u8BD5", "Retry") : "";
  const rank = (p) => p.local ? 0 : !p.online ? 3 : !p.capable ? 2 : 1;
  const groups = [...snap.groups || []].sort((a, b) => rank(a.peer) - rank(b.peer));
  const rows = !active || mode === "machines" ? [] : sortRows(snap.rows || [], order);
  const projects = active && mode === "workspaces" ? workspaceGroups(groups, rows, order).filter((group2) => filter !== "archived" || group2.rows.length) : [];
  const updates = (peer) => !peer.local && peer.online && renderUpdate?.(peer);
  const canPair = (peer) => !peer.local && peer.online && peer.pairing === true && peer.mutual !== true;
  const connect = (peer) => canPair(peer) && /* @__PURE__ */ React12.createElement("button", { type: "button", className: "rmConnect", "data-rm-connect": peer.id, onClick: () => onOpen(peer.id, true) }, text("\u8FDE\u63A5", "Connect"));
  const hint = text("\u5C1A\u672A\u8FDE\u63A5\uFF0C\u8BF7\u5728\u8BBE\u5907\u7BA1\u7406\u4E2D\u8F93\u5165\u8BBE\u5907\u7801\u3002", "Enter the device code under Device management to connect.");
  const tabs = !state.inView && (state.panes.some((p) => p.local && p.key === state.focused) || !state.focused && !!state.panes.length) && /* @__PURE__ */ React12.createElement(LocalTabs, { desk, state, text, colors, snap, onSettings: () => onOpen("", true) });
  const idleReview = useIdleReview({ index, snap, scope, active, text, colors });
  const header = () => /* @__PURE__ */ React12.createElement(
    WorkspaceMenu,
    {
      button,
      area,
      busy,
      text,
      mode: active ? mode : "native",
      order: order?.mode || order,
      filter,
      group: choose,
      sort: setOrder,
      archive: setFilter,
      review: active ? idleReview.open : null,
      batch: active ? batch.action() : null,
      manage: () => onOpen("", true),
      settingsIcon: /* @__PURE__ */ React12.createElement(SettingsIcon, null)
    }
  );
  if (!active) return /* @__PURE__ */ React12.createElement(React12.Fragment, null, header(), tabs);
  const list = /* @__PURE__ */ React12.createElement(React12.Fragment, null, snap.error && /* @__PURE__ */ React12.createElement("button", { className: "rmMore", onClick: () => index.refresh() }, text("\u91CD\u65B0\u8FDE\u63A5", "Reconnect")), !groups.length && !snap.error && /* @__PURE__ */ React12.createElement("p", null, text("\u8BFB\u53D6\u4F1A\u8BDD\u2026", "Loading\u2026")), mode !== "machines" ? /* @__PURE__ */ React12.createElement(React12.Fragment, null, groups.map((g) => {
    const action = !g.peer.maintenance && updates(g.peer), pair = connect(g.peer);
    return action || pair ? /* @__PURE__ */ React12.createElement("div", { key: g.peer.id, className: "rmHeading" }, /* @__PURE__ */ React12.createElement("span", { style: { flex: 1 } }, machine(g.peer)), pair, action) : null;
  }), mode === "workspaces" ? /* @__PURE__ */ React12.createElement(React12.Fragment, null, projects.slice(0, limit).map((group2) => {
    const { key, peer, workspace, rows: rows2 } = group2;
    const expanded = folded[key] === void 0 ? rows2.length > 0 : !folded[key];
    const count = depth[key] || 6;
    return /* @__PURE__ */ React12.createElement("section", { key, className: "rmWorkspace", "data-rm-workspace": workspace.id, "data-rm-host": peer.id }, /* @__PURE__ */ React12.createElement(
      WorkspaceHeading,
      {
        group: group2,
        color: colors.get(peer.id),
        touch: touch2,
        text,
        expanded,
        toggle: () => fold({ ...folded, [key]: expanded }),
        create: (e) => {
          fold({ ...folded, [key]: false });
          void open({ peer, workspaceId: workspace.id, workspaceName: workspace.name }, e?.altKey);
        }
      }
    ), expanded && /* @__PURE__ */ React12.createElement("div", { className: "rmChildren" }, !rows2.length && /* @__PURE__ */ React12.createElement("p", null, group2.loading ? text("\u8BFB\u53D6\u4E2D\u2026", "Loading\u2026") : group2.hasMore ? text("\u53EF\u5728\u5217\u8868\u5E95\u90E8\u52A0\u8F7D\u66F4\u65E9\u7684\u4F1A\u8BDD", "Load older sessions below") : text("\u6682\u65E0\u4F1A\u8BDD", "No sessions")), rows2.slice(0, count).map((r) => rowButton(r, true)), rows2.length > count && /* @__PURE__ */ React12.createElement("button", { className: "rmMore", onClick: () => setDepth({ ...depth, [key]: count + 50 }) }, text("\u663E\u793A\u66F4\u591A", "Show more"))));
  }), !projects.length && !snap.loading && /* @__PURE__ */ React12.createElement("p", null, text("\u6682\u65E0\u53EF\u89C1\u5DE5\u4F5C\u533A", "No workspaces available"))) : /* @__PURE__ */ React12.createElement(React12.Fragment, null, rows.slice(0, limit).map((r) => rowButton(r, true)), !rows.length && !snap.loading && /* @__PURE__ */ React12.createElement("p", null, text("\u6682\u65E0\u53EF\u89C1\u4F1A\u8BDD", "No sessions available"))), limit < (mode === "workspaces" ? projects : rows).length && /* @__PURE__ */ React12.createElement("button", { className: "rmMore", onClick: () => setLimit(limit + 80) }, text("\u663E\u793A\u66F4\u591A", "Show more")), (mode === "workspaces" || limit >= rows.length) && groups.map(more), groups.some((g) => g.error === "DENIED" && !g.peer.mutual) && /* @__PURE__ */ React12.createElement("p", null, hint)) : groups.map((g) => {
    const peer = g.peer, name2 = machine(peer), msg = info(g);
    const expanded = folded[peer.id] === void 0 ? !msg : !folded[peer.id];
    const count = depth[peer.id] || 6;
    const ready2 = peer.online && peer.capable && !canPair(peer) && !g.error;
    return /* @__PURE__ */ React12.createElement("section", { className: "rmMachine", key: peer.id, "data-rm-host": peer.id }, /* @__PURE__ */ React12.createElement("div", { className: "rmHeading" }, /* @__PURE__ */ React12.createElement(
      "button",
      {
        className: "rmFold",
        "data-desk-device": peer.id,
        title: peer.id,
        "aria-expanded": expanded,
        onClick: () => fold({ ...folded, [peer.id]: expanded })
      },
      /* @__PURE__ */ React12.createElement("i", null),
      /* @__PURE__ */ React12.createElement("span", { className: "rmGlyph", style: colors.get(peer.id) }, /* @__PURE__ */ React12.createElement(Computer, { size: 14 })),
      /* @__PURE__ */ React12.createElement("span", null, name2),
      msg ? !canPair(peer) && (peer.capable || !peer.online || !renderUpdate) && msg.trim() && /* @__PURE__ */ React12.createElement("small", null, msg) : /* @__PURE__ */ React12.createElement("small", null, peer.local ? text("\u672C\u673A", "Local") : "")
    ), connect(peer), updates(peer), (peer.local ? !!onLocalSettings : ready2 && peer.native && peer.mutual && peer.instance && snap.devices) && /* @__PURE__ */ React12.createElement(
      "button",
      {
        type: "button",
        className: "rmDeviceSettings",
        "data-dsh-settings-device": peer.id,
        title: text("DSH \u8BBE\u7F6E \xB7 ", "DSH settings \xB7 ") + name2,
        "aria-label": text("DSH \u8BBE\u7F6E \xB7 ", "DSH settings \xB7 ") + name2,
        onClick: () => openSettings(peer)
      },
      /* @__PURE__ */ React12.createElement(SettingsIcon, null)
    ), ready2 && g.workspaces?.length > 0 && /* @__PURE__ */ React12.createElement(
      "button",
      {
        type: "button",
        "data-desk-new": peer.id,
        className: "rmPlus",
        "aria-label": text("\u65B0\u4F1A\u8BDD \xB7 ", "New chat \xB7 ") + name2,
        title: text("\u65B0\u4F1A\u8BDD \xB7 ", "New chat \xB7 ") + name2 + (peer.local && state.inView ? text("\uFF08\u6309\u4F4F Alt / Option \u5E76\u6392\u6253\u5F00\uFF09", " (Hold Alt / Option to open alongside)") : ""),
        onClick: (e) => void newOnMachine(g, e?.altKey)
      },
      "\uFF0B"
    )), expanded && /* @__PURE__ */ React12.createElement("div", { className: "rmChildren" }, msg && /* @__PURE__ */ React12.createElement("p", null, g.error === "DENIED" && !g.peer.mutual ? hint : msg), g.error && peer.online && peer.capable && /* @__PURE__ */ React12.createElement("button", { className: "rmMore", onClick: () => index.refresh() }, text("\u91CD\u65B0\u68C0\u67E5", "Check again")), ready2 && !g.rows?.length && /* @__PURE__ */ React12.createElement("p", null, g.loading ? text("\u8BFB\u53D6\u4E2D\u2026", "Loading\u2026") : text("\u6682\u65E0\u4F1A\u8BDD", "No sessions")), ready2 && sortRows(g.rows || [], order).slice(0, count).map((r) => rowButton(r, false)), ready2 && (g.rows.length > count ? /* @__PURE__ */ React12.createElement("button", { className: "rmMore", onClick: () => setDepth({ ...depth, [peer.id]: count + 50 }) }, text("\u663E\u793A\u66F4\u591A", "Show more")) : more(g))));
  }));
  return /* @__PURE__ */ React12.createElement(React12.Fragment, null, header(), tabs, idleReview.modal, (0, import_react_dom4.createPortal)(/* @__PURE__ */ React12.createElement("div", { "data-relay-index": mode }, /* @__PURE__ */ React12.createElement("style", null, css5), idleReview.notice, batch.toolbar(), status && /* @__PURE__ */ React12.createElement("div", { role: "alert" }, status), list), area));
}
var css5 = pickerCss + `
/* Search temporarily restores native results. No host nodes are moved. */
[data-sidebar-workspace-header]:not(:has(input[tabindex="0"])) ~ [data-sidebar-list-area]:has(> [data-relay-index]) > :not([data-relay-index]) {display:none!important}
[data-sidebar-workspace-header]:has(input[tabindex="0"]) ~ [data-sidebar-list-area] > [data-relay-index]{display:none}
[data-relay-index]{--ink:var(--dsw-alias-label-primary,#26292d);--muted:var(--dsw-alias-label-secondary,#727781);--hover:var(--dsw-alias-interactive-bg-hover,#8881);--accent:var(--dsw-alias-brand-primary,#4277d5);color:var(--ink);font:inherit;font-size:13px;min-width:0;padding:1px 0 6px}
[data-relay-index] *{box-sizing:border-box;min-width:0}
[data-relay-index] button{background:transparent;color:inherit;border:none;cursor:pointer;display:flex;align-items:center;gap:6px;white-space:nowrap;min-height:29px;font:inherit;text-align:left;padding:4px 7px;border-radius:7px}
[data-relay-index] button:hover{background:var(--hover)}
[data-relay-index] button:disabled{opacity:.5;cursor:default}
[data-relay-index] .riNotice{background:color-mix(in srgb,var(--accent) 8%,transparent);border-radius:8px;color:var(--accent);display:flex;align-items:center;margin:4px 3px 7px;font-size:12px}
[data-relay-index] .riNotice button{min-height:34px}
[data-relay-index] .riNotice button:first-child{flex:1}
[data-relay-index] .riNotice button:last-child{font-size:16px;color:var(--muted);min-width:31px;justify-content:center}
[data-relay-index] .riNotice span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
[data-relay-index] .riNotice strong{margin-left:auto;font-weight:500}
[data-relay-index] .rmBatch{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:2px;padding:2px 4px;color:var(--accent)}
[data-relay-index] .rmBatch[data-selecting]{position:sticky;top:0;z-index:3;background:var(--dsw-alias-bg-layer-1,Canvas)}
[data-relay-index]:has(.rmCheck){position:relative}
[data-relay-index] .rmCheck{user-select:none;-webkit-user-select:none}
[data-relay-index] .rmCheck:has(input:checked){background:color-mix(in srgb,var(--accent) 10%,transparent)}
[data-relay-index] .rmMarquee{position:absolute;left:2px;right:2px;pointer-events:none;border:1px solid var(--accent);border-radius:7px;z-index:2}
[data-relay-index] .rmDragHint{width:100%;font-size:11px;color:var(--muted);padding:2px 7px}
@media(pointer:coarse){[data-relay-index] .rmDragHint{display:none}}
[data-relay-index] .rmCheck .rmTitle{flex:1;white-space:nowrap}
@media(pointer:coarse){[data-relay-index] label.rmCheck{min-height:44px}}
[data-relay-index] .rmCheck{display:flex;align-items:center;gap:6px;min-height:34px;padding:4px 7px;cursor:pointer;border-radius:7px}
[data-relay-index] .rmCheck:hover{background:var(--hover)}
[data-relay-index] .rmCheck input{flex:none;accent-color:var(--accent)}
[data-relay-index] .rmCheck:has(input:disabled){opacity:.55;cursor:default}
[data-relay-index] .rmCheck small{max-width:35%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--muted)}
[data-relay-index] .rmEntry{position:relative;display:flex;align-items:center;flex:1;min-width:0}
[data-relay-index] .rmEntry>.rmRow{width:0;flex:1}
[data-relay-index] .rmInline{display:none;flex-shrink:0}
[data-relay-index] .rmEntry:is(:hover,:focus-within) .rmInline{display:flex}
[data-relay-index] .rmInline button{padding:3px;justify-content:center}
/* The target under the pointer must not move when its tools become visible. */
@media not all and (pointer:coarse){
 [data-relay-index] .rmInline{position:absolute;right:3px}
 [data-relay-index] .rmEntry:has(.rmDevice) .rmInline{right:29px}
 [data-relay-index] .rmEntry:is(:hover,:focus-within) .rmTitle{margin-right:66px}
}
[data-relay-index] .rmBadge{color:var(--muted);display:flex;flex:none}
[data-relay-index] .rmUnread{width:7px;height:7px;background:#3478dc;border-radius:50%;flex:none}
body[data-ds-dark-theme] [data-relay-index] .rmUnread{background:#80b8ff}
[data-relay-index] [data-rm-archived] .rmTitle{color:var(--muted)}
[data-relay-index] [role=alert]{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
[data-relay-index] [role=alert] button{color:var(--accent)}
[data-rm-options]{position:fixed;z-index:100000;width:182px;padding:5px;box-sizing:border-box;max-height:calc(100dvh - 10px);overflow:auto;border:1px solid #8884;border-radius:10px;box-shadow:0 4px 16px #0002;background:var(--dsw-alias-bg-layer-1,Canvas);color:var(--dsw-alias-label-primary,CanvasText);font-size:13px}
[data-rm-options] button,[data-rm-options] input{display:block;box-sizing:border-box;width:100%;text-align:left;padding:8px 10px;font:inherit;color:inherit;background:transparent;border:none;border-radius:6px}
[data-rm-options] input{border:1px solid #8887}
[data-rm-options] button{cursor:pointer}
[data-rm-options] button:hover{background:var(--dsw-alias-interactive-bg-hover,#8882)}
@media(pointer:coarse){
 [data-relay-index] .rmInline{display:flex}
 [data-relay-index] .rmInline button:not([data-rm-action=menu]){display:none}
 [data-relay-index] .rmInline button,[data-rm-options] button{min-height:44px;min-width:40px}
}
[data-relay-index] .rmHeading{display:flex;align-items:center;gap:3px}
[data-relay-index] .rmHeading{margin-top:1px}
[data-relay-index] .rmHeading button,[data-relay-index] button.rmRow{min-height:32px}
[data-relay-index] .rmFold{flex:1;font-weight:500}
[data-relay-index] span,[data-relay-index] small{overflow:hidden;text-overflow:ellipsis}
[data-relay-index] small{font-size:11px;color:var(--muted);margin-left:auto;flex:none;max-width:42%;text-overflow:ellipsis}
[data-relay-index] svg{flex:none;color:var(--muted)}
[data-relay-index] .rmFold i{flex:none;width:5px;height:5px;transform:rotate(-45deg);border:solid var(--muted);border-width:0 1px 1px 0;margin:0 6px 0 5px}
[data-relay-index] .rmFold[aria-expanded=true] i{transform:rotate(45deg)}
[data-relay-index] .rmConnect{font-size:12px;padding:2px 5px;color:var(--accent);flex:none}
[data-relay-index] button.rmDeviceSettings{display:grid;place-items:center;color:var(--muted)}
[data-relay-index] .rmPlus{color:var(--muted);font-size:16px;padding:1px 6px}
[data-relay-index] .rmChildren{border-left:1px solid var(--dsw-alias-border-l2,#8883);margin-left:13px;padding-left:8px}
[data-relay-index] .rmRow{width:100%;padding:6px 8px}
[data-relay-index] .rmRow[aria-pressed=true]{background:var(--hover);color:var(--accent)}
[data-relay-index] .rmDevice{display:grid;place-items:center;margin-left:auto;flex:0 0 18px;height:18px}
[data-relay-index] .rmGlyph{display:flex;flex:none}
[data-relay-index] :is(.rmDevice,.rmGlyph)>svg{color:var(--rm-light);stroke-width:1.9}
body[data-ds-dark-theme] [data-relay-index] :is(.rmDevice,.rmGlyph)>svg{color:var(--rm-dark)}
[data-relay-index] div.rmRow{display:flex;align-items:center;padding:0;border-radius:8px}
[data-relay-index] div.rmRow[data-selected]{background:var(--hover);color:var(--accent)}
[data-relay-index] .rmOpen{flex:1;min-height:44px;padding:7px 4px 7px 8px;overflow:hidden}
[data-relay-index] button.rmDevice{flex-basis:44px;height:44px;padding:0}
[data-relay-index] button.rmDevice[aria-expanded=true]{background:var(--hover)}
[data-relay-index] button.rmDevice svg{width:18px;height:18px}
[data-relay-index] .rmHeading :is(button.rmDevice,button.rmDeviceSettings,button.rmPlus){flex:0 0 28px;height:32px;padding:0;justify-content:center}
[data-relay-index] .rmHeading :is(button.rmDevice,button.rmDeviceSettings) svg{width:15px;height:15px}
@media(pointer:coarse){
 [data-relay-index]{font-size:14px;padding-bottom:env(safe-area-inset-bottom,0px)}
 [data-relay-index] button,[data-relay-index] button.rmRow,[data-relay-index] .rmHeading button{min-height:44px;touch-action:manipulation}
 [data-relay-index] button[data-rm-move]{min-width:32px}
 [data-relay-index] .rmHeading{gap:0}
 [data-relay-index] .rmHeading :is(button.rmDevice,button.rmDeviceSettings,button.rmPlus){flex-basis:44px;height:44px}
 [data-relay-index] .rmHeading :is(button.rmDevice,button.rmDeviceSettings) svg{width:18px;height:18px}
 [data-relay-index] .rmHeading :is(.rmPlus,.rmAsk){min-width:44px;justify-content:center}
 [data-relay-index] .rmFold{padding-inline:4px}
 [data-relay-index] .rmFold>span:last-of-type{white-space:normal;overflow-wrap:anywhere}
}
[data-rm-tooltip]{position:fixed;z-index:1601;pointer-events:none;box-sizing:border-box;width:max-content;max-width:min(320px,100vw - 16px);overflow-wrap:anywhere;padding:3px 8px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-tooltip-bg,#26292d);color:var(--dsw-alias-tooltip-label,#fff);font-size:13px;line-height:20px}
[data-relay-index] p,[data-relay-index] .rmMore,[data-relay-index] [role=alert]{font:inherit;font-size:12px;color:var(--muted);padding:4px 8px;margin:0}
`;

// client/startup-preload.js
function warmOrder(win, controller) {
  const order = /* @__PURE__ */ new Map();
  try {
    const scope = bookmarkKey(controller.origin, controller.self);
    const storage = win.localStorage;
    if (!storage || !scope) return order;
    const position = loadPosition(scope, storage);
    const tabs = loadTabs(scope, storage);
    const add = (route2) => {
      if (route2 && route2.target !== controller.self && !order.has(route2.target)) order.set(route2.target, order.size);
    };
    if (position) {
      add(position.entries[position.focus]);
      position.entries.forEach(add);
    }
    tabs.reverse().forEach(add);
  } catch {
  }
  return order;
}
function startPreload({ win = globalThis.window, desk, index, call, disabled = () => false }) {
  if (!win?.document) return { observe() {
  }, stop() {
  } };
  const pool = desk.warmup;
  const seen = /* @__PURE__ */ new Set();
  const primed = /* @__PURE__ */ new Set();
  const preparing = /* @__PURE__ */ new Set();
  let controller, roster, snapshot, timer, probe, epoch = 0, probing = false, stopped = false;
  let attempts = 0, online;
  let order, priority, waiting = false;
  const rank = (p) => order.get(p.id) ?? order.size;
  const reload = () => win.performance?.getEntriesByType?.("navigation")?.[0]?.type === "reload";
  const doc = win?.document;
  const valid2 = () => !stopped && controller && doc?.body && !doc.hidden && !win.navigator?.connection?.saveData;
  const budget = () => Math.max(0, pool.startupLimit() - (6 - desk.spareCapacity()) - desk.retained.closedCount());
  const eligible2 = (p) => p.id !== roster?.self && !p.local && p.resumeId && p.online && p.native && p.capable && p.mutual === true && controller.remotes.some((d) => d.id === p.id && d.online);
  function reset() {
    ++epoch;
    win.clearTimeout(timer);
    win.clearTimeout(probe);
    win.clearTimeout(priority);
    priority = void 0;
    waiting = false;
    timer = probe = snapshot = roster = void 0;
    probing = false;
    attempts = 0;
    order = void 0;
    seen.clear();
    primed.clear();
    preparing.clear();
    pool.clear();
  }
  function schedule() {
    if (!valid2() || timer !== void 0 || !roster) return;
    timer = win.setTimeout(pump, seen.size ? 60 : 0);
  }
  function primeSaved(capacity) {
    const s = desk.get();
    const live = index.get();
    if (!s.devices || s.devices.self !== roster.self || s.devices.instance !== roster.instance || s.preview || s.preferences || s.restoring || s.switchLayout || s.error || live.discovering || live.error || live.devices !== roster || s.inView && !s.visible.length) return false;
    const limit = win.navigator?.deviceMemory == null && win.matchMedia?.("(any-pointer: coarse)").matches ? 1 : pool.startupLimit() - 1;
    if (!capacity || primed.size >= limit) return false;
    const candidates = s.panes.filter((p) => p.savedTab && p.blocked === "HIDDEN" && !p.retired && p.native && !p.local && p.sessionId && p.workspaceId && p.resumeId && !p.pending && !p.draft && !primed.has(p.key) && !desk.retained.has(p));
    const foreground = s.panes.find((p) => p.key === s.focused)?.target;
    const rank2 = (p) => Number(p.target === foreground);
    for (const tab of candidates.reverse().sort((a, b) => rank2(a) - rank2(b))) {
      const group2 = live.groups.find((g) => g.peer.id === tab.target);
      const peer = group2?.peer;
      if (!peer || group2.loading || group2.error || !eligible2(peer) || peer.instance !== tab.instance || peer.resumeId !== tab.resumeId || !group2.workspaces.some((w) => w.id === tab.workspaceId) || !group2.rows.some((r) => r.id === tab.sessionId && r.workspaceId === tab.workspaceId && (live.filter === "active" ? !r.archived : r.archived === false) && r.peer.id === tab.target && r.peer.instance === tab.instance && r.peer.resumeId === tab.resumeId)) continue;
      if (pool.prime(roster, tab, desk.retained)) {
        primed.add(tab.key);
        return true;
      }
      if (pool.hasSlot(tab.target)) return false;
      if (!preparing.has(tab.key) && pool.size() < capacity && pool.pending() < 2) {
        preparing.add(tab.key);
        pool.prepare(roster, peer, capacity, true);
        return true;
      }
    }
    return false;
  }
  function pump(overlap = false) {
    timer = void 0;
    if (!valid2() || !roster || desk.get().rechecking || desk.get().problem) return;
    const state = desk.get();
    if (pool.busy() && !(overlap && !state.switchLayout && state.panes.some((p) => p.key === state.focused && p.target && order.get(p.target) === 0 && !p.blocked && !p.retired))) return;
    const limit = budget();
    if (!overlap && primeSaved(limit)) return;
    for (const group2 of [...snapshot].sort((a, b) => rank(a.peer) - rank(b.peer))) {
      if (pool.pending() >= Math.min(2, limit) || pool.size() >= limit) return;
      const p = group2.peer;
      if (overlap && rank(p) !== 1) continue;
      if (!seen.size && rank(p) === 0 && order.size && eligible2(p) && group2.loading && !group2.catalogReady && !group2.error && !waiting) {
        waiting = true;
        priority = win.setTimeout(() => {
          priority = void 0;
          schedule();
        }, 350);
      }
      if (priority !== void 0 && rank(p) > 0 && pool.size() + 1 >= limit) return;
      if (group2.loading && !group2.catalogReady || group2.error || !group2.workspaces?.some((w) => w.id) || !eligible2(p) || desk.get().panes.some((v) => v.native && !v.retired && v.target === p.id && (v.blocked !== "HIDDEN" || desk.retained.has?.(v)))) continue;
      const key = JSON.stringify([p.id, p.instance, p.resumeId]);
      if (seen.has(key)) continue;
      seen.add(key);
      pool.prepare(roster, p, limit, true);
      if (seen.size === 1 && pool.pending()) {
        timer = reload() && order.size > 1 && rank(p) === 0 && limit >= 2 ? win.setTimeout(() => pump(true), 800) : win.setTimeout(pump, 1650);
        return;
      }
    }
  }
  function ingest(devices, groups) {
    if (!valid2() || controller.self !== devices.self) return;
    if (devices.nativeStandby !== true) {
      if (roster) reset();
      return;
    }
    if (roster && roster.instance !== devices.instance) reset();
    order ??= warmOrder(win, controller);
    roster = devices;
    snapshot = groups;
    pool.check(devices, groups);
    schedule();
  }
  function fromIndex() {
    if (!valid2()) return;
    const s = index.get();
    if (s.error) {
      reset();
      return;
    }
    if (s.discovering || !s.devices || s.devices.self !== controller.self) return;
    ++epoch;
    probing = false;
    win.clearTimeout(probe);
    probe = void 0;
    ingest(s.devices, s.groups);
  }
  async function discover() {
    probe = void 0;
    if (!valid2() || roster || probing || attempts >= 2 || index.get().loading || index.get().error) return;
    attempts++;
    probing = true;
    const ticket = ++epoch;
    const current = () => ticket === epoch && valid2();
    try {
      const devices = await call({ op: "devices" });
      if (!current() || devices.self !== controller.self || devices.nativeStandby !== true) return;
      order ??= warmOrder(win, controller);
      const groups = devices.peers.filter(eligible2).sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(0, budget())).map((peer) => ({ peer, loading: true }));
      ingest(devices, groups);
      const todo = groups.slice();
      async function worker() {
        while (current() && todo.length) {
          const group2 = todo.shift(), p = group2.peer;
          try {
            const { workspaces } = await call({ op: "catalog", target: p.id, instance: p.instance });
            if (!current()) return;
            group2.workspaces = workspaces;
            group2.loading = false;
            schedule();
          } catch {
            group2.error = true;
          }
        }
      }
      await Promise.all([worker(), worker()]);
    } catch (error) {
      if (!current()) return;
      if (error?.code) attempts = 2;
      if (attempts < 2) probe = win.setTimeout(discover, 1200);
    } finally {
      if (ticket === epoch) probing = false;
    }
  }
  function observe(entries) {
    if (stopped) return;
    if (!entries?.desk || !entries.self || !entries.hasRelay || disabled(entries)) {
      if (controller) reset();
      controller = null;
      return;
    }
    if (controller && (controller.self !== entries.self || controller.origin !== entries.origin)) reset();
    controller = entries;
    if (!valid2()) return;
    if (roster) {
      for (const p of roster.peers) if (!eligible2(p)) pool.drop(p.id);
    }
    const peers = JSON.stringify(entries.remotes.filter((d) => d.online).map((d) => d.id).sort());
    if (online !== peers && !index.get().devices) {
      ++epoch;
      attempts = 0;
      probing = false;
      roster = snapshot = void 0;
    }
    online = peers;
    if (index.get().devices) fromIndex();
    if (!roster && !probing && attempts < 2 && probe === void 0 && entries.remotes.some((d) => d.online)) {
      probe = win.setTimeout(discover, 100);
    }
  }
  function visibility() {
    if (doc.hidden || win.navigator?.connection?.saveData) reset();
    else if (controller) observe(controller);
  }
  const off = index.subscribe(fromIndex);
  const offDesk = desk.subscribe?.(schedule);
  pool.onChange(schedule);
  doc?.addEventListener?.("visibilitychange", visibility);
  win?.navigator?.connection?.addEventListener?.("change", visibility);
  return { observe, stop() {
    stopped = true;
    off();
    offDesk?.();
    pool.onChange(null);
    doc?.removeEventListener?.("visibilitychange", visibility);
    win?.navigator?.connection?.removeEventListener?.("change", visibility);
    reset();
  } };
}

// client/local-recovery.js
var delays = [350, 800, 2e3];
function localStatus(view, tab) {
  const { list, catalog, self, current, panel, state } = view;
  if (panel || state.inView || state.empty || tab.target !== self) return "skip";
  if (view.hidden || list.phase !== "ready" || catalog.phase !== "ready") return "wait";
  if (!list.ids.includes(tab.sessionId) || list.byId[tab.sessionId]?.blank !== false || catalog.archivedSessionIds.includes(tab.sessionId) || !catalog.items.some((w) => w.workspaceId === tab.workspaceId && w.sessionIds.includes(tab.sessionId))) return "skip";
  if (current !== tab.sessionId && (current && !list.byId[current]?.blank || view.draft)) return "skip";
  return "open";
}
async function confirmLocalTab(call, tab) {
  const { self, instance, peers } = await call({ op: "devices" });
  if (!instance || self !== tab.target || !peers.some((p) => p.id === self && p.instance === instance && p.local && p.online && p.capable)) return false;
  let after;
  const seen = /* @__PURE__ */ new Set();
  do {
    const page = await call({ op: "localList", target: self, instance, page: true, ...after ? { after } : {} });
    const rows = Array.isArray(page) ? page : page.items;
    if (rows.some((r) => r.id === tab.sessionId && r.workspaceId === tab.workspaceId && !r.archived)) return true;
    after = page.next;
    if (!after || seen.has(after)) break;
    seen.add(after);
  } while (seen.size < 8);
  return false;
}
function watchLocalRecovery({ generation: generation2, read, refresh, confirm, open, check, schedule = setTimeout, cancel = clearTimeout }) {
  let timer, attempt = 0, epoch = 0, stopped = false, busy = false, selected, pending;
  const connected = () => !generation2 || generation2.getSnapshot() !== void 0;
  const clear = () => {
    if (timer !== void 0) cancel(timer);
    timer = void 0;
  };
  function retry(view) {
    if (view.list.phase !== "pending" || view.hidden || !connected()) {
      clear();
      return;
    }
    if (stopped || busy || timer !== void 0 || !refresh || attempt >= delays.length) return;
    const ticket = epoch;
    timer = schedule(async () => {
      timer = void 0;
      if (stopped || ticket !== epoch || !connected()) return;
      const latest2 = read();
      if (latest2.hidden || latest2.list.phase !== "pending") return;
      attempt++;
      busy = true;
      try {
        await refresh();
      } catch {
      }
      if (stopped || ticket !== epoch) return;
      busy = false;
      retry(read());
      check();
    }, delays[attempt]);
  }
  const off = generation2?.subscribe(() => {
    clear();
    epoch++;
    attempt = 0;
    busy = false;
    pending ??= selected;
    selected = void 0;
    if (pending) {
      delete pending.verified;
      if (connected() && refresh && !read().hidden) {
        const ticket = epoch;
        busy = true;
        Promise.resolve().then(() => !stopped && ticket === epoch && refresh()).catch(() => {
        }).then(() => {
          if (stopped || ticket !== epoch) return;
          busy = false;
          check();
        });
      }
    }
    check();
  });
  function sync() {
    if (stopped) return false;
    const view = read();
    retry(view);
    if (view.hidden) return true;
    const tab = view.state.panes.find((p) => p.key === view.state.focused);
    const local = tab?.local && !tab.retired && !tab.pending && !tab.draft && tab.sessionId && !view.panel && !view.state.inView;
    if (pending) {
      if (local && pending.key === tab.key && pending.sessionId === tab.sessionId && pending.target === tab.target && pending.workspaceId === tab.workspaceId && view.interaction === pending.interaction) {
        if (!connected() || busy) return true;
        const status = localStatus(view, pending);
        if (status === "wait") return true;
        if (status === "open" && view.current !== pending.sessionId) {
          if (confirm && pending.verified === void 0) {
            const saved = pending, ticket = epoch;
            busy = true;
            Promise.resolve().then(() => confirm(saved)).catch(() => false).then((ok) => {
              if (stopped || ticket !== epoch) return;
              busy = false;
              saved.verified = ok === true;
              check();
            });
            return true;
          }
          if (pending.verified === false) {
            pending = void 0;
            return false;
          }
          const id = pending.sessionId;
          pending = void 0;
          open(id);
          return true;
        }
      }
      pending = void 0;
    }
    selected = connected() && local && view.current === tab.sessionId && localStatus(view, tab) === "open" ? { key: tab.key, target: tab.target, sessionId: tab.sessionId, workspaceId: tab.workspaceId, interaction: view.interaction } : void 0;
    return false;
  }
  return {
    sync,
    status: (tab) => connected() ? localStatus(read(), tab) : "wait",
    stop() {
      stopped = true;
      clear();
      off?.();
    }
  };
}

// client/settings.jsx
var name = "dsh-session-hopper";
var inject = ["connection", "slots", "locale", "layout", "uiWorkspace"];
var zh = {
  localeTag: "zh",
  appTitle: "DSH \u4E32\u95E8",
  appSub: "\u7528\u81EA\u5EFA HTTPS \u4E2D\u7EE7\u8FDE\u63A5\u591A\u53F0\u8BBE\u5907\uFF0C\u6216\u5728\u540C\u4E00\u5C40\u57DF\u7F51\u626B\u7801\u8BBF\u95EE\u672C\u673A\u3002",
  stReady: "\u5DF2\u8FDE\u63A5\u670D\u52A1\u7AEF",
  stConnecting: "\u6B63\u5728\u8FDE\u63A5\u670D\u52A1\u7AEF\u2026",
  stReconnecting: "\u8FDE\u63A5\u4E2D\u65AD\uFF0C\u81EA\u52A8\u91CD\u8FDE\u4E2D",
  stIdle: "\u4E2D\u7EE7\u672A\u8FDE\u63A5",
  stError: "\u8FDE\u63A5\u9519\u8BEF",
  stRevoked: "\u5BC6\u94A5\u5DF2\u5931\u6548\uFF08\u670D\u52A1\u7AEF\u5DF2\u5220\u9664/\u66F4\u6362\u672C\u673A\u5BC6\u94A5\uFF09\uFF0C\u5DF2\u505C\u6B62\u81EA\u52A8\u91CD\u8FDE",
  openRelay: "\u8FDE\u63A5\u4E2D\u7EE7",
  stopRelay: "\u65AD\u5F00\u4E2D\u7EE7",
  opening: "\u8FDE\u63A5\u4E2D\u2026",
  desk: "\u591A\u7AEF\u4F1A\u8BDD",
  deskHint: "\u9009\u62E9\u652F\u6301\u591A\u7AEF\u4F1A\u8BDD\u7684\u8BBE\u5907\u53EF\u5728\u6B64\u7A97\u53E3\u5E76\u6392\u7EED\u804A\u3002\u65E7\u7248\u8BBE\u5907\u4EC5\u652F\u6301\u6574\u673A\u8BBF\u95EE\u3002",
  wholeDevice: "\u6574\u673A\u8BBF\u95EE",
  secLan: "\u5C40\u57DF\u7F51\u76F4\u8FDE",
  modeRelay: "\u81EA\u5EFA\u670D\u52A1\u7AEF",
  cfgTitle: "\u8FDE\u63A5\u5230\u4F60\u7684\u670D\u52A1\u7AEF",
  cfgStep1: "\u2460 \u670D\u52A1\u7AEF\u5730\u5740",
  cfgStep2: "\u2461 \u670D\u52A1\u7AEF\u5BC6\u94A5\u4E32\uFF08\u5728\u670D\u52A1\u7AEF\u7BA1\u7406\u53F0\u751F\u6210/\u6279\u51C6\u63A5\u5165\u540E\u81EA\u52A8\u83B7\u5F97\uFF09",
  serverPlaceholder: "https://relay.example.org:8443",
  tokenPlaceholder: "RELAY_TOKEN \u7684\u503C",
  cfgSave: "\u4FDD\u5B58\u5E76\u8FDE\u63A5",
  cfgSaveOnly: "\u4FDD\u5B58",
  cfgEdit: "\u4FEE\u6539\u670D\u52A1\u7AEF",
  cfgCurrent: "\u5F53\u524D\u670D\u52A1\u7AEF",
  qrHintWan: "\u624B\u673A\u6D4F\u89C8\u5668\u626B\u7801\u8BBF\u95EE\u8FD9\u53F0\u8BBE\u5907",
  qrHintPortal: "\u5207\u6362\u8BBE\u5907\u65F6\uFF0C\u6253\u5F00\u4E2D\u7EE7\u5730\u5740\u4E0B\u7684 /_/ \u9875\u9762\u91CD\u65B0\u9009\u62E9\u3002",
  qrHintLan: "\u624B\u673A\u8FDE\u540C\u4E00 WiFi \u626B\u7801\u76F4\u8FBE",
  wanOffHint: "\u8FDE\u63A5\u540E\uFF0C\u53EF\u901A\u8FC7\u81EA\u5EFA\u4E2D\u7EE7\u8BBF\u95EE\u672C\u673A\u3002",
  pinTitle: "\u8BBF\u95EE\u5BC6\u7801",
  pinDesc: "\u4E2D\u7EE7\u5165\u53E3\u7684\u72EC\u7ACB\u5BC6\u7801\uFF0C\u4F7F\u7528 8 \u4F4D\u82F1\u6587\u5B57\u6BCD\u6216\u6570\u5B57",
  lanPinDesc: "\u5C40\u57DF\u7F51\u5165\u53E3\u7684\u72EC\u7ACB\u5BC6\u7801",
  customize: "\u81EA\u5B9A\u4E49",
  reveal: "\u663E\u793A",
  hide: "\u9690\u85CF",
  lanSwitch: "\u5C40\u57DF\u7F51\u5165\u53E3",
  lanAuthSwitch: "\u5C40\u57DF\u7F51\u5BC6\u7801",
  lanOff: "\u5C40\u57DF\u7F51\u5165\u53E3\u5DF2\u5173\u95ED",
  serverStats: "\u5728\u7EBF\u8BBE\u5907 {phone} \u53F0 \xB7 \u7A7A\u95F2\u8FDE\u63A5 {idle} \u4E2A",
  retryInfo: "\u7B2C {n} \u6B21\u91CD\u8BD5 \xB7 \u7EA6 {s} \u79D2\u540E\u81EA\u52A8\u91CD\u8BD5",
  adv: "\u9AD8\u7EA7",
  advAddress: "\u5C40\u57DF\u7F51\u5730\u5740",
  enrollTitle: "\u4E00\u952E\u63A5\u5165\uFF08\u63A8\u8350\uFF09",
  enrollCodeLabel: "\u9080\u8BF7\u7801\uFF08\u670D\u52A1\u7AEF\u5F00\u542F\u65F6\u5FC5\u586B\uFF09",
  enrollCodePh: "\u6CA1\u6709\u53EF\u7559\u7A7A",
  enrollBtn: "\u7533\u8BF7\u63A5\u5165",
  enrollPending: "\u7533\u8BF7\u5DF2\u63D0\u4EA4\uFF0C\u7B49\u5F85\u7BA1\u7406\u5458\u6279\u51C6",
  enrollFingerprint: "\u7533\u8BF7\u6307\u7EB9\uFF08\u8BF7\u4E0E\u7BA1\u7406\u5458\u6838\u5BF9\u5B8C\u6574 SHA-256\uFF09",
  caOnHost: "\u6B64\u5730\u5740\u548C\u4E13\u7528 CA \u7531\u672C\u673A\u914D\u7F6E\u7BA1\u7406\u3002",
  enrollHint: "\u7BA1\u7406\u5458\u5728\u670D\u52A1\u7AEF\u7BA1\u7406\u53F0\u6279\u51C6\u540E\u81EA\u52A8\u5B8C\u6210\u914D\u7F6E\uFF0C\u65E0\u9700\u590D\u5236\u5BC6\u94A5\u4E32",
  revokedHint: "\u5728\u4E0B\u65B9\u91CD\u65B0\u63D0\u4EA4\u63A5\u5165\u7533\u8BF7\uFF0C\u7BA1\u7406\u5458\u6279\u51C6\u540E\u5373\u6062\u590D\uFF0C\u65E0\u9700\u624B\u52A8\u586B\u5BC6\u94A5\u3002",
  enrollBack: "\u2190 \u8FD4\u56DE\u4E00\u952E\u63A5\u5165",
  manualToken: "\u624B\u52A8\u586B\u5199 Token\uFF08\u9AD8\u7EA7\uFF09",
  cancelEnroll: "\u53D6\u6D88\u7533\u8BF7",
  auto: "\u81EA\u52A8\u9009\u62E9",
  reset: "\u6062\u590D\u51FA\u5382",
  resetDesc: "\u6E05\u7A7A\u672C\u63D2\u4EF6\u5168\u90E8\u8BBE\u7F6E\u5E76\u91CD\u7F6E\u5BC6\u7801\uFF08\u4E0D\u5F71\u54CD DSH \u5176\u5B83\u6570\u636E\uFF09",
  resetTitle: "\u6062\u590D\u51FA\u5382\u8BBE\u7F6E\uFF1F",
  resetBody: "\u670D\u52A1\u7AEF\u5730\u5740\u3001Token\u3001\u5F00\u5173\u4E0E\u81EA\u5B9A\u4E49\u5BC6\u7801\u90FD\u4F1A\u88AB\u6E05\u7A7A\uFF0C\u5BC6\u7801\u91CD\u7F6E\u540E\u624B\u673A\u9700\u8981\u91CD\u65B0\u8F93\u5165\u3002",
  confirm: "\u786E\u8BA4",
  cancel: "\u53D6\u6D88",
  copy: "\u590D\u5236",
  errPrefix: "\u51FA\u9519\u4E86\uFF1A",
  // ---- P2：工作位置（切换整机） ----
  locationTitle: "\u5DE5\u4F5C\u4F4D\u7F6E",
  currentMachine: "\u5F53\u524D\uFF1A{name}",
  openInBrowser: "\u5C06\u5728\u6D4F\u89C8\u5668\u4E2D\u6253\u5F00\u76EE\u6807\u673A\u5668\uFF0C\u5F53\u524D\u7A97\u53E3\u548C\u8349\u7A3F\u4F1A\u4FDD\u7559\u3002",
  noRelayAddress: "\u4E2D\u7EE7\u5730\u5740\u4E0D\u53EF\u7528\uFF0C\u8BF7\u68C0\u67E5 DSH \u4E32\u95E8 \u8BBE\u7F6E\u3002",
  openFailed: "\u65E0\u6CD5\u6253\u5F00\u6D4F\u89C8\u5668\uFF0C\u8BF7\u68C0\u67E5\u7CFB\u7EDF\u9ED8\u8BA4\u6D4F\u89C8\u5668\u8BBE\u7F6E\u3002",
  switchHint: "\u5207\u6362\u4F1A\u91CD\u65B0\u8F7D\u5165\u9875\u9762\u5E76\u65AD\u5F00\u5F53\u524D\u8FDE\u63A5\uFF0C\u672A\u53D1\u9001\u7684\u8349\u7A3F\u4F1A\u4E22\u5931",
  thisComputer: "\u6B64\u8BA1\u7B97\u673A",
  remoteHint: "\u8FDC\u7A0B",
  currentVia: "\u5F53\u524D\uFF1A{name}\uFF08\u4F60\u6B63\u5728\u901A\u8FC7\u4E2D\u7EE7\u8BBF\u95EE\u5B83\uFF09",
  originBadge: "\u4F60\u6B63\u5728\u8BBF\u95EE {name}\uFF08\u901A\u8FC7DSH \u4E32\u95E8\uFF09",
  offlineBadge: "\u79BB\u7EBF"
};
var en = {
  localeTag: "en",
  appTitle: "DSH Session Hopper",
  appSub: "Connect your devices through a self-hosted HTTPS relay or scan the QR code on the same local network.",
  stReady: "Connected to relay server",
  stConnecting: "Connecting to relay server\u2026",
  stReconnecting: "Connection lost, reconnecting",
  stIdle: "Relay disconnected",
  stError: "Connection error",
  stRevoked: "Token revoked by server \u2014 auto-retry stopped, please re-enroll",
  openRelay: "Connect to relay",
  stopRelay: "Disconnect relay",
  opening: "Connecting\u2026",
  desk: "Device sessions",
  deskHint: "Open conversations side by side in this window. Older devices only support full-page access.",
  wholeDevice: "Full page",
  secLan: "LAN direct",
  modeRelay: "Relay server",
  cfgTitle: "Connect to your relay server",
  cfgStep1: "\u2460 Server address",
  cfgStep2: "\u2461 Server secret (from admin console or auto-issued on approval)",
  serverPlaceholder: "https://relay.example.org:8443",
  tokenPlaceholder: "value of RELAY_TOKEN",
  cfgSave: "Save & connect",
  cfgSaveOnly: "Save",
  cfgEdit: "Edit server",
  cfgCurrent: "Server",
  qrHintWan: "Scan to open this device in your phone browser",
  qrHintPortal: "Open /_/ on your relay server to choose a different device.",
  qrHintLan: "Same Wi-Fi: scan to open",
  wanOffHint: "Connect to make this device accessible through your relay.",
  pinTitle: "Access PIN",
  pinDesc: "Separate relay PIN of 8 letters or digits",
  lanPinDesc: "Separate PIN for the LAN entry",
  customize: "Customize",
  reveal: "Show",
  hide: "Hide",
  lanSwitch: "LAN entry",
  lanAuthSwitch: "LAN PIN",
  lanOff: "LAN entry is disabled",
  serverStats: "{phone} devices online \xB7 {idle} idle connections",
  retryInfo: "retry #{n} in ~{s}s",
  adv: "Advanced",
  advAddress: "LAN address",
  enrollTitle: "One-click join (recommended)",
  enrollCodeLabel: "Invite code (if required by the server)",
  enrollCodePh: "leave empty if none",
  enrollBtn: "Request access",
  enrollPending: "Waiting for administrator approval",
  enrollFingerprint: "Request fingerprint (compare all 64 characters with the administrator)",
  caOnHost: "This address and dedicated CA are managed on this host.",
  enrollHint: "Approve it in the server admin console \u2014 no secret copy-paste needed",
  revokedHint: "Submit a new access request below; once approved by the admin, access is restored \u2014 no manual token needed.",
  enrollBack: "\u2190 Back to one-click join",
  manualToken: "Enter token manually (advanced)",
  cancelEnroll: "Cancel request",
  auto: "Auto",
  reset: "Factory reset",
  resetDesc: "Clears all plugin settings and resets PINs (DSH data untouched)",
  resetTitle: "Factory reset?",
  resetBody: "Server address, token, switches and custom PINs will be cleared; phones must sign in again.",
  confirm: "Confirm",
  cancel: "Cancel",
  copy: "Copy",
  errPrefix: "Error: ",
  // ---- P2: working location (whole-browser switch) ----
  locationTitle: "Working location",
  currentMachine: "Current: {name}",
  openInBrowser: "Open the selected machine in a browser and keep this window and its draft.",
  noRelayAddress: "Relay address unavailable. Check DSH Session Hopper settings.",
  openFailed: "Could not open a browser. Check your default browser settings.",
  switchHint: "Switching reloads the page and disconnects the current connection; unsent drafts are lost.",
  thisComputer: "This computer",
  remoteHint: "Remote",
  currentVia: "Current: {name} (you are accessing it through the relay)",
  originBadge: "You are accessing {name} (via DSH Session Hopper)",
  offlineBadge: "Offline"
};
var desktopStyles = {
  wrap: { background: "var(--dsw-alias-bg-layer-1,#fff)", border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", borderRadius: 14, overflow: "hidden" },
  banner: (color) => ({ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", background: color, color: "#fff" }),
  dot: () => ({ width: 10, height: 10, borderRadius: "50%", background: "#fff", boxShadow: "0 0 0 3px rgba(255,255,255,.25)", flexShrink: 0 }),
  body: { padding: "14px 18px 18px" },
  sectionLabel: { fontSize: 11, fontWeight: 700, letterSpacing: 1, color: "var(--dsw-alias-label-tertiary,#8b93a1)", textTransform: "uppercase", margin: "18px 0 8px" },
  card: { border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", borderRadius: 10, padding: "12px 14px" },
  field: { fontSize: 12, color: "var(--dsw-alias-label-secondary,#6b7280)" },
  input: { font: "inherit", display: "block", width: "100%", boxSizing: "border-box", padding: "8px 10px", fontSize: 13, border: "1px solid var(--dsw-alias-border-l2,#d1d5db)", borderRadius: 8, outline: "none", marginTop: 4, background: "var(--dsw-alias-bg-layer-1,#fff)", color: "inherit" },
  primary: { font: "inherit", cursor: "pointer", border: "none", background: "var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4f6ef7))", color: "#fff", height: 34, padding: "0 18px", borderRadius: 8, fontSize: 13, fontWeight: 600 },
  mini: { font: "inherit", cursor: "pointer", border: "1px solid var(--dsw-alias-border-l2,#d1d5db)", background: "transparent", color: "inherit", height: 24, padding: "0 8px", borderRadius: 6, fontSize: 11 },
  danger: { color: "var(--dsw-alias-state-error-primary,#dc2626)" },
  url: { font: "600 15px ui-monospace,Menlo,monospace", wordBreak: "break-all", color: "var(--dsw-alias-label-primary,inherit)" },
  pin: { font: "16px ui-monospace,Menlo,monospace", letterSpacing: 3 },
  muted: { color: "var(--dsw-alias-label-tertiary,#8b93a1)", fontSize: 12, lineHeight: 1.5 },
  qr: { width: 132, height: 132, borderRadius: 8, display: "block" },
  grid2: { display: "grid", gridTemplateColumns: "132px 1fr", gap: 14, alignItems: "start" },
  warn: { color: "var(--dsw-alias-state-warn-primary,#b45309)", fontSize: 12 },
  err: { color: "var(--dsw-alias-state-error-primary,#dc2626)", fontSize: 12 },
  ok: { color: "var(--dsw-alias-state-success-primary,#16a34a)", fontSize: 12 }
};
var tapTarget = { minWidth: 44, minHeight: 44, maxWidth: "100%", height: "auto", whiteSpace: "normal", padding: "7px 12px" };
var phoneStyles = {
  ...desktopStyles,
  wrap: { ...desktopStyles.wrap, minWidth: 0, maxWidth: "100%", boxSizing: "border-box", overflowWrap: "anywhere" },
  body: { padding: "12px 10px" },
  banner: (color) => ({ ...desktopStyles.banner(color), padding: "12px 10px", flexWrap: "wrap" }),
  grid2: { ...desktopStyles.grid2, gridTemplateColumns: "minmax(0, 1fr)", gap: 8 },
  qr: { ...desktopStyles.qr, maxWidth: "100%", objectFit: "contain", justifySelf: "center" },
  primary: { ...desktopStyles.primary, ...tapTarget, fontSize: 14 },
  mini: { ...desktopStyles.mini, ...tapTarget, fontSize: 13 },
  input: { ...desktopStyles.input, minWidth: 0, maxWidth: "100%", minHeight: 44, fontSize: 16 }
};
var STATE_COLORS = { ready: "#16a34a", connecting: "#d97706", reconnecting: "#d97706", error: "#dc2626", "token-revoked": "#dc2626", idle: "#6b7280" };
function MonitorIcon({ size = 14 }) {
  return (0, import_react.createElement)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.8,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      focusable: "false"
    },
    (0, import_react.createElement)("rect", { x: 2.5, y: 4, width: 19, height: 12.5, rx: 2 }),
    (0, import_react.createElement)("path", { d: "M8 20.5h8" }),
    (0, import_react.createElement)("path", { d: "M12 16.5v4" })
  );
}
var locationStore = {
  entries: null,
  menuOpen: false,
  anchor: null,
  signature: "",
  desk: null,
  version: 0,
  listeners: /* @__PURE__ */ new Set(),
  snapshot: { entries: null, menuOpen: false, anchor: null, version: 0 }
};
function publishLocation() {
  locationStore.version += 1;
  locationStore.snapshot = {
    entries: locationStore.entries,
    menuOpen: locationStore.menuOpen,
    anchor: locationStore.anchor,
    desk: locationStore.desk,
    version: locationStore.version
  };
  for (const fn of [...locationStore.listeners]) {
    try {
      fn();
    } catch {
    }
  }
}
function locationEntries(status) {
  if (!status) return null;
  const entries = relayLocationEntries(status);
  let origin = null;
  try {
    const url = new URL(status.relayUrl);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) {
      origin = url.origin;
    }
  } catch {
  }
  const viaRelay = !!origin && typeof window !== "undefined" && window.location?.origin === origin;
  const capable = Array.isArray(status.sessionDevices) ? new Set(status.sessionDevices) : null;
  for (const peer of entries.remotes) {
    peer.session = peer.online && !!capable?.has(peer.id);
    peer.selectable = peer.selectable && !!peer.id && (!!origin || peer.session);
  }
  return { ...entries, origin, viaRelay, desk: !!capable };
}
function setLocationStatus(status) {
  const entries = locationEntries(status);
  const signature = entries ? JSON.stringify([entries.origin, entries.self, entries.current.name, entries.desk, entries.remotes.map((r) => [r.id, r.name, r.os, r.online, r.session])]) : "";
  if (signature === locationStore.signature) return;
  locationStore.entries = entries;
  locationStore.signature = signature;
  publishLocation();
}
function setLocationMenu(open, anchor) {
  if (locationStore.menuOpen === open) return;
  locationStore.menuOpen = open;
  locationStore.anchor = anchor ?? null;
  publishLocation();
}
var DEVICE_PANEL = "dsh-relay.sessions";
function openDesk(target = "", preferences = false, entry = null, resume = null) {
  locationStore.desk = { target, preferences, entry, resume };
  locationStore.menuOpen = false;
  locationStore.anchor = null;
  publishLocation();
  locationStore.navigate?.(DEVICE_PANEL);
}
function subscribeLocation(fn) {
  locationStore.listeners.add(fn);
  return () => {
    locationStore.listeners.delete(fn);
  };
}
function getLocationSnapshot() {
  return locationStore.snapshot;
}
function useLocationEntries() {
  return (0, import_react.useSyncExternalStore)(subscribeLocation, getLocationSnapshot).entries;
}
function useLocationMenuOpen() {
  return (0, import_react.useSyncExternalStore)(subscribeLocation, getLocationSnapshot).menuOpen;
}
function composerHasDraft() {
  if (typeof document === "undefined") return false;
  const el = document.querySelector("[data-composer-input]");
  if (!el) return false;
  if (el.querySelector?.("[data-composer-chip],[data-composer-quote]")) return true;
  const text = (el.textContent ?? "").replace(/[\u200B\uFEFF]/g, "").trim();
  return text.length > 0;
}
function switchMachine(id, t) {
  const entries = locationStore.entries;
  if (!id || !entries?.origin || typeof window === "undefined") return;
  const url = `${entries.origin}/_/?pick=${encodeURIComponent(id)}`;
  if (!entries.viaRelay) {
    try {
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      window.alert?.(t("openFailed"));
    }
    return;
  }
  if ((entries.desk || locationStore.desk || composerHasDraft()) && !window.confirm?.(t("switchHint"))) return;
  window.location.assign(url);
}
function compactLayout() {
  return typeof window !== "undefined" && (window.innerWidth <= 680 || window.innerHeight <= 540 && window.matchMedia?.("(pointer: coarse)").matches === true);
}
function watchSize(fn) {
  if (typeof window === "undefined") return () => {
  };
  window.addEventListener("resize", fn);
  return () => window.removeEventListener("resize", fn);
}
var useCompact = () => (0, import_react.useSyncExternalStore)(watchSize, compactLayout, () => false);
var ellipsis = { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
var LOC = {
  chip: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 28,
    padding: "0 10px",
    borderRadius: 8,
    fontSize: 12,
    fontFamily: "inherit",
    cursor: "pointer",
    border: "1px solid var(--dsw-alias-border-l2,#d1d5db)",
    background: "var(--dsw-alias-bg-layer-1,#fff)",
    color: "inherit"
  },
  badge: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 24,
    padding: "0 8px",
    borderRadius: 6,
    fontSize: 11,
    whiteSpace: "nowrap",
    border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)",
    background: "var(--dsw-alias-bg-layer-1,#fff)",
    color: "var(--dsw-alias-label-secondary,#6b7280)"
  },
  panel: {
    position: "fixed",
    zIndex: 10050,
    minWidth: 280,
    maxWidth: 360,
    background: "var(--dsw-alias-bg-layer-1,#fff)",
    border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)",
    borderRadius: 12,
    padding: 10,
    boxShadow: "0 12px 32px rgba(0,0,0,.18)",
    fontSize: 13
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    textAlign: "left",
    padding: "7px 8px",
    borderRadius: 8,
    fontSize: 13,
    fontFamily: "inherit",
    background: "transparent",
    border: "none",
    color: "inherit",
    cursor: "pointer"
  },
  rowDisabled: { opacity: 0.45, cursor: "default" },
  hint: { fontSize: 11, lineHeight: 1.5, color: "var(--dsw-alias-label-tertiary,#8b93a1)" }
};
function RelayLocationChip({ t }) {
  const entries = useLocationEntries();
  const menuOpen = useLocationMenuOpen();
  const compact = useCompact();
  if (!entries || !entries.hasRelay) return null;
  const name2 = entries.current.name || entries.self || "";
  return (0, import_react.createElement)(
    "span",
    { style: { display: "inline-flex", alignItems: "center", minWidth: 0, maxWidth: compact ? "min(48vw, 100%)" : void 0 }, "data-dsh-relay-location": "" },
    (0, import_react.createElement)(
      "button",
      {
        type: "button",
        style: compact ? { ...LOC.chip, minHeight: 44, minWidth: 44, maxWidth: "100%" } : LOC.chip,
        "aria-haspopup": "menu",
        "aria-expanded": menuOpen,
        "data-open": menuOpen ? "" : void 0,
        title: t(entries.viaRelay ? "currentVia" : "currentMachine", { name: name2 }),
        onClick: (e) => {
          const next = !menuOpen;
          setLocationMenu(next, next ? e.currentTarget ?? null : null);
        }
      },
      (0, import_react.createElement)(MonitorIcon, { size: 14 }),
      (0, import_react.createElement)("span", { style: { fontWeight: 600, ...compact ? ellipsis : {} } }, name2)
    )
  );
}
function RelayLocationPanel({ t, useDocumentPortal }) {
  const entries = useLocationEntries();
  const menuOpen = useLocationMenuOpen();
  const Portal = typeof useDocumentPortal === "function" ? useDocumentPortal() : null;
  const [, resize] = (0, import_react.useState)(0);
  (0, import_react.useEffect)(() => {
    if (!menuOpen || typeof window === "undefined") return;
    const update = () => resize((i) => i + 1);
    const viewport = window.visualViewport;
    const off = watchSize(update);
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      off();
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, [menuOpen]);
  (0, import_react.useEffect)(() => {
    if (menuOpen && (!entries || !entries.hasRelay)) setLocationMenu(false);
  }, [menuOpen, entries]);
  (0, import_react.useEffect)(() => {
    if (!menuOpen || typeof document === "undefined") return void 0;
    const onDown = (e) => {
      const target = e.target;
      if (target && typeof target.closest === "function" && (target.closest("[data-dsh-relay-location-panel]") || target.closest("[data-dsh-relay-location]"))) return;
      setLocationMenu(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setLocationMenu(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [menuOpen]);
  if (!menuOpen || !entries || !entries.hasRelay) return null;
  const r = locationStore.anchor?.getBoundingClientRect?.();
  const win = typeof window === "undefined" ? null : window;
  const view = win?.visualViewport;
  const x = (view?.offsetLeft || 0) + 8, y = (view?.offsetTop || 0) + 8;
  const w = (view?.width || win?.innerWidth || 1024) - 16;
  const hgt = (view?.height || win?.innerHeight || 768) - 16;
  const compact = compactLayout() || w < 360;
  const width = Math.min(w, 360);
  const left = Math.max(x, Math.min(r?.left ?? Infinity, x + w - width));
  const above = r?.top - 6 - y, below = y + hgt - r?.bottom - 6;
  const flip = below < 220 && above >= 180 && above > below && above <= hgt;
  const down = !flip && below >= 150 && below <= hgt;
  const panelStyle = {
    ...LOC.panel,
    boxSizing: "border-box",
    minWidth: Math.min(width, 280),
    maxWidth: width,
    width: compact ? width : void 0,
    left,
    top: flip ? r.top - 6 : down ? r.bottom + 6 : y,
    transform: flip ? "translateY(-100%)" : void 0,
    maxHeight: flip ? above : down ? below : hgt,
    overflowY: "auto",
    overscrollBehavior: "contain",
    overflowWrap: "anywhere"
  };
  const row = compact ? { ...LOC.row, minHeight: 44, boxSizing: "border-box" } : LOC.row;
  const body = (0, import_react.createElement)(
    "div",
    {
      role: "menu",
      style: panelStyle,
      "data-dsh-relay-location-panel": "",
      onClick: (e) => e.stopPropagation()
    },
    // 第一段：当前机器
    (0, import_react.createElement)(
      "div",
      { style: { ...LOC.hint, padding: "2px 8px 8px" } },
      t(entries.viaRelay ? "currentVia" : "currentMachine", { name: entries.current.name || entries.self || "" })
    ),
    entries.desk ? (0, import_react.createElement)("button", {
      type: "button",
      role: "menuitem",
      style: { ...row, fontWeight: 600 },
      "data-dsh-open-desk": "",
      onClick: () => openDesk()
    }, (0, import_react.createElement)(MonitorIcon, { size: 14 }), t("desk")) : null,
    // 第二段：此计算机（当前 relay 客户端自己）→ 高亮、无操作
    (0, import_react.createElement)(
      "button",
      {
        type: "button",
        role: "menuitem",
        disabled: true,
        style: row,
        "data-current": "",
        "data-dsh-relay-location-row": "this-computer"
      },
      (0, import_react.createElement)(MonitorIcon, { size: 14 }),
      (0, import_react.createElement)("span", { style: { flex: 1, fontWeight: 600 } }, t("thisComputer")),
      (0, import_react.createElement)("span", { style: LOC.hint }, "\u25CF")
    ),
    // 第三段：其他机器
    entries.remotes.length ? (0, import_react.createElement)("div", { style: { height: 1, background: "var(--dsw-alias-border-l2,#e5e7eb)", margin: "6px 0" } }) : null,
    entries.remotes.map((peer) => (0, import_react.createElement)(
      "button",
      {
        type: "button",
        role: "menuitem",
        disabled: !peer.selectable,
        style: { ...row, ...peer.selectable ? {} : LOC.rowDisabled },
        "data-dsh-relay-location-row": peer.id,
        "data-online": peer.online ? "true" : "false",
        title: peer.session ? t("desk") : peer.os || void 0,
        "data-session-device": peer.session ? "true" : void 0,
        onClick: () => {
          if (!peer.selectable) return;
          if (peer.session) return openDesk(peer.id);
          setLocationMenu(false);
          switchMachine(peer.id, t);
        }
      },
      (0, import_react.createElement)(MonitorIcon, { size: 14 }),
      (0, import_react.createElement)(
        "span",
        { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
        `${t("remoteHint")} ${peer.name || peer.id}`
      ),
      peer.session ? (0, import_react.createElement)("span", { style: LOC.hint }, t("desk")) : entries.desk && peer.online ? (0, import_react.createElement)("span", { style: LOC.hint }, t("wholeDevice")) : peer.os ? (0, import_react.createElement)("span", { style: LOC.hint }, peer.os) : null,
      peer.online ? null : (0, import_react.createElement)("span", { style: LOC.hint }, t("offlineBadge"))
    )),
    // 根据当前页面的访问方式提示切换行为。
    (0, import_react.createElement)(
      "div",
      { style: { ...LOC.hint, padding: "8px 8px 2px", borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", marginTop: 6 } },
      entries.desk ? t("deskHint") : t(!entries.origin ? "noRelayAddress" : entries.viaRelay ? "switchHint" : "openInBrowser")
    )
  );
  if (Portal) return (0, import_react.createElement)(Portal, null, body);
  return body;
}
function RelayOriginBadge({ t }) {
  const compact = useCompact();
  const entries = useLocationEntries();
  if (!entries?.hasRelay || !entries.viaRelay) return null;
  const name2 = entries.current.name || entries.self || "";
  return (0, import_react.createElement)(
    "span",
    { style: compact ? { ...LOC.badge, maxWidth: "min(42vw, 100%)", minWidth: 0 } : LOC.badge, title: t("originBadge", { name: name2 }), "data-dsh-relay-origin": "" },
    (0, import_react.createElement)(MonitorIcon, { size: 12 }),
    (0, import_react.createElement)("span", { style: compact ? ellipsis : void 0 }, t("originBadge", { name: name2 }))
  );
}
function Switch(on, onClick, compact, label) {
  const background = on ? "var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4f6ef7))" : "var(--dsw-alias-border-l2,#d1d5db)";
  return (0, import_react.createElement)(
    "button",
    {
      type: "button",
      role: "switch",
      "aria-label": label,
      "aria-checked": !!on,
      onClick,
      style: {
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        width: compact ? 44 : 38,
        height: compact ? 44 : 20,
        border: "none",
        padding: 0,
        cursor: "pointer",
        background: "transparent"
      }
    },
    (0, import_react.createElement)(
      "span",
      { style: { position: "relative", display: "block", width: 38, height: 20, borderRadius: 10, background } },
      (0, import_react.createElement)("span", { style: { position: "absolute", top: 2, left: on ? 19 : 2, width: 16, height: 16, borderRadius: "50%", background: "#fff" } })
    )
  );
}
function RelaySettingsTab({ rpcCall, t, sessionCall }) {
  const compact = useCompact();
  const S = compact ? phoneStyles : desktopStyles;
  const tf = (key, vars) => {
    let s = t(key);
    if (vars) for (const [k, v] of Object.entries(vars)) s = String(s).split(`{${k}}`).join(String(v));
    return s;
  };
  const localeEn = t("localeTag") === "en";
  const [st, setSt] = (0, import_react.useState)(null);
  const [busy, setBusy] = (0, import_react.useState)(false);
  const [cfgEdit, setCfgEdit] = (0, import_react.useState)(null);
  const [pinEdit, setPinEdit] = (0, import_react.useState)(null);
  const [dialog, setDialog] = (0, import_react.useState)(null);
  const [error, setError] = (0, import_react.useState)(null);
  const [toast, setToast] = (0, import_react.useState)(null);
  const toastT = (0, import_react.useRef)(null);
  const showToast = (m) => {
    setToast(m);
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToast(null), 2e3);
  };
  const call = async (ep, payload) => {
    const r = await rpcCall(ep, payload);
    if (!r?.ok) throw new Error(r?.error?.message ?? "RPC failed");
    return r.value;
  };
  const poll = async () => {
    try {
      setSt(redactStatus(await call(RELAY_ENDPOINTS.status, {})));
    } catch {
    }
  };
  (0, import_react.useEffect)(() => {
    poll();
    const t2 = setInterval(poll, 3e3);
    return () => clearInterval(t2);
  }, []);
  const errText = (m) => {
    const s = String(m ?? "");
    const i = s.indexOf(" | ");
    return i < 0 ? s : (localeEn ? s.slice(i + 3) : s.slice(0, i)).trim();
  };
  const apply2 = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      setSt(redactStatus(await fn()));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const copy = (text) => {
    try {
      navigator.clipboard.writeText(text);
      showToast("\u2713");
    } catch {
    }
  };
  const mode = st?.mode ?? "lan";
  const rs = st?.relayState ?? {};
  const phase = rs.phase ?? "idle";
  const cfg = st?.relayConfig ?? { url: "", tokenSet: false };
  const wanOn = st?.relayRunning === true;
  const wanConfigured = Boolean(cfg.url);
  const enroll = st?.enroll ?? { phase: "idle", detail: "" };
  let bannerText;
  let bannerColor;
  if (mode === "relay") {
    bannerText = phase === "ready" ? t("stReady") : phase === "reconnecting" ? t("stReconnecting") : phase === "connecting" ? t("stConnecting") : phase === "token-revoked" ? t("stRevoked") : phase === "error" ? t("stError") : t("stIdle");
    bannerColor = STATE_COLORS[phase] ?? STATE_COLORS.idle;
  } else {
    bannerText = t("stIdle");
    bannerColor = STATE_COLORS.idle;
  }
  if (!wanOn && enroll.phase === "pending") {
    bannerText = t("enrollPending");
    bannerColor = STATE_COLORS.connecting;
  }
  const errOf = (m) => (0, import_react.createElement)("div", { style: S.err }, t("errPrefix") + errText(m));
  const savePin = async (which) => {
    try {
      setSt(redactStatus(await call(RELAY_ENDPOINTS.pinSetCustom, { which, value: pinEdit?.value ?? "" })));
      setPinEdit(null);
    } catch (e) {
      setPinEdit((c) => ({ ...c, err: e.message }));
    }
  };
  const [pinReveal, setPinReveal] = (0, import_react.useState)({});
  const [urlReveal, setUrlReveal] = (0, import_react.useState)(false);
  const maskableUrl = (url) => (0, import_react.createElement)("div", {
    style: { ...S.url, cursor: "pointer", userSelect: "none", ...compact ? { minHeight: 44, display: "grid", alignItems: "center" } : {} },
    title: urlReveal ? t("hide") : t("reveal"),
    onClick: () => setUrlReveal((v) => !v)
  }, url ? urlReveal ? url : String(url).replace(/^(https?:\/\/).+$/i, "$1\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022") : "\u2014");
  const pinBlock = (which, value, custom, desc) => (0, import_react.createElement)(
    "div",
    { style: { marginTop: 10 } },
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "baseline", justifyContent: "space-between" } },
      (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600 } }, t("pinTitle")),
      custom ? (0, import_react.createElement)("span", { style: S.muted }, "\u2713") : null
    ),
    (0, import_react.createElement)("div", { style: S.muted }, desc),
    pinEdit?.which === which ? (0, import_react.createElement)(
      "div",
      { style: { display: "flex", gap: 6, marginTop: 6, alignItems: "center", flexWrap: compact ? "wrap" : void 0 } },
      (0, import_react.createElement)("input", {
        style: { ...S.input, width: 120, marginTop: 0, textAlign: "center", letterSpacing: 3, fontSize: compact ? 16 : 15 },
        maxLength: 8,
        autoFocus: true,
        value: pinEdit.value ?? "",
        onChange: (e) => setPinEdit((c) => ({ ...c, value: e.target.value.replace(/[^a-zA-Z0-9]/g, "") })),
        onKeyDown: (e) => {
          if (e.key === "Enter") savePin(which);
          if (e.key === "Escape") setPinEdit(null);
        }
      }),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => savePin(which) }, "\u2713"),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => setPinEdit(null) }, "\u2715"),
      pinEdit.err ? errOf(pinEdit.err) : null
    ) : (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 6, flexWrap: compact ? "wrap" : void 0 } },
      (0, import_react.createElement)(
        "span",
        { style: { ...S.pin, fontFamily: pinReveal[which] ? S.pin.fontFamily : "inherit", letterSpacing: pinReveal[which] ? S.pin.letterSpacing : 2 } },
        pinReveal[which] ? value ?? "\xB7\xB7\xB7\xB7\xB7\xB7\xB7\xB7" : "\xB7\xB7\xB7\xB7\xB7\xB7\xB7\xB7"
      ),
      (0, import_react.createElement)(
        "button",
        { style: S.mini, onClick: () => setPinReveal((c) => ({ ...c, [which]: !c[which] })) },
        pinReveal[which] ? t("hide") : t("reveal")
      ),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => setPinEdit({ which, value: "" }) }, t("customize"))
    )
  );
  const saveCfg = async (andStart) => {
    try {
      setSt(redactStatus(await call(RELAY_ENDPOINTS.relaySetConfig, { url: cfgEdit?.url ?? "", token: cfgEdit?.token ?? "" })));
      setCfgEdit(null);
      if (andStart) setSt(redactStatus(await call(RELAY_ENDPOINTS.relayStart, { confirm: true })));
    } catch (e) {
      setCfgEdit((c) => ({ ...c, err: e.message }));
    }
  };
  const [enrollForm, setEnrollForm] = (0, import_react.useState)({ url: null, code: "" });
  const [manualMode, setManualMode] = (0, import_react.useState)(false);
  const enrollUrl = cfg.customCa ? cfg.url : enrollForm.url ?? cfg.url;
  const doEnroll = () => {
    if (!enrollUrl) return;
    setEnrollForm((form) => ({ ...form, code: "" }));
    void apply2(() => call(RELAY_ENDPOINTS.relayEnroll, { url: enrollUrl, code: enrollForm.code }));
  };
  const enrollActive = ["submitting", "pending", "approved"].includes(enroll.phase);
  const enrollStatusLine = enroll.phase === "idle" || !enroll.detail ? null : enroll.phase === "done" || enroll.phase === "approved" ? (0, import_react.createElement)("div", { style: { ...S.ok, marginTop: 8 } }, "\u2713 " + errText(enroll.detail)) : (0, import_react.createElement)(
    "div",
    { style: { marginTop: 8 } },
    (0, import_react.createElement)("div", { style: enrollActive ? S.warn : S.err }, errText(enroll.detail)),
    enroll.phase === "pending" && /^[a-f0-9]{64}$/.test(enroll.fingerprint) ? (0, import_react.createElement)(
      "div",
      { style: { marginTop: 8 } },
      (0, import_react.createElement)("div", { style: S.muted }, t("enrollFingerprint")),
      (0, import_react.createElement)("code", { style: { display: "block", overflowWrap: "anywhere", userSelect: "text", margin: "4px 0" } }, enroll.fingerprint),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => copy(enroll.fingerprint) }, t("copy"))
    ) : null,
    enrollActive ? (0, import_react.createElement)("button", { style: { ...S.mini, marginTop: 6 }, onClick: () => apply2(() => call(RELAY_ENDPOINTS.relayEnrollCancel, {})) }, t("cancelEnroll")) : null
  );
  const enrollFormBlock = (0, import_react.createElement)(
    "div",
    null,
    (0, import_react.createElement)("div", { style: { fontWeight: 600, fontSize: 13, marginBottom: 8 } }, t("enrollTitle")),
    (0, import_react.createElement)("div", { style: S.field }, t("cfgStep1")),
    (0, import_react.createElement)("input", {
      style: S.input,
      placeholder: t("serverPlaceholder"),
      value: enrollUrl,
      readOnly: cfg.customCa || enrollActive,
      autoFocus: !cfg.customCa,
      onChange: (e) => setEnrollForm((c) => ({ ...c, url: e.target.value.trim() }))
    }),
    cfg.customCa ? (0, import_react.createElement)("div", { style: S.muted }, t("caOnHost")) : null,
    !enrollActive ? (0, import_react.createElement)("div", { style: { ...S.field, marginTop: 8 } }, t("enrollCodeLabel")) : null,
    !enrollActive ? (0, import_react.createElement)("input", {
      style: S.input,
      type: "password",
      autoComplete: "off",
      placeholder: t("enrollCodePh"),
      value: enrollForm.code,
      onChange: (e) => setEnrollForm((c) => ({ ...c, code: e.target.value.trim() }))
    }) : null,
    !enrollActive ? (0, import_react.createElement)(
      "div",
      { style: { display: "flex", gap: 8, marginTop: 12, alignItems: "center", flexWrap: "wrap" } },
      (0, import_react.createElement)("button", { style: S.primary, disabled: busy || !enrollUrl || enrollActive, onClick: doEnroll }, t("enrollBtn")),
      (0, import_react.createElement)("span", { style: S.muted }, t("enrollHint"))
    ) : null,
    enrollStatusLine
  );
  const wanCfgForm = (0, import_react.createElement)(
    "div",
    null,
    (0, import_react.createElement)("div", { style: { fontWeight: 600, fontSize: 13, marginBottom: 8 } }, t("cfgTitle")),
    (0, import_react.createElement)("div", { style: S.field }, t("cfgStep1")),
    (0, import_react.createElement)("input", {
      style: S.input,
      placeholder: t("serverPlaceholder"),
      value: cfgEdit?.url ?? "",
      readOnly: cfg.customCa,
      autoFocus: true,
      onChange: (e) => setCfgEdit((c) => ({ ...c, url: e.target.value.trim() }))
    }),
    (0, import_react.createElement)("div", { style: { ...S.field, marginTop: 10 } }, t("cfgStep2")),
    (0, import_react.createElement)("input", {
      style: { ...S.input, fontFamily: "ui-monospace,Menlo,monospace" },
      type: "password",
      placeholder: t("tokenPlaceholder"),
      value: cfgEdit?.token ?? "",
      onChange: (e) => setCfgEdit((c) => ({ ...c, token: e.target.value.trim() }))
    }),
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", gap: 8, marginTop: 12 } },
      (0, import_react.createElement)("button", { style: S.primary, disabled: busy, onClick: () => saveCfg(true) }, busy ? t("opening") : t("cfgSave"))
    )
  );
  const wanHead = (0, import_react.createElement)(
    "div",
    { style: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 } },
    (0, import_react.createElement)(
      "div",
      null,
      (0, import_react.createElement)("div", { style: { ...S.field, fontWeight: 600 } }, t("cfgCurrent")),
      maskableUrl(cfg.url)
    ),
    (0, import_react.createElement)("button", { style: S.mini, onClick: () => setCfgEdit({ url: cfg.url ?? "", token: "", err: null }) }, t("cfgEdit"))
  );
  const wanEditForm = (0, import_react.createElement)(
    "div",
    { style: { marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)" } },
    (0, import_react.createElement)("div", { style: S.field }, t("cfgStep1")),
    (0, import_react.createElement)("input", { style: S.input, value: cfgEdit?.url ?? "", readOnly: cfg.customCa, onChange: (e) => setCfgEdit((c) => ({ ...c, url: e.target.value.trim() })) }),
    (0, import_react.createElement)("div", { style: { ...S.field, marginTop: 8 } }, t("cfgStep2")),
    (0, import_react.createElement)("input", { style: { ...S.input, fontFamily: "ui-monospace,Menlo,monospace" }, type: "password", placeholder: cfg.tokenSet ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" : t("tokenPlaceholder"), value: cfgEdit?.token ?? "", onChange: (e) => setCfgEdit((c) => ({ ...c, token: e.target.value.trim() })) }),
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", gap: 8, marginTop: 10, alignItems: "center" } },
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => saveCfg(false) }, t("cfgSaveOnly")),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => setCfgEdit(null) }, t("cancel")),
      cfgEdit?.err ? errOf(cfgEdit.err) : null
    )
  );
  const wanStart = (0, import_react.createElement)(
    "div",
    { style: { marginTop: 12 } },
    (0, import_react.createElement)("div", { style: S.muted }, t("wanOffHint")),
    (0, import_react.createElement)("button", { style: { ...S.primary, marginTop: 8 }, disabled: busy, onClick: () => apply2(() => call(RELAY_ENDPOINTS.relayStart, { confirm: true })) }, busy ? t("opening") : t("openRelay"))
  );
  let wanQr = null;
  if (wanOn && st?.relayUrl) {
    wanQr = (0, import_react.createElement)(
      "div",
      { style: { ...S.grid2, marginTop: 12 } },
      (0, import_react.createElement)("img", { src: st.relayQr, alt: "QR", style: S.qr }),
      (0, import_react.createElement)(
        "div",
        null,
        maskableUrl(st.relayUrl),
        (0, import_react.createElement)("div", { style: { ...S.muted, margin: "4px 0 10px" } }, t("qrHintWan")),
        rs.server?.portal ? (0, import_react.createElement)("div", { style: { ...S.muted, marginBottom: 10 } }, t("qrHintPortal")) : null,
        (0, import_react.createElement)("button", { style: S.mini, onClick: () => copy(st.relayUrl) }, t("copy")),
        rs.server?.phone !== void 0 ? (0, import_react.createElement)("div", { style: { ...S.muted, marginTop: 10 } }, tf("serverStats", { phone: rs.server.phone, idle: rs.server.idle ?? "\u2014" })) : null,
        pinBlock("public", st.accessToken, st.publicPinCustom, t("pinDesc"))
      )
    );
  }
  const toggleManual = (0, import_react.createElement)(
    "div",
    { style: { marginTop: 10 } },
    (0, import_react.createElement)(
      "button",
      { style: S.mini, onClick: () => setManualMode((m) => !m) },
      manualMode ? t("enrollBack") : t("manualToken")
    )
  );
  const manualEntry = manualMode || wanConfigured && cfg.tokenSet || cfgEdit ? (0, import_react.createElement)(
    "div",
    { style: { marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)" } },
    wanConfigured && (manualMode || cfg.tokenSet) && !cfgEdit ? wanHead : null,
    cfgEdit ? wanEditForm : null,
    manualMode && !wanConfigured && !cfgEdit ? wanCfgForm : null
  ) : null;
  const revokedBanner = phase === "token-revoked" && !wanOn ? (0, import_react.createElement)(
    "div",
    { style: { ...S.err, marginTop: 8, lineHeight: 1.6 } },
    (0, import_react.createElement)("div", null, t("stRevoked")),
    (0, import_react.createElement)("div", { style: { marginTop: 6 } }, t("revokedHint"))
  ) : null;
  const wanBlock = (0, import_react.createElement)(
    "div",
    { style: S.card },
    revokedBanner,
    !wanOn ? (0, import_react.createElement)("div", null, enrollFormBlock, !enrollActive ? toggleManual : null, !enrollActive ? manualEntry : null) : wanHead,
    wanOn && cfgEdit ? wanEditForm : null,
    !wanOn && wanConfigured && cfg.tokenSet && !enrollActive ? wanStart : null,
    wanOn ? wanQr : null
  );
  const lanBlock = (0, import_react.createElement)(
    "div",
    { style: S.card },
    st?.lanEnabled === false ? (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
      (0, import_react.createElement)("span", { style: S.muted }, t("lanOff")),
      Switch(false, () => apply2(() => call(RELAY_ENDPOINTS.lanSetEnabled, { on: true })), compact, t("lanSwitch"))
    ) : (0, import_react.createElement)(
      "div",
      null,
      (0, import_react.createElement)(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
        (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600 } }, t("lanSwitch")),
        Switch(true, () => apply2(() => call(RELAY_ENDPOINTS.lanSetEnabled, { on: false })), compact, t("lanSwitch"))
      ),
      st?.lanUrl ? (0, import_react.createElement)(
        "div",
        { style: { ...S.grid2, marginTop: 10 } },
        (0, import_react.createElement)("img", { src: st.lanQr, alt: "QR", style: S.qr }),
        (0, import_react.createElement)(
          "div",
          null,
          (0, import_react.createElement)("div", { style: { ...S.url, fontSize: 13 } }, st.lanUrl),
          (0, import_react.createElement)("div", { style: { ...S.muted, margin: "4px 0 8px" } }, t("qrHintLan")),
          (0, import_react.createElement)(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 8 } },
            (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600 } }, t("lanAuthSwitch")),
            Switch(st.lanAuthEnabled !== false, () => apply2(() => call(RELAY_ENDPOINTS.lanAuthSetEnabled, { on: st?.lanAuthEnabled === false })), compact, t("lanAuthSwitch"))
          ),
          st.lanAuthEnabled !== false ? pinBlock("lan", st.lanToken, st.lanPinCustom, t("lanPinDesc")) : null
        )
      ) : (0, import_react.createElement)("div", { style: S.muted }, "\u2026")
    )
  );
  const advBlock = (0, import_react.createElement)(
    "div",
    { style: S.card },
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 } },
      (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600 } }, t("advAddress")),
      (0, import_react.createElement)(
        "select",
        { value: st?.lanIpOverride ?? "", style: { ...S.input, width: "auto", marginTop: 0 }, onChange: (e) => apply2(() => call(RELAY_ENDPOINTS.lanSetOverride, { ip: e.target.value })) },
        (0, import_react.createElement)("option", { value: "" }, t("auto")),
        (st?.lanCandidates ?? []).map((ip) => (0, import_react.createElement)("option", { key: ip, value: ip }, ip))
      )
    ),
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)" } },
      (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600, ...S.danger } }, t("reset")),
      (0, import_react.createElement)("button", { style: { ...S.mini, ...S.danger }, onClick: () => setDialog("reset") }, t("reset"))
    ),
    (0, import_react.createElement)("div", { style: S.muted }, t("resetDesc"))
  );
  const bannerStop = wanOn ? (0, import_react.createElement)("button", { style: { ...S.mini, borderColor: "rgba(255,255,255,.5)", color: "#fff", height: 28, fontSize: 12 }, onClick: () => apply2(() => call(RELAY_ENDPOINTS.relayStop, {})) }, t("stopRelay")) : null;
  return (0, import_react.createElement)(
    "div",
    { style: S.wrap },
    (0, import_react.createElement)(
      "div",
      { style: S.banner(bannerColor) },
      (0, import_react.createElement)("span", { style: S.dot() }),
      (0, import_react.createElement)(
        "div",
        { style: { flex: 1 } },
        (0, import_react.createElement)("div", { style: { fontWeight: 700, fontSize: 15 } }, t("appTitle")),
        (0, import_react.createElement)("div", { style: { fontSize: 12, opacity: 0.9 } }, bannerText)
      ),
      bannerStop
    ),
    (0, import_react.createElement)(
      "div",
      { style: S.body },
      (0, import_react.createElement)("div", { style: { ...S.muted, marginTop: -6, marginBottom: 4 } }, t("appSub")),
      sessionCall && (0, import_react.createElement)(PluginUpdate, { call: sessionCall, text: localeEn ? (_, en2) => en2 : (zh2) => zh2 }),
      sessionCall && (0, import_react.createElement)(IdleSettings, { call: sessionCall, text: localeEn ? (_, en2) => en2 : (zh2) => zh2 }),
      mode === "relay" && phase === "reconnecting" && rs.attempts ? (0, import_react.createElement)("div", { style: { ...S.warn, marginBottom: 6 } }, tf("retryInfo", { n: rs.attempts, s: rs.nextRetryAt ? Math.max(0, Math.ceil((rs.nextRetryAt - Date.now()) / 1e3)) : "\u2014" })) : null,
      error ? (0, import_react.createElement)("div", { style: { ...S.err, marginBottom: 6 } }, t("errPrefix") + errText(error)) : null,
      Array.isArray(st?.sessionDevices) ? (0, import_react.createElement)("button", {
        type: "button",
        style: S.primary,
        onClick: () => openDesk(),
        "data-dsh-open-desk": ""
      }, t("desk")) : null,
      (0, import_react.createElement)("div", { style: S.sectionLabel }, t("modeRelay")),
      wanBlock,
      (0, import_react.createElement)("div", { style: S.sectionLabel }, t("secLan")),
      lanBlock,
      (0, import_react.createElement)("div", { style: S.sectionLabel }, t("adv")),
      advBlock
    ),
    dialog === "reset" ? (0, import_react.createElement)(
      "div",
      { style: { position: "fixed", inset: 0, zIndex: 1e4, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 } },
      (0, import_react.createElement)(
        "div",
        { style: { background: "var(--dsw-alias-bg-layer-1,#fff)", borderRadius: 12, maxWidth: 400, width: "100%", padding: "20px 22px", ...compact ? { boxSizing: "border-box", maxHeight: "100%", overflowY: "auto" } : {} } },
        (0, import_react.createElement)("div", { style: { fontWeight: 700, fontSize: 15, marginBottom: 8 } }, t("resetTitle")),
        (0, import_react.createElement)("div", { style: { fontSize: 13, lineHeight: 1.6, color: "var(--dsw-alias-label-secondary,#6b7280)" } }, t("resetBody")),
        (0, import_react.createElement)(
          "div",
          { style: { display: "flex", gap: 8, marginTop: 16 } },
          (0, import_react.createElement)("button", { style: { ...S.mini, flex: 1, height: 34, fontSize: 13 }, onClick: () => setDialog(null) }, t("cancel")),
          (0, import_react.createElement)("button", { style: { ...S.primary, flex: 1, background: "var(--dsw-alias-state-error-primary,#dc2626)" }, onClick: async () => {
            setDialog(null);
            try {
              setSt(redactStatus(await call(RELAY_ENDPOINTS.relayReset, { confirm: true })));
              setCfgEdit(null);
              showToast("\u2713");
            } catch (e) {
              setError(e.message);
            }
          } }, t("confirm"))
        )
      )
    ) : null,
    toast ? (0, import_react.createElement)("div", { style: { position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)", zIndex: 10001, background: "rgba(17,24,39,.92)", color: "#fff", borderRadius: 8, padding: "8px 14px", fontSize: 13 } }, toast) : null
  );
}
function apply(ctx) {
  const rpcCall = (endpoint, payload, signal) => ctx.connection.rpc.call(RELAY_RPC_CHANNEL, endpoint, payload, signal);
  const call = async (payload) => {
    const reply = await rpcCall(RELAY_ENDPOINTS.session, payload);
    const result = reply?.ok && reply.value;
    if (!result?.ok) {
      const code = result?.code || "UNAVAILABLE";
      throw Object.assign(new Error(code), { code });
    }
    return result.value;
  };
  const embedded = installNativeChild(ctx, call);
  let t = (key) => zh[key] ?? key;
  try {
    if (typeof ctx.locale?.register === "function" && typeof ctx.locale?.bind === "function") {
      ctx.effect(() => ctx.locale.register("dsh-relay", { zh, en }), "dsh-relay: locale dictionaries");
      const bound = ctx.locale.bind("dsh-relay");
      if (typeof bound === "function") t = bound;
    }
  } catch {
  }
  if (embedded) {
    ctx.slots.inject("settings.section", () => ctx.slots.register(
      { name: "settings.section", id: "dsh-relay-version", order: 2, label: () => t("appTitle"), inject: () => ({}) },
      () => (0, import_react.createElement)(RemoteVersion, { call, text: t("localeTag") === "en" ? (_, en2) => en2 : (zh2) => zh2 })
    ));
    return;
  }
  ctx.slots.inject("settings.section", () => ctx.slots.register(
    { name: "settings.section", id: "dsh-relay", order: 2, label: () => t("appTitle"), inject: () => ({ rpcCall, t, sessionCall: call }) },
    RelaySettingsTab
  ));
  let locationTicket = 0;
  let startup;
  const pollLocation = async () => {
    const ticket = ++locationTicket;
    try {
      const r = await rpcCall(RELAY_ENDPOINTS.status, {});
      if (!r?.ok || ticket !== locationTicket) return;
      const status = redactStatus(r.value);
      index.prune(status);
      desk.prune(status);
      setLocationStatus(status);
      startup?.observe(locationStore.entries);
    } catch {
    }
  };
  try {
    ctx.slots.inject("conversation.hero.options", () => ctx.slots.register(
      { name: "conversation.hero.options", id: "dsh-relay.location", order: 100, label: () => t("locationTitle"), locale: "dsh-relay" },
      RelayLocationChip
    ));
  } catch {
  }
  try {
    ctx.slots.inject("shell.overlay", () => ctx.slots.register(
      { name: "shell.overlay", id: "dsh-relay.location-panel", order: 100, locale: "dsh-relay" },
      RelayLocationPanel
    ));
  } catch {
  }
  const navigation = createWorkspaceNavigation();
  const index = createMachineIndex(call);
  let localChanged = () => {
  };
  const openLocal = (id) => {
    ctx.uiWorkspace.openSession(id);
    localChanged();
  };
  const desk = createSessionDesk(call, (tab, splitWith) => {
    if (tab?.local && !splitWith && tab.sessionId && !tab.retired) return openLocal(tab.sessionId);
    const devices = index.get().devices;
    const peer = devices?.peers.find((p) => p.id === tab?.target && p.instance === tab.instance);
    const entry = tab ? { tab: tab.key, splitWith, peer, source: peer && { self: devices.self, instance: devices.instance } } : { empty: true };
    desk.begin(entry);
    openDesk("", false, entry);
  });
  ctx.effect(() => {
    startup = startPreload({ desk, index, call, disabled: (entries) => navigation.get() || nativeListOnly(entries) });
    const off = navigation.subscribe(() => startup.observe(locationStore.entries));
    void pollLocation();
    const timer = setInterval(pollLocation, 3e3);
    return () => {
      locationTicket++;
      clearInterval(timer);
      off();
      startup.stop();
      startup = void 0;
    };
  }, "dsh-relay: location polling");
  ctx.inject?.(["sessions", "workspaces", "uiSession"], (scope) => scope.effect(() => {
    const current = scope.uiSession.adapter.current;
    const panels = scope.layout.panelInfo;
    const sessions = scope.sessions.list;
    const workspaces = scope.workspaces.list;
    let frame, requested = false;
    const commit = () => {
      frame = void 0;
      if (recovery.sync()) return;
      navigation.retryLocal?.();
      const state = desk.get();
      if (panels.getSnapshot().activePanelId !== null || state.inView) {
        requested = false;
        return;
      }
      const devices = index.get().devices ?? state.devices;
      const sessionId = current.getSnapshot().key;
      const row = sessions.getSnapshot().byId?.[sessionId];
      const catalog = workspaces.getSnapshot();
      if (!devices || !sessionId || !row || catalog.phase !== "ready" || catalog.archivedSessionIds.includes(sessionId)) return;
      const ws = catalog.items.find((w) => w.sessionIds.includes(sessionId));
      if (!ws || !requested && !state.panes.length) return;
      requested = false;
      desk.rememberLocal(devices, { sessionId, workspaceId: ws.workspaceId, title: row.title });
    };
    const check = () => {
      if (frame === void 0) frame = requestAnimationFrame(commit);
    };
    const recovery = watchLocalRecovery({
      generation: scope.connection?.generation,
      check,
      open: openLocal,
      confirm: (tab) => confirmLocalTab(call, tab),
      refresh: typeof scope.sessions.refresh === "function" ? () => scope.sessions.refresh() : null,
      read: () => ({
        state: desk.get(),
        self: (index.get().devices ?? desk.get().devices)?.self,
        panel: panels.getSnapshot().activePanelId !== null,
        current: current.getSnapshot().key,
        list: sessions.getSnapshot(),
        catalog: workspaces.getSnapshot(),
        interaction: navigation.interaction,
        hidden: globalThis.document?.hidden,
        get draft() {
          return composerHasDraft();
        }
      })
    });
    navigation.localStatus = recovery.status;
    localChanged = () => {
      requested = true;
      check();
    };
    const stops = [current, panels, sessions, workspaces, index, desk].map((store) => store.subscribe(check));
    globalThis.document?.addEventListener("visibilitychange", check);
    check();
    return () => {
      navigation.localStatus = void 0;
      localChanged = () => {
      };
      globalThis.document?.removeEventListener("visibilitychange", check);
      recovery.stop();
      cancelAnimationFrame(frame);
      for (const stop of stops) stop();
    };
  }, "dsh-relay: native local tab selection"));
  ctx.effect(() => {
    const clear = () => {
      desk.retained.clear();
      desk.warmup.clear();
    };
    const visibility = () => {
      if (document.hidden) {
        desk.warmup.clear();
        desk.retained.trimClosed(0);
      }
    };
    globalThis.document?.addEventListener("visibilitychange", visibility);
    return () => {
      globalThis.document?.removeEventListener("visibilitychange", visibility);
      clear();
    };
  }, "dsh-relay: release inactive pages");
  ctx.effect(() => navigation.attach(globalThis.document), "dsh-relay: native list navigation");
  const notices = createNotices(call, t);
  ctx.effect(() => index.subscribe(() => notices.observe(index.get().devices)), "dsh-relay: verify reconnected version");
  ctx.slots.inject("shell.overlay", () => ctx.slots.register(
    { name: "shell.overlay", id: "dsh-relay.requests", order: 101, locale: "dsh-relay" },
    () => {
      const entries = useLocationEntries();
      return entries?.desk && entries.hasRelay ? (0, import_react.createElement)(NoticeArea, { call, notices, t }) : null;
    }
  ));
  const navigate = (key) => ctx.layout?.selectPanel(key);
  const back = () => {
    navigate(null);
    localChanged();
  };
  ctx.effect(() => {
    locationStore.navigate = navigate;
    return () => {
      if (locationStore.navigate === navigate) locationStore.navigate = null;
    };
  }, "dsh-relay: panel navigation");
  let localSettings;
  ctx.inject?.(["settingsNavigation"], (scope) => scope.effect(() => {
    localSettings = scope.settingsNavigation;
    return () => {
      if (localSettings === scope.settingsNavigation) localSettings = void 0;
    };
  }, "dsh-relay: local settings navigation"));
  const openFromList = (target, preferences, entry, resume) => {
    if (entry) desk.begin(entry);
    openDesk(target, preferences, entry, resume);
  };
  ctx.slots.inject("main", () => ctx.slots.register(
    { name: "main", key: DEVICE_PANEL, locale: "dsh-relay" },
    () => {
      const { desk: request } = (0, import_react.useSyncExternalStore)(subscribeLocation, getLocationSnapshot);
      return (0, import_react.createElement)(SessionDesk, { desk, t, request, onClose: back, policy: (text) => (0, import_react.createElement)(DeviceSettings, { call, text, target: request?.preferences ? request?.target : null, index, desk }) });
    }
  ));
  ctx.slots.inject("sidebar.workspaces.header.action", () => ctx.slots.register(
    { name: "sidebar.workspaces.header.action", id: "dsh-relay.devices", order: 40, locale: "dsh-relay" },
    ({ busy }) => {
      const entries = useLocationEntries();
      if (!entries?.desk || !entries?.hasRelay) return null;
      return (0, import_react.createElement)(WorkspaceList, {
        desk,
        index,
        navigation,
        busy,
        t,
        onOpen: openFromList,
        self: entries.self,
        relayOrigin: entries.origin,
        registry: entries,
        onActivateLive: () => navigate(DEVICE_PANEL),
        renderUpdate: notices.renderUpdate,
        onLocal: openLocal,
        onLocalSettings: () => localSettings.open({ section: "models" }),
        onLocalNew: async (id, fallback) => {
          if (id === void 0 && typeof ctx.uiWorkspace.startSession === "function") await ctx.uiWorkspace.startSession();
          else await ctx.uiWorkspace.openWorkspace(id ?? fallback);
          localChanged();
        }
      });
    }
  ));
  const originMount = { done: false };
  const registerOrigin = (slotName, extra) => {
    if (originMount.done) return void 0;
    try {
      const dispose = ctx.slots.register(
        { name: slotName, id: "dsh-relay.origin", locale: "dsh-relay", ...extra },
        RelayOriginBadge
      );
      originMount.done = true;
      return dispose;
    } catch {
      return void 0;
    }
  };
  try {
    ctx.slots.inject("conversation.header.leading", () => {
      const dispose = registerOrigin("conversation.header.leading", {});
      if (dispose) return dispose;
      return ctx.slots.inject("conversation.session.header.actions", () => registerOrigin("conversation.session.header.actions", { order: -10 }));
    });
    ctx.slots.inject("conversation.session.header.actions", () => registerOrigin("conversation.session.header.actions", { order: -10 }));
  } catch {
  }
}

    return module.exports;
  }
});
