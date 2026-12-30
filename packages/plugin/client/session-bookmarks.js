// A restart may restore a position. It can never restore a grant or a write.
const valid = id => typeof id === 'string' && /^[A-Za-z0-9_.-]{1,256}$/.test(id);
const route = p => p && valid(p.target) && valid(p.workspaceId) && valid(p.sessionId)
  ? { target:p.target, workspaceId:p.workspaceId, sessionId:p.sessionId } : null;

export function bookmarkKey(relayOrigin, self) {
  try {
    const url = new URL(relayOrigin);
    if (!valid(self) || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return 'dsh-relay.positions.v1.' + JSON.stringify([url.origin, self]);
  } catch { return null; }
}

export function capture(state) {
  const panes = state.visible.slice(0, 2).map(key => state.panes.find(p => p.key === key))
    .filter(p => route(p) && !p.retired && p.blocked !== 'SESSION_NOT_FOUND');
  return panes.length ? { entries:panes.map(route), focus:Math.max(0, panes.findIndex(p => p.key === state.focused)) } : null;
}

export function loadPosition(key, storage) {
  if (!key) return null;
  try {
    const raw = (storage || window.localStorage).getItem(key);
    if (!raw || raw.length > 2048) return null;
    const value = JSON.parse(raw);
    if (!Array.isArray(value?.entries) || ![1,2].includes(value.entries.length)) return null;
    const entries = value.entries.map(route);
    if (entries.some(e => !e) || new Set(entries.map(e => JSON.stringify(e))).size !== entries.length) return null;
    return { entries, focus:value.focus === 1 && entries.length === 2 ? 1 : 0 };
  } catch { return null; }
}

export function savePosition(key, value, storage) {
  if (!key) return;
  try {
    const store = storage || window.localStorage;
    if (!value) store.removeItem(key);
    else store.setItem(key, JSON.stringify({ entries:value.entries.slice(0,2).map(route), focus:value.focus === 1 ? 1 : 0 }));
  } catch { /* Storage may be unavailable. */ }
}

// Pins outlive the selected position, including while the native local chat is open.
// Keep only route identifiers. The live workspace index supplies names and connections.
function pinRoutes(items) {
  const unique=new Map();
  for(const item of items){
    const entry=route(item);
    if(entry)unique.set(JSON.stringify(entry),entry);
    if(unique.size>=100)break;
  }
  return [...unique.values()];
}

export function loadPins(scope,storage) {
  if(!scope)return [];
  try {
    const raw=(storage || window.localStorage).getItem(scope+'.pins');
    if(!raw || raw.length>96*1024)return [];
    const items=JSON.parse(raw);
    return Array.isArray(items) ? pinRoutes(items) : [];
  } catch {return []}
}

export function savePins(scope,panes,storage) {
  if(!scope)return;
  try {
    const store=storage || window.localStorage;
    const pins=pinRoutes(panes);
    if(pins.length)store.setItem(scope+'.pins',JSON.stringify(pins));
    else store.removeItem(scope+'.pins');
  } catch { /* In-memory pinning still works without browser storage. */ }
}

// Include pins that were saved but never restored (e.g. an offline device).
export function pruneBookmarks(scope, ids, storage) {
  const keep = entry => ids.has(entry.target);
  const pins = loadPins(scope, storage);
  if (!pins.every(keep)) savePins(scope, pins.filter(keep), storage);
  const position = loadPosition(scope, storage);
  if (!position || position.entries.every(keep)) return;
  const entries = position.entries.filter(keep);
  // A split has at most two panes, so at most one survives a removal.
  savePosition(scope, entries.length ? {entries, focus:0} : null, storage);
}

// Workspace membership, not a page of titles, gates the host's exact read.
export function resolvePosition(position, index, self) {
  if (!position || index.loading || index.error || index.devices?.self !== self || !index.devices.instance) return null;
  const entries = [];
  for (const item of position.entries) {
    const group = index.groups.find(g => g.peer.id === item.target);
    if (!group || group.error || group.loading || !group.peer.online || !group.peer.capable || !group.peer.instance ||
        !group.workspaces.some(w => w.id === item.workspaceId)) return null;
    entries.push({ ...item, instance:group.peer.instance });
  }
  return { self, instance:index.devices.instance, entries, focus:position.focus };
}
