import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {syncBuiltinESMExports} from 'node:module';
import {PassThrough,Readable} from 'node:stream';
import {installNativeRoutes} from '../src/native-source.mjs';

// Control the order of ClientRequest events without a network connection.
function fixture(t) {
  let handle,deliver;
  const upstream=new PassThrough();
  t.mock.method(http,'request',(_opts,callback)=>{deliver=callback;return upstream;});
  syncBuiltinESMExports();
  t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports();});
  const peer={id:'east',instance:'a'.repeat(32),native:true,mutual:true};
  const routes=installNativeRoutes({
    register(route){handle=route.handler;return ()=>{};},
    registerUpgrade(){return ()=>{};}
  },{roster:()=>({instance:'b'.repeat(32),peers:[peer]}),owns:()=>false});
  routes.recheck();
  const req=Object.assign(Readable.from([]),{
    method:'GET',url:'/dsh-native/'+peer.instance+'/',headers:{},httpVersionMajor:1,httpVersionMinor:1
  });
  const res=new http.ServerResponse(req);
  t.after(()=>{req.destroy();upstream.destroy();res.destroy();routes.close();});
  handle(req,res,{principal:{kind:'owner'}});
  function reply(statusCode=200) {
    const body=Object.assign(new PassThrough(),{statusCode,headers:{}});
    deliver(body);
    return body;
  }
  return {res,reply,fail:()=>upstream.emit('error',new Error('tunnel closed'))};
}

test('A late success cannot replace an earlier gateway error',t=>{
  const {res,reply,fail}=fixture(t);
  fail();
  const late=reply();
  assert.equal(late.destroyed,true);
  late.emit('error',new Error('late body error'));
  fail();
  assert.equal(res.statusCode,502);
  assert.equal(res.writableEnded,true);
  assert.equal(res.destroyed,false);
});

test('A disconnected client receives no late headers',t=>{
  const {res,reply,fail}=fixture(t);
  res.destroy();
  assert.equal(reply().destroyed,true);
  fail();
  assert.equal(res.headersSent,false);
});

test('Only the active body can terminate a streaming response',t=>{
  const {res,reply}=fixture(t);
  const active=reply();
  const duplicate=reply(503);
  assert.equal(duplicate.destroyed,true);
  duplicate.emit('error',new Error('discarded'));
  assert.equal(res.destroyed,false);
  active.emit('error',new Error('body interrupted'));
  assert.equal(res.destroyed,true);
  assert.equal(res.statusCode,200);
});

test('A rejected redirect stays a single 502 even if its body fails',t=>{
  const {res,reply,fail}=fixture(t);
  reply(302).emit('error',new Error('redirect interrupted'));
  fail();
  assert.equal(res.statusCode,502);
  assert.equal(res.writableEnded,true);
  assert.equal(res.destroyed,false);
});

test('A failing host header hook closes just this request without another write',t=>{
  const {res,reply,fail}=fixture(t);
  const write=t.mock.method(res,'writeHead',()=>{throw new Error('host rejected headers');});
  assert.equal(reply().destroyed,true);
  fail();
  assert.equal(res.destroyed,true);
  assert.equal(write.mock.callCount(),1);
});
