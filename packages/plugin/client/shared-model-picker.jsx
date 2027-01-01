import { createElement as h, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  groupPickerModels, hasSharedModels, pickModelSelection, readModelChoices,
  rememberModelChoice, writeModelChoices,
} from './shared-model-choices.js';

import { ModelAccountPanel } from './model-account-panel.jsx';

const OPTIONS_SLOT = 'conversation.input.model.options';
const PANE_SLOT = 'conversation.input.model.pane';
const COMPOSER_SLOT = 'conversation.input.right';
const KEY = 'dsh-relay.shared-models';
const tokens = {
  text: 'var(--dsw-alias-label-primary, CanvasText)',
  muted: 'var(--dsw-alias-label-secondary, GrayText)',
  line: 'var(--dsw-alias-separator, color-mix(in srgb, currentColor 20%, transparent))',
  selected: 'var(--dsw-alias-state-business-primary, LinkText)',
};
const rowStyle = {
  width: '100%', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left',
  background: 'transparent', border: 0, padding: '7px 9px', borderRadius: 6,
  color: tokens.text, font: 'inherit', cursor: 'pointer', minHeight: 36,
};
const detailStyle = { display: 'block', color: tokens.muted, fontSize: 11, overflowWrap: 'anywhere' };
const copyStyle = { flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere' };

const useDirectory = directory => useSyncExternalStore(
  listener => directory.store.subscribe(listener),
  () => directory.store.getSnapshot(),
);

function browserStorage() {
  try { return window.localStorage; } catch { return undefined; }
}

function SharedModelEntry({ directory, locked, openPane, t }) {
  const state = useDirectory(directory);
  if (!hasSharedModels(state.groups)) return null;
  return h('button', {
    type: 'button', role: 'menuitem', style: rowStyle, disabled: locked || state.pending != null,
    'data-model-menu-pane': KEY, onClick: () => openPane({ key: KEY, title: t('sharedModels') }),
  }, h('span', { style: copyStyle }, t('sharedModels')), h('span', { 'aria-hidden': true }, '›'));
}

function variantDetails(variant, t, includeDevices) {
  return [
    variant.local ? t('sharedLocal') : null,
    includeDevices ? variant.devices : null, variant.source || t('sharedSourceUnknown'),
    variant.manual ? t('sharedManual') : variant.verified ? t('sharedVerified') : t('sharedAccountUnknown'),
    variant.recent && !variant.selected ? t('sharedRecent') : null,
  ].filter(Boolean).join(' · ');
}

function keyboard(event) {
  if (event.nativeEvent.isComposing) return;
  if (!['Tab', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  if ((event.key === 'Home' || event.key === 'End') && event.target.tagName === 'INPUT') return;
  const controls = [...event.currentTarget.querySelectorAll('input:not([disabled]), button:not([disabled])')];
  const index = controls.indexOf(event.target);
  if (index < 0) return;
  const forward = event.key === 'Tab' ? !event.shiftKey : event.key === 'ArrowDown';
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1 : index + (forward ? 1 : -1);
  if (event.key === 'Tab' && (next < 0 || next >= controls.length)) return;
  event.stopPropagation();
  if (event.key === 'Tab') return;
  event.preventDefault();
  controls[Math.max(0, Math.min(next, controls.length - 1))]?.focus();
}

function SharedModelPane({ directory, dismiss, reportFailure, locked, t, useSelf, readSelf, manage }) {
  const state = useDirectory(directory);
  const selfFromStatus = useSelf();
  const [selfFromHost, setSelfFromHost] = useState(null);
  const [query, setQuery] = useState('');
  const [managing, setManaging] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [remembered, setRemembered] = useState(() => readModelChoices(browserStorage()));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const alive = useRef(false);
  const inFlight = useRef(false);
  const search = useRef(null);
  const prefix = useId();
  const self = selfFromStatus ?? selfFromHost;
  const groups = useMemo(() => groupPickerModels(state.groups, {
    self, current: state.current, remembered, query,
  }), [state.groups, state.current, self, remembered, query]);
  const disabled = locked || pending || state.pending != null;

  useEffect(() => {
    alive.current = true;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches) {
      search.current?.focus({ preventScroll: true });
    }
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    if (!readSelf) return;
    let active = true;
    void readSelf().then(host => { if (active && typeof host === 'string') setSelfFromHost(host); }).catch(() => {});
    return () => { active = false; };
  }, [readSelf]);

  async function choose(group, variant) {
    if (locked || inFlight.current) return;
    const latest = directory.store.getSnapshot();
    if (latest.pending != null) return;
    const selection = pickModelSelection(latest.groups, variant.id, latest.current);
    if (!selection) {
      setError(true);
      return;
    }
    inFlight.current = true;
    setPending(true);
    setError(false);
    try {
      const alreadySelected = latest.current?.provider === selection.provider && latest.current.model === selection.model;
      if (!alreadySelected && (await directory.select(selection))?.ok !== true) throw new Error('Selection failed');
      const storage = browserStorage();
      writeModelChoices(storage, rememberModelChoice(storage ? readModelChoices(storage) : remembered, self, group.label, variant.id));
      if (alive.current) dismiss();
    } catch {
      if (alive.current) {
        setError(true);
        reportFailure(t('sharedSelectError'));
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setPending(false);
    }
  }

  const chooseRow = (group, variant, headline, includeDevices = true) => h('button', {
    key: variant.id, type: 'button', style: rowStyle, disabled, 'aria-pressed': variant.selected,
    onClick: () => { void choose(group, variant); },
  }, h('span', { style: copyStyle }, headline, h('span', { style: detailStyle }, variantDetails(variant, t, includeDevices))),
  variant.selected ? h('span', { style: { color: tokens.selected }, 'aria-hidden': true }, '✓') : null);

  if (managing && manage) return h(ModelAccountPanel, {
    call: manage, close: () => setManaging(false), initialQuery: query, t, rowStyle, detailStyle,
  });

  return h('div', { 'data-hopper-model-picker': '', onKeyDown: keyboard, style: { padding: '0 5px 5px' } },
    h('div', {
      style: { position: 'sticky', top: 0, zIndex: 1, background: 'var(--dsw-alias-bg-overlay, Canvas)', padding: '4px 4px 6px' },
    },
    h('input', {
      ref: search, type: 'search', 'aria-label': t('sharedSearch'), placeholder: t('sharedSearch'), value: query,
      onChange: event => { setQuery(event.target.value); setExpanded(null); },
      style: { width: '100%', boxSizing: 'border-box', minHeight: 34, padding: '4px 7px', borderRadius: 5,
        background: 'transparent', border: `1px solid ${tokens.line}`, color: tokens.text, font: 'inherit' },
    }),
    h('div', { role: 'status', style: { ...detailStyle, paddingTop: 4 } }, groups.length
      ? groups.length === 1 ? t('sharedSingle') : t('sharedCount').replace('{n}', groups.length)
      : t('sharedNoMatches'))),
    manage ? h('button', { type: 'button', style: { ...rowStyle, fontSize: 12 }, disabled,
      onClick: () => setManaging(true) }, t('sharedManage')) : null,
    error ? h('p', { role: 'alert', style: detailStyle }, t('sharedSelectError')) : null,
    ...groups.map((group, index) => {
      if (group.variants.length === 1) return chooseRow(group, group.variants[0], group.label);
      const open = expanded === group.label;
      const controls = `${prefix}-${index}`;
      const recommended = group.variants[0];
      return h('div', { key: group.label, 'data-shared-model-group': '' },
        h('button', {
          type: 'button', style: rowStyle, disabled, 'aria-expanded': open, 'aria-controls': controls,
          onClick: () => setExpanded(open ? null : group.label),
        },
        h('span', { style: copyStyle }, group.label,
          h('span', { style: detailStyle },
            t('sharedVariants').replace('{n}', group.variants.length),
            recommended.selected ? ' · ' + t('sharedCurrent') : null)),
        h('span', { 'aria-hidden': true }, open ? '⌄' : '›')),
        h('div', { id: controls, hidden: !open, style: { marginInlineStart: 9, borderInlineStart: `1px solid ${tokens.line}` } },
          open ? group.variants.map(variant => chooseRow(group, variant, variant.devices || group.label, false)) : null));
    }));
}

function SharedModelShortcut(props) {
  const { directory, locked, t } = props;
  const state = useDirectory(directory);
  const [open, setOpen] = useState(false);
  const dialog = useRef(null);
  const trigger = useRef(null);
  const title = useId();

  if (!open && (!hasSharedModels(state.groups) || (state.current && state.routable !== false))) return null;

  const close = () => dialog.current?.close();
  return h('div', null,
    h('button', {
      ref: trigger, type: 'button', disabled: locked || state.pending != null, 'aria-haspopup': 'dialog',
      style: { ...rowStyle, width: 'auto', minHeight: 28, fontSize: 12, padding: '3px 6px', whiteSpace: 'nowrap' },
      onClick: () => {
        dialog.current?.showModal();
        setOpen(true);
      },
    }, t('sharedModels')),
    h('dialog', {
      ref: dialog, 'aria-labelledby': title, onClose: () => {
        setOpen(false);
        trigger.current?.focus();
      },
      style: { width: 'min(380px, calc(100vw - 32px))', maxHeight: 'min(510px, calc(100dvh - 40px))',
        padding: 6, boxSizing: 'border-box', borderRadius: 9, border: `1px solid ${tokens.line}`,
        color: tokens.text, background: 'var(--dsw-alias-bg-overlay, Canvas)' },
    },
    h('header', { style: { display: 'flex', alignItems: 'center', paddingInline: 6 } },
      h('h2', { id: title, style: { ...copyStyle, fontSize: 14, margin: 0 } }, t('sharedModels')),
      h('button', { type: 'button', onClick: close, style: { ...rowStyle, width: 'auto' }, 'aria-label': t('sharedClose') }, '×')),
    open ? h(SharedModelPane, { ...props, dismiss: close, reportFailure: () => {} }) : null));
}

export function registerSharedModelPicker(ctx, { t, useSelf, readSelf, manage }) {
  ctx.inject?.(['slots', 'sessions', 'modelDirectories'], scope => {
    const inject = sessionId => {
      const address = scope.sessions.subagentAddress(sessionId);
      return { directory: address === undefined || address.mode === 'continuable'
        ? scope.modelDirectories.directoryFor(sessionId) : null };
    };
    scope.slots.inject(COMPOSER_SLOT, () => scope.slots.register(
      { name: COMPOSER_SLOT, id: KEY, order: 49, inject },
      props => props.directory ? h(SharedModelShortcut, { ...props, t, useSelf, readSelf, manage }) : null,
    ));
    scope.slots.inject(OPTIONS_SLOT, () => scope.slots.register(
      { name: OPTIONS_SLOT, id: KEY, order: 20, inject },
      props => props.directory ? h(SharedModelEntry, { ...props, t }) : null,
    ));
    scope.slots.inject(PANE_SLOT, () => scope.slots.register(
      { name: PANE_SLOT, key: KEY, inject },
      props => props.directory ? h(SharedModelPane, { ...props, t, useSelf, readSelf, manage }) : null,
    ));
  });
}
