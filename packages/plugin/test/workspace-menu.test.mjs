import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles}=await build({
  entryPoints:[fileURLToPath(new URL('../client/workspace-menu.jsx',import.meta.url))],
  bundle:true, write:false, format:'cjs', external:['react','react-dom','@deepseek-ai/dsh-client-ui-primitives'],
});

function render({native=false,fallback=false,disabled=false}={}) {
  const calls=[];
  const host={Menu:'menu'};
  let state=0;
  const react={
    createElement:(type,props,...children)=>({type,props,children}),
    useState:()=>[state++===0 || fallback,()=>{}],
    useLayoutEffect(){},useRef:current=>({current}),
  };
  const mod={exports:{}};
  new Function('module','require',outputFiles[0].text)(mod,id=>id==='react'?react:host);
  const record=name=>value=>calls.push([name,value]);
  const menu=mod.exports.WorkspaceMenu({
    text:zh=>zh,area:{},button:{},mode:native?'native':'machines',order:'oldest',filter:'archived',
    group:record('group'),sort:record('order'),archive:record('filter'),manage:record('manage'),
    batch:native?null:{disabled,start:record('batch')},
  }).props;
  return {...menu,calls};
}

test('overflow actions keep management distinct from selection and local navigation',()=>{
  const menu=render();
  assert.deepEqual(menu.items.map(i=>i.label),['批量归档','仅看本机会话','设备管理']);
  assert.deepEqual(menu.calls,[]);
  for (const id of ['settings','toggle','batch']) menu.onSelect(id);
  assert.deepEqual(menu.calls,[['manage',undefined],['group','native'],['batch',undefined]]);
  assert.ok(render({disabled:true}).items.find(i=>i.id==='batch').disabled);
  const local=render({native:true});
  assert(!local.items.some(i=>i.id==='batch'));
  local.onSelect('toggle');
  assert.deepEqual(local.calls,[['group','machines']]);
});

test('without a compatible host view menu each fallback section has its own checked row',()=>{
  const menu=render({fallback:true});
  assert.deepEqual(menu.selectedIds,['group:machines','order:oldest','filter:archived']);
  for (const choice of menu.selectedIds) assert.equal(menu.items.filter(item=>item.id===choice).length,1);
  for (const choice of ['group:flat','order:workspace','filter:all']) menu.onSelect(choice);
  assert.deepEqual(menu.calls,[['group','flat'],['order','workspace'],['filter','all']]);
});
