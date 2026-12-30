import * as React from 'react';
import {beginArchiveDrag} from './archive-drag.js';
import {archiveKey,canArchive} from './machine-index.js';

export function useBatchArchive(index,context,text,setStatus) {
  const [keys,setKeys]=React.useState(null);
  const [progress,setProgress]=React.useState(null);
  const gesture=React.useRef({});
  const generation=React.useRef(0);
  React.useEffect(()=>{
    setKeys(null);
    return ()=>{gesture.current.cancel?.();generation.current++};
  },[index,context]);

  // Collect only the rows actually rendered after folding and pagination.
  const visible=[];
  function entry(row,title,name) {
    const allowed=canArchive(row);
    if(allowed) visible.push(row);
    if(!keys) return null;
    const key=archiveKey(row);
    const label=[name,row.workspaceName,title].filter(Boolean).join(' / ');
    return <label key={key} className="rmCheck" title={label}
      data-archive-key={allowed && !progress ? key : undefined}
      onPointerDown={e=>{
        gesture.current.dragged=false;
        if(allowed && !progress) beginArchiveDrag(e,keys,setKeys,gesture);
      }}
      onClickCapture={e=>{
        if(gesture.current.dragged && e.detail) {e.preventDefault();e.stopPropagation()}
      }}>
      <input type="checkbox" disabled={!allowed || !!progress} checked={allowed && keys.has(key)}
        aria-label={label} onChange={e=>{
          const next=new Set(keys);
          if(e.target.checked) next.add(key); else next.delete(key);
          setKeys(next);
        }}/>
      <span className="rmTitle">{title}</span>
      <small>{name}</small>
    </label>;
  }
  function action() {
    if(keys || progress) return null;
    return {disabled:!visible.length, start:()=>{
      if (!visible.length) return;
      setKeys(new Set());
      setStatus('');
    }};
  }
  function toolbar() {
    if(progress) return <div className="rmBatch" data-selecting="" role="status">
      {text('正在归档','Archiving')} {progress.done}/{progress.total}</div>;
    if(!keys) return null;
    const selected=visible.filter(row=>keys.has(archiveKey(row)));
    const total=selected.length;
    const all=total>0 && total===visible.length;
    async function archive() {
      if(!total || !window.confirm(text(
        '归档选中的 '+total+' 个会话？可在「仅显示已归档」中恢复。',
        'Archive '+total+' selected sessions? Restore them under Archived only.'))) return;
      const start=generation.current;
      setStatus('');
      setProgress({done:0,total});
      try {
        const failed=await index.archiveMany(selected,done=>setProgress({done,total}));
        if(start!==generation.current) return;
        const count=total-failed.length;
        setKeys(failed.length ? new Set(failed.map(archiveKey)) : null);
        setStatus(text('已归档 '+count+' 个会话',count+' archived')+
          (failed.length ? text('，'+failed.length+' 个未完成，请检查运行状态或连接后重试。',
            '. '+failed.length+' failed. Check session and connection status before retrying.') : ''));
      } finally {setProgress(null)}
    }
    return <div className="rmBatch" data-selecting="">
      <span className="rmDragHint">{text('拖动框选，从已选行拖动可取消选择','Drag to select. Drag from a checked row to deselect.')}</span>
      <button type="button" disabled={!visible.length} onClick={()=>setKeys(new Set(all?[]:visible.map(archiveKey)))}>
        {all ? text('清空选择','Clear') : text('全选可见','Select visible')}</button>
      <button type="button" disabled={!total} onClick={archive}>{text('归档','Archive')} ({total})</button>
      <button type="button" onClick={()=>setKeys(null)}>{text('取消','Cancel')}</button>
    </div>;
  }
  return {entry,action,toolbar};
}
