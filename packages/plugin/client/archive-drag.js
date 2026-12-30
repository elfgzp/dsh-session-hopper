// A one-column marquee. Recompute from the initial selection so reversing
// direction restores everything outside the new range.
export function rangeSelection(before,rows,anchor,end) {
  const next=new Set(before);
  const remove=before.has(rows[anchor]);
  for(let i=Math.min(anchor,end);i<=Math.max(anchor,end);i++){
    if(remove) next.delete(rows[i]);
    else next.add(rows[i]);
  }
  return next;
}

function scrollParent(root) {
  for(let node=root.parentElement;node;node=node.parentElement){
    if(/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight>node.clientHeight) return node;
  }
  return document.scrollingElement;
}

export function beginArchiveDrag(event,keys,setKeys,gesture) {
  if(event.pointerType!=='mouse' || event.button!==0 || !event.isPrimary) return;
  const start=event.currentTarget;
  const root=start.closest('[data-relay-index]');
  const {pointerId,clientY:origin}=event;
  const nodes=[...root.querySelectorAll('[data-archive-key]')];
  const anchor=nodes.indexOf(start);
  if(anchor<0) return;
  const ids=nodes.map(node=>node.dataset.archiveKey);
  const scroller=scrollParent(root);
  const control=new AbortController();
  const listen=(type,fn)=>window.addEventListener(type,fn,{capture:true,signal:control.signal});
  let y=origin,frame,box,last=-1;
  const stop=cancel=>{
    control.abort();
    cancelAnimationFrame(frame);
    gesture.current.cancel=null;
    if(!box) return;
    box.remove();
    if(cancel) setKeys(keys);
  };
  gesture.current.cancel=()=>stop(true);
  const draw=()=>{
    if(!start.isConnected) return stop(true);
    // The device catalog can refresh while the mouse is down.
    if(nodes.some(node=>!node.isConnected)) return stop(true);
    let end=anchor;
    const direction=y<start.getBoundingClientRect().top?-1:1;
    while(nodes[end+direction]){
      const rect=nodes[end+direction].getBoundingClientRect();
      if(direction>0 ? y<rect.top : y>rect.bottom) break;
      end+=direction;
    }
    if(end===last) return;
    last=end;
    const top=nodes[Math.min(anchor,end)].getBoundingClientRect().top;
    const bottom=nodes[Math.max(anchor,end)].getBoundingClientRect().bottom;
    box.style.top=(top-root.getBoundingClientRect().top)+'px';
    box.style.height=(bottom-top)+'px';
    setKeys(rangeSelection(keys,ids,anchor,end));
  };
  const tick=()=>{
    const toolbar=root.querySelector('.rmBatch');
    if(!toolbar || !root.isConnected) return stop(true);
    const viewport=scroller===document.scrollingElement ? {top:0,bottom:innerHeight} : scroller.getBoundingClientRect();
    const top=Math.max(viewport.top,toolbar.getBoundingClientRect().bottom);
    const speed=y<top+24 ? -10 : y>viewport.bottom-24 ? 10 : 0;
    if(speed) scroller.scrollTop+=speed;
    if(!control.signal.aborted) frame=requestAnimationFrame(tick);
  };
  scroller.addEventListener('scroll',()=>{if(box) draw()},{signal:control.signal});
  if(scroller===document.scrollingElement) listen('scroll',()=>{if(box) draw()});
  listen('pointermove',e=>{
    if(e.pointerId!==pointerId) return;
    if(!(e.buttons&1)) return stop(true);
    y=e.clientY;
    if(!box){
      if(Math.abs(y-origin)<5) return;
      gesture.current.dragged=true;
      start.setPointerCapture(pointerId);
      box=document.createElement('div');
      box.className='rmMarquee';
      root.appendChild(box);
      frame=requestAnimationFrame(tick);
    }
    draw();
  });
  listen('pointerup',e=>{if(e.pointerId===pointerId) stop(false)});
  listen('pointercancel',e=>{if(e.pointerId===pointerId) stop(true)});
  listen('keydown',e=>{if(e.key==='Escape') stop(true)});
  listen('blur',e=>{if(e.target===window) stop(true)});
}
