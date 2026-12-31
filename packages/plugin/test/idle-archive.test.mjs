import {test} from 'node:test';
import assert from 'node:assert/strict';
import {idleCutoff,scanIdle,archiveSelection,reviewPeriod} from '../src/idle-archive.mjs';
import {createIdleSchedule,nextRun} from '../src/idle-schedule.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const now=Date.parse('2026-03-31T09:00:00+08:00');
const edge=Date.parse('2026-02-28T09:00:00+08:00');
function setup(){
  const peers=['local','remote','old','offline'].map(id=>({id,instance:id+'-1',local:id==='local',online:id!=='offline',native:true,capable:true,mutual:true}));
  const workspaces=[{id:'w',name:'Project'}];
  const devices={self:'local',instance:'local-1',peers,workspaces};
  const row=(id,updatedAt,extra)=>({id,title:id,workspaceId:'w',updatedAt,idleArchive:true,manageable:true,...extra});
  const calls=[];
  async function call(p){
    calls.push(p);
    if(p.op==='devices')return structuredClone(devices);
    assert.notEqual(p.target,'offline');
    if(p.op==='catalog')return {workspaces,all:true};
    if(p.op==='organize')return {ok:true};
    assert(['localList','list'].includes(p.op));
    if(p.target==='old')return {items:[row('legacy',edge-1,{idleArchive:undefined})]};
    if(!p.after)return {items:[row('just',edge),row('fresh',now),row('pin',1,{pinned:true}),
      row('busy',1,{idleArchive:false}),row('hidden',1,{archived:true}),row('invalid',0)],next:'next'};
    return {items:[row('same',edge-1),row('wrong',1,{workspaceId:'outside'})]};
  }
  return {devices,calls,call};
}
test('manual reviews honor a configured period even before its first run',()=>{
  const g={idlePulse:{at:0,months:6}};
  const snap={groups:[g]};
  assert.deepEqual(reviewPeriod(snap),{months:6,stamp:null});
  g.idlePulse.at=123;
  assert.deepEqual(reviewPeriod(snap),{months:6,stamp:'123'});
  g.error='DENIED';
  assert.deepEqual(reviewPeriod(snap),{months:1,stamp:null});
});
test('calendar months clamp in Beijing, boundary is strict, no monthly drift',()=>{
  assert.equal(idleCutoff(now,1),edge);
  assert.equal(idleCutoff(Date.parse('2024-03-31T01:00:00+08:00'),1),Date.parse('2024-02-29T01:00:00+08:00'));
  assert.equal(nextRun(now,'09:00'),now+86400000);
  assert.equal(nextRun(now-1,'09:00'),now);
});
test('metadata scan ignores sidebar pagination and never writes, confirmation uses exact checked device',async()=>{
  const f=setup();
  const report=await scanIdle(f.call,{now,months:1});
  assert.deepEqual(report.rows.map(r=>r.peer.id),['local','remote']);
  assert.equal(report.skipped.length,2);
  assert(!f.calls.some(p=>['organize','read'].includes(p.op)));
  const out=await archiveSelection(f.call,report,[report.rows[1],report.rows[1]],()=>true);
  assert.equal(out.done,1);
  const writes=f.calls.filter(p=>p.op==='organize');
  assert.equal(writes.length,1);
  assert.equal(writes[0].action,'archiveIfIdle');
  assert.equal(writes[0].expectedUpdatedAt,edge-1);
  assert.equal(writes[0].target,'remote');
  assert.equal(writes[0].instance,'remote-1');
});
test('no writes after identity changes or from fabricated, canceled or empty selections',async()=>{
  const f=setup(),report=await scanIdle(f.call,{now,months:1});
  await archiveSelection(f.call,report,[],()=>true);
  await archiveSelection(f.call,report,[{...report.rows[0]}],()=>true);
  await archiveSelection(f.call,report,report.rows,()=>false);
  f.devices.instance='other';
  const out=await archiveSelection(f.call,report,report.rows,()=>true);
  assert.equal(out.failed.length,2);
  assert.equal(f.calls.filter(p=>p.op==='organize').length,0);
});
test('stale timestamps fail individually and cannot redirect a later write',async()=>{
  const f=setup(),report=await scanIdle(f.call,{now,months:1});
  const out=await archiveSelection(async p=>{
    if (p.op==='organize' && p.target==='local')throw new Error('REQUEST_CONFLICT');
    return f.call(p);
  },report,report.rows,()=>true);
  assert.equal(out.done,1);assert.equal(out.failed[0].peer.id,'local');
});
test('a single disposable DSH timer survives restart, disabling cancels in-flight results',async t=>{
  const home=mkdtempSync(join(tmpdir(),'hopper-clock-'));t.after(()=>rmSync(home,{recursive:true,force:true}));
  const f=setup(),timers=new Map();
  const clock={timeout(fn,delay){timers.set(fn,delay);return ()=>timers.delete(fn)}};
  let time=now-1000;
  const create=()=>{
    const job=createIdleSchedule({home,profileDir:'test',call:f.call,now:()=>time});
    job.attach(clock);return job;
  };
  let job=create();
  assert.equal(job.info().enabled,false);assert.equal(timers.size,0);
  const config={enabled:true,months:1,time:'09:00'};
  job.configure({...config,months:6});
  assert.deepEqual(job.pulse(),{idlePulse:{at:0,months:6}});
  job.configure(config);job.configure(config);
  assert.equal(timers.size,1);assert.equal([...timers.values()][0],1000);
  job.dispose();assert.equal(timers.size,0);job=create();assert.equal(timers.size,1);
  time=now;await [...timers.keys()][0]();
  assert.equal(job.info().last.count,2);
  assert.deepEqual(job.pulse(),{idlePulse:{at:now,months:1}});
  assert.equal(job.info().nextAt,now+86400000);
  const run=job.run();job.configure({...config,enabled:false});await run;
  assert.equal(timers.size,0);assert.equal(job.pulse(),undefined);
  assert.equal(create().info().enabled,false);
  assert(!f.calls.some(p=>p.op==='organize'));
});
