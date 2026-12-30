import * as React from 'react';

function step(event, items, current) {
  const count=items.length;
  if (!count || event.altKey || event.ctrlKey || event.metaKey) return;
  const next={ArrowLeft:(current+count-1)%count,ArrowRight:(current+1)%count,
    ArrowUp:(current+count-1)%count,ArrowDown:(current+1)%count,Home:0,End:count-1}[event.key];
  if (next===undefined) return;
  event.preventDefault();
  event.stopPropagation();
  items[next].focus();
  return next;
}

function PinIcon({style}) {
  return <svg className="rdPinIcon" style={style} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 4h8l-1 7 3 3v1H6v-1l3-3z"/><path d="M12 15v6"/>
  </svg>;
}

// The menu and the action must agree, including when every remaining tab is pinned.
export function shouldCloseTab(tab,index,anchor,which) {
  if(tab.pending)return false;
  if(which==='one' || which==='duplicate')return index===anchor;
  if(tab.pinned)return false;
  return which==='all' || (which==='others' && index!==anchor) ||
    (which==='left' && index<anchor) || (which==='right' && index>anchor);
}

// Keep the menu anchored to the clicked tab, even if it isn't the active one.
function CloseMenu({anchor,tabs,text,onClose,onTogglePin,dismiss}) {
  const menu=React.useRef(null);
  const index=tabs.findIndex(p=>p.key===anchor.key);
  const p=index<0 ? null : tabs[index];
  const disabled=which=>!tabs.some((t,i)=>shouldCloseTab(t,i,index,which));
  const pinLabel=p?.pinned ? text('取消固定','Unpin Tab') : text('固定标签','Pin Tab');
  const actions=[
    ['pin',pinLabel,!p || !onTogglePin],
    ['one',text('关闭','Close'),disabled('one')],
    ['others',text('关闭其他','Close Others'),disabled('others')],
    ['left',text('关闭左侧','Close to the Left'),disabled('left')],
    ['right',text('关闭右侧','Close to the Right'),disabled('right')],
    ['all',text('全部关闭','Close All'),disabled('all')],
  ];
  React.useLayoutEffect(()=>{
    const el=menu.current;
    if (!el || index<0) {dismiss();return;}
    el.style.left=Math.max(6,Math.min(anchor.x,window.innerWidth-el.offsetWidth-6))+'px';
    el.style.top=Math.max(6,Math.min(anchor.y,window.innerHeight-el.offsetHeight-6))+'px';
    el.querySelector('button:enabled')?.focus({preventScroll:true});
    const outside=e=>{if(!el.contains(e.target))dismiss()};
    const stop=()=>dismiss();
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    window.addEventListener('blur',stop);
    window.addEventListener('resize',stop);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
      window.removeEventListener('blur',stop);
      window.removeEventListener('resize',stop);
    };
  },[anchor,index]);
  if(index<0)return null;
  return <div ref={menu} className="rdTabMenu" role="menu" aria-label={text('标签操作','Tab actions')}
    onContextMenu={e=>e.preventDefault()} onKeyDown={e=>{
      if(e.key==='Escape'){
        e.preventDefault();e.stopPropagation();
        dismiss();anchor.button?.focus();
      } else {
        const items=Array.from(menu.current.querySelectorAll('button:enabled'));
        step(e,items,items.indexOf(e.target));
      }
    }}>
    {actions.map(([which,label,disabled])=><button key={which} type="button" role="menuitem" tabIndex={-1}
      data-tab-close={which==='pin' ? undefined : which} data-tab-pin={which==='pin' ? '' : undefined}
      disabled={disabled} onClick={()=>{
        dismiss();
        if(which==='pin'){onTogglePin(anchor.key)}
        else onClose(anchor.key,which);
      }}>{label}</button>)}
  </div>;
}

