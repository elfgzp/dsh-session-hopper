// Runs in the document head before DSH builds its workspace navigation store.
// DSH persists a bare id, while a Hopper position also identifies the machine.
// Keep this function self-contained: it is serialized into the served page.
function protectSelection(win, owner, bookmark) {
  const key = 'dsh.sessions.current';
  // DSH restores an empty selection by creating a workspace blank. Mount
  // this before its UI boots, including on targets with older UI plugins.
  // Reads and the normal local page are unaffected. A speculative create
  // must never be queued for later execution.
  if(!owner && win.parent!==win && win.location.hash==='#dsh-relay-native=1' &&
     /^\/dsh-native\/[a-f0-9]{32}\/$/.test(win.location.pathname)){
    const frame=win.frameElement;
    const guard=Symbol.for('dsh.hopper.standby');
    if(frame?.dataset.nativeStandby && !win[guard]){
      win[guard]=true;
      const fetch=win.fetch.bind(win);
      win.fetch=async(input,init)=>{
        if(frame.dataset.nativeStandby){
          const path=new win.URL(input?.url ?? input,win.location.href).pathname;
          if(/\/api\/(?:session\/create|workspace\/initializeDefault)\/?$/.test(path))
            throw new win.DOMException('No session selected','AbortError');
        }
        return fetch(input,init);
      };
    }
  }
  try {
    const storage = win.localStorage;
    const proto = win.Storage.prototype;
    const {getItem, setItem, removeItem} = proto;
    const marker = Symbol.for('dsh.hopper.selection');
    if (proto[marker]) return;
    let muted;
    if (owner) {
      if (win.parent !== win || storage.getItem(bookmark + '.mode') === 'native') return;
      const raw = storage.getItem(key);
      const saved = storage.getItem(bookmark);
      if (!raw || !saved || raw.length > 2048 || saved.length > 2048) return;
      const current = JSON.parse(raw);
      const position = JSON.parse(saved);
      if (current?.subagentAddress !== undefined || !Array.isArray(position?.entries) ||
          ![1, 2].includes(position.entries.length) || ![0, 1].includes(position.focus)) return;
      const valid = id => typeof id === 'string' && /^[A-Za-z0-9_.-]{1,256}$/.test(id);
      if (!position.entries.every(p => valid(p?.target) && valid(p.workspaceId) && valid(p.sessionId))) return;
      if (new Set(position.entries.map(p=>JSON.stringify([p.target,p.workspaceId,p.sessionId]))).size !== position.entries.length) return;
      const focus = position.entries[position.focus];
      if (!focus || focus.target === owner || focus.sessionId !== current?.sessionId) return;
      // An old child may have left this id on the controller. Suppress
      // repeated startup reads until a real selection is written or changed.
      muted = raw;
    } else if (win.parent === win || win.location.hash !== '#dsh-relay-native=1' ||
               !/^\/dsh-native\/[a-f0-9]{32}\/$/.test(win.location.pathname)) return;

    // Each document has its own Storage prototype. A mixed-version pair
    // may install this twice, once per endpoint. Only wrap the methods once.
    Object.defineProperty(proto, marker, {value:true});
    let value = null;
    proto.getItem = function(name) {
      if (this !== storage || name !== key) return getItem.apply(this, arguments);
      if (!owner) return value;
      const saved = getItem.apply(this, arguments);
      if (muted && saved === muted) return null;
      muted = undefined;
      return saved;
    };
    proto.setItem = function(name, next) {
      if (this === storage && name === key) {
        if (!owner) { value = String(next); return; }
        muted = undefined;
      }
      return setItem.apply(this, arguments);
    };
    proto.removeItem = function(name) {
      if (this === storage && name === key) {
        if (!owner) { value = null; return; }
        muted = undefined;
      }
      return removeItem.apply(this, arguments);
    };
  } catch { /* Browser storage can be unavailable. */ }
}

export function selectionScript(child, self, relayUrl) {
  const run = '(' + protectSelection.toString() + ')(window';
  if (child) return run + ');';
  if (typeof self !== 'string' || !/^[A-Za-z0-9_.-]{1,256}$/.test(self)) return '';
  try {
    const url = new URL(relayUrl);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    const bookmark = 'dsh-relay.positions.v1.' + JSON.stringify([url.origin, self]);
    return run + ',' + JSON.stringify(self) + ',' + JSON.stringify(bookmark) + ');';
  } catch { return ''; }
}
