import {compareLabels} from './session-order.js';

// Only the current catalog may supply a destination, especially for the
// new-session button. Names and session IDs can collide across devices.
export function workspaceGroups(groups, orderedRows, order) {
  const catalog=new Map();
  const keyFor=(peer,id)=>JSON.stringify([peer.id,peer.instance,id]);
  for (const group of groups) {
    const {peer}=group;
    if (group.error || !peer.online || !peer.capable || (!peer.local && peer.mutual===false)) continue;
    const byName=new Map();
    for (const workspace of group.workspaces || []) {
      if (!workspace?.id) continue;
      const key=keyFor(peer,workspace.id);
      if (catalog.has(key)) continue;
      const name=workspace.name || workspace.id;
      const entry={key,peer,workspace,label:name,rows:[],loading:group.loading,hasMore:!!group.next};
      catalog.set(key,entry);
      if (!byName.has(name)) byName.set(name,[]);
      byName.get(name).push(entry);
    }
    for (const sameName of byName.values()) {
      if (sameName.length>1) sameName.forEach((entry,i)=>{entry.label+=' · '+(i+1);});
    }
  }
  // The first matching row establishes a group's position. Preserve its
  // siblings' selected order and keep projects with no rows available.
  const result=[];
  for (const row of orderedRows) {
    const entry=catalog.get(keyFor(row.peer,row.workspaceId));
    if (!entry) continue;
    if (!entry.rows.length) result.push(entry);
    entry.rows.push(row);
  }
  for (const entry of catalog.values()) if (!entry.rows.length) result.push(entry);
  if (order==='workspace') result.sort((a,b)=>
    compareLabels(a.workspace.name || a.workspace.id,b.workspace.name || b.workspace.id) ||
    compareLabels(a.peer.name || a.peer.id,b.peer.name || b.peer.id));
  return result;
}
