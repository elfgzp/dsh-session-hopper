const names = new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
export const compareLabels = (a,b) => names.compare(a || '',b || '');
const modes = new Set(['updated','manual','oldest','title','workspace']);
const keyFor = scope => (scope || 'dsh-relay.session-list') + '.order';
export const rowKey = row => JSON.stringify([row.peer.id,row.workspaceId,row.id]);

// The native workspace view owns this preference. Read only its order data,
// and only ever apply its session IDs to local rows.
export function nativeView(storage) {
  try { return JSON.parse((storage || window.localStorage).getItem('dsh.workspace.view.v5')) || {}; }
  catch { return {}; }
}
export function nativeArchiveFilter(storage) {
  const value=nativeView(storage).archivedFilter;
  return value==='only' ? 'archived' : value==='show' ? 'all' : 'active';
}
export function orderPreference(scope,storage) {
  const native = nativeView(storage);
  const fallback = native.orderBy==='manual' ? 'manual' : 'updated';
  try {
    const saved = JSON.parse((storage || window.localStorage).getItem(keyFor(scope)));
    if (modes.has(saved?.mode)) return {mode:saved.mode,keys:Array.isArray(saved.keys) ? saved.keys : []};
  } catch { /* Ignore malformed or unavailable preferences. */ }
  return {mode:fallback,keys:[]};
}
export function saveOrder(scope,mode,keys,storage) {
  try { (storage || window.localStorage).setItem(keyFor(scope),JSON.stringify({mode,keys})); }
  catch { /* The current window keeps its selection. */ }
}

export function sortRows(rows,order) {
  const mode=order?.mode || order;
  return [...rows].sort((a,b)=>{
    const pins=Number(b.pinned===true)-Number(a.pinned===true);
    if (pins) return pins;
    if (a.pinned && b.pinned && mode==='updated') {
      const rank=(a.pinRank ?? Infinity)-(b.pinRank ?? Infinity);
      if (rank) return rank;
    }
    const recent=(b.updatedAt || 0)-(a.updatedAt || 0);
    if (mode==='oldest') return -recent;
    if (mode==='title') return compareLabels(a.title,b.title) || recent;
    if (mode==='workspace') return compareLabels(a.workspaceName,b.workspaceName) || recent;
    if (mode==='manual' && order.ranks) {
      return (order.ranks.get(rowKey(a)) ?? Infinity)-(order.ranks.get(rowKey(b)) ?? Infinity) || recent;
    }
    return recent;
  });
}

// Keep one order across the three projections. Native positions are a seed
// until the user moves a session in the multi-device list.
export function manualKeys(rows,saved=[],view={}) {
  const sorted=sortRows(rows,'updated');
  const keys=sorted.map(rowKey);
  if (saved.length) {
    const available=new Set(keys);
    return [...saved.filter(key=>available.delete(key)),...available];
  }
  const accounts=view.sessionOrderByAccount;
  if (!accounts) return keys;
  const local=new Map();
  sorted.forEach((row,i)=>{
    if (!row.peer.local) return;
    const group=view.groupBy==='flat' ? '__flat_session_order__' : row.workspaceId;
    if (!local.has(group)) local.set(group,[]);
    local.get(group).push(i);
  });
  for (const [group,indices] of local) {
    if (!Array.isArray(accounts[group])) continue;
    const ranks=new Map(accounts[group].map((id,i)=>[id,i]));
    const rank=i=>ranks.get(sorted[i].id) ?? Infinity;
    const positions=[...indices].sort((a,b)=>rank(a)-rank(b));
    indices.forEach((i,n)=>{keys[i]=rowKey(sorted[positions[n]])});
  }
  return keys;
}

export function moveKey(keys,from,to,before) {
  if (from===to || !keys.includes(from) || !keys.includes(to)) return keys;
  const next=keys.filter(k=>k!==from);
  next.splice(next.indexOf(to)+(before ? 0 : 1),0,from);
  return next;
}

// A filter or an offline device can temporarily hide rows. Move the visible
// subsequence in its existing slots, keeping the other positions intact.
export function moveWithinVisible(saved,visible,from,to,before) {
  const moved=moveKey(visible,from,to,before);
  if (moved===visible) return saved;
  const present=new Set(visible);
  const all=new Set([...saved,...visible]);
  let i=0;
  return Array.from(all,key=>present.has(key) ? moved[i++] : key);
}

// DSH renders its view menu in a portal. Match both the structure and
// distinctive entries before handling a choice. Ignore other plugin menus.
const choices=[
  ['group','workspace'],['group','workspace-tree'],['group','flat'],
  ['order','manual'],['order','updated'],
  ['filter','active'],['filter','all'],['filter','archived'],
];
export function nativeChoice(labels,index) {
  if (labels.length!==choices.length || !choices[index]) return null;
  if (!/^(按工作区树|Workspace Tree)$/i.test(labels[1]) ||
      !/^(手动排序|Manual)$/i.test(labels[3]) || !/^(最近更新|Last updated)$/i.test(labels[4])) return null;
  return choices[index];
}
