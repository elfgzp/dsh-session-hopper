import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,mkdirSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {intervals,scanIdle,ZONE} from './idle-archive.mjs';

const validTime=value=>typeof value==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function nextRun(now,time){
  const [h,m]=time.split(':').map(Number);
  const d=new Date(now+ZONE);
  d.setUTCHours(h,m,0,0);
  const today=d.getTime()-ZONE;
  return today>now?today:today+86400000;
}

// One job per DSH profile. Persist only timing and counts, never a title,
// identity, grant, selection or a queue of operations to replay.
export function createIdleSchedule({home,profileDir,call,now=Date.now}){
  const dir=join(home,'dsh-relay');
  const profile=createHash('sha256').update(profileDir||home).digest('hex').slice(0,16);
  const file=join(dir,'idle-review-'+profile+'.json');
  let clock,cancel,sequence=0,running;
  const defaults={enabled:false,time:'09:00',months:1};
  let state={...defaults};
  try{
    const saved=JSON.parse(readFileSync(file,'utf8'));
    if(validTime(saved.time) && intervals.includes(saved.months)){
      state={enabled:saved.enabled===true,time:saved.time,months:saved.months};
      if(state.enabled){
        const next=nextRun(now(),state.time);
        state.nextAt=Number.isSafeInteger(saved.nextAt) && saved.nextAt>0 ? Math.min(next,saved.nextAt) : next;
        const last=saved.last;
        if(last && [last.at,last.checked,last.skipped,last.count].every(n=>Number.isSafeInteger(n)&&n>=0))
          state.last={at:last.at,checked:last.checked,skipped:last.skipped,count:last.count};
      }
    }
  }catch{/* missing settings default to off */}
  function save(value){
    mkdirSync(dir,{recursive:true,mode:0o700});
    const tmp=file+'.'+randomUUID();
    try{
      writeFileSync(tmp,JSON.stringify(value),{flag:'wx',mode:0o600});
      renameSync(tmp,file);
      state=value;
    }finally{try{unlinkSync(tmp)}catch{}}
  }
  function info(){return {...state,available:!!clock,running:!!running}}
  function pulse(){
    if(clock && state.enabled)return {idlePulse:{at:state.last?.at||0,months:state.months}};
  }
  function stop(){
    sequence++;cancel?.();cancel=undefined;running=undefined;
  }
  function arm(){
    cancel?.();cancel=undefined;
    if(!clock || !state.enabled)return;
    const ticket=sequence;
    cancel=clock.timeout(async()=>{
      if(ticket!==sequence)return;
      if(now()<state.nextAt)return arm();
      try{await run()}catch{/* retry via the next timer, without replaying any write */}
    },Math.max(1000,state.nextAt-now()));
  }
  function attach(timer){
    stop();clock=timer;arm();
    return ()=>{if(clock===timer)dispose()};
  }
  function dispose(){stop();clock=undefined}
  function configure({enabled,months,time}){
    if(typeof enabled!=='boolean'||!intervals.includes(months)||!validTime(time))throw Object.assign(Error(),{code:'INVALID'});
    if(enabled && !clock)throw Error('UNAVAILABLE');
    if(state.enabled===enabled && state.time===time && state.months===months)return info();
    save({enabled,months,time,...(enabled?{nextAt:nextRun(now(),time)}:{})});
    stop();arm();return info();
  }
  async function run(){
    if(!clock || !state.enabled)throw Error('UNAVAILABLE');
    if(running)return running;
    const ticket=sequence,active=()=>ticket===sequence;
    const start=now();
    running=(async()=>{
      try{
        const report=await scanIdle(call,{months:state.months,now:start,active});
        if(active()){
          if(!report.checked)throw Error('OFFLINE');
          const last={at:now(),checked:report.checked,skipped:report.skipped.length,count:report.rows.length};
          save({enabled:true,months:state.months,time:state.time,last,nextAt:nextRun(now(),state.time)});
        }
      }catch(error){
        if(!active())return info();
        state={...state,nextAt:Math.min(nextRun(now(),state.time),now()+15*60000),retry:true};
        throw error;
      }finally{
        if(active()){running=undefined;arm()}
      }
      return info();
    })();
    return running;
  }
  function reset(){save({...defaults});stop()}
  return {info,pulse,run,attach,dispose,configure,reset};
}
