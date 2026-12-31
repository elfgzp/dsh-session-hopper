import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {selectionScript} from '../src/native-selection.mjs';

const key='dsh.sessions.current';
const relay='https://relay.example';
const saved='dsh-relay.positions.v1.'+JSON.stringify([relay,'controller']);
const current=JSON.stringify({sessionId:'same'});
const remote={target:'remote',workspaceId:'workspace',sessionId:'same'};
const framePath='/dsh-native/'+'c'.repeat(32)+'/';
test('standby never serves unprotected scripts for an unknown or truncated page',async()=>{
  const {legacyDesktopPage}=await import('../src/native-source.mjs');
  for(const page of ['<script>unprotected()</script>', 'x'.repeat(2048)+'<script>unprotected()</script>']){
    const headers={'content-type':'text/html'};
    const transform=legacyDesktopPage('current','GET',200,headers,true,true);
    transform.end(page);
    await assert.rejects(async()=>{for await(const chunk of transform)assert.fail('unexpected bytes: '+chunk.length)},/standby/);
  }
});
function browser(map,child=false){
  // Distinct realms, one backing store per origin, just like a controller with two tabs.
  class Storage {
    getItem(k){return this.map.get(k)??null}
    setItem(k,v){this.map.set(k,String(v))}
    removeItem(k){this.map.delete(k)}
  }
  const win={Storage,localStorage:Object.assign(new Storage(),{map}),sessionStorage:Object.assign(new Storage(),{map:new Map()}),
    location:{pathname:child?framePath:'/',hash:child?'#dsh-relay-native=1':''}};
  win.parent=win.top=child?{}:win;
  return win;
}
function mount(win,child=true,url=relay){
  const script=selectionScript(child,'controller',url);
  assert(!script.includes('</script>'));
  runInNewContext(script,{window:win});
  return win.localStorage;
}
test('a standby page cannot create a blank or initialize a workspace before its actual selection',async()=>{
  const win=browser(new Map(),true);
  win.location.href='https://example.org'+framePath+'#dsh-relay-native=1';
  win.frameElement={dataset:{nativeStandby:'1'}};
  const sent=[];
  win.URL=URL;
  win.DOMException=DOMException;
  win.fetch=async url=>{sent.push(url)};
  mount(win);mount(win);
  for(const url of ['/api/session/create',framePath+'api/session/create?x=1','api/workspace/initializeDefault']){
    await assert.rejects(win.fetch(url,{method:'POST'}),{name:'AbortError'});
  }
  await win.fetch('/api/session/list',{method:'POST'});
  assert.deepEqual(sent,['/api/session/list']);
  delete win.frameElement.dataset.nativeStandby;
  await win.fetch('api/session/create',{method:'POST'});
  assert.equal(sent.length,2);
});

test('remote current selection is private to the frame even across overlapping tabs',()=>{
  const map=new Map([[key,'local']]);
  const a=browser(map,true), b=browser(map,true);
  const x=mount(a),y=mount(b);
  assert.equal(x.getItem(key),null);
  x.setItem(key,current);
  assert.equal(x.getItem(key),current);
  assert.equal(y.getItem(key),null);
  y.setItem(key,'other');
  assert.equal(x.getItem(key),current);
  x.removeItem(key);
  assert.equal(x.getItem(key),null);
  assert.equal(y.getItem(key),'other');
  assert.equal(map.get(key),'local');
  x.setItem('theme','dark');
  assert.equal(y.getItem('theme'),'dark');
  a.sessionStorage.setItem(key,'tmp');
  assert.equal(a.sessionStorage.getItem(key),'tmp');
  assert.equal(x.getItem(key),null);
  assert.equal(mount(browser(map,true)).getItem(key),null);
});
test('a same-ID remote bookmark suppresses only stale local restoration before the host starts',()=>{
  const map=new Map([[key,current],[saved,JSON.stringify({entries:[remote],focus:0})]]);
  const local=mount(browser(map),false);
  assert.equal(local.getItem(key),null);
  assert.equal(local.getItem(key),null,'a second reader must not revive the stale id');
  assert.equal(map.get(key),current,'do not delete an existing selection from the profile');
  local.setItem(key,current);
  assert.equal(local.getItem(key),current,'explicit native navigation works');
  assert(map.has(saved));
});
test('a missing, corrupt, foreign, local or differently focused bookmark cannot clear native selection',()=>{
  for(const b of [undefined,JSON.stringify({entries:[remote,remote],focus:0}),'{','{}',JSON.stringify({entries:[remote],focus:1}),JSON.stringify({entries:[{...remote,target:'controller'}],focus:0}),JSON.stringify({entries:[remote,{...remote,sessionId:'else'}],focus:1})]){
    const map=new Map([[key,current],[saved,b]]);
    const local=mount(browser(map),false);
    assert.equal(local.getItem(key),current);
  }
  const map=new Map([[key,current],[saved,JSON.stringify({entries:[remote],focus:0})]]);
  assert.equal(mount(browser(map),false,'https://else.example').getItem(key),current);
  assert.equal(mount(browser(map),true).getItem(key),current);
  const sub=JSON.stringify({sessionId:'same',subagentAddress:{id:'child'}});
  map.set(key,sub);
  assert.equal(mount(browser(map),false).getItem(key),sub);
});
test('blocked storage does not crash the page, and no server credentials are serialized',()=>{
  const win=browser(new Map(),true);
  Object.defineProperty(win,'localStorage',{get(){throw Error('blocked')}});
  assert.doesNotThrow(()=>runInNewContext(selectionScript(true),{window:win}));
  assert(!selectionScript(false,'controller',relay+'/path?token=secret').includes('secret'));
  assert(!selectionScript(false,'</script>',relay).includes('</script>'));
});

test('native list mode and changes in another tab override stale Hopper positions',()=>{
  const map=new Map([[key,current],[saved,JSON.stringify({entries:[remote],focus:0})],[saved+'.mode','native']]);
  assert.equal(mount(browser(map),false).getItem(key),current);
  map.delete(saved+'.mode');
  const local=mount(browser(map),false);
  assert.equal(local.getItem(key),null);
  map.set(key,'changed');
  assert.equal(local.getItem(key),'changed');
  map.set(key,current);
  assert.equal(local.getItem(key),current);
});
test('updated controller protects an older target before its first script, repeated injection is safe',async()=>{
  const {legacyDesktopPage}=await import('../src/native-source.mjs');
  const {Readable}=await import('node:stream');
  const headers={'content-type':'text/html','content-length':'98'};
  const stream=legacyDesktopPage('0.8.0-rc.23','GET',200,headers,true);
  const chunks=['<!doctype html><html><he','ad><meta charset=utf-8><scr','ipt>initial()</script></head></html>'];
  const result=Buffer.concat(await Readable.from(chunks.map(x=>Buffer.from(x))).pipe(stream).toArray()).toString();
  const script=result.match(/<script>([^]*?)<\/script>/)[1];
  assert(!script.includes('initial()'));
  assert.equal(headers['content-length'],undefined);
  const map=new Map([[key,'local']]),win=browser(map,true);
  runInNewContext(script,{window:win});
  const store=win.localStorage;
  store.setItem(key,'child');
  mount(win);
  assert.equal(store.getItem(key),'child');
  assert.equal(map.get(key),'local');
});
