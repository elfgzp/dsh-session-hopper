import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// Stable relay-issued registrations are public identities, not credentials.
// Never match an old grant using a client id, name or hostname alone.
export function createPreferences(file, url) {
  let state = {schema:2,blocked:[],auto:false};
  try {
    const parsed=JSON.parse(readFileSync(file,'utf8'));
    if (parsed.schema!==2 || !Array.isArray(parsed.blocked)) throw new Error();
    state=parsed;
  } catch (e) {
    // A damaged preference file must not silently lift local exclusions.
    if (e.code!=='ENOENT') state=null;
  }
  const valid=x=>typeof x==='string' && /^[a-f0-9]{32}$/.test(x);
  function scope(r) {
    try {
      const relay=new URL(url());
      if (relay.protocol!=='https:' || !valid(r.registration)) return '';
      return JSON.stringify([relay.origin,r.self,r.registration]);
    } catch { return ''; }
  }
  function save(next) {
    const tmp=file+'.'+randomUUID();
    try {
      mkdirSync(dirname(file),{recursive:true,mode:0o700});
      writeFileSync(tmp, JSON.stringify(next), {mode:0o600,flag:'wx'});
      renameSync(tmp,file);
      state=next;
    } finally { rmSync(tmp,{force:true}); }
  }
  return {
    allowed(r,p) { return !!state && !!scope(r) && valid(p?.registration); },
    permits(r,p) {
      return this.allowed(r,p) && p.mutual===true &&
        !state.blocked.some(x=>x.scope===scope(r) && x.id===p.id && x.registration===p.registration);
    },
    setControl(r,p,enabled) {
      if (!this.allowed(r,p) || !p.mutual) throw new Error('Unknown device');
      const key=scope(r);
      const blocked=state.blocked.filter(x=>x.scope!==key || x.id!==p.id);
      if(!enabled)blocked.push({scope:key,id:p.id,registration:p.registration});
      save({...state,blocked});
    },
    automatic(r) { return !!scope(r) && state?.auto===scope(r); },
    immediate(r) { return this.automatic(r) && state.immediate===scope(r); },
    setAutomatic(r,on,immediate=false) {
      if (!state || (on && !scope(r))) throw new Error('Unavailable registration');
      save({...state,auto:on?scope(r):false,immediate:on && immediate===true?scope(r):false});
    },
    reset() { save({schema:2,blocked:[],auto:false}); },
  };
}

// Only this closed vocabulary crosses the relay. Older targets acknowledge
// delivery without reporting their local install state.
const outcomes=new Set(['manual','unconfigured','unsupported','current','busy','failed',
  'restart-required','applied','restarting']);
export function noticeReceipt(state) {
  return outcomes.has(state) || ['pending','accepted','automatic'].includes(state)
    ? {received:true,state} : {received:true};
}