export function SessionTabs({tabs,active,split,onActivate,onClose,onSplit,onTogglePin,text,colors,switching}) {
  const strip=React.useRef(null);
  const [menu,setMenu]=React.useState(null);
  const restoreFocus=React.useRef(null);
  const toggle=key=>{
    // The button moves between two scroll containers, so focus the new node.
    restoreFocus.current=key;
    onTogglePin(key);
  };
  const current=tabs.findIndex(p=>p.key===active);
  const idle=switching || current<0;
  const title=p=>(p.name || p.target || text('本机','Local'))+' · '+p.title;
  const pinnedBadge=text('已固定','Pinned');
  const pinnedTitle=p=>title(p)+' · '+pinnedBadge;
  const splitLabel=split ? text('合并为标签','Merge into Tabs') : text('向右拆分','Split Right');
  const closeLabel=text('关闭标签','Close Tab');
  const pinLabel=text('固定标签','Pin Tab');
  const unpinLabel=text('取消固定','Unpin Tab');
  const dismissMenu=()=>{if(menu)setMenu(null)};
  const pinnedCount=tabs.filter(p=>p.pinned).length;
  React.useLayoutEffect(()=>{
    if(restoreFocus.current===null)return;
    const index=tabs.findIndex(p=>p.key===restoreFocus.current);
    restoreFocus.current=null;
    strip.current?.querySelectorAll('.rdTabLabel')[index]?.focus({preventScroll:true});
  },[tabs]);
  React.useLayoutEffect(()=>{
    const tab=strip.current?.querySelectorAll('.rdTab')[current];
    const scroller=tab?.parentElement;
    if(!tab || !scroller || idle)return;
    // Scroll only the tab's own strip. No page scroll or composer focus changes.
    const visible=scroller.getBoundingClientRect(), box=tab.getBoundingClientRect();
    if(box.left<visible.left)scroller.scrollLeft+=box.left-visible.left;
    else if(box.right>visible.right)scroller.scrollLeft+=box.right-visible.right;
  },[current,active,idle,tabs.length,pinnedCount,tabs[current]?.title]);
  const show=(event,p,button)=>{
    event.preventDefault();
    event.stopPropagation();
    const box=button.getBoundingClientRect();
    const pointer=event.type==='contextmenu' && (event.clientX || event.clientY);
    setMenu({key:p.key,button,x:pointer?event.clientX:box.left,y:pointer?event.clientY:box.bottom});
  };
  const renderTab=(p,i)=>{
    const selected=!idle && i===current;
    const close=()=>{if(!p.pending)onClose(p.key,'one')};
    const label=p.pinned ? pinnedTitle(p) : title(p);
    return <div className="rdTab" key={p.key} data-pinned={p.pinned?'true':undefined}
      data-active={selected || undefined}
      onContextMenu={e=>show(e,p,e.currentTarget.firstElementChild)}
      onMouseDown={e=>{if(e.button===1)e.preventDefault()}}
      onAuxClick={e=>{if(e.button===1){e.preventDefault();close()}}}>
      <button className="rdTabLabel" type="button" title={label} aria-label={label}
        aria-pressed={selected}
        tabIndex={selected || (idle && i===0) ? 0 : -1} onClick={()=>onActivate(p.key)}
        onKeyDown={e=>{
          if(e.key==='ContextMenu' || (e.key==='F10' && e.shiftKey))return show(e,p,e.currentTarget);
          if(e.key==='Delete'){e.preventDefault();e.stopPropagation();close();return;}
          const next=step(e,strip.current.querySelectorAll('.rdTabLabel'),i);
          if(next!==undefined)onActivate(tabs[next].key);
        }}>
        {p.pinned ? <PinIcon style={colors?.get(p.target)}/> :
          <svg style={colors?.get(p.target)} width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"
            fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <rect x="2.5" y="3.5" width="19" height="13" rx="2"/><path d="M8 20.5h8M12 17v3"/>
          </svg>}
        <span>{p.title}</span>
      </button>
      {!p.pinned && <button className="rdTabClose" type="button" aria-label={closeLabel+' · '+title(p)} title={closeLabel}
        disabled={!!p.pending} onClick={close}>×</button>}
    </div>;
  };
  const cur=!idle ? tabs[current] : null;
  return <>
    <div className="rdTabs" ref={strip}
      role="group" aria-label={text('会话标签','Session tabs')} onScroll={dismissMenu}>
      {pinnedCount>0 && <div className="rdPinnedTabs" role="group"
        aria-label={text('固定标签','Pinned tabs')} onScroll={dismissMenu}>
        {tabs.slice(0,pinnedCount).map(renderTab)}
      </div>}
      {pinnedCount<tabs.length && <div className="rdScrollTabs" onScroll={dismissMenu}>
        {tabs.slice(pinnedCount).map((p,i)=>renderTab(p,i+pinnedCount))}
      </div>}
    </div>
    <div className="rdCompact">
      {tabs.length>0 && <label>
        <span className={idle ? undefined : 'rdCountLabel'}>{text('会话','Chats')}</span>
        {!idle && (current+1)+'/'+tabs.length}
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6"/></svg>
        <select data-desk-switch="" aria-label={text('切换会话','Switch chat')} value={idle?'':active}
          onChange={e=>{if(e.target.value)onActivate(e.target.value)}}>
          {idle && <option disabled value="">{text('选择会话','Choose a chat')}</option>}
          {tabs.map(p=><option key={p.key} value={p.key}>{p.pinned ? pinnedTitle(p) : title(p)}</option>)}
        </select>
      </label>}
      {!idle && <span className="rdCompactActions">
        {onTogglePin && <button type="button" className="rdTabPin" data-compact-pin=""
          aria-label={(cur.pinned ? unpinLabel : pinLabel)+' · '+title(cur)}
          title={cur.pinned ? unpinLabel : pinLabel} aria-pressed={!!cur.pinned}
          onClick={()=>onTogglePin(cur.key)}>
          <PinIcon style={colors?.get(cur.target)}/>
        </button>}
        {!cur.pinned && <button type="button" className="rdTabClose" aria-label={closeLabel} disabled={!!cur.pending}
          onClick={()=>onClose(active,'one')}>×</button>}
      </span>}
    </div>
    {tabs.length>0 && <button type="button" className="rdTabSplit" disabled={idle || (!split && tabs.length<2)}
      title={splitLabel} aria-label={splitLabel} aria-pressed={!!split} onClick={()=>onSplit()}>
      <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <rect x="2" y="3" width="16" height="14" rx="2"/>
        <path d={split?'M6 8l2 2-2 2M14 8l-2 2 2 2':'M10 3v14'}/>
      </svg>
    </button>}
    {menu && <CloseMenu anchor={menu} tabs={tabs} text={text} onClose={onClose} onTogglePin={onTogglePin && toggle}
      dismiss={()=>setMenu(null)}/>}
  </>;
}

