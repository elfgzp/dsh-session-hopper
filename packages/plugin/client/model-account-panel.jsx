import { createElement as h, useEffect, useState } from 'react';

export function ModelAccountPanel({ call, close, initialQuery, t, rowStyle, detailStyle, paneStyle, listStyle, searchStyle, compactControl }) {
  const [query, setQuery] = useState(initialQuery);
  const [state, setState] = useState(null);
  const [offset, setOffset] = useState(0);
  const [revision, reload] = useState(0);
  const [selected, setSelected] = useState({});
  const [plan, setPlan] = useState(null);
  const [undo, setUndo] = useState(null);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const routes = Object.values(selected);
  const button = (label, onClick, disabled = false) => h('button', {
    type: 'button', style: compactControl, onClick, disabled: disabled || busy,
  }, label);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await call({ op: 'list', query, offset, limit: 20 }, controller.signal);
        if (controller.signal.aborted) return;
        if (!result?.ok) throw new Error(result?.code ?? 'UNAVAILABLE');
        setState(result.value);
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      }
    }, 120);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [call, query, offset, revision]);

  async function run(input) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await call(input);
      if (!result?.ok) throw new Error(result?.code ?? 'UNAVAILABLE');
      if (input.op === 'preview') setPlan({ ...result.value, groups: input.groups });
      else {
        setPlan(null);
        setUndo(null);
        setSelected({});
        setNotice(t(input.op === 'undo' ? 'sharedUndoDone' : 'sharedMergeDone'));
        reload(n => n + 1);
      }
    } catch (err) {
      setPlan(null);
      setUndo(null);
      setError(err.message);
      reload(n => n + 1);
    } finally { setBusy(false); }
  }

  return h('section', { 'data-hopper-account-manager': '', style: paneStyle },
    h('header', { style: { display: 'flex', alignItems: 'center', gap: 4 } },
      h('button', { type: 'button', style: compactControl, onClick: close,
        'aria-label': t('sharedBack'), title: t('sharedBack') }, '‹'),
      h('strong', null, t('sharedManage'))),
    h('input', {
      type: 'search', maxLength: 256, value: query, placeholder: t('sharedSearch'), 'aria-label': t('sharedSearch'),
      style: { ...searchStyle, flex: '0 0 auto' },
      onChange: event => { setQuery(event.target.value); setOffset(0); setState(null); },
    }),
    h('div', { 'data-hopper-account-list': '', style: listStyle },
    h('p', { style: { ...detailStyle, marginBlock: 6 } }, t('sharedMergeHelp')),
    state ? h('div', { role: 'status', style: detailStyle },
      t('sharedRouteCount').replace('{n}', state.total) +
      (state.writable ? '' : ' · ' + t('sharedReadOnly'))) : null,
    state?.routes.map(row => h('label', { key: row.id, style: rowStyle },
      h('input', {
        type: 'checkbox', checked: Object.hasOwn(selected, row.id), disabled: busy || !state.writable,
        onChange: event => {
          const checked = event.target.checked;
          setSelected(previous => {
            const next = { ...previous };
            if (checked) next[row.id] = row;
            else delete next[row.id];
            return next;
          });
          setPlan(null);
          setUndo(null);
        },
      }), h('span', { style: { minWidth: 0, overflowWrap: 'anywhere' } }, row.device, h('span', { style: detailStyle },
        [row.model, row.provider, row.verified ? t('sharedVerified') : null].filter(Boolean).join(' · '))))),
    offset > 0 ? button(t('sharedPrevious'), () => setOffset(Math.max(0, offset - 20))) : null,
    state?.nextOffset != null ? button(t('sharedNext'), () => setOffset(state.nextOffset)) : null,
    routes.length > 0 ? h('div', { role: 'status', style: detailStyle },
      t('sharedSelectedCount').replace('{n}', routes.length)) : null,
    routes.length > 0 ? button(t('sharedClear'), () => { setSelected({}); setPlan(null); setUndo(null); }) : null,
    !plan && state?.writable ? button(t('sharedMergePreview'), () => {
      setUndo(null);
      void run({ op: 'preview', groups: [routes.map(row => row.id)] });
    }, routes.length < 2 || routes.length > 64) : null,
    plan ? h('div', { 'data-hopper-merge-preview': '' },
      h('p', { role: 'status', style: detailStyle }, t('sharedMergeImpact').replace('{before}', plan.before).replace('{after}', plan.after)),
      ...routes.map(row => h('div', { key: row.id, style: detailStyle }, [row.device, row.provider, row.model].join(' · '))),
      button(t('sharedMergeApply'), () => void run({ op: 'apply', groups: plan.groups, preview: plan.preview }),
        !plan.writable || plan.rules.length === 0),
      button(t('sharedMergeCancel'), () => setPlan(null))) : null,
    state?.rules.length ? h('details', null, h('summary', null, t('sharedRules').replace('{n}', state.rules.length)),
      ...state.rules.map(rule => h('div', { key: rule.id, style: { paddingBlock: 4 } },
        h('div', null, rule.model),
        h('div', { style: detailStyle }, [...rule.providers, ...rule.devices, t('sharedRouteCount').replace('{n}', rule.routes)].join(' · ')),
        state.writable ? button(t(undo === rule.id ? 'sharedUndoConfirm' : 'sharedUndo'), () => {
          setPlan(null);
          if (undo === rule.id) void run({ op: 'undo', revision: state.revision, rules: [rule.id] });
          else setUndo(rule.id);
        }) : null))) : null,
    notice ? h('p', { role: 'status', style: detailStyle }, notice) : null,
    error ? h('p', { role: 'alert', style: detailStyle },
      t(error === 'DIFFERENT_MODELS' ? 'sharedDifferentModels'
        : error === 'DIFFERENT_SOURCES' ? 'sharedDifferentSources'
        : error === 'DIFFERENT_ACCOUNTS' ? 'sharedDifferentAccounts'
        : error === 'STALE_PREVIEW' || error === 'UNKNOWN_ROUTE' || error === 'STALE_REVISION' ? 'sharedStalePreview'
        : 'sharedManageError')) : null));
}