// A notice has no free-form payload. Only the local owner can decide it.
// An automatic update additionally is limited to paired, locally permitted peers.
export function createInbox({preferences,updater,roster}) {
  const pending=new Map();
  let running=false, result=null, generation=0;
  function clean(r) {
    for (const [id,q] of pending) {
      if (q.expiresAt<=Date.now() || q.destination!==r.instance ||
        !r.peers.some(p=>p.id===q.from && p.instance===q.instance && p.registration===q.registration &&
          p.maintenance && preferences?.permits(r,p))) pending.delete(id);
    }
  }
  function find(request) {
    const q=pending.get(request.noticeId);
    if (!q || q.from!==request.target || q.instance!==request.instance) throw Object.assign(new Error(),{code:'DENIED'});
    return q;
  }
  function automatic(q,r) {
    // Enabling immediate updates never upgrades a previous idle-only
    // approval or silently accepts an existing confirmation dialog.
    return q.op==='updateNow'
      ? q.autoNow && preferences.immediate?.(r)===true
      : preferences.automatic(r);
  }
  function authorized(q) {
    try {
      const r=roster(); // Also prunes revoked, expired or disconnected requests.
      return pending.has(q.id) && (q.accepted===true || automatic(q,r));
    } catch { return false; }
  }
  function queued(q,r) {
    if (!q.accepted && !automatic(q,r)) return noticeReceipt('pending');
    if (q.busy) return noticeReceipt('busy');
    return noticeReceipt(q.accepted?'accepted':'automatic');
  }
  async function run(q) {
    if (running || !pending.has(q.id)) return;
    running=true;
    try {
      if (!authorized(q)) return;
      const options=q.op==='updateNow' ? {immediate:true,restartOnly:q.restartOnly===true} : undefined;
      const reply=q.expectedVersion
        ? await updater.settings([],q.expectedVersion,()=>authorized(q),options)
        : await updater?.run();
      if (!pending.has(q.id)) return;
      const state=outcomes.has(reply?.state)?reply.state:'failed';
      q.busy=state==='busy' && q.op==='updateNotice';
      result={state,from:q.from};
      if (!q.busy) pending.delete(q.id);
    } catch { result={state:'failed',from:q.from}; pending.delete(q.id); }
    finally {running=false;}
  }
  return {
    clean,find,remove:id=>pending.delete(id),
    clear(){generation++;pending.clear();result=null;},
    async tick(){
      if (!pending.size || running) return;
      for (const q of pending.values()) if(q.op==='updateNotice') await run(q);
    },
    async push(r,p,body) {
      const immediate=body.op==='updateNow';
      if (!p?.maintenance || !preferences?.permits(r,p) || (!immediate && body.op!=='updateNotice') || Object.keys(body).length!==1) throw Object.assign(new Error(),{code:'DENIED'});
      const existing=()=>[...pending.values()].find(q=>q.from===p.id && q.op===body.op);
      const previous=existing();
      if (previous) return queued(previous,r);
      // The peer supplies only an update signal. Resolve the source and
      // version on the target, without requesting or installing a peer package.
      const q={id:randomUUID(),op:body.op,from:p.id,instance:p.instance,registration:p.registration,
        destination:r.instance,expiresAt:Date.now()+15*60_000};
      const before=generation;
      if (immediate) q.autoNow=preferences.immediate?.(r)===true;
      let preview;
      if (immediate) preview=await updater?.settings?.([],undefined,undefined,{immediate:true}) ?? {state:'unsupported'};
      else if (updater?.settings) preview=await updater.settings();
      else if (!updater?.run) preview={state:'unsupported'};
      const live=roster();
      if (before!==generation || live.instance!==q.destination || !live.peers.some(x=>x.id===q.from && x.instance===q.instance &&
          x.registration===q.registration && x.maintenance && preferences.permits(live,x)))
        throw Object.assign(new Error(),{code:'DENIED'});
      const duplicate=existing();
      if (duplicate) return queued(duplicate,live);
      if (immediate && (running || preview.state==='busy')) return noticeReceipt('busy');
      if (immediate && preview.state==='available' && !preview.latestVersion) return noticeReceipt('unsupported');
      if (preview && !['available','busy'].includes(preview.state)) {
        const state=outcomes.has(preview.state)?preview.state:'failed';
        result={state,from:p.id};
        return noticeReceipt(state);
      }
      if (pending.size>=16) throw Object.assign(new Error(),{code:'BUSY'});
      if (preview) {
        q.expectedVersion=preview.latestVersion;
        q.busy=preview.state==='busy';
        if(immediate && preview.restartOnly===true) q.restartOnly=true;
      }
      pending.set(q.id,q);
      result=null;
      if (automatic(q,live) && !q.busy) void run(q);
      return queued(q,live);
    },
    async owner(r,p) {
      if (p.op==='inbox') {
        // The owner UI shows one request at a time. A busy idle request must
        // not hide a new immediate request or grant approval on its behalf.
        const items=[...pending.values()].sort((a,b)=>Number(b.op==='updateNow')-Number(a.op==='updateNow'));
        return {items,auto:!!preferences?.automatic(r),immediate:!!preferences?.immediate?.(r),result};
      }
      if (p.op==='dismissUpdate') { result=null;return {ok:true}; }
      if (p.op==='autoUpdate' && p.confirm===true && typeof p.enabled==='boolean' && preferences &&
          (p.immediate===undefined || p.immediate===false || (p.immediate===true && p.enabled))) {
        preferences.setAutomatic(r,p.enabled,p.immediate);
        generation++;
        if (p.immediate!==true) for (const q of pending.values()) if(q.op==='updateNow') q.autoNow=false;
        return {ok:true};
      }
      if (p.op==='decline') { pending.delete(find(p).id); return {ok:true}; }
      if (p.op==='acceptUpdate' && p.confirm===true) {
        const q=find(p);
        if (!q.accepted && !running) {
          q.accepted=true;
          await run(q);
          return {ok:true};
        }
      }
      throw Object.assign(new Error(),{code:'DENIED'});
    },
  };
}
