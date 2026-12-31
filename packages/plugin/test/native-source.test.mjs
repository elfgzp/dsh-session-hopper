import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeBrowser, nativeHeaders, nativeRoute, installNativeRoutes} from '../src/native-source.mjs';

const peer={id:'east',instance:'a'.repeat(32),mutual:true,native:true};
const roster={instance:'b'.repeat(32),peers:[peer]};
const base='/dsh-native/'+peer.instance+'/';
test('Only a live paired generation with matching capability can own a native view',()=>{
  assert.equal(nativeRoute(roster,base+'api/remote.mux').path,'/api/remote.mux');
  assert.equal(nativeRoute(roster,base+'plugins/test.js?v=4').path,'/plugins/test.js?v=4');
  for(const change of [{instance:roster.instance},{mutual:false},{native:false}]){
    assert.equal(nativeRoute({...roster,peers:[{...peer,...change}]},base),null);
  }
  for(const path of ['../api','%2e%2e/api','/api','dsh-native/x','dsh-relay/relay.status','_/?pick=west','__relay/status']){
    assert.equal(nativeRoute(roster,base+path),null,path);
  }
});
test('Keep request content and websocket negotiation separate from the controlling page identity',()=>{
  const headers=nativeHeaders({cookie:'private',authorization:'private','content-type':'application/json','x-client':'other','sec-websocket-key':'key'},false);
  assert.deepEqual(headers,{host:'127.0.0.1','content-type':'application/json'});
  assert.equal(nativeHeaders({'sec-websocket-key':'key'},true)['sec-websocket-key'],'key');
});
test('request gzip for native scripts before crossing the relay, never on RPC or ranges',()=>{
  const input={'accept-encoding':'gzip, deflate, br, zstd',cookie:'private',authorization:'private'};
  const asset='/plugins/??editor/client.js,other/client.js?v=42';
  const headers=(path,method='GET',original=input,upgrade=false)=>nativeHeaders(original,upgrade,path,method);
  for(const path of [asset,'/plugins/@sample/client.js','/assets/app-A23.js','/assets/app-B90.css?v=2']) {
    assert.deepEqual(headers(path),{host:'127.0.0.1','accept-encoding':'gzip'});
  }
  for(const path of ['/api/list','/index.html','/dsh-relay/relay.session','/plugins/foo/settings','/assets/private.json']) {
    assert.equal(headers(path)['accept-encoding'],undefined);
  }
  for(const h of [headers(asset,'POST'),headers(asset,'GET',input,true),headers(asset,'GET',{...input,range:'bytes=0-2'}),
      ...['gzip;q=0, br','br','identity','x-gzip','gzip;q=0.0','*'].map(s=>headers(asset,'GET',{'accept-encoding':s}))]){
    assert.equal(h['accept-encoding'],undefined);
  }
});
test('No anonymous, secondary or nested access and removal of obsolete upgrade paths',async()=>{
  const routes=new Map();let now=roster;
  const register=r=>{routes.set(r.path,r);return ()=>routes.delete(r.path)};
  const n=installNativeRoutes({register,registerUpgrade:register},{roster:()=>now,open:()=>assert.fail('must not open'),owns:p=>p.internal});
  n.recheck(); assert.ok(routes.has(base+'api/remote.mux'));
  const r=routes.get('/dsh-native');
  assert.equal(r.auth,'required');
  for(const p of [undefined,{principal:{kind:'device'}},{principal:{kind:'owner'},internal:true},{principal:{kind:'owner'},signal:{aborted:true}}]){
    let status;
    await r.handler({url:base,headers:{},method:'GET'}, {writeHead(code){status=code;return this},end(){}},p);
    assert.equal(status,403);
  }
  now=null;n.recheck();assert.equal(routes.size,1);
  n.close();assert.equal(routes.size,0);
});

