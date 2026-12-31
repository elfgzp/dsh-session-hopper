// Membership is established once through the relay. Only the local owner sets exceptions.
// Bind the grant to both live control connections; never use the display name.
import { createInbox, noticeReceipt } from './permissions.mjs';
import { createHash } from 'node:crypto';

const writes = new Set(['create', 'send', 'cancel', 'organize']);
const actions = new Set(['catalog', 'list', 'read', ...writes]);
const fail = code => { throw Object.assign(new Error(code), { code }); };
function id(x) {
  if (typeof x !== 'string' || !x.trim() || x.length > 256 || /[\0-\x1f]/.test(x)) fail('INVALID');
  return x;
}
export function sessionError(e) {
  if (e?.code === 'SESSION_DISCONNECTED') return 'OFFLINE';
  const code = typeof e?.code === 'string' ? e.code.replace(/^SESSION_(?=OFFLINE|TIMEOUT|UNAVAILABLE|BUSY|INVALID|TOO_LARGE)/, '') : '';
  return ['INVALID','DENIED','OFFLINE','TIMEOUT','UNAVAILABLE','TOO_LARGE','BUSY',
    'HOST_UNAVAILABLE','HOST_TIMEOUT','SESSION_NOT_FOUND','WORKSPACE_NOT_FOUND','INVALID_TEXT',
    'REQUEST_CONFLICT','HOST_ERROR','ALREADY_GROUPED'].includes(code) ? code : 'UNAVAILABLE';
}

// Only these fields cross the relay. In particular, do not forward RPC envelopes,
// controller options, local credentials or a caller-supplied source device.
function command(p) {
  if (!actions.has(p?.op)) fail('INVALID');
  const cmd = {op:p.op};
  if (p.op==='list' && p.all===true && p.page===true) cmd.all=true;
  else if (p.op !== 'catalog') cmd.workspaceId = id(p.workspaceId);
  if (['read','send','cancel','organize'].includes(p.op)) cmd.sessionId = id(p.sessionId);
  if (p.op==='organize') {
    if (!['archive','archiveIfIdle','restore','pin','unpin','rename','fork','read','unread'].includes(p.action)) fail('INVALID');
    cmd.action=p.action;
    // Separate action so an older host cannot silently discard the condition.
    if (p.action==='archiveIfIdle') {
      if (!Number.isSafeInteger(p.expectedUpdatedAt) || p.expectedUpdatedAt<=0) fail('INVALID');
      cmd.expectedUpdatedAt=p.expectedUpdatedAt;
    }
    if (p.action==='read') {
      if (!Number.isSafeInteger(p.throughTurn) || p.throughTurn<0) fail('INVALID');
      cmd.throughTurn=p.throughTurn;
    }
    if (p.action==='rename') {
      cmd.title=id(p.title).trim();
      if (cmd.title.length>160) fail('INVALID');
    }
  }
  if (p.op==='list' && p.page===true) {
    cmd.page=true;
    if (p.filter==='all' || p.filter==='archived') cmd.filter=p.filter;
    if (p.after!=null && p.after!=='') cmd.after=id(p.after);
  }
  if (writes.has(p.op)) {
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(id(p.requestId))) fail('INVALID');
    cmd.requestId = p.requestId;
    if (p.op==='create' || p.op==='send') {
      if (typeof p.text !== 'string' || !p.text.trim()) fail('INVALID_TEXT');
      if (Buffer.byteLength(p.text) > 12288) fail('TOO_LARGE');
      cmd.text = p.text;
    }
  }
  if (Buffer.byteLength(JSON.stringify(cmd)) > 16 * 1024) fail('TOO_LARGE');
  return cmd;
}

function sessionPage(rows, after) {
  const first=after ? rows.findIndex(row=>row.id===after)+1 : 0;
  if (after && !first) fail('SESSION_NOT_FOUND');
  const items=[];
  let bytes=0;
  for (const row of rows.slice(first, first+200)) {
    bytes+=Buffer.byteLength(JSON.stringify(row))+1;
    if (bytes>240*1024) break;
    items.push(row);
  }
  if (!items.length && first<rows.length) fail('TOO_LARGE');
  const next=first+items.length<rows.length ? items.at(-1).id : null;
  return {items,next};
}

