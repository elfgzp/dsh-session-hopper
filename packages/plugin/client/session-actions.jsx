import * as React from 'react';
import {createPortal} from 'react-dom';

const paths={
  archive:'M3 4h18v4H3z M5 8v12h14V8 M10 12h4',
  restore:'M3 4h18v4H3z M5 8v12h14V8 M9 14l3-3 3 3 M12 11v6',
  pin:'M8 4h8l-1 7 3 3v1H6v-1l3-3z M12 15v6',
  unpin:'M10 4h6l-1 6 M8 8l1 3-3 3v1h9 M12 15v6 M3 3l18 18',
  menu:'M5 12h.1 M12 12h.1 M19 12h.1',
};
export function Icon({name}) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" strokeWidth={name==='menu'?3.3:1.7} aria-hidden="true">
    <path d={paths[name]}/>
  </svg>;
}

export function SessionActions({row,text,act,split,children}) {
  const [menu,setMenu]=React.useState(null);
  const [renaming,rename]=React.useState(false);
  const [pending,setPending]=React.useState(false);
  const popup=React.useRef(null);
  const trigger=React.useRef(null);
  React.useLayoutEffect(()=>{
    if (!menu || !popup.current) return;
    // The item count and the touch target size both affect the final height.
    const el=popup.current;
    el.style.top=Math.max(5,Math.min(menu.top,window.innerHeight-el.offsetHeight-5))+'px';
  },[menu,renaming]);
  React.useEffect(()=>{
    if (!menu) return;
    const close=e=>{
      if (e.type==='keydown' && e.key!=='Escape') return;
      if (e.type==='pointerdown' && (popup.current?.contains(e.target) || trigger.current?.contains(e.target))) return;
      setMenu(null);
      if (e.type==='keydown') trigger.current?.focus();
    };
    document.addEventListener('pointerdown',close,true);
    document.addEventListener('keydown',close,true);
    window.addEventListener('resize',close);
    return ()=>{
      document.removeEventListener('pointerdown',close,true);
      document.removeEventListener('keydown',close,true);
      window.removeEventListener('resize',close);
    };
  },[menu]);
  if (!row.manageable) return Array.isArray(children)?children[0]:children;
  const labels={
    archive:text('归档会话','Archive session'),restore:text('取消归档','Unarchive'),
    pin:text('置顶会话','Pin session'),unpin:text('取消置顶','Unpin'),
    menu:text('会话操作','Session actions'),rename:text('重命名','Rename'),
    read:text('标为已读','Mark as read'),unread:text('标为未读','Mark as unread'),
    fork:text('分叉会话','Fork session'),copy:text('复制 Session ID','Copy session ID'),
    split:text('并排打开','Open side by side'),
  };
  const pin=row.pinned?'unpin':'pin';
  const archive=row.archived?'restore':'archive';
  const show=e=>{
    e.preventDefault();
    const rect=trigger.current.getBoundingClientRect();
    const mouse=e.type==='contextmenu';
    rename(false);
    setMenu({left:Math.max(4,Math.min(mouse?e.clientX:rect.right-180,window.innerWidth-192)),
      top:mouse?e.clientY:rect.bottom});
  };
  const run=async (name,title)=>{
    setMenu(null);
    setPending(true);
    try { if(name==='split')await split();else await act(row,name,title); }
    finally { setPending(false); }
  };
  const tool=name=><button key={name} type="button" aria-label={labels[name]} title={labels[name]}
    ref={name==='menu'?trigger:null} aria-expanded={name==='menu'?!!menu:undefined} disabled={pending}
    data-rm-action={name} onClick={name==='menu'?menu?()=>setMenu(null):show:()=>run(name)}>
    <Icon name={name}/></button>;
  const reminder=typeof row.unread==='boolean'?[row.unread?'read':'unread']:[];
  const items=row.archived?['restore','rename','fork','copy']:[...(split?['split']:[]),pin,'rename',...reminder,'fork','copy','archive'];
  return <div className="rmEntry" data-rm-entry={row.id} data-rm-device={row.peer.id}
      data-rm-archived={row.archived||undefined} onContextMenu={show}
      onKeyDown={e=>{if(e.shiftKey && e.key==='F10')show(e);}}>
    {(row.archived || row.pinned) && <span className="rmBadge" title={row.archived?text('已归档','Archived'):text('已置顶','Pinned')}>
      <Icon name={row.archived?'archive':'pin'}/></span>}
    {row.unread && <span role="img" aria-label={text('未读','Unread')} className="rmUnread"/>}
    {children}
    <span className="rmInline">{!row.archived && tool(pin)}{tool(archive)}{tool('menu')}</span>
    {menu && createPortal(<div data-rm-options="" ref={popup} style={menu} role="group" aria-label={labels.menu}>
      {renaming?<form onSubmit={e=>{e.preventDefault();const name=e.currentTarget.elements.title.value.trim();if(name)run('rename',name);}}>
        <input name="title" aria-label={labels.rename} autoFocus required maxLength={160} defaultValue={row.title}
          onFocus={e=>e.target.select()}/>
        <button type="submit">{text('保存','Save')}</button>
        <button type="button" onClick={()=>setMenu(null)}>{text('取消','Cancel')}</button>
      </form>:items.map(name=><button type="button" key={name} onClick={()=>name==='rename'?rename(true):run(name)}>
        {labels[name]}</button>)}
    </div>,document.body)}
  </div>;
}