test('Nested DSH plugins resolve root-relative requests only on their own mount',async()=>{
  const origin='https://desk.test';
  class Xhr { open(...args){return args} }
  const win={fetch:async x=>x,location:new URL(origin+base),XMLHttpRequest:Xhr,Request};
  nativeBrowser(win);
  assert.equal(await win.fetch('/api/a?q=1'),origin+base+'api/a?q=1');
  assert.equal(await win.fetch('https://external.test/path'),'https://external.test/path');
  assert.equal(await win.fetch(base+'api/b'),base+'api/b');
  const r=await win.fetch(new Request(origin+'/plugin/run',{method:'POST',body:'abc'}));
  assert.equal(r.url,origin+base+'plugin/run');
  assert.equal(r.method,'POST');
  assert.equal(await r.text(),'abc');
  assert.deepEqual(new Xhr().open('GET',new URL('/list',origin),true),['GET',origin+base+'list',true]);
  const top={fetch:x=>x,location:new URL(origin+'/')};
  nativeBrowser(top);
  assert.equal(top.fetch('/api'),'/api');
});

test('route failures record the stage, never URLs, session IDs, credentials or raw errors',async()=>{
  const routes=new Map(),messages=[];
  const register=r=>{routes.set(r.path,r);return ()=>routes.delete(r.path)};
  const n=installNativeRoutes({register,registerUpgrade:register},{roster:()=>roster,
    open:()=>assert.fail('secret-transport'),owns:()=>false,log:{warn:m=>messages.push(m)}});
  n.recheck();
  try {
    const r=routes.get('/dsh-native');
    for(let i=0;i<5;i++){
      r.handler({url:base+'../private?token=secret',headers:{cookie:'private'},method:'GET'},
        {writeHead(){return this},end(){}},{principal:{kind:'owner'}});
    }
    assert.equal(messages.length,1);
    assert.match(messages[0],/route.*403/);
    const {PassThrough}=await import('node:stream');
    await new Promise(resolve=>{
      const input=Object.assign(new PassThrough(),{url:base+'index.html?token=secret',headers:{},method:'GET'});
      const output=Object.assign(new PassThrough(),{writeHead(){return this}});
      output.once('finish',resolve);
      r.handler(input,output,{principal:{kind:'owner'}});
      input.end();
    });
    assert.equal(messages.length,2);
    assert.match(messages[1],/page.*502/);
    assert.doesNotMatch(messages.join(' '),/private|token|secret|index.html|a{32}/);
  } finally {n.close()}
});

test('Desktop native frames use only the shell stream origin and their exact target mount',async()=>{
  function boot(streamBaseUrl,options={}) {
    const origin='dsh-app://app';
    const win={location:{origin,protocol:'dsh-app:',pathname:base,href:origin+base+'#dsh-relay-native=1',hash:'#dsh-relay-native=1'},
      parent:{location:{origin,pathname:'/'},__DSH_TRANSPORT__:{ownsHost:true,streamBaseUrl}},
      XMLHttpRequest:class {open(){}},fetch:async url=>url,Request,...options};
    win.top=win.parent;
    nativeBrowser(win);
    return win;
  }
  const host='http://127.0.0.1:48691';
  const child=boot(host);
  assert.deepEqual(child.__DSH_TRANSPORT__,{streamBaseUrl:host+base});
  const url=new URL('api/remote.mux',child.__DSH_TRANSPORT__.streamBaseUrl);
  url.protocol='ws:';
  assert.equal(url.href,'ws://127.0.0.1:48691'+base+'api/remote.mux');
  assert.notEqual(child.__DSH_TRANSPORT__,child.parent.__DSH_TRANSPORT__);
  for(const bad of ['http://other.test:1234','http://127.0.0.1:1234/elsewhere',host+'?q=1','bad',undefined]){
    assert.equal(boot(bad).__DSH_TRANSPORT__,undefined);
  }
  assert.equal(boot(host,{parent:{location:{origin:'https://other.test'},__DSH_TRANSPORT__:{ownsHost:true,streamBaseUrl:host}}}).__DSH_TRANSPORT__,undefined);
  const original={streamBaseUrl:'https://configured.test/'};
  assert.equal(boot(host,{__DSH_TRANSPORT__:original}).__DSH_TRANSPORT__,original);
});

