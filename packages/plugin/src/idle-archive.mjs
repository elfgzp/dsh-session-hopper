// Calendar cutoffs and daily schedules use the same time zone on every host.
export const ZONE = 8*3600000;
export const intervals = [1,2,3,6,12];
export function idleCutoff(now,months){
  if(!intervals.includes(months))throw new RangeError('Invalid inactivity period');
  const d=new Date(now+ZONE),day=d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth()-months,1);
  const end=new Date(d);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  d.setUTCDate(Math.min(day,end.getUTCDate()));
  return d.getTime()-ZONE;
}

export const archiveBatchSize=100;
export function reviewPeriod(snap){
  const pulse=[snap.devices?.idlePulse,...snap.groups.map(g=>!g.error && g.idlePulse)]
    .filter(p=>Number.isSafeInteger(p?.at) && p.at>=0 && intervals.includes(p.months))
    .sort((a,b)=>b.at-a.at)[0];
  return {months:pulse?.months||1,stamp:pulse?.at?String(pulse.at):null};
}
const ready=(d,p)=>p.online && p.capable && p.instance &&
  (p.id===d.self ? p.local : !p.local && p.mutual===true && p.native===true);
const eligible=(row,cutoff)=>row.manageable===true && row.idleArchive===true &&
  !row.pinned && !row.archived && Number.isSafeInteger(row.updatedAt) &&
  row.updatedAt>0 && row.updatedAt<cutoff;
const same=(devices,p)=>devices?.peers?.some(d=>d.id===p.id && d.instance===p.instance &&
  d.resumeId===p.resumeId && ready(devices,d));
const currentSource=(report,d)=>report.self===d?.self && report.instance===d?.instance;

// Read only authorized metadata. The page cursor belongs to exactly one
// machine, independent of the current sidebar filter or expansion state.
export async function scanIdle(call,{months,now=Date.now(),active=()=>true}){
  const cutoff=idleCutoff(now,months);
  const d=await call({op:'devices'});
  if(!d?.self || !d.instance || !Array.isArray(d.peers))throw Error('OFFLINE');
  const result={self:d.self,instance:d.instance,months,cutoff,rows:[],skipped:[],checked:0};
  const pending=d.peers.slice();
  async function visit(peer){
    if(!ready(d,peer))return {peer,reason:peer.online?'access':'offline'};
    const route={target:peer.id,instance:peer.instance};
    const catalog=peer.local?d:await call({op:'catalog',...route});
    const spaces=new Map(catalog.workspaces.filter(w=>w.id).map(w=>[w.id,w.name||w.id]));
    const all=peer.local || catalog.all===true;
    if(!all && spaces.size!==1)return {peer,reason:'access'};
    const cmd=peer.local?{op:'localList'}:{op:'list',...(all?{all:true}:{workspaceId:spaces.keys().next().value})};
    const cursors=new Set(),rows=new Map();
    let after;
    if(spaces.size)do{
      if(!active())throw Error('CANCELED');
      const page=await call({...route,...cmd,page:true,...(after?{after}:{})});
      if(!Array.isArray(page?.items))return {peer,reason:'upgrade'};
      for(const item of page.items){
        const {workspaceId,id,title,updatedAt}=item;
        if(!id || !spaces.has(workspaceId))continue;
        if(typeof item.idleArchive!=='boolean')return {peer,reason:'upgrade'};
        if(eligible(item,cutoff))rows.set(id,{peer,workspaceId,workspaceName:spaces.get(workspaceId),id,title,updatedAt});
      }
      after=page.next;
      if(after && (typeof after!=='string' || cursors.has(after) || cursors.size>=99))return {peer,reason:'limit'};
      cursors.add(after);
    }while(after);
    return {peer,rows:[...rows.values()].sort((a,b)=>a.updatedAt-b.updatedAt)};
  }
  const scanned=new Map();
  async function worker(){
    while(pending.length && active()){
      const peer=pending.shift();
      try{scanned.set(peer.id,await visit(peer))}
      catch{scanned.set(peer.id,{peer,reason:'failed'})}
    }
  }
  await Promise.all(Array.from({length:Math.min(3,pending.length)},worker));
  if(!active())throw Error('CANCELED');
  const fresh=await call({op:'devices'});
  if(!currentSource(result,fresh))throw Error('OFFLINE');
  for(const peer of fresh.peers){
    const group=scanned.get(peer.id);
    if(!group || group.reason || !same(fresh,group.peer)){
      result.skipped.push({peer,reason:group?.reason||'changed'});
    }else{
      result.checked++;
      result.rows.push(...group.rows);
    }
  }
  return result;
}

export function stillAvailable(report,devices){
  return currentSource(report,devices) && report.rows.every(row=>same(devices,row.peer));
}

// Only rows from this preview are admissible. The target rechecks the exact
// timestamp, live activity, pin and workspace immediately before archiving.
export async function archiveSelection(call,report,selection,active,onProgress){
  const allowed=new Set(report.rows);
  const selected=[...new Set(selection)].filter(row=>allowed.has(row));
  const result={done:0,failed:[]};
  if(!selected.length)return result;
  // A batch bounds the lifetime of the roster, not the user's selection.
  // Stop on a stale preview, keeping previous receipts and never retrying writes.
  let devices;
  for(const [i,row] of selected.entries()){
    if(i%archiveBatchSize===0 && active()){
      try{devices=await call({op:'devices'})}catch{devices=null}
    }
    if(!active() || !currentSource(report,devices)){
      result.failed=result.failed.concat(selected.slice(i));
      onProgress?.(selected.length);
      break;
    }
    try{
      if(!same(devices,row.peer))throw Error('OFFLINE');
      const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
      const reply=await call({op:'organize',action:'archiveIfIdle',requestId,
        target:row.peer.id,instance:row.peer.instance,workspaceId:row.workspaceId,
        sessionId:row.id,expectedUpdatedAt:row.updatedAt});
      if(reply?.ok!==true)throw Error('FAILED');
      result.done++;
    }catch{result.failed.push(row)}
    onProgress?.(result.done+result.failed.length);
  }
  return result;
}
