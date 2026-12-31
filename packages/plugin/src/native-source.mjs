// A named, authenticated DSH submount per live target generation. The relay
// picks the other end before the first HTTP byte. Neither host's cookies
// nor the browser's global relay selection are used to choose the target.
import { randomBytes } from 'node:crypto';
import { Agent, request } from 'node:http';
import { Readable, Transform } from 'node:stream';
import { createWebSocketStream } from 'ws';
import { selectionScript } from './native-selection.mjs';

const root='/dsh-native';
const generation = /^[a-f0-9]{32}$/;
const eligible=p=>p?.native===true && p.mutual===true && generation.test(p.instance);
const mux='/api/remote.mux';
export function nativeRoute(roster,url) {
  const m=/^\/dsh-native\/([a-f0-9]{32})(\/[^?#]*)(\?[^#]*)?$/.exec(url);
  if (!m || !roster) return null;
  const peer=roster.peers.find(p=>eligible(p) && p.instance===m[1]);
  if (!peer) return null;
  let path;
  try { path=decodeURIComponent(m[2]); } catch { return null; }
  if (path.includes('//') || /[\\\x00-\x1f%]/.test(path) || path.split('/').some(s=>s==='.'||s==='..')
    || /^\/(?:__relay|_|dsh-native|dsh-relay)(\/|$)/i.test(path) && path!=='/dsh-relay/relay.session') return null;
  return {peer,path:m[2]+(m[3]||'')};
}

export function nativeHeaders(original,upgrade,path='',method='') {
  const headers={host:'127.0.0.1'};
  const allowed=['accept','accept-language','content-type','content-length','range','if-range','user-agent'];
  // Ask the target to compress the JS/CSS before it crosses the relay.
  // Only advertise gzip if the browser accepts it. Do not negotiate for
  // RPC, HTML, partial content or WebSocket upgrades.
  const asset = path.startsWith('/plugins/??') ||
    /^\/(?:plugins|assets)\/[^?]+\.(?:js|mjs|css)(?:\?|$)/.test(path);
  if (!upgrade && method==='GET' && asset && original.range===undefined &&
      original['accept-encoding']?.split(',').some(s=>s.trim().toLowerCase()==='gzip')) {
    headers['accept-encoding']='gzip';
  }
  if (upgrade) {
    headers.upgrade='websocket';
    headers.connection='Upgrade';
    allowed.push('sec-websocket-key','sec-websocket-version','sec-websocket-protocol','sec-websocket-extensions');
  }
  for(const field of allowed)if(original[field]!==undefined)headers[field]=original[field];
  return headers;
}

function responseHeaders(original) {
  const headers={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
  for(const name of ['content-type','content-encoding','content-disposition','content-range','accept-ranges','content-length','content-security-policy','x-frame-options']) {
    if(original[name]!==undefined)headers[name]=original[name];
  }
  return headers;
}

// Older targets install the mount-relative HTTP helper but don't initialize
// Electron's stream URL. Only their index page needs the missing prelude.
// Match the known index prologue in a bounded prefix, leaving the rest of
// the response (including the original SDK and all plugins) byte-for-byte.
export function legacyDesktopPage(version,method,status,headers,protectSelection=false,standby=false) {
  const legacy=['0.8.0-rc.9','0.8.0-rc.10','0.9.0'].includes(version);
  if ((!legacy && !protectSelection) ||
      method!=='GET' || status!==200 || headers['content-encoding'] ||
      headers['content-range'] || headers['content-disposition'] ||
      !/^text\/html(?:;\s*charset=utf-8)?$/i.test(headers['content-type']||'')) return;
  delete headers['content-length'];
  const prefix=Buffer.allocUnsafe(1024);
  let used=0,done=false;
  return new Transform({
    transform(chunk,_,cb) {
      if(done)return cb(null,chunk);
      const n=chunk.copy(prefix,used);
      used+=n;
      const start=prefix.toString('latin1',0,used);
      const match=/^\s*<!doctype html>\s*<html(?:\s[^<>]*)?>\s*<head>\s*(?:<base\s[^<>]*>\s*)?(?:<meta\s+charset=[^<>]*>\s*)?(?=<script[\s>])/i.exec(start);
      if(!match && used<prefix.length)return cb();
      if(!match && standby)return cb(new Error('Unsupported standby document'));
      done=true;
      if(match){
        const pos=match[0].length;
        this.push(prefix.subarray(0,pos));
        // Also isolate older targets which have no selection prelude of their own.
        const selection=protectSelection ? selectionScript(true) : '';
        const stream=legacy ? '('+nativeBrowser.toString()+')(window,true);' : '';
        this.push('<script>'+selection+stream+'</script>');
        this.push(prefix.subarray(pos,used));
      } else this.push(prefix.subarray(0,used));
      cb(null,chunk.subarray(n));
    },
    flush(cb){
      if(!done && standby)return cb(new Error('Incomplete standby document'));
      if(!done)this.push(prefix.subarray(0,used));
      cb();
    },
  });
}

// One TLS-authenticated binary pipe per HTTP connection. Keep alive for
// module and RPC traffic. WebSocket upgrades keep their own dedicated pipe.
function tunnelAgent(open,peer) {
  const agent=new Agent({keepAlive:true,maxSockets:8,maxFreeSockets:3,timeout:30000});
  const live=new Set();
  let closed=false;
  agent.createConnection=(_,done)=>{
    if(closed) { queueMicrotask(()=>done(new Error('offline')));return; }
    let ws,settled=false;
    const fail=()=>{
      if(settled)return;
      settled=true;
      ws?.terminate();
      done(new Error('Native DSH connection unavailable'));
    };
    try { ws=open(peer); } catch { queueMicrotask(fail);return; }
    live.add(ws);
    const timer=setTimeout(fail,12000);
    timer.unref?.();
    ws.on('error',fail);
    ws.once('close',()=>{live.delete(ws);clearTimeout(timer);fail();});
    ws.once('message',(raw,binary)=>{
      if(settled)return;
      if(closed || binary || raw.length>100 || !/^\{\s*"ready"\s*:\s*1\s*\}$/.test(String(raw)))return fail();
      clearTimeout(timer);
      settled=true;
      const stream=createWebSocketStream(ws,{allowHalfOpen:false});
      stream.ref=stream.unref=stream.setNoDelay=stream.setKeepAlive=()=>stream;
      let timeout;
      stream.setTimeout=(ms,cb)=>{
        clearTimeout(timeout);
        // Node's Agent calls setTimeout(0, cb) to detach the old owner
        // before returning a connection to the pool.
        if(cb) {
          if(ms>0)stream.once('timeout',cb);
          else stream.removeListener('timeout',cb);
        }
        if(ms>0) {
          timeout=setTimeout(()=>stream.emit('timeout'),ms);
          timeout.unref?.();
        }
        return stream;
      };
      stream.once('close',()=>clearTimeout(timeout));
      // The HTTP client owns normal errors. An upgraded stream can lose its
      // owner in the gap between an upgrade and the downstream close.
      stream.on('error',()=>{});
      done(null,stream);
    });
  };
  return {agent,dispose(){closed=true;agent.destroy();for(const ws of live)ws.terminate();}};
}

// Browser validators identify a single in-memory representation. Never forward
// these to DSH or accept a wildcard, a list, a weak tag or any other condition.
const browserModule=req=>req.headers['sec-fetch-dest']==='script';
function moduleHeaders(req,headers,item) {
  if(!item || !browserModule(req))return;
  headers['cache-control']='private, no-cache, must-revalidate';
  headers.vary='Accept-Encoding, Sec-Fetch-Dest';
  headers.etag=item.tag;
}

// DSH's module registry gives these URL forms a content revision.
// Its HEAD handler checks the exact revision without building a bundle.
function moduleGet(req,path) {
  const h=req.headers;
  if(req.method!=='GET' || path.length>3072 || h.range!==undefined ||
      h['transfer-encoding'] || (h['content-length'] && h['content-length']!=='0') ||
      /no-store/i.test(h['cache-control']||'') ||
      Object.keys(h).some(k=>k.startsWith('if-') && !(k==='if-none-match' && browserModule(req) &&
        /^"dsh-[a-f0-9]{32}"$/.test(h[k]))))return false;
  if(/^\/plugins\/(?:@[\w.-]+\/)?[\w.-]+\/client\.(?:(?!node\.)[A-Za-z0-9][\w.-]*\.)?js\?rev=[a-f0-9]{12}$/.test(path))return true;
  const combo=/^\/plugins\/\?\?([^?&]+)&rev=[a-f0-9]{12}$/.exec(path);
  return !!combo && combo[1].split(',').every(s=>/^(?:@[\w.-]+\/)?[\w.-]+\/client\.js$/.test(s));
}
function immutableModule(h) {
  return /^(?:text|application)\/javascript(?:;\s*charset=utf-8)?$/i.test(h['content-type']||'') &&
    /^public,\s*max-age=31536000,\s*immutable$/i.test(h['cache-control']||'') &&
    (!h.vary || /^accept-encoding$/i.test(h.vary)) &&
    !['set-cookie','content-disposition','content-range','trailer'].some(k=>k in h);
}

// One process-wide budget for these routes, including incomplete responses.
// Reuse bytes, never permission. No body is served without a live target HEAD.
function moduleStore() {
  const ttl=5*60000;
  const items=new Map(), owners=new WeakMap();
  let serial=0,bytes=0;
  function drop(item) {
    if(items.get(item.key)!==item)return;
    items.delete(item.key);
    bytes-=item.size;
    clearTimeout(item.timer);
    item.chunks.length=0;
  }
  function clear(agent) {
    for(const item of items.values())if(!agent || item.agent===agent)drop(item);
  }
  function key(peer,opts) {
    if(!peer.signal?.addEventListener)return;
    let owner=owners.get(peer);
    if(!owner){
      owner=++serial;
      owners.set(peer,owner);
      peer.signal.addEventListener('abort',()=>{
        for(const item of items.values())if(item.owner===owner)drop(item);
      },{once:true});
    }
    return JSON.stringify([owner,opts.source,opts.target,opts.targetVersion,opts.path,opts.headers['accept-encoding']]);
  }
  function collect(id,peer,opts,reply) {
    const headers=reply.headers;
    const encoding=headers['content-encoding'];
    if(!id || peer.signal.aborted || items.has(id) || reply.statusCode!==200 || !immutableModule(headers) ||
       (encoding!==undefined && (encoding!=='gzip' || opts.headers['accept-encoding']!=='gzip')))return;
    if(items.size>=64)drop(items.values().next().value);
    const item={key:id,agent:opts.agent,owner:owners.get(peer),chunks:[],size:0,encoding,type:headers['content-type'],
      validator:headers.etag,tag:'"dsh-'+randomBytes(16).toString('hex')+'"',expires:Date.now()+ttl};
    items.set(id,item);
    item.timer=setTimeout(()=>drop(item),ttl);
    item.timer.unref?.();
    reply.on('data',chunk=>{
      if(items.get(id)!==item)return;
      if(item.size+chunk.length>8*1024*1024 || bytes+chunk.length>24*1024*1024 ||
         item.chunks.length>=2048)return drop(item);
      item.chunks.push(Buffer.from(chunk));
      item.size+=chunk.length;
      bytes+=chunk.length;
    });
    reply.once('end',()=>{
      if(!reply.complete || !item.size || Object.keys(reply.trailers).length)return drop(item);
      item.ready=true;
    });
    reply.once('close',()=>{if(!item.ready)drop(item)});
    return item;
  }
  return {key,collect,clear,drop,find(id,opts){
    const item=items.get(id);
    if(item && Date.now()>=item.expires)return drop(item);
    if(item?.ready && item.agent===opts.agent)return item;
  }};
}

// A request can fail during tunnel setup and still deliver a late response.
// The web host cannot catch exceptions thrown by asynchronous HTTP callbacks.
function nativeResponseOpen(res) {
  return !res.headersSent && !res.writableEnded && !res.destroyed && !res.closed;
}

export function installNativeRoutes(web,{roster,open,owns,log}) {
  const routes=new Map();
  const scripts=moduleStore();
  // Do not log the request, its URL, cookies, session data or transport errors.
  // An unavailable host can fail many parallel asset requests in one render.
  const lastWarning=new Map();
  function warn(stage,status) {
    const now=Date.now();
    if (lastWarning.has(stage) && now-lastWarning.get(stage)<10000) return;
    lastWarning.set(stage,now);
    log?.warn?.('DSH native view '+stage+' failed ('+status+')');
  }
  const authorized=(req,peer)=>peer?.principal?.kind==='owner' && !peer.signal?.aborted &&
    !owns(peer) && !['cross-site','same-site'].includes(req.headers['sec-fetch-site']);
  function begin(res,status,headers) {
    if(!nativeResponseOpen(res))return false;
    try {
      res.writeHead(status,headers);
      return true;
    } catch {
      // Contain a failing host header hook to this request. Never send a second error page.
      warn('headers',status);
      res.destroy();
      return false;
    }
  }
  function respond(res,code) {
    if(begin(res,code,{'cache-control':'no-store'}))res.end();
  }
  // Re-pairing either end retires the whole tunnel, including its validators.
  const matches=(mounted,r,p)=>mounted && mounted.source===r.instance && mounted.id===p.id &&
    mounted.self===r.self && mounted.sourceRegistration===r.registration && mounted.registration===p.registration;
  function prepare(req,peer,upgrade) {
    if (!authorized(req,peer))return;
    const active=roster();
    const route=nativeRoute(active,req.url);
    if (!route || !['GET','POST','HEAD','PUT','DELETE','PATCH','OPTIONS'].includes(req.method))return;
    const mounted=routes.get(route.peer.instance);
    if (!matches(mounted,active,route.peer) ||
        (upgrade && route.path.split('?')[0]!==mux))return;
    const standby=req.method==='GET' && route.path==='/?hopperStandby=1';
    return {host:'127.0.0.1',port:80,agent:mounted.agent,path:route.path==='/' || standby?'/index.html':route.path,standby,method:req.method,
      source:active.instance,target:route.peer.instance,targetVersion:route.peer.version,
      headers:nativeHeaders(req.headers,upgrade,route.path,req.method)};
  }
  function handle(req,res,peer) {
    const opts=prepare(req,peer,false);
    if(!opts){warn('route',403);return respond(res,403);}
    const id=moduleGet(req,opts.path) && scripts.key(peer,opts);
    const hit=id && scripts.find(id,opts);
    if(!hit)return forward(req,res,peer,opts,id);
    // The target can revoke access independently of the relay roster.
    // HEAD is a fresh authenticated request even for an immutable cache hit.
    // The HEAD callback and error events compete for a single handoff.
    // Only bodyless GETs reach this branch. Never replay an upload.
    let settled=false;
    function fallback() {
      scripts.drop(hit);
      if(!nativeResponseOpen(res))return;
      const fresh=prepare(req,peer,false);
      if(!fresh || fresh.agent!==opts.agent)return respond(res,403);
      forward(req,res,peer,fresh,scripts.key(peer,fresh));
    }
    const probe=request({...opts,method:'HEAD'},reply=>{
      // A discarded HEAD body cannot terminate a GET that now owns res.
      reply.on('error',()=>{});
      reply.resume();
      if(settled || !nativeResponseOpen(res))return;
      settled=true;
      const status=reply.statusCode||502;
      const fresh=prepare(req,peer,false);
      if(!fresh || fresh.agent!==opts.agent)return respond(res,403);
      if(status===200 && fresh.targetVersion===opts.targetVersion &&
          immutableModule(reply.headers) && hit.type===reply.headers['content-type'] &&
          hit.validator===reply.headers.etag &&
          (reply.headers['content-encoding']===undefined || reply.headers['content-encoding']===hit.encoding) &&
          scripts.find(id,fresh)===hit){
        const headers=responseHeaders(reply.headers);
        moduleHeaders(req,headers,hit);
        if(headers.etag && req.headers['if-none-match']===headers.etag){
          delete headers['content-length'];
          delete headers['content-encoding'];
          if(begin(res,304,headers))res.end();
          return;
        }
        headers['content-length']=String(hit.size);
        delete headers['content-encoding'];
        if(hit.encoding)headers['content-encoding']=hit.encoding;
        if(!begin(res,200,headers))return;
        return Readable.from(hit.chunks.slice(),{objectMode:false}).pipe(res);
      }
      if(status===401 || status===403){
        scripts.clear(opts.agent);
        return respond(res,status);
      }
      // Older web servers may not support HEAD. Use an ordinary GET.
      fallback();
    });
    probe.on('error',()=>{
      if(settled)return;
      settled=true;
      fallback();
    });
    function stopProbe() {
      if(settled)return;
      settled=true;
      probe.destroy();
    }
    res.once('close',stopProbe);
    req.on('error',()=>{
      if(settled)return;
      stopProbe();
      if(nativeResponseOpen(res))res.destroy();
    });
    req.resume();
    probe.end();
  }
  function forward(req,res,peer,opts,id){
    const stage=/^\/(?:index\.html)?(?:\?|$)/.test(opts.path)?'page':'resource';
    let forwarding=false;
    const upstream=request(opts,reply=>{
      if(!nativeResponseOpen(res)){
        reply.on('error',()=>{});
        reply.destroy();
        return;
      }
      const status=reply.statusCode||502;
      if(status===401 || status===403)scripts.clear(opts.agent);
      if(status>=300 && status<400){
        warn(stage,status);
        reply.on('error',()=>{});
        reply.resume();
        return respond(res,502);
      }
      if(status>=500 || (status>=400 && (stage==='page'||status===403||status===401)))warn(stage,status);
      const headers=responseHeaders(reply.headers);
      const prelude=stage==='page' && legacyDesktopPage(opts.targetVersion,opts.method,status,headers,true,opts.standby);
      if(opts.standby && !prelude){
        reply.on('error',()=>{});
        reply.resume();
        return respond(res,502);
      }
      reply.on('error',()=>{if(forwarding && !res.writableEnded)res.destroy()});
      if(id){
        const fresh=prepare(req,peer,false);
        if(!fresh || fresh.agent!==opts.agent || fresh.targetVersion!==opts.targetVersion){
          reply.destroy();
          return respond(res,403);
        }
        moduleHeaders(req,headers,scripts.collect(id,peer,opts,reply));
      }
      if(!begin(res,status,headers)){
        if(prelude)prelude.destroy();
        reply.destroy();
        return;
      }
      forwarding=true;
      res.once('close',()=>reply.destroy());
      if(prelude) {
        prelude.on('error',()=>res.destroy());
        reply.pipe(prelude).pipe(res);
      } else reply.pipe(res);
    });
    upstream.on('error',()=>{
      if(res.destroyed || res.writableEnded)return;
      warn(stage,502);
      if(forwarding)res.destroy();else respond(res,502);
    });
    res.once('close',()=>{if(!res.writableEnded)upstream.destroy()});
    req.on('error',()=>upstream.destroy());
    req.pipe(upstream);
  }
  function upgrade(req,socket,head,peer) {
    const opts=prepare(req,peer,true);
    if (!opts || req.headers.upgrade?.toLowerCase()!=='websocket') {warn('upgrade',403);socket.destroy();return;}
    const upstream=request(opts);
    const stop=()=>{socket.destroy();upstream.destroy();};
    socket.once('close',stop);
    socket.on('error',stop);
    upstream.on('error',()=>{if(!socket.destroyed)warn('channel',502);stop()});
    upstream.once('response',res=>{warn('channel',res.statusCode||502);res.destroy();stop();});
    upstream.once('upgrade',(res,other,first)=>{
      if(socket.destroyed || res.statusCode!==101 || !res.headers['sec-websocket-accept']){other.destroy();return stop();}
      const fields=['HTTP/1.1 101 Switching Protocols','Connection: Upgrade','Upgrade: websocket'];
      for(const k of ['sec-websocket-accept','sec-websocket-protocol','sec-websocket-extensions']){
        if(res.headers[k])fields.push(k+': '+res.headers[k]);
      }
      socket.write(fields.join('\r\n')+'\r\n\r\n');
      if(first.length)socket.write(first);
      if(head.length)other.write(head);
      other.once('error',stop);other.once('close',stop);
      socket.once('close',()=>other.destroy());
      socket.pipe(other).pipe(socket);
    });
    upstream.end();
  }
  const off=web.register({kind:'prefix',path:root,auth:'required',handler:handle});
  function recheck(){
    const r=roster();
    for(const [key,item] of routes) {
      if(r?.peers.some(p=>eligible(p) && p.instance===key && matches(item,r,p)))continue;
      scripts.clear(item.agent);
      routes.delete(key);item.unregister();item.dispose();
    }
    for(const p of r?.peers||[]){
      if(!eligible(p) || routes.has(p.instance))continue;
      const unregister=web.registerUpgrade({path:root+'/'+p.instance+mux,auth:'required',handler:upgrade});
      routes.set(p.instance,{...tunnelAgent(open,p),id:p.id,source:r.instance,unregister,
        self:r.self,sourceRegistration:r.registration,registration:p.registration});
    }
  }
  return {recheck,close(){
    scripts.clear();
    off();for(const item of routes.values()){item.unregister();item.dispose();}routes.clear();
  }};
}

// Serialized into the target page before any plugin starts. Standard SDK URLs
// are already mount-relative. Some plugins also use root-relative HTTP paths.
export function nativeBrowser(win,streamOnly=false) {
  const {pathname:base,origin,href}=win.location;
  if(!/^\/dsh-native\/[a-f0-9]{32}\/$/.test(base))return;
  // Electron bootstraps the stream endpoint on the top window only. The
  // ordinary SDK fallback would construct ws://app/... from dsh-app://app/.
  // Keep the remote generation in the path and leave authentication to DSH.
  const desktop=origin==='dsh-app://app';
  if(desktop && !win.__DSH_TRANSPORT__ && win.location.hash==='#dsh-relay-native=1' &&
     win.parent!==win && win.parent===win.top) {
    try {
      const parent=win.parent;
      const transport=parent.__DSH_TRANSPORT__;
      if(parent.location.origin===origin && ['/', '/index.html'].includes(parent.location.pathname) &&
         transport?.ownsHost===true && typeof transport.streamBaseUrl==='string') {
        const host=new URL(transport.streamBaseUrl);
        if(host.hostname==='127.0.0.1' && /^https?:$/.test(host.protocol) && host.port &&
           host.origin===transport.streamBaseUrl) {
          win.__DSH_TRANSPORT__={streamBaseUrl:host.origin+base};
        }
      }
    } catch { /* No cross-origin or malformed parent configuration. */ }
  }
  if(streamOnly)return;
  const scoped=input=>{
    const url=new URL(input,href);
    if(url.origin!==origin || (!desktop && !/^https?:$/.test(url.protocol)) || url.pathname.startsWith(base))return;
    url.pathname=base+url.pathname.slice(1);
    return url.href;
  };
  const fetch=win.fetch.bind(win);
  win.fetch=async(input,init)=>{
    const request=input instanceof win.Request;
    const url=scoped(request?input.url:input);
    return fetch(!url ? input : request ? new win.Request(url,input) : url,init);
  };
  const xhr=win.XMLHttpRequest.prototype;
  const open=xhr.open;
  xhr.open=function(method,url,...args) {return open.call(this,method,scoped(url)??url,...args)};
}
