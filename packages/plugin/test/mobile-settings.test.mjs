import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles}=await build({
  stdin:{contents:"export * from './device-settings.jsx'; export * from './notices.jsx';",
    resolveDir:fileURLToPath(new URL('../client/',import.meta.url))},
  bundle:true,write:false,format:'cjs',external:['react','react-dom'],
});

// Exercise the actual component handlers without a Host, timers or a network.
function fixture(initial=[],touch=false) {
  const nodes=[];
  const react={
    createElement(type,props,...children) {
      const node={type,props:props||{},children};
      nodes.push(node);
      return node;
    },
    useState:value=>[initial.length?initial.shift():value,()=>{}],
    useRef:current=>({current}),useEffect(){},useSyncExternalStore:(_,get)=>get(),
  };
  const module={exports:{}};
  new Function('module','require','document','window',outputFiles[0].text)(
    module,id=>id==='react'?react:{createPortal:n=>n},{body:{}},{matchMedia:()=>({matches:touch})});
  return {...module.exports,find:(type,key)=>nodes.find(n=>n.type===type && (!key || key in n.props))?.props};
}

test('Pairing offers a numeric Go key and closes the keyboard only for a complete code',()=>{
  for(const [code,touch] of [['012',true],['01234567',true],['01234567',false]]) {
    const status={self:{id:'local'},members:[]};
    const {DeviceSettings,find}=fixture([status,false,code],touch);
    const calls=[];
    DeviceSettings({text:zh=>zh,target:'peer',call:async req=>{calls.push(req);return status;},
      index:{get:()=>({})},desk:{sync(){}}});
    const input=find('input','data-pair-input');
    assert.equal(input.inputMode,'numeric');
    assert.equal(input.enterKeyHint,'go');
    let blurred=false;
    find('form').onSubmit({preventDefault(){},currentTarget:{elements:{[input.name]:{blur(){blurred=true;}}}}});
    assert.equal(blurred,touch && code.length===8);
    assert.deepEqual(calls,code.length===8?[{op:'pair',action:'connect',code,target:'peer'}]:[]);
  }
});

test('Device management stops advertising a removed connection target',()=>{
  const status={self:{id:'local'},members:[]};
  const {DeviceSettings}=fixture([status]);
  const view=DeviceSettings({text:(_,en)=>en,target:'retired-pod',
    desk:{get:()=>({devices:{self:'local',peers:[{id:'local'}]}})}});
  assert.doesNotMatch(JSON.stringify(view),/retired-pod/);
});

test('A complete registry hides an old pair confirmation and member before the next status poll',()=>{
  const status={self:{id:'local'},connected:'retired-pod',members:[
    {id:'retired-pod',registration:'old'}, {id:'offline-pod',registration:'still-registered',online:false},
  ]};
  const {DeviceSettings}=fixture([status]);
  const view=DeviceSettings({text:(_,en)=>en,desk:{get:()=>({
    devices:{self:'local',peers:[{id:'local'},{id:'offline-pod',online:false}]},
  })}});
  const rendered=JSON.stringify(view);
  assert.equal(rendered.includes('retired-pod'),false);
  assert.equal(rendered.includes('offline-pod'),true);
});

test('Icon-only update requests identify the target to assistive technology',()=>{
  const {createNotices}=fixture();
  const notices=createNotices(()=>{},()=> 'en');
  const request=notices.renderUpdate({id:'test-host',name:'Long workstation name',maintenance:true,mutual:true});
  assert.match(request.props['aria-label'],/Long workstation name/);
  assert.match(request.props['aria-label'],/Request update/);
});

test('A status message can be dismissed without responding to a pending upgrade',()=>{
  const {NoticeArea,find}=fixture([{items:[{id:'n',from:'peer',op:'updateNotice'}]}]);
  const calls=[];
  NoticeArea({call:req=>calls.push(req),t:()=> 'en',
    notices:{get:()=> 'Sent',getChoice:()=>null,show:value=>calls.push(value)}});
  assert.ok(find('button','data-relay-upgrade'));
  const dismiss=find('button','data-relay-dismiss-toast');
  assert.ok(dismiss?.['aria-label']);
  dismiss.onClick();
  assert.deepEqual(calls,['']);
});

test('Update receipt identifies the target and never implies installation on delivery alone',async()=>{
  for(const [reply,expected] of [
    [{received:true,state:'manual'},/本地安装包/],
    [{received:true,state:'pending'},/等待.*确认/],
    [{received:true,state:'current'},/无需更新/],
    [{received:true,state:'busy'},/空闲/],
    [{received:true,state:'restart-required'},/重启/],
    [{received:true,state:'other private info'},/未返回安装结果/],
    [{received:true},/未返回安装结果/],
    [{},/未确认送达/],
  ]) {
    const {createNotices}=fixture();
    const notices=createNotices(async()=>reply,()=> 'zh');
    notices.renderUpdate({id:'id',name:'Office',instance:'i',maintenance:true,mutual:true}).props.onClick();
    await notices.choose(notices.getChoice(),'idle');
    assert.match(notices.get(),/^Office · /);
    assert.match(notices.get(),expected);
    assert.doesNotMatch(notices.get(),/other private info/);
    notices.show('');
  }
});

