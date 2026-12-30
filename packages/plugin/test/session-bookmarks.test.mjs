import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadPins, savePins, bookmarkKey, capture, loadPosition, savePosition, resolvePosition } from '../client/session-bookmarks.js';

const key = bookmarkKey('https://relay.example.test', 'here');
const panes = ['left', 'right'].map((target, i) => ({ key:i, target, workspaceId:'work', sessionId:'same',
  instance:'old', title:'sensitive', draft:'secret', pending:true, messages:[{ text:'private' }] }));
const state = { visible:[0,1], panes, focused:1 };
const snap = { devices:{self:'here', instance:'fresh'}, groups:panes.map(({target}) => ({
  peer:{id:target,instance:'new',online:true,capable:true}, workspaces:[{id:'work'}],
})) };
test('Position stores addresses and focus only, scoped to normalized origin and host', () => {
  const memory = new Map();
  const store = { getItem:k=>memory.get(k), setItem:(k,v)=>memory.set(k,v), removeItem:k=>memory.delete(k) };
  assert.equal(key, bookmarkKey('https://relay.example.test:443/', 'here'));
  const p = capture(state);
  assert.deepEqual(p,{entries:['left','right'].map(target=>({target, workspaceId:'work',sessionId:'same'})),focus:1});
  savePosition(key,p,store);
  assert.doesNotMatch(memory.get(key),/private|old|secret|sensitive|pending/);
  assert.deepEqual(loadPosition(key,store),p);
  assert.equal(loadPosition(bookmarkKey('https://other.example.test','here'),store),null);
  assert.equal(loadPosition(bookmarkKey('https://relay.example.test','other'),store),null);
  assert.equal(bookmarkKey('file:///test','here'),null);
  assert.equal(capture({...state,panes:[]}),null);
  assert.equal(capture({...state,panes:panes.map(p=>({...p,sessionId:null}))}),null);
  savePosition(key,null,store);
  assert.equal(memory.size,0);
});
test('pins persist ordered addresses only, independently of the visible position',()=>{
  const data=new Map();
  const store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  savePosition(key,capture(state),store);
  savePins(key,[panes[1],panes[0],panes[1],{...panes[1],sessionId:null}],store);
  assert.deepEqual(loadPins(key,store),capture(state).entries.reverse());
  assert.doesNotMatch(JSON.stringify([...data.values()]),/private|old|secret|sensitive|pending/);
  assert.deepEqual(loadPins(key+'-different',store),[]);
  assert.deepEqual(loadPins(key,{getItem:()=>'[{"target":"invalid"}]'}),[]);
  assert.deepEqual(loadPins(key,{getItem(){throw Error()}}),[]);
  savePins(key,[],store);
  assert.equal(data.size,1);
  assert.deepEqual(loadPosition(key,store),capture(state));
});

test('Saved pins and split positions forget removed addresses while keeping offline devices',async()=>{
  const {pruneBookmarks}=await import('../client/session-bookmarks.js');
  const memory=new Map();
  const store={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
  savePosition(key,capture(state),store);
  savePins(key,panes,store);
  pruneBookmarks(key,new Set(['here','right']),store);
  assert.deepEqual(loadPins(key,store),[capture(state).entries[1]]);
  assert.deepEqual(loadPosition(key,store),{entries:loadPins(key,store),focus:0});
  pruneBookmarks(key,new Set(['here']),store);
  assert.equal(memory.size,0);
});

test('Bad storage and invalid routes safely fall back', () => {
  assert.doesNotThrow(()=>savePosition(key,capture(state),{setItem(){throw Error();}}));
  for(const raw of ['bad','{}','{"entries":[{}]}','{"entries":[{"sessionId":"x","target":"y","workspaceId":"/private/path"}]}']){
    assert.equal(loadPosition(key,{getItem:()=>raw}),null);
  }
});
test('Wait for current owner, target and exact workspace authorization, never reuse an old instance', () => {
  const p=capture(state);
  const resolved=resolvePosition(p,snap,'here');
  assert.equal(resolved.focus,1);
  assert.deepEqual(resolved.entries.map(e=>e.instance),['new','new']);
  assert.equal(resolvePosition(p,snap,'another'),null);
  assert.equal(resolvePosition(p,{...snap,loading:true},'here'),null);
  for(const change of [{error:'DENIED'},{workspaces:[]},{peer:{...snap.groups[0].peer,online:false}}]){
    assert.equal(resolvePosition(p,{...snap,groups:[{...snap.groups[0],...change},snap.groups[1]]},'here'),null);
  }
});