export const tabCss=`
.rdTop .rdTabs{gap:3px;overflow:hidden;overscroll-behavior-x:contain;min-width:0}
.rdTop .rdPinnedTabs,.rdTop .rdScrollTabs{
  display:flex;align-items:center;gap:3px;min-width:0;overflow-x:auto;overflow-y:hidden;
  overscroll-behavior-x:contain;scrollbar-width:thin
}
.rdTop .rdPinnedTabs{flex:none;max-width:60%;padding-right:3px;border-right:1px solid var(--rd-line)}
.rdTop .rdPinnedTabs:only-child{max-width:100%;border:0}
.rdTop .rdScrollTabs{flex:1 1 auto}
.rdTop .rdTab{display:flex;flex:none;align-items:center;max-width:min(226px,100%);border-radius:7px;padding-right:4px}
.rdTop .rdTab[data-pinned]{max-width:min(132px,100%);padding-right:0}
.rdTop .rdTab:hover,.rdTop .rdTab:focus-within{background:var(--dsw-alias-interactive-bg-hover,var(--rd-bg))}
.rdTop .rdTab[data-active]{background:var(--rd-highlight);color:var(--rd-blue)}
.rdTop .rdTab button.rdTabLabel,.rdTop .rdTab button.rdTabLabel:enabled:hover{
  display:flex;align-items:center;gap:7px;flex:1 1 auto;min-width:0;max-width:none;
  padding:7px 6px 7px 10px;background:transparent;color:inherit;font-size:13px
}
.rdTop .rdTab[data-pinned] button.rdTabLabel{padding:7px 8px;gap:6px;flex:0 1 auto;max-width:none}
.rdTop .rdTabLabel span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rdTop .rdTabLabel svg{flex:none;color:var(--rm-light,var(--rd-blue))}
body[data-ds-dark-theme] .rdTop .rdTabLabel svg{color:var(--rm-dark,var(--rd-blue))}
.rdTop .rdTab button:focus-visible{outline-offset:-2px}
.rdTop .rdTab button.rdTabClose,.rdTop .rdCompact button.rdTabClose,.rdTop button.rdTabSplit{
  display:grid;place-items:center;flex:none;padding:0;color:var(--rd-muted);font-size:18px;line-height:1
}
.rdTop .rdTab button.rdTabClose{width:22px;height:22px;border-radius:5px}
.rdTop .rdTab button.rdTabClose:enabled:hover{color:var(--rd-ink);background:color-mix(in srgb,var(--rd-ink) 10%,transparent)}
.rdTop button.rdTabSplit{width:32px;height:32px}
.rdTop .rdCompact{min-width:0;gap:2px}
.rdTop .rdCompact>label{min-width:0;flex:1 1 auto;overflow:hidden}
.rdTop .rdCompactActions{display:flex;align-items:center;flex:none}
.rdTop .rdCompact button.rdTabClose{width:44px;height:44px}
.rdTop .rdCompact button.rdTabPin{
  display:grid;place-items:center;flex:none;width:44px;height:44px;padding:0;color:var(--rd-muted)
}
.rdTop .rdCompact button.rdTabPin svg{flex:none;color:var(--rd-muted)}
.rdTop .rdCompact button.rdTabPin[aria-pressed=true] svg{color:var(--rm-light,var(--rd-blue))}
body[data-ds-dark-theme] .rdTop .rdCompact button.rdTabPin[aria-pressed=true] svg{color:var(--rm-dark,var(--rd-blue))}
.rdTop .rdCompact button.rdTabPin:enabled:hover{color:var(--rd-ink);background:color-mix(in srgb,var(--rd-ink) 10%,transparent)}
.rdTop .rdTabMenu{
  position:fixed;z-index:1100;display:grid;min-width:160px;max-height:calc(100dvh - 12px);overflow:auto;
  padding:4px;border:1px solid var(--rd-line);border-radius:10px;box-shadow:0 6px 24px #0003;
  background:var(--dsw-alias-bg-layer-2,var(--rd-base));color:var(--rd-ink);-webkit-app-region:no-drag
}
.rdTop .rdTabMenu button[role=menuitem]{font-size:13px;line-height:20px;padding:5px 12px;text-align:left;border-radius:6px}
.rdTop .rdTabMenu button[role=menuitem]:focus-visible{outline:none;background:var(--rd-highlight);color:var(--rd-blue)}
.rdTop .rdTabMenu button:last-child{margin-top:5px;position:relative}
.rdTop .rdTabMenu button:last-child:before{content:'';position:absolute;inset:-3px 5px auto;border-top:1px solid var(--rd-line)}
@media (max-width:767px), (max-width:1023px) and (pointer:coarse){.rdTop button.rdTabSplit{display:none}}
@media (pointer:coarse){
  .rdTop .rdTab button.rdTabClose,.rdTop button.rdTabSplit{width:44px;height:44px}
  .rdTop .rdTabMenu button[role=menuitem],.rdTop .rdTab button.rdTabLabel{min-height:44px}
}
`;
