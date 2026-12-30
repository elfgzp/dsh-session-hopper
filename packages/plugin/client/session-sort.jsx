import * as React from 'react';
import {manualKeys,moveWithinVisible,nativeView,orderPreference,rowKey,saveOrder} from './session-order.js';

export function useSessionSort(scope,area,active,rows=[]) {
  const [pref,setPref]=React.useState(()=>({scope,...orderPreference(scope)}));
  const current=pref.scope===scope ? pref : orderPreference(scope);
  const memo=React.useRef(null);
  const drag=React.useRef(null);
  const save=(mode,keys=[])=>{
    saveOrder(scope,mode,keys);
    setPref({scope,mode,keys});
  };
  const choose=mode=>{
    // Freeze the current positions immediately, even before the first drag.
    const keys=mode==='manual' && !current.keys.length ? manualKeys(rows,[],nativeView()) : current.keys;
    save(mode,keys);
  };
  if (current.mode!=='manual' || !active || !area) return [current.mode,choose];
  if (memo.current?.rows!==rows || memo.current?.saved!==current.keys) {
    const keys=manualKeys(rows,current.keys,current.keys.length ? {} : nativeView());
    const ranks=new Map(keys.map((id,i)=>[id,i]));
    memo.current={rows,saved:current.keys,keys,ranks};
  }
  const {keys,ranks}=memo.current;
  const move=(from,to,before)=>{
    const next=moveWithinVisible(current.keys,keys,from,to,before);
    if (next!==current.keys) save('manual',next);
  };
  return [{mode:'manual',ranks,drag,move},choose];
}

export function SortableSession({row,order,text,children}) {
  if (order?.mode!=='manual') return Array.isArray(children) ? children[0] : children;
  const id=rowKey(row);
  const compatible=(from,to)=>from && to && from!==to && from.parentElement===to.parentElement &&
    from.dataset.rmPinned===to.dataset.rmPinned && to.hasAttribute('data-rm-move-row');
  const step=(item,up)=>{
    const neighbor=up ? item.previousElementSibling : item.nextElementSibling;
    if (compatible(item,neighbor)) order.move(id,neighbor.dataset.rmMoveRow,up);
  };
  const arrow=(up)=>{
    const title=text(up?'上移':'下移',up?'Move up':'Move down');
    return <button type="button" data-rm-move={up?'up':'down'} aria-label={title+' · '+row.title}
      title={title+' (Alt + '+(up?'↑':'↓')+')'} style={{padding:'2px 4px',justifyContent:'center'}}
      onClick={event=>step(event.currentTarget.parentElement,up)}>
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor"
        strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={up?'M3 10L8 5l5 5':'M3 6l5 5 5-5'}/>
      </svg>
    </button>;
  };
  return <div data-rm-move-row={id} data-rm-pinned={row.pinned?'1':'0'} draggable
    style={{display:'flex',alignItems:'center'}}
    onKeyDown={event=>{
      if (!event.altKey || !['ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      step(event.currentTarget,event.key==='ArrowUp');
    }}
    onDragStart={event=>{
      order.drag.current=event.currentTarget;
      event.dataTransfer.effectAllowed='move';
      event.dataTransfer.setData('text/plain','');
    }}
    onDragOver={event=>{
      if (compatible(order.drag.current,event.currentTarget)) event.preventDefault();
    }}
    onDrop={event=>{
      const item=event.currentTarget;
      const from=order.drag.current;
      order.drag.current=null;
      if (!compatible(from,item)) return;
      event.preventDefault();
      const rect=item.getBoundingClientRect();
      order.move(from.dataset.rmMoveRow,id,event.clientY<rect.top+rect.height/2);
    }}
    onDragEnd={()=>{order.drag.current=null}}>
    {children}{arrow(true)}{arrow(false)}
  </div>;
}
