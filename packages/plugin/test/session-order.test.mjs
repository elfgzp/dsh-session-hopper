import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  sortRows, rowKey, orderPreference, saveOrder, manualKeys, moveKey, nativeChoice, nativeArchiveFilter, moveWithinVisible,
} from '../client/session-order.js';

const a={id:'same',workspaceId:'w',peer:{id:'local',local:true},updatedAt:4,title:'Work 10',workspaceName:'Beta'};
const b={id:'same',workspaceId:'w',peer:{id:'other'},updatedAt:6,title:'Work 2',workspaceName:'Alpha'};
const c={...a,id:'older',updatedAt:1,title:'Work 1'};
const rows=Object.freeze([a,b,c]);

test('sort before paging, keep pins first and never mutate the snapshot',()=>{
  assert.deepEqual(sortRows(rows,'updated'),[b,a,c]);
  assert.deepEqual(sortRows(rows,'oldest'),[c,a,b]);
  assert.deepEqual(sortRows(rows,'title'),[c,b,a]);
  assert.deepEqual(sortRows([a,b],'workspace'),[b,a]);
  const pinned={...c,pinned:true};
  assert.equal(sortRows([a,b,pinned],'updated')[0],pinned);
  const first={...c,id:'pin-1',pinRank:0,pinned:true};
  const second={...a,id:'pin-2',pinRank:1,pinned:true};
  assert.equal(sortRows([a,second,first],'updated')[0],first);
  assert.deepEqual(rows,[a,b,c]);
});

test('manual order uses native local workspace positions without confusing identical remote IDs',()=>{
  const keys=manualKeys(rows,[],{sessionOrderByAccount:{w:['older','same']}});
  assert.deepEqual(keys,[b,c,a].map(rowKey));
  const updated=moveKey(keys,rowKey(a),rowKey(b),true);
  assert.deepEqual(updated,[a,b,c].map(rowKey));
  assert.deepEqual(sortRows([c,b,a],{mode:'manual',ranks:new Map(updated.map((id,i)=>[id,i]))}),[a,b,c]);
  assert.deepEqual(moveKey(updated,rowKey(a),rowKey(c),false),[b,c,a].map(rowKey));
  assert.deepEqual(moveKey(updated,'missing',rowKey(c),false),updated);
  assert.deepEqual(manualKeys([a,c],updated),[a,c].map(rowKey));
  assert.deepEqual(manualKeys(rows,updated),updated);
});

test('scope sort preferences without exposing transcript or overwriting DSH settings',()=>{
  const data=new Map([['dsh.workspace.view.v5',JSON.stringify({orderBy:'manual'})]]);
  const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  assert.equal(orderPreference('one',storage).mode,'manual');
  saveOrder('one','title',[],storage);
  assert.equal(orderPreference('one',storage).mode,'title');
  assert.equal(orderPreference('two',storage).mode,'manual');
  saveOrder('one','manual',rows.map(rowKey),storage);
  assert.deepEqual(orderPreference('one',storage).keys,rows.map(rowKey));
  assert(!JSON.stringify([...data]).includes('Work 10'));
  assert.equal(JSON.parse(data.get('dsh.workspace.view.v5')).orderBy,'manual');
  const blocked={getItem(){throw Error()},setItem(){throw Error()}};
  assert.equal(orderPreference('one',blocked).mode,'updated');
  assert.doesNotThrow(()=>saveOrder('one','manual',[],blocked));
});

test('only handle choices from the DSH workspace view menu',()=>{
  const labels=['按工作区','按工作区树','单列表','手动排序','最近更新','隐藏已归档','全部对话（显示已归档）','仅显示已归档'];
  assert.deepEqual(nativeChoice(labels,3),['order','manual']);
  assert.deepEqual(nativeChoice(labels,7),['filter','archived']);
  assert.deepEqual(nativeChoice(labels,1),['group','workspace-tree']);
  assert.deepEqual(nativeChoice(['Workspace','Workspace Tree','In one list','Manual','Last updated','A','B','C'],4),['order','updated']);
  assert.equal(nativeChoice(['手动排序','最近更新'],0),null);
  assert.equal(nativeChoice(['item','item','item','item','item','item','item','item'],1),null);
});

test('moving a filtered row preserves manual positions for hidden sessions',()=>{
  const saved=['hidden','1','2','3'];
  assert.deepEqual(moveWithinVisible(saved,['1','3'],'3','1',true),['hidden','3','2','1']);
  assert.deepEqual(moveWithinVisible(saved,['1','3','4'],'4','1',true),['hidden','4','2','1','3']);
  assert.deepEqual(moveWithinVisible(saved,['1','3'],'1','missing',true),saved);
});

test('restore the native archive filter without changing the host preferences',()=>{
  for (const [stored,expected] of [['only','archived'],['show','all'],['default','active'],['broken','active']]) {
    const storage={getItem:key=>{assert.equal(key,'dsh.workspace.view.v5');return JSON.stringify({archivedFilter:stored})}};
    assert.equal(nativeArchiveFilter(storage),expected);
  }
  assert.equal(nativeArchiveFilter({getItem:()=>'{'}),'active');
});