test('A paired older target can start the desktop stream before its SDK, even across chunk boundaries',async()=>{
  const {legacyDesktopPage}=await import('../src/native-source.mjs');
  const {Readable}=await import('node:stream');
  const {runInNewContext}=await import('node:vm');
  const html='<!doctype html>\n<html><head><meta charset="UTF-8"><script>/*old SDK*/</script></head><body>中文</body></html>';
  const headers={'content-length':String(Buffer.byteLength(html)),'content-type':'text/html; charset=utf-8'};
  const parts=Array.from(Buffer.from(html),b=>Buffer.from([b]));
  const output=await Readable.from(parts).pipe(legacyDesktopPage('0.8.0-rc.9','GET',200,headers)).toArray();
  const result=Buffer.concat(output).toString();
  const script=result.match(/<script>([^]*?)<\/script>/)[1];
  assert.equal(result.replace('<script>'+script+'</script>',''),html);
  assert.equal(headers['content-length'],undefined);
  const large=html.replace('<html><head><meta charset="UTF-8">','<html lang="zh"><head><base href="/">')
    .replace('中文','中文'.repeat(10000));
  const joined=await Readable.from([Buffer.from(large)])
    .pipe(legacyDesktopPage('0.8.0-rc.10','GET',200,headers)).toArray();
  assert.equal(Buffer.concat(joined).toString().replace('<script>'+script+'</script>',''),large);
  const origin='dsh-app://app',host='http://127.0.0.1:49521';
  const parent={location:{origin,pathname:'/'},__DSH_TRANSPORT__:{ownsHost:true,streamBaseUrl:host}};
  const window={location:{origin,pathname:base,hash:'#dsh-relay-native=1'},parent,top:parent};
  runInNewContext(script,{window,URL});
  assert.equal(window.__DSH_TRANSPORT__.streamBaseUrl,host+base);
  assert.equal(window.fetch,undefined);
  const web={location:new URL('https://desk.test'+base+'#dsh-relay-native=1'),parent,top:parent};
  runInNewContext(script,{window:web,URL});
  assert.equal(web.__DSH_TRANSPORT__,undefined);
  assert.equal(web.fetch,undefined);
  for(const hash of ['','#other']) {
    const child={...window,__DSH_TRANSPORT__:undefined,location:{...window.location,hash}};
    runInNewContext(script,{window:child,URL});
    assert.equal(child.__DSH_TRANSPORT__,undefined);
  }
});

test('Legacy transport applies only to known versions and unencoded complete HTML',async()=>{
  const {legacyDesktopPage}=await import('../src/native-source.mjs');
  const {Readable}=await import('node:stream');
  const old='0.8.0-rc.10';
  for(const [version,method,status,change] of [
    [undefined],['0.8.0-rc.11'],['0.8.0-rc.9.extra'],[old,'HEAD'],[old,'POST'],[old,'GET',206],[old,'GET',302],
    [old,'GET',200,{'content-type':'application/json'}],[old,'GET',200,{'content-encoding':'gzip'}],
    [old,'GET',200,{'content-range':'bytes 0-100/512'}],[old,'GET',200,{'content-disposition':'attachment'}],
  ]) {
    const headers={'content-type':'text/html','content-length':'37',...change};
    assert.equal(legacyDesktopPage(version,method||'GET',status||200,headers),undefined);
    assert.equal(headers['content-length'],'37');
  }
  for (const text of ['no head','<script>bad</script><head>', ' '.repeat(9000)+'<head>']) {
    const headers={'content-type':'text/html','content-security-policy':"script-src 'self'"};
    const body=await Readable.from([Buffer.from(text)]).pipe(legacyDesktopPage(old,'GET',200,headers)).toArray();
    assert.equal(Buffer.concat(body).toString(),text);
    assert.equal(headers['content-security-policy'],"script-src 'self'");
  }
});

