import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

// Run the real pane's layout effects, with the browser features available on
// older touch clients. Any iframe append counts as a document navigation.
const file=new URL('../client/session-desk.jsx',import.meta.url);
const {outputFiles}=await build({
  stdin:{contents:(await readFile(file,'utf8'))+'\nexport {NativePane};',
    loader:'jsx',resolveDir:fileURLToPath(new URL('.',file))},
  write:false,bundle:true,format:'cjs',external:['react'],platform:'browser',
});
const load=new Function('module','require','window','document','location','globalThis',outputFiles[0].text);
function fixture({legacy=true,observers=true}={}){
  const events=new Map(),timers=new Set(),observersLive=new Set(),requests=[],opens=[];
  const origin='https://example.org';
  const peer={id:'peer',instance:'b'.repeat(32),native:true,online:true,capable:true,mutual:true,resumeId:'pair'};
  const devices={self:'here',instance:'a'.repeat(32),peers:[peer]};
  const tab={key:'1',target:peer.id,instance:peer.instance,resumeId:peer.resumeId,
    native:true,sessionId:'first',workspaceId:'proj'};
  const eventsOf=name=>events.get(name)??events.set(name,new Set()).get(name);
  function append(frame){frame.isConnected=true;frame.parentElement=this;requests.push(frame)}
  const body={append};
  const pane={hasAttribute:()=>false};
  const host={isConnected:true,closest:()=>host.hidden?host:null,
    getBoundingClientRect:()=>({left:20,top:40,width:300,height:500})};
  const mount={append,closest:selector=>selector==='.rdNative'?host:pane};
  if(!legacy)body.moveBefore=mount.moveBefore=function(frame){frame.parentElement=this};
  const doc={body,baseURI:origin+'/',createElement:()=>({
    style:{},dataset:{},setAttribute(){},removeAttribute(){},
    addEventListener(){},removeEventListener(){},remove(){this.isConnected=false},
    contentDocument:{documentElement:{},querySelector:()=>({getAttribute:()=>tab.sessionId})},
    contentWindow:{addEventListener(){},removeEventListener(){},postMessage:data=>opens.push(data)},
  })};
  class Observer {
    constructor(fn){this.fn=fn}
    observe(){observersLive.add(this)}
    disconnect(){observersLive.delete(this)}
  }
  const win={document:doc,location:{origin},matchMedia:()=>({matches:true}),
    ...(observers?{MutationObserver:Observer,ResizeObserver:Observer}:{}),
    addEventListener:(name,fn)=>eventsOf(name).add(fn),removeEventListener:(name,fn)=>eventsOf(name).delete(fn),
    setTimeout(fn){timers.add(fn);return fn},clearTimeout(fn){timers.delete(fn)}};
  const effects=[],module={exports:{}};
  const react={useState:v=>[v,()=>{}],useEffect(){},useRef:current=>({current}),
    useLayoutEffect:fn=>effects.push(fn),createElement(tag,props){if(props?.ref)props.ref.current=mount}};
  load(module,()=>react,win,doc,win.location,{window:win,crypto:globalThis.crypto});
  const {createSessionDesk,NativePane}=module.exports;
  const desk=createSessionDesk(()=>assert.fail('unexpected RPC'));
  let snapshot={devices,panes:[tab],inView:true};
  desk.get=()=>snapshot;
  desk.nativeOpened=(key,data)=>key===tab.key && data.sessionId===tab.sessionId;
  const show=()=>{
    snapshot={devices,panes:[tab],visible:[tab.key],inView:true};
    NativePane({p:tab,desk,text:s=>s});
    const cleanups=effects.splice(0).map(effect=>effect()).filter(Boolean);
    return closed=>{
      snapshot={devices,inView:closed,panes:closed?[]:[{...tab,blocked:'HIDDEN'}]};
      desk.consumeClosed=()=>closed?tab:undefined;
      for(const clean of cleanups)clean();
    };
  };
  const opened=()=>{
    const emit=data=>{
      for(const fn of eventsOf('message'))fn({source:requests.at(-1).contentWindow,origin,data});
    };
    emit({type:'relay-native-ready',target:tab.target,instance:tab.instance});
    emit({...opens.at(-1),type:'relay-native-opened'});
  };
  const hidden=value=>{host.hidden=value;for(const watcher of observersLive)watcher.fn()};
  const stop=()=>{
    desk.retained.clear();
    desk.warmup.clear();
    assert.equal(timers.size+observersLive.size,0);
    for(const set of events.values())assert.equal(set.size,0);
    assert.ok(requests.every(frame=>!frame.isConnected));
  };
  return {show,opened,hidden,stop,requests,opens,body,mount,desk,tab,devices,peer};
}

test('legacy touch panes retain cold and warmed documents, follow visibility and never replay open',()=>{
  for(const mode of ['cold','startup','intent']){
    const f=fixture();
    if(mode!=='cold')f.desk.warmup.prepare(f.devices,f.peer,2,mode==='startup');
    let leave=f.show();
    const frame=f.requests[0];
    assert.equal(frame.parentElement,f.body);
    assert.equal(frame.style.visibility,'hidden');
    f.opened();
    assert.equal(frame.style.visibility,'visible');
    assert.equal(frame.style.width,'300px');
    for(const closed of [false,true]){
      leave(closed);
      assert.equal(frame.inert,true);
      assert.equal(frame.isConnected,true);
      if(closed)f.tab.key='reopened';
      leave=f.show();
      assert.equal(f.requests.length,1);
      assert.equal(f.opens.length,1);
      assert.equal(frame.inert,false);
      assert.equal(frame.style.pointerEvents,'auto');
      assert.equal(frame.style.zIndex,'auto');
      f.hidden(true);assert.equal(frame.inert,true);
      f.hidden(false);assert.equal(frame.inert,false);
    }
    leave(false);f.stop();
  }
});
test('ordinary mounts still work without observers or with native iframe moves',()=>{
  for(const legacy of [true,false]){
    const f=fixture({legacy,observers:false});
    const leave=f.show();
    assert.equal(f.requests[0].parentElement,f.mount);
    f.opened();leave(false);
    assert.equal(f.requests[0].isConnected,!legacy);
    f.stop();
  }
});
