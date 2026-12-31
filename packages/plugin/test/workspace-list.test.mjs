import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles} = await build({
  entryPoints:[fileURLToPath(new URL('../client/workspace-list.jsx',import.meta.url))],
  bundle:true, write:false, format:'cjs', external:['react','react-dom','@deepseek-ai/dsh-client-ui-primitives'],
});

function navigationFixture() {
  const listeners=new Map();
  const doc={
    addEventListener:(type,fn)=>listeners.set(type,fn),
    removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);},
  };
  const module={exports:{}};
  const saved=new Map();
  new Function('module','require','window',outputFiles[0].text)(module,()=>({}),{
    localStorage:{setItem:(k,v)=>saved.set(k,v)}
  });
  const navigation=module.exports.createWorkspaceNavigation();
  const dispose=navigation.attach(doc);
  const emit=(type,selectors,key,isTrusted=true)=>listeners.get(type)?.({
    type,target:{closest:selector=>selectors.includes(selector)?{}:null},key,isTrusted,
  });
  return {navigation,dispose,emit,listeners,saved};
}

test('scripted mobile sidebar collapse cannot cancel initial tab restoration',()=>{
  const {navigation,emit,dispose}=navigationFixture();
  emit('click',['[data-sidebar-right-toggle]'],undefined,false);
  assert.equal(navigation.cancelled,false);
  emit('click',['[data-sidebar-right-toggle]']);
  assert.equal(navigation.cancelled,true);
  dispose();
});

test('remember an explicit native choice only for the matching device, including late status',()=>{
  for (const late of [true,false]) {
    const {navigation,emit,dispose,saved}=navigationFixture();
    if (!late) navigation.bindScope('here');
    emit('click',['[data-sidebar-list-area]']);
    if (late) navigation.bindScope('here');
    assert.equal(saved.get('here.mode'),'native');
    navigation.bindScope('there');
    assert.equal(saved.has('there.mode'),false);
    assert.equal(navigation.get(),false);
    dispose();
  }
});

test('native selection before relay status arrives wins over the saved flat view and remote position',()=>{
  const {navigation,emit,dispose,listeners}=navigationFixture();
  assert.equal(navigation.get(),false);
  assert.equal(navigation.cancelled,false);
  emit('pointerdown',['[data-sidebar-list-area]']);
  assert.equal(navigation.cancelled,true);
  emit('click',['[data-sidebar-list-area]']);
  assert.equal(navigation.get(),true);
  dispose();
  assert.equal(listeners.size,0);
});

test('native search result activation survives sidebar remount, explicit device view still works',()=>{
  for(const [event,selector,key] of [['click','[data-sidebar-list-area]'],['keydown','[data-sidebar-workspace-header] input','Enter']]){
    const {navigation,emit,dispose}=navigationFixture();
    let notices=0;
    const off=navigation.subscribe(()=>notices++);
    emit(event,[selector],key);
    assert.equal(notices,1);
    off();
    assert.equal(navigation.get(),true);
    assert.equal(render('flat',false,navigation).find('rmRow').length,0);
    navigation.setNative(false);
    assert.equal(render('flat',false,navigation).find('rmRow').length,3);
    assert.equal(navigation.get(),false);
    assert.equal(navigation.cancelled,true);
    dispose();
  }
});

test('clicking a relay row inside the workspace area keeps the device list active',()=>{
  const {navigation,emit,dispose}=navigationFixture();
  emit('click',['[data-sidebar-list-area]','[data-relay-index]']);
  assert.equal(navigation.get(),false);
  assert.equal(navigation.cancelled,true);
  dispose();
});