test('A double click sends one update notice, then allows a new check',async()=>{
  const {createNotices}=fixture();
  let calls=0,resolve;
  const notices=createNotices(()=>{calls++;return new Promise(r=>resolve=r)},()=> 'en');
  const click=notices.renderUpdate({id:'office',instance:'i',maintenance:true,mutual:true}).props.onClick;
  click();click();
  const first=notices.choose(notices.getChoice(),'idle');click();
  assert.equal(notices.getChoice(),null);
  assert.equal(calls,1);
  assert.match(notices.get(),/Checking/);
  resolve({received:true,state:'pending'});await first;
  click();
  const second=notices.choose(notices.getChoice(),'idle');assert.equal(calls,2);
  resolve({received:true,state:'manual'});await second;notices.show('');
});

test('A remote restart needs a fresh confirmation bound to the chosen device and instance',async()=>{
  const calls=[];
  const {createNotices}=fixture();
  const notices=createNotices(async p=>{calls.push(p);return {received:true,state:'manual'};},()=> 'zh');
  const open=instance=>notices.renderUpdate({id:'a',instance,name:'Office',maintenance:true,mutual:true}).props.onClick();
  function dialog(){
    const {NoticeArea,find}=fixture();
    const view=NoticeArea({call:()=>{},notices,t:()=> 'zh'});
    return {view,click:key=>find('button','data-relay-'+key).onClick(),find};
  }
  open('old');
  assert.equal(dialog().find('button','data-relay-confirm-now'),undefined);
  dialog().click('update-now');
  const first=dialog();
  assert.match(JSON.stringify(first.view),/Office/);
  assert.match(JSON.stringify(first.view),/中断/);
  first.find('dialog').onCancel({preventDefault(){}});
  assert.equal(notices.getChoice(),null);
  open('current');
  dialog().click('update-now');
  first.click('confirm-now');
  assert.equal(calls.length,0);
  const confirm=dialog();
  const sent=confirm.click('confirm-now');confirm.click('confirm-now');await sent;
  assert.deepEqual(calls,[{op:'updateNow',target:'a',instance:'current',confirm:true}]);
  assert.match(notices.get(),/本地安装包/);
  notices.show('');
  open('current');
  await dialog().click('update-idle');
  assert.deepEqual(calls[1],{op:'updateNotice',target:'a',instance:'current'});
  notices.show('');
});

test('No immediate restart is silently downgraded on old relays or old plugins',async()=>{
  const calls=[];
  const {createNotices}=fixture();
  const notices=createNotices(async p=>{calls.push(p);throw Object.assign(new Error(),{code:'INVALID'});},()=> 'en');
  notices.renderUpdate({id:'old',maintenance:false}).props.onClick();
  assert.equal(notices.getChoice(),null);
  assert.match(notices.get(),/cannot receive/);
  notices.renderUpdate({id:'new',instance:'i',mutual:true,maintenance:true}).props.onClick();
  const menu=notices.getChoice();
  notices.choose(menu,'confirm');
  assert.equal(calls.length,0);
  notices.choose(menu,'now');
  await notices.choose(notices.getChoice(),'confirm');
  assert.match(notices.get(),/relay/i);
  assert.deepEqual(calls.map(p=>p.op),['updateNow']);
  notices.show('');
});

test('Immediate requests disclose interruptions, distinguish installed updates and allow declining',async()=>{
  for(const restartOnly of [true,false]){
    const {NoticeArea,find}=fixture([{items:[
      {id:'old',instance:'i',from:'a',op:'updateNotice',accepted:true},
      {id:'n',instance:'i',from:'a',op:'updateNow',restartOnly},
    ]}]);
    const calls=[];
    const notices={get:()=>'',getChoice:()=>null};
    const view=NoticeArea({call:async p=>calls.push(p),notices,t:()=> 'zh'});
    assert.match(JSON.stringify(view),/中断/);
    assert.equal(JSON.stringify(view).includes('已安装'),restartOnly);
    await find('button',restartOnly?'data-relay-upgrade':'data-relay-decline').onClick();
    assert.deepEqual(calls[0],{op:restartOnly?'acceptUpdate':'decline',target:'a',instance:'i',noticeId:'n',confirm:true});
  }
});

test('Only the separate immediate policy sends immediate approval',async()=>{
  const calls=[];
  const {UpdatePolicy,find}=fixture(['auto']);
  UpdatePolicy({call:async p=>{calls.push(p);return {ok:true};},text:zh=>zh});
  const select=find('select','data-relay-policy');
  assert.equal(select.value,'auto');
  for(const value of ['auto','immediate','manual']) await select.onChange({target:{value}});
  assert.deepEqual(calls,[
    {op:'autoUpdate',confirm:true,enabled:true},
    {op:'autoUpdate',confirm:true,enabled:true,immediate:true},
    {op:'autoUpdate',confirm:true,enabled:false},
  ]);
});

test('update follow-up reports the actual version after reconnection, never just a delivery',async()=>{
  for (const version of ['0.9.0','0.9.1']) {
    const {createNotices}=fixture();
    const notices=createNotices(async()=>({received:true,state:'automatic'}),()=> 'zh');
    const peer={id:'head',name:'Studio',version:'0.9.0',instance:'i',online:true,mutual:true,maintenance:true};
    notices.renderUpdate(peer).props.onClick();
    notices.choose(notices.getChoice(),'now');
    await notices.choose(notices.getChoice(),'confirm');
    notices.observe({peers:[peer]});
    notices.observe({peers:[{...peer,online:false,instance:''}]});
    assert.doesNotMatch(notices.get(),/已重新连接/);
    notices.observe({peers:[{...peer,instance:'new',version}]});
    assert.match(notices.get(),/已重新连接/);
    assert(notices.get().includes(version));
    assert.equal(notices.get().includes('版本未变化'),version===peer.version);
    notices.show('');
    notices.observe({peers:[{...peer,instance:'third',version}]});
    assert.equal(notices.get(),'');
  }
});
