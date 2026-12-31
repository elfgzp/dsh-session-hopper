import * as React from 'react';
import {Menu} from '@deepseek-ai/dsh-client-ui-primitives/client';
import {nativeChoice} from './session-order.js';
import {Icon} from './session-actions.jsx';

const paths={
  machines:'M4 4h16a2 2 0 0 1 2 2v10H2V6a2 2 0 0 1 2-2ZM12 16v4M7 20h10',
  oldest:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
  title:'M4 18 9 5l5 13M6 14h6M16 9h5M16 13h4M16 17h3',
  workspace:'M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v10H2zM2 10h20',
};
function options(text) {
  return {
    group:{machines:text('按机器','By device'),workspaces:text('按工作区','By workspace'),flat:text('单列表','In one list')},
    order:{manual:text('手动排序','Manual'),updated:text('最近更新','Last updated'),oldest:text('最早更新','Oldest first'),
      title:text('会话标题','Session title'),workspace:text('工作区名','Workspace name')},
    filter:{active:text('隐藏已归档','Hide archived'),all:text('全部对话（显示已归档）','Show archived'),archived:text('仅显示已归档','Archived only')},
  };
}

// The host portals ViewOptionsMenu to body. It has no row slot. Only extend
// a verified popup anchored to this header; leave the native buttons, click
// handlers, search, focus walk and stored workspace preferences intact.
function extend(menu,trigger,read) {
  const buttons=[...menu.querySelectorAll('button[role="menuitem"]')];
  const labels=buttons.map(b=>b.textContent.trim());
  const choices=buttons.map((_,i)=>nativeChoice(labels,i));
  const viewport=buttons[0]?.parentElement?.parentElement;
  const sample=buttons.find(b=>!b.querySelector(':scope > svg'));
  const check=menu.querySelector('button > svg[data-icon*="check"]');
  if (!buttons.length || !choices.every(Boolean) || !check || !sample ||
      !buttons.every(b=>b.parentElement.parentElement===viewport) ||
      sample.querySelectorAll(':scope > span').length!==2) return null;
  const dividers=viewport.querySelectorAll(':scope > [role="separator"]');
  if (dividers.length!==2) return null;
  const {mode,order,filter,text}=read();
  const active=mode!=='native';
  const names=options(text);
  const current={group:mode,order,filter};
  const additions=[];
  const actions=new Map();
  const mark=(button,kind,key)=>{
    button.dataset.rmChoice=kind+'-'+key;
    const checked=current[kind]===key;
    button.setAttribute('aria-current',String(checked));
    const original=button.querySelector(':scope > svg');
    if (checked && !original) {
      const icon=check.cloneNode(true);
      icon.style.removeProperty('display');
      button.append(icon);
      additions.push(icon);
    } else if (!checked && original) {
      original.style.display='none';
    }
  };
  const insert=(kind,key,before)=>{
    const wrap=sample.parentElement.cloneNode(false);
    const button=sample.cloneNode(false);
    const [icon,label]=Array.from(sample.children,el=>el.cloneNode(false));
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','1.7');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('stroke-linecap','round');
    path.setAttribute('d',paths[key]);
    svg.append(path);
    icon.append(svg);
    label.textContent=names[kind][key];
    button.append(icon,label);
    wrap.append(button);
    before.before(wrap);
    additions.push(wrap);
    actions.set(button,[kind,key,true]);
    mark(button,kind,key);
  };
  buttons.forEach((button,i)=>{
    const [kind,value]=choices[i];
    const key=kind!=='group'?value:value==='workspace'?'workspaces':value==='workspace-tree'?'native':value;
    if (active) mark(button,kind,key);
    if (active || kind==='order') actions.set(button,[kind,key,false]);
  });
  insert('group','machines',buttons[0].parentElement);
  if (active) for (const key of ['oldest','title','workspace']) insert('order',key,dividers[1]);
  const select=event=>{
    const button=event.target.closest?.('button');
    const action=actions.get(button);
    if (!action || button.disabled || button.getAttribute('aria-disabled')==='true') return;
    const [kind,key,added]=action;
    read().pick(kind,key);
    if (added && trigger.isConnected) {
      trigger.click();
      trigger.focus({preventScroll:true});
    }
  };
  menu.addEventListener('click',select,true);
  return ()=>{
    menu.removeEventListener('click',select,true);
    for (const el of additions) el.remove();
    for (const button of buttons) if (button.hasAttribute('data-rm-choice')) {
      button.removeAttribute('data-rm-choice');
      button.removeAttribute('aria-current');
      button.querySelector(':scope > svg')?.style.removeProperty('display');
    }
  };
}

