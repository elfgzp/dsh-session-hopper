const POOL_PROVIDER = 'hopper-shared';
const DEVICE_SEPARATOR = ' · ';
const MAX_REMEMBERED = 100;

const poolModels = groups => groups?.find(group => group.id === POOL_PROVIDER)?.models ?? [];
const contains = (haystack, term) => haystack?.toLowerCase().includes(term);

export function rememberModelChoice(entries, self, label, id) {
  if (!self) return entries;
  return [[self, label, id], ...entries.filter(([host, name]) => host !== self || name !== label)]
    .slice(0, MAX_REMEMBERED);
}

export function readModelChoices(storage) {
  try {
    const entries = JSON.parse(storage?.getItem('dsh-relay:shared-model-choices:v1') ?? '[]');
    return Array.isArray(entries) ? entries.slice(0, MAX_REMEMBERED).filter(
      entry => Array.isArray(entry) && entry.length === 3 && entry.every(field => typeof field === 'string' && field.length <= 256),
    ) : [];
  } catch { return []; }
}

export function writeModelChoices(storage, entries) {
  try { storage?.setItem('dsh-relay:shared-model-choices:v1', JSON.stringify(entries)); }
  catch { /* Selection still works when persistence is disabled. */ }
}

export function groupPickerModels(groups, { self, current, remembered = [], query = '' } = {}) {
  const byName = new Map();
  const recent = new Map(remembered.filter(([host]) => host === self).map(([, name, id]) => [name, id]));
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  for (const model of poolModels(groups)) {
    const split = model.name.lastIndexOf(DEVICE_SEPARATOR);
    const label = (split < 0 ? model.name : model.name.slice(0, split)).trim() || model.name;
    const devices = split < 0 ? '' : model.name.slice(split + DEVICE_SEPARATOR.length);
    const source = model.description ?? '';
    if (!terms.every(term => [label, devices, source].some(value => contains(value, term)))) continue;
    const variant = {
      id: model.id, devices, source,
      verified: model.badge?.text?.en === 'Account verified',
      manual: model.badge?.text?.en === 'Account confirmed manually',
      local: !!self && devices.split(' / ').includes(self),
      selected: current?.provider === POOL_PROVIDER && current.model === model.id,
      recent: recent.get(label) === model.id,
    };
    if (!byName.has(label)) byName.set(label, { label, variants: [] });
    byName.get(label).variants.push(variant);
  }
  const rank = variant => (variant.selected ? 4 : 0) + (variant.local ? 2 : 0) + Number(variant.recent);
  const result = [...byName.values()].sort((a, b) => a.label.localeCompare(b.label));
  for (const group of result) {
    group.variants.sort((a, b) => rank(b) - rank(a));
  }
  return result;
}

export function variantLabels(variants, fallback) {
  const counts = values => values.reduce((map, key) => map.set(key, (map.get(key) ?? 0) + 1), new Map());
  const sources = counts(variants.map(variant => variant.source));
  const labels = variants.map(({ devices, source }) =>
    source && sources.get(source) === 1 ? source : devices.split(' / ')[0] || source);
  const repeats = counts(labels);
  const ordinal = new Map();
  return labels.map(label => {
    if (label && repeats.get(label) === 1) return label;
    const index = (ordinal.get(label) ?? 0) + 1;
    ordinal.set(label, index);
    return label ? label + DEVICE_SEPARATOR + fallback(index) : fallback(index);
  });
}

export function hasSharedModels(groups) {
  return poolModels(groups).length > 0;
}

export function pickModelSelection(groups, id, current) {
  const model = poolModels(groups).find(m => m.id === id);
  if (!model) return null;
  const reasoningEffort = current?.provider === POOL_PROVIDER && current.model === id
    ? current.reasoningEffort : model.reasoning?.defaultEffort;
  return { provider: POOL_PROVIDER, model: id, ...(reasoningEffort ? { reasoningEffort } : {}) };
}