// Render the real list and row components, skipping Host subscriptions and DOM layout.
function render(mode,touch=false,navigation,{many=false,panes=[],settings=false}={}) {
  const area = {};
  const document = {body:{}}, window = {localStorage:{getItem:()=>mode},matchMedia:()=>({matches:touch})};
  const react = {
    createElement(type,props,...children) {
      return typeof type==='function' ? type({...props,children}) : {type,props,children};
    },
    useEffect(){},
    useLayoutEffect(){},
    useSyncExternalStore:(_,get)=>get(),
    useRef:current=>({current}),
    useState(initial) {
      // Only the list's first hook starts as a missing sidebar region.
      const value = typeof initial==='function' ? initial() : initial;
      return [value,()=>{}];
    },
  };
  const module = {exports:{}};
  new Function('module','require','window','document',outputFiles[0].text)(
    module, id=>id==='react' ? react : {createPortal:child=>child,Menu:props=>props.anchor},window,document);
  const peers = [
    {id:'here',name:'Local workstation',local:true},
    {id:'there',name:'Remote name / very long',local:false},
    {id:'no-name',local:false},
  ];
  const rows = peers.map(peer=>({id:'same-id',peer,title:'Same title',workspaceName:'Work',workspaceId:'ws'}));
  const groups = rows.map(row=>({peer:{...row.peer,online:true,capable:true},
    workspaces:[{id:row.workspaceId,name:row.workspaceName}],rows:[row]}));
  if(settings) Object.assign(groups[1].peer,{native:true,mutual:true,instance:"b1"});
  if(many)for(const group of groups)group.workspaces.unshift({id:'other',name:'Other'});
  const opened = [],entries=[];
  const state = react.useState;
  react.useState = initial=>{react.useState=state;return [area,()=>{}];};
  const root = module.exports.WorkspaceList({
    navigation,desk:{get:()=>({panes,inView:!!panes.length,focused:'a',visible:['a']})},index:{get:()=>({rows,groups,...(settings?{devices:{self:'a',instance:'a1'}}:{})})},
    onLocalSettings:()=>opened.push(["settings-local"]),
    onLocal:id=>opened.push(['local',id]),
    onLocalNew:id=>opened.push(['new-local',id]),
    onOpen:(_,__,r)=>{entries.push(r);opened.push([r.peer.id,r.id])},
  });
  const nodes = [];
  function visit(node) {
    if(!node || typeof node!=='object') return;
    nodes.push(node);
    node.children.flat(Infinity).forEach(visit);
  }
  visit(root);
  return {find:cls=>nodes.filter(node=>node.props?.className===cls),nodes,opened,entries};
}

for(const touch of [false,true])test('Machine + opens the composer directly with several projects, touch='+touch,()=>{
  const {find,opened,entries,nodes}=render('machines',touch,undefined,{many:true});
  for(const id of ['here','there'])find('rmPlus').find(n=>n.props['data-desk-new']===id).props.onClick();
  assert.deepEqual(opened,[['new-local',undefined],['there',undefined]]);
  assert.equal(entries[0].workspaceId,'ws');
  assert.equal(nodes.some(n=>n.type==='select' && n.props['aria-label']==='选择工作区'),false);
});

test('Machine + prefers the current project only for a matching live machine',()=>{
  const pane={key:'a',target:'there',workspaceId:'other'};
  for(const [p,expected] of [[pane,'other'],[{...pane,target:'here'},'ws'],[{...pane,instance:'old'},'ws'],
      [{...pane,blocked:'OFFLINE'},'ws'],[{...pane,workspaceId:'gone'},'ws']]) {
    const {find,entries}=render('machines',false,undefined,{many:true,panes:[p]});
    find('rmPlus').find(n=>n.props['data-desk-new']==='there').props.onClick();
    assert.equal(entries[0].workspaceId,expected);
  }
});

for(const mode of ['flat','machines','workspaces'])test('local rows open directly from a remote pane unless explicitly split: '+mode,()=>{
  const {find,opened,entries}=render(mode,false,undefined,{panes:[{key:'a',target:'there',workspaceId:'ws'}]});
  const local=find('rmRow').find(n=>n.props['data-session-machine']==='here');
  local.props.onClick();
  assert.deepEqual(opened,[['local','same-id']]);
  assert.equal(entries.length,0);
  local.props.onClick({altKey:true});
  assert.equal(entries[0].peer.id,'here');
  assert.equal(entries[0].split,true);
  assert.equal(entries[0].title,'Same title');
  if(mode!=='flat'){
    const plus=find('rmPlus').find(n=>n.props['data-desk-new']==='here');
    plus.props.onClick();
    assert.equal(opened.at(-1)[0],'new-local');
    plus.props.onClick({altKey:true});
    assert.equal(entries[1].peer.id,'here');
  }
});