export function createSessionAccess({service,host,preferences,updater,archivePulse}) {
  const grants = new Map();
  let local = null;
  const inbox=createInbox({preferences,updater,roster});
  const permitted=(r,p)=>p.mutual===true && (!preferences || preferences.permits(r,p));
  function roster() {
    const r = service.sessionPeers?.();
    if (!r?.instance || !r.self || !Array.isArray(r.peers)) {
      local = null;
      grants.clear();
      fail('UNAVAILABLE');
    }
    if (local?.instance !== r.instance || local.from !== r.self) {
      grants.clear();
      local = {from:r.self, instance:r.instance, recent:new Map()};
    }
    inbox.clean(r);
    for (const [key,g] of grants) {
      if (!r.peers.some(p=>p.id===key && p.instance===g.instance && p.registration===g.registration && permitted(r,p)))
        grants.delete(key);
    }
    for (const p of r.peers) {
      if (permitted(r,p) && !grants.has(p.id))
        grants.set(p.id,{from:p.id,instance:p.instance,registration:p.registration,recent:new Map()});
    }
    return r;
  }

  const currentHost = () => {
    const h = host();
    if (!h?.available()) fail('HOST_UNAVAILABLE');
    return h;
  };
  function check(grant, h) {
    roster();
    if ((grant.from===local.from ? local : grants.get(grant.from)) !== grant) fail('DENIED');
    if (h !== currentHost()) fail('UNAVAILABLE');
  }
  async function devices() {
    const r = roster();
    const live = new Map(r.peers.map(p=>[p.id,p.instance]));
    live.set(r.self,r.instance);
    const registered = service.peers();
    const rows = new Map(registered.peers.map(p=>[p.id,p]));
    // Session links only cover online peers. A missing registry during a
    // reconnect must never look like deletion of all offline devices.
    const registryComplete = registered.self === r.self && rows.has(r.self);
    for (const key of live.keys()) if (!rows.has(key)) rows.set(key,{id:key,online:true});
    const h=host();
    const workspaces=h?.available() ? await h.workspaces() : [];
    const meta = new Map(r.peers.map(p=>[p.id,p]));
    const peers = [...rows.values()].map(p=>({
      ...(meta.get(p.id)?.native===true ? {native:true} : {}),
      // Stable, non-authorizing identity for reconnects. Neither a reused
      // display name nor recycling a device id preserves both registrations.
      ...(/^[a-f0-9]{32}$/.test(r.registration) && /^[a-f0-9]{32}$/.test(meta.get(p.id)?.registration)
        ? {resumeId:createHash('sha256').update(JSON.stringify([r.self,r.registration,p.id,meta.get(p.id).registration])).digest('hex')}
        : {}),
      maintenance:meta.get(p.id)?.maintenance===true,
      version:meta.get(p.id)?.version,
      pairing:meta.get(p.id)?.pairing===true,
      mutual:meta.get(p.id)?.mutual===true,
      allowControl:grants.has(p.id),
      id:p.id, name:p.name || p.hostname || p.id,
      local:p.id===r.self, online:live.has(p.id) || p.online===true,
      instance:live.get(p.id) ?? '', capable:live.has(p.id) && (p.id!==r.self || !!h?.available()),
    }));
    return {self:r.self,instance:r.instance,peers,workspaces,registryComplete,nativeStandby:true,...(archivePulse?.() ?? {})};
  }

  // Remember only a digest and the small write acknowledgement, never a transcript.
  // Reserve the id before awaiting the controller. Do not replay ambiguous timeouts.
  async function execute(g, cmd) {
    const h = currentHost();
    check(g,h);
    let submitted=false;
    const onDispatch=()=>{submitted=true;};
    async function dispatch() {
      const {op,workspaceId,sessionId,text}=cmd;
      const native=()=>g===local || roster().peers.some(p=>p.id===g.from && p.instance===g.instance && p.native===true);
      if ((op==='organize'||cmd.filter) && !native()) fail('DENIED');
      const options=op==='list' && cmd.page && native() ? {metadata:true,...(cmd.filter?{filter:cmd.filter}:{})} : {};
      const authorized = () => {
        try { check(g,h); return op!=='organize' || native(); } catch { return false; }
      };
      const spaces = await h.workspaces();
      check(g,h);
      if (op==='catalog') return {workspaces:spaces,all:true,...(archivePulse?.() ?? {})};
      if (op==='list' && cmd.all) {
        const registered=new Set(spaces.map(w=>w.id));
        const rows=await h.list(options);
        check(g,h);
        const ordered=rows.filter(row=>registered.has(row.workspaceId))
          .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned) || (a.pinRank??0)-(b.pinRank??0) ||
            b.updatedAt-a.updatedAt || (a.id<b.id ? -1 : a.id>b.id ? 1 : 0));
        return sessionPage(ordered,cmd.after);
      }
      if (!spaces.some(w=>w.id===workspaceId)) fail('DENIED');
      switch (op) {
        case 'list': {
          const rows=(await h.list({workspaceId,...options})).filter(s=>s.workspaceId===workspaceId);
          return cmd.page ? sessionPage(rows,cmd.after) : rows;
        }
        case 'create': {
          onDispatch();
          const created = await h.create({workspaceId});
          check(g,h);
          if (created.workspaceId!==workspaceId || !created.id) fail('DENIED');
          await h.send({workspaceId,sessionId:created.id,text,authorized});
          return created;
        }
        case 'read': {
          const view = await h.read({workspaceId,sessionId,authorized});
          if (view.workspaceId!==workspaceId || view.id!==sessionId) fail('DENIED');
          return view;
        }
        case 'send': return h.send({workspaceId,sessionId,text,authorized,onDispatch});
        case 'cancel': return h.cancel({workspaceId,sessionId,authorized,onDispatch});
        case 'organize': return h.organize({workspaceId,sessionId,action:cmd.action,title:cmd.title,
          ...(cmd.action==='archiveIfIdle' ? {expectedUpdatedAt:cmd.expectedUpdatedAt} : {}),
          throughTurn:cmd.throughTurn,authorized,onDispatch});
        default: fail('INVALID');
      }
    }
    let value;
    if (writes.has(cmd.op)) {
      const digest=createHash('sha256').update(JSON.stringify(cmd)).digest('hex');
      const now=Date.now();
      for (const [key,v] of g.recent) if (v.until < now) g.recent.delete(key);
      let receipt = g.recent.get(cmd.requestId);
      if (!receipt) {
        if (g.recent.size >= 512) fail('BUSY');
        receipt={digest,until:Infinity};
        g.recent.set(cmd.requestId,receipt);
        receipt.promise=dispatch().catch(error=>{
          if (!submitted) g.recent.delete(cmd.requestId);
          throw error;
        }).finally(()=>{ receipt.until=Date.now()+30*60_000; });
      }
      if (receipt.digest!==digest) fail('REQUEST_CONFLICT');
      value=await receipt.promise;
    } else value=await dispatch();
    check(g,h);
    return value;
  }

  async function receive({from,instance,body}) {
    try {
      const r=roster();
      if (body?.op==='updateNotice' || body?.op==='updateNow') {
        const peer=r.peers.find(p=>p.id===from && p.instance===instance);
        return {ok:true,value:await inbox.push(r,peer,body)};
      }
      const grant=grants.get(from);
      if (!grant || grant.instance!==instance) fail('DENIED');
      return {ok:true,value:await execute(grant,command(body))};
    } catch(e) { return {ok:false,code:sessionError(e)}; }
  }

  async function call(p) {
    // Local, owner-only settings. Do not require an active relay or send this
    // request to a peer. Versions from the group are informational only.
    if (p?.op==='checkUpdate' || p?.op==='installUpdate') {
      if (p.target!==undefined || p.instance!==undefined ||
          (p.op==='installUpdate' && (p.confirm!==true || typeof p.expectedVersion!=='string')))fail('DENIED');
      if (!updater?.settings)fail('UNAVAILABLE');
      const live=service.sessionPeers?.();
      const versions=(live?.peers||[]).filter(peer=>peer.id!==live.self && permitted(live,peer)).map(peer=>peer.version);
      const info=await updater.settings(versions,p.op==='installUpdate'?p.expectedVersion:undefined);
      // A relay can mix independently versioned packages and release channels.
      // Its peer labels are not candidates for a locally installed archive.
      if (info?.state==='manual' && info.source==='file')
        return {state:'manual',source:'file',currentVersion:info.currentVersion};
      return info;
    }
    if (p?.op==='devices') return devices();
    const r=roster();
    if (['inbox','acceptUpdate','decline','autoUpdate','dismissUpdate'].includes(p?.op)) return inbox.owner(r,p);
    if (p?.op==='pair') {
      const req={op:p.action};
      if (!r.pairing || !preferences || !['generate','status','cancel','connect','unpair'].includes(req.op)) fail('UNAVAILABLE');
      if (req.op==='connect') {
        req.code=id(p.code);
        if(p.target)req.target=id(p.target);
      }
      if (req.op==='unpair') {
        if(p.confirm!==true)fail('DENIED');
        req.target=id(p.target);req.registration=id(p.registration);
      }
      const reply=await service.pairDevice(req);
      if(roster().instance!==r.instance)fail('OFFLINE');
      if(!reply?.ok)fail(sessionError(reply));
      if(req.op==='status') {
        for(const member of reply.value.members)
          member.allowControl=preferences.permits(r,{...member,mutual:true});
      }
      return reply.value;
    }
    const target=id(p?.target);
    if (p.op==='control' && p.confirm===true && typeof p.enabled==='boolean' && preferences) {
      let peer=r.peers.find(x=>x.id===target && x.registration===p.registration && x.mutual===true);
      if (!peer && r.pairing) {
        const status=await call({op:'pair',action:'status'});
        const member=status.members.find(m=>m.id===target && m.registration===p.registration);
        if(member)peer={...member,mutual:true};
      }
      if (!peer)fail('DENIED');
      preferences.setControl(r,peer,p.enabled);
      roster();
      return {ok:true};
    }
    const instance=id(p?.instance);
    if (target===r.self) {
      if (instance!==r.instance) fail('OFFLINE');
      // Owner-only aggregation stays outside the peer command set.
      if (p.op==='localList') {
        const after=p.after==null || p.after==='' ? undefined : id(p.after);
        return execute(local,command({op:'list',page:true,all:true,after,filter:p.filter}));
      }
      return execute(local,command(p));
    }
    const connected=()=>roster().peers.some(peer=>peer.id===target && peer.instance===instance);
    if (!connected()) fail('OFFLINE');
    const peer=r.peers.find(x=>x.id===target && x.instance===instance);
    if (!peer.mutual) fail('DENIED');
    if ((p.op==='organize'||p.filter) && !peer.native) fail('DENIED');
    if (p.op==='updateNotice' || p.op==='updateNow') {
      if (p.op==='updateNow' && (p.confirm!==true ||
          Object.keys(p).some(k=>!['op','target','instance','confirm'].includes(k)))) fail('DENIED');
      if (!peer.maintenance) fail('UNAVAILABLE');
      const reply=await service.requestSession({id:target,instance,body:{op:p.op}});
      if (!connected() || roster().instance!==r.instance) fail('OFFLINE');
      if (reply?.ok!==true || reply.value?.received!==true) fail(sessionError(reply));
      if (!roster().peers.some(x=>x.id===target && x.instance===instance && x.mutual)) fail('DENIED');
      return noticeReceipt(reply.value.state);
    }
    const reply=await service.requestSession({id:target,instance,body:command(p)});
    if (!connected() || roster().instance!==r.instance) fail('OFFLINE');
    if (!roster().peers.some(x=>x.id===target && x.instance===instance && x.mutual)) fail('DENIED');
    if (reply?.ok!==true) fail(sessionError(reply));
    return reply.value;
  }
  return { call,receive,tick:()=>inbox.tick(),clear() { inbox.clear();grants.clear();local=null; } };
}
