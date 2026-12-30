import assert from 'node:assert/strict';
import {test} from 'node:test';
import {workspaceGroups} from '../client/workspace-groups.js';

function fixture() {
  const peer={id:'desk',instance:'one',name:'Desktop',online:true,capable:true,local:true};
  const remote={id:'lab',instance:'two',name:'Build',online:true,capable:true,mutual:true};
  const shared={id:'project',name:'Work'};
  const groups=[
    {peer,workspaces:[shared,{id:'second',name:'Work'},{id:'empty',name:'Alpha'}]},
    {peer:remote,workspaces:[shared]},
  ];
  const row=(peer,workspaceId,id)=>({peer,workspaceId,id});
  const rows=[row(remote,'project','same'),row(peer,'second','s2'),
    row(peer,'project','same'),row(remote,'project','older')];
  return {groups,rows,peer,remote,row};
}

test('scope a workspace by device and ID, retain ordered sessions and include empty projects',()=>{
  const {groups,rows}=fixture();
  const sections=workspaceGroups(groups,rows,'recent');
  assert.deepEqual(sections.map(s=>[s.peer.id,s.workspace.id,s.rows.map(r=>r.id)]),[
    ['lab','project',['same','older']],['desk','second',['s2']],
    ['desk','project',['same']],['desk','empty',[]],
  ]);
  assert.equal(new Set(sections.map(s=>s.key)).size,4);
  assert.equal(sections[0].rows[0],rows[0]);
  assert.notEqual(sections[1].label,sections[2].label);
  assert.equal(sections[0].label,'Work');
  assert.equal(sections[3].label,'Alpha');
});

test('workspace ordering compares workspace names then device names, including empty groups',()=>{
  const {groups,rows}=fixture();
  const ordered=workspaceGroups(groups,[...rows].reverse(),'workspace');
  assert.equal(ordered[0].workspace.name,'Alpha');
  assert.equal(ordered[1].peer.name,'Build');
  assert.deepEqual(ordered[1].rows.map(r=>r.id),['older','same']);
});

test('ignore stale rows and inaccessible destinations, never infer an uncatalogued project',()=>{
  const {groups,rows,remote,row}=fixture();
  const stale=[row({...remote,instance:'previous'},'project','old'),row(remote,'missing','bad')];
  const filtered=workspaceGroups(groups,[...stale,...rows]);
  assert.equal(filtered.length,4);
  assert.equal(filtered.flatMap(s=>s.rows).length,rows.length);
  for(const change of [{online:false},{capable:false},{mutual:false}]) {
    assert.deepEqual(workspaceGroups([{...groups[1],peer:{...remote,...change}}],rows),[]);
  }
  assert.deepEqual(workspaceGroups([{...groups[1],error:'DENIED'}],rows),[]);
});