test('Flat rows reserve one icon per host and keep the device name accessible',()=>{
  const {find,opened} = render('flat');
  assert.deepEqual(find('rmDevice').map(n=>n.props['data-kind']),['local','remote','remote']);
  const icons = find('rmDevice');
  const colors = icons.map(icon=>icon.props.style);
  assert.equal(new Set(colors.map(c=>c['--rm-light'])).size,3);
  assert.equal(new Set(colors.map(c=>c['--rm-dark'])).size,3);
  assert.deepEqual(render('machines').find('rmGlyph').map(icon=>icon.props.style),colors);
  const rows = find('rmRow');
  assert.deepEqual(rows.map(r=>r.props['aria-label']),[
    'Same title · Local workstation','Same title · Remote name / very long','Same title · no-name',
  ]);
  for(const row of rows) {
    const [title,icon] = row.children;
    assert.deepEqual(title.children,['Same title']);
    assert.equal(icon.props.title,'');
    assert.equal(icon.children[0].type,'svg');
    assert.equal(icon.props['aria-hidden'],'true');
    assert.equal(typeof icon.props.onPointerMove,'function');
    assert.equal(typeof icon.props.onPointerLeave,'function');
    assert.equal(typeof row.props.onFocus,'function');
    row.props.onClick();
  }
  assert.deepEqual(opened,[['local','same-id'],['there','same-id'],['no-name','same-id']]);
});

test('Touch rows separate the device hint from session navigation',()=>{
  const {find,opened} = render('flat',true);
  const row = find('rmRow')[1], icon = find('rmDevice')[1];
  assert.equal(row.type,'div');
  assert.equal(icon.type,'button');
  assert.equal(icon.props['aria-label'],'Remote name / very long');
  assert.equal(icon.props['aria-expanded'],false);
  icon.props.onClick({currentTarget:{}});
  assert.deepEqual(opened,[]);
  find('rmOpen')[1].props.onClick();
  assert.deepEqual(opened,[['there','same-id']]);
  assert.equal(render('machines',true).find('rmDevice').length,0);
});

test('Grouped rows leave the device name in the heading',()=>{
  const {find} = render('machines');
  assert.equal(find('rmFold').length,3);
  assert.equal(find('rmRow').length,3);
  assert.equal(find('rmDevice').length,0);
});

test('Workspace view retains native navigation and opens or creates on the exact host',()=>{
  const {find,nodes,opened}=render('workspaces');
  assert.ok(nodes.some(n=>n.props?.['data-relay-index']==='workspaces'));
  assert.equal(find('rmWorkspace').length,3);
  assert.equal(find('rmFold').length,3);
  assert.equal(find('rmRow').length,3);
  assert.deepEqual(find('rmWorkspace').map(g=>g.props['data-rm-host']).sort(),['here','no-name','there']);
  assert.ok(find('rmWorkspace').every(g=>g.props['data-rm-workspace']==='ws'));
  for(const fold of find('rmFold')) {
    assert.equal(fold.props['aria-expanded'],true);
    fold.props.onClick();
  }
  assert.deepEqual(opened,[]);
  find('rmPlus').find(n=>n.props['data-desk-new']==='here').props.onClick();
  find('rmPlus').find(n=>n.props['data-desk-new']==='there').props.onClick();
  find('rmRow').find(n=>n.props['data-session-machine']==='there').props.onClick();
  assert.deepEqual(opened,[['new-local','ws'],['there',undefined],['there','same-id']]);
});

test('device gear opens DSH settings for the explicit machine, separate from pairing and new chat',()=>{
  for (const touch of [true,false]){
    const {nodes,opened,entries}=render('machines',touch,undefined,{settings:true});
    const gears=nodes.filter(n=>n.props?.['data-dsh-settings-device']);
    assert.deepEqual(gears.map(n=>n.props['data-dsh-settings-device']),['here','there']);
    gears.forEach(b=>b.props.onClick());
    assert.deepEqual(opened,[['settings-local'],['there',undefined]]);
    assert.equal(entries[0].deviceSettings,true);
    assert.deepEqual(entries[0].source,{self:'a',instance:'a1'});
    assert.equal(entries[0].workspaceId,undefined);
  }
});

for (const touch of [true,false]) test('default to machines with one overflow action and no toolbar rows, touch='+touch,()=>{
  for (const stored of [null, 'invalid','machines','native','flat','workspaces']) {
    const {find,nodes}=render(stored,touch);
    const mode=nodes.find(n=>n.props?.['data-relay-index'])?.props['data-relay-index'];
    assert.equal(mode,stored==='native' ? undefined : ['flat','workspaces'].includes(stored)?stored:'machines');
    assert.equal(find('rmModes').length+find('rmTools').length,0);
    assert.equal(nodes.filter(n=>n.type==='select').length,0);
    const more=nodes.filter(n=>n.props?.['data-rm-more']!==undefined);
    assert.equal(more.length,1);
    assert.equal(more[0].props['aria-haspopup'],'menu');
    assert.ok(more[0].props['aria-label']);
    assert.equal(nodes.some(n=>n.props?.['data-rm-mode']!==undefined),false);
  }
});