async function assetHost(t) {
  const {gzipSync}=await import('node:zlib');
  const {createServer}=await import('node:http');
  const {createConnection}=await import('node:net');
  const {once}=await import('node:events');
  const {WebSocket,WebSocketServer,createWebSocketStream}=await import('ws');
  const methods=[];
  const controls={status:200,headers:{'content-type':'text/javascript; charset=utf-8',
    'cache-control':'public, max-age=31536000, immutable'}};
  const listen=async server=>{
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>{server.closeAllConnections();server.close()});
    return server.address().port;
  };
  const port=await listen(createServer((req,res)=>{
    methods.push(req.method);
    const gzip=controls.compress && req.method==='GET' && req.headers['accept-encoding']==='gzip';
    if(req.method==='HEAD' && controls.disconnect)return res.destroy();
    res.writeHead(req.method==='HEAD' ? controls.status : 200,
      gzip?{...controls.headers,'content-encoding':'gzip'}:
        req.method==='HEAD'?{...controls.headers,...controls.headHeaders}:controls.headers);
    res.end(gzip?gzipSync('/* demo */'):'/* demo */');
  }));
  const bridge=new WebSocketServer({port:0,host:'127.0.0.1'});
  await once(bridge,'listening');
  t.after(()=>{for(const ws of bridge.clients)ws.terminate();bridge.close()});
  bridge.on('connection',ws=>{
    const tcp=createConnection({host:'127.0.0.1',port});
    ws.send('{"ready":1}');
    const pipe=createWebSocketStream(ws);
    pipe.on('error',()=>tcp.destroy());pipe.on('close',()=>tcp.destroy());
    tcp.on('error',()=>pipe.destroy());tcp.pipe(pipe).pipe(tcp);
  });
  let handle;
  const api=installNativeRoutes({register(r){handle=r.handler;return ()=>{}},registerUpgrade:()=>()=>{}},
    {roster:()=>controls.view,open:()=>new WebSocket('ws://127.0.0.1:'+bridge.address().port),owns:()=>false});
  t.after(()=>api.close());
  controls.view=roster;
  controls.owner={principal:{kind:'owner'},signal:new AbortController().signal};
  api.recheck();
  const local=await listen(createServer((req,res)=>handle(req,res,controls.owner)));
  const fetchAsset=(path,headers={})=>fetch('http://127.0.0.1:'+local+base+path,
    {headers:{'accept-encoding':'identity',...headers}});
  const get=async(path,headers={})=>{
    const r=await fetchAsset(path,headers);
    assert.match(r.headers.get('cache-control'),/no-store/);
    return [r.status,await r.text()];
  };
  return {api,controls,methods,get,fetchAsset};
}
const combo='plugins/??@sample/one/client.js,two/client.js&rev=abcdef012345';
const scriptRequest={'sec-fetch-dest':'script'};
const conditional=tag=>({...scriptRequest,'if-none-match':tag});
async function moduleTag(response) {
  assert.equal(response.status,200);
  assert.equal(await response.text(),'/* demo */');
  assert.equal(response.headers.get('cache-control'),'private, no-cache, must-revalidate');
  const vary=response.headers.get('vary')?.toLowerCase();
  assert.match(vary,/accept-encoding/);
  assert.match(vary,/sec-fetch-dest/);
  const tag=response.headers.get('etag');
  assert.match(tag,/^"dsh-[0-9a-f]{32}"$/);
  return tag;
}
test('browser JS revalidation requires a live HEAD and an exact proxy-issued variant tag',async t=>{
  const {fetchAsset,controls,methods}=await assetHost(t);
  controls.headers.etag='"upstream"';
  for(const path of [combo,'plugins/@sample/ui/client.js?rev=123456abcdef','plugins/ui/client.main.js?rev=123456abcdef']){
    const tag=await moduleTag(await fetchAsset(path,scriptRequest));
    const warm=await fetchAsset(path,conditional(tag));
    assert.equal(warm.status,304);
    assert.equal(warm.headers.get('etag'),tag);
    assert.equal(warm.headers.get('cache-control'),'private, no-cache, must-revalidate');
    assert.equal(warm.headers.get('content-length'),null);
    assert.equal(await warm.text(),'');
    assert.deepEqual(methods.slice(-2),['GET','HEAD']);
  }
  controls.compress=true;
  const tag=await moduleTag(await fetchAsset(combo,scriptRequest));
  const gzipTag=await moduleTag(await fetchAsset(combo,{...conditional(tag),'accept-encoding':'gzip'}));
  assert.notEqual(gzipTag,tag);
  assert.equal((await fetchAsset(combo,{...conditional(gzipTag),'accept-encoding':'gzip'})).status,304);
  assert.equal(await moduleTag(await fetchAsset(combo,conditional(gzipTag))),tag);
});
test('expired browser tags need a fresh GET even before a delayed cleanup timer runs',async t=>{
  const {methods,fetchAsset}=await assetHost(t);
  const tag=await moduleTag(await fetchAsset(combo,scriptRequest));
  const now=Date.now();
  let elapsed=90000;
  t.mock.method(Date,'now',()=>now+elapsed);
  assert.equal((await fetchAsset(combo,conditional(tag))).status,304);
  elapsed=6*60000;
  assert.notEqual(await moduleTag(await fetchAsset(combo,conditional(tag))),tag);
  assert.deepEqual(methods,['GET','HEAD','GET']);
});
test('browser tags cannot be transferred between owners, routes, revisions or revoked entries',async t=>{
  const {api,controls,methods,fetchAsset}=await assetHost(t);
  const tag=await moduleTag(await fetchAsset(combo,scriptRequest));
  const changed=await moduleTag(await fetchAsset(combo.replace('abcdef','111111'),conditional(tag)));
  assert.notEqual(changed,tag);
  controls.owner={principal:{kind:'owner'},signal:new AbortController().signal};
  const next=await moduleTag(await fetchAsset(combo,conditional(tag)));
  assert.notEqual(next,tag);
  controls.view={...roster,instance:'c'.repeat(32)};api.recheck();
  const fresh=await moduleTag(await fetchAsset(combo,conditional(next)));
  assert.notEqual(fresh,next);
  assert.deepEqual(methods,['GET','GET','GET','GET']);
  controls.status=403;
  const refused=await fetchAsset(combo,conditional(fresh));
  assert.equal(refused.status,403);
  assert.match(refused.headers.get('cache-control'),/no-store/);
  assert.equal(refused.headers.get('etag'),null);
  controls.status=200;
  assert.notEqual(await moduleTag(await fetchAsset(combo,conditional(fresh))),fresh);
  assert.deepEqual(methods.slice(-2),['HEAD','GET']);
  controls.view=null;api.recheck();
  assert.equal((await fetchAsset(combo,conditional(fresh))).status,403);
});
test('browser revalidation cannot outlive a registration or a changed target validator',async t=>{
  const {api,controls,methods,fetchAsset}=await assetHost(t);
  controls.headers.etag='"v1"';
  let tag=await moduleTag(await fetchAsset(combo,scriptRequest));
  for(const view of [{...roster,registration:'d'.repeat(32)},
      {...roster,registration:'d'.repeat(32),peers:[{...peer,registration:'e'.repeat(32)}]}]){
    controls.view=view;api.recheck();
    const next=await moduleTag(await fetchAsset(combo,conditional(tag)));
    assert.notEqual(next,tag);
    tag=next;
  }
  controls.headers.etag='"v2"';
  assert.notEqual(await moduleTag(await fetchAsset(combo,conditional(tag))),tag);
  assert.deepEqual(methods,['GET','GET','GET','HEAD','GET']);
});
test('unsafe browser requests and responses never validate a JS tag',async t=>{
  const {controls,methods,get,fetchAsset}=await assetHost(t);
  const tag=await moduleTag(await fetchAsset(combo,scriptRequest));
  for(const headers of [{'if-none-match':tag},conditional('*'),conditional('W/'+tag),conditional(tag+', '+tag),
    {...conditional(tag),range:'bytes=0-9'},{...conditional(tag),'if-modified-since':'Thu, 01 Jan 1970 00:00:00 GMT'},
    {...conditional(tag),'cache-control':'no-store'}]){
    assert.deepEqual(await get(combo,headers),[200,'/* demo */']);
  }
  for(const path of ['index.html','api/sessions','plugins/a/client.node.js?rev=123456abcdef',combo+'&extra=1']){
    await get(path,conditional(tag));
  }
  assert.ok(methods.every(m=>m==='GET'));
  const original=controls.headers;
  for(const extra of [{'cache-control':'private, no-store'},{'content-type':'text/html'},{'set-cookie':'x=1'},
    {'vary':'Cookie'},{'content-range':'bytes 0-9/10'}]){
    const current=await moduleTag(await fetchAsset(combo,scriptRequest));
    controls.headers={...original,...extra};
    await get(combo,conditional(current));
    assert.deepEqual(methods.slice(-2),['HEAD','GET']);
    controls.headers=original;
  }
  const current=await moduleTag(await fetchAsset(combo,scriptRequest));
  controls.headHeaders={'content-encoding':'br'};
  assert.notEqual(await moduleTag(await fetchAsset(combo,conditional(current))),current);
  assert.deepEqual(methods.slice(-2),['HEAD','GET']);
  controls.disconnect=true;
  const retry=await moduleTag(await fetchAsset(combo,conditional(current)));
  assert.notEqual(retry,current);
  assert.deepEqual(methods.slice(-2),['HEAD','GET']);
});
test('immutable script hits check current target permission and isolate owners and generations',async t=>{
  const {api,controls,methods,get}=await assetHost(t);
  const expected=[200,'/* demo */'];
  assert.deepEqual(await get(combo),expected);
  assert.deepEqual(await get(combo),expected);
  assert.deepEqual(methods,['GET','HEAD']);
  controls.owner={principal:{kind:'owner'},signal:new AbortController().signal};
  await get(combo);
  assert.equal(methods.at(-1),'GET');
  controls.status=403;
  assert.deepEqual(await get(combo),[403,'']);
  controls.status=200;
  await get(combo);
  assert.equal(methods.at(-1),'GET');
  controls.view={...roster,instance:'c'.repeat(32)};api.recheck();
  await get(combo);
  assert.equal(methods.at(-1),'GET');
  await get(combo.replace('abcdef','111111'));
  assert.equal(methods.at(-1),'GET');
  controls.view=null;api.recheck();
  assert.deepEqual(await get(combo),[403,'']);
});
test('cache skips sensitive, mutable, partial and non-script responses and handles HEAD incompatibility',async t=>{
  const {controls,methods,get}=await assetHost(t);
  const chunk='plugins/@sample/ui/client.entry.js?rev=123456abcdef';
  for(const path of ['index.html','api/sessions','plugins/a/client.js','plugins/a/client.entry.js?rev=bad',
    chunk+'&extra=1',combo+'.map','plugins/??a/data.json&rev=0123456789ab']){
    await get(path);await get(path);
  }
  const ok=controls.headers;
  for(const extra of [{'cache-control':'private, no-store'},{'content-type':'text/html'},
      {'set-cookie':'x=1'},{'content-disposition':'attachment'},{'content-range':'bytes 0-9/10'}]){
    controls.headers={...ok,...extra};
    await get(chunk);await get(chunk);
  }
  controls.headers=ok;
  await get(chunk,{range:'bytes=0-9'});await get(chunk);
  assert.ok(methods.every(m=>m==='GET'));
  controls.status=405;
  assert.deepEqual(await get(chunk),[200,'/* demo */']);
  assert.deepEqual(methods.slice(-2),['HEAD','GET']);
});

test('HEAD cannot transfer bytes across gzip variants or a disconnected owner',async t=>{
  const {controls,methods,get}=await assetHost(t);
  const ac=new AbortController(), gzip={'accept-encoding':'gzip'};
  controls.owner={principal:{kind:'owner'},signal:ac.signal};
  controls.compress=true;
  const expected=[200,'/* demo */'];
  for(const headers of [gzip,{},gzip,{}])assert.deepEqual(await get(combo,headers),expected);
  assert.deepEqual(methods,['GET','GET','HEAD','HEAD']);
  controls.disconnect=true;
  assert.deepEqual(await get(combo,gzip),expected);
  assert.deepEqual(methods.slice(-2),['HEAD','GET']);
  ac.abort();
  assert.deepEqual(await get(combo,gzip),[403,'']);
});