function useViewMenu(button,area,view) {
  const latest=React.useRef(view);
  latest.current=view;
  const [fallback,setFallback]=React.useState(false);
  React.useLayoutEffect(()=>{
    const header=button.current?.closest('[data-sidebar-workspace-header]');
    if (!area || !header) return;
    const trigger=header.querySelector('button[aria-label="视图选项"],button[aria-label="View options" i]') ||
      header.querySelector('[data-icon*="sliders-two"]')?.closest('button');
    if (!trigger) {setFallback(true);return}
    let popup,dispose;
    const observer=new MutationObserver(records=>{
      if (popup && !popup.isConnected) {dispose?.();popup=dispose=null}
      for (const record of records) for (const menu of record.addedNodes) {
        if (popup || !menu.matches?.('[role="menu"]')) continue;
        const anchor=trigger.closest('[style*="anchor-name"]')?.style.anchorName;
        if (!anchor || menu.style.positionAnchor!==anchor) continue;
        popup=menu;
        dispose=extend(menu,trigger,()=>latest.current);
        setFallback(!dispose);
      }
    });
    observer.observe(document.body,{childList:true});
    setFallback(!trigger.closest('[style*="anchor-name"]')?.style.anchorName);
    return ()=>{observer.disconnect();dispose?.()};
  },[area,button]);
  return fallback;
}

export function WorkspaceMenu({button,area,busy,text,mode,order,filter,group,sort,archive,batch,review,manage,settingsIcon}) {
  const [open,setOpen]=React.useState(false);
  const active=mode!=='native';
  const pick=(kind,key)=>({group,order:sort,filter:archive})[kind](key);
  const fallback=useViewMenu(button,area,{mode,order,filter,text,pick});
  const label=text('更多会话选项','More session options');
  const items=[];
  const selectedIds=[];
  if (area && fallback) {
    const names=options(text);
    for (const [kind,title,selected] of [
      ['group',text('分组方式','Group by'),mode],
      ['order',text('排序方式','Sort by'),order],
      ['filter',text('筛选会话','Filter sessions'),filter],
    ]) {
      if (!active && kind!=='group') continue;
      selectedIds.push(kind+':'+selected);
      items.push({type:'label',id:kind,text:title});
      for (const [key,label] of Object.entries(names[kind])) items.push({id:kind+':'+key,label});
    }
    items.push({type:'separator',id:'tools'});
  }
  if (review) items.push({id:'idle',label:text('归档提醒','Archive reminders'),icon:<Icon name="archive"/>});
  if (batch) items.push({id:'batch',label:text('批量归档','Bulk archive'),icon:<Icon name="archive"/>,disabled:batch.disabled});
  if (area) items.push({id:'toggle',label:active ? text('仅看本机会话','Local sessions only') : text('按机器查看会话','View by device'),
    icon:<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d={paths.machines}/></svg>});
  items.push({id:'settings',label:text('设备管理','Device management'),icon:settingsIcon});
  const select=id=>{
    setOpen(false);
    if (id==='settings') return manage();
    if (id==='idle') return review?.();
    if (id==='batch') return batch?.start();
    if (id==='toggle') return group(active?'native':'machines');
    const [kind,key]=id.split(':');
    if (key) pick(kind,key);
  };
  return <Menu dense portal align="end" open={open} onClose={()=>setOpen(false)} onSelect={select}
    items={items} selectedIds={selectedIds} listClassName="rmWorkspaceMenu"
    anchor={<button type="button" ref={button} disabled={!!busy} aria-label={label} title={label}
      aria-expanded={open} aria-haspopup="menu" data-rm-more="" onClick={()=>setOpen(value=>!value)}>
      <Icon name="menu"/>
    </button>}/>;
}
