// Synthetic inputs for an isolated DSH Web profile. No upstream calls.
export const name = 'hopper-picker-fixture';
export const inject = ['llm'];

export function apply(ctx) {
  const provider = 'hopper-shared';
  const make = (id, name, description, extra = {}) => ({
    provider, id, name, description, inputModalities: ['text'], ...extra,
  });
  const models = [
    make('first-local', 'Acme Flash · sample-main', 'Alpha'),
    make('first-remote', 'Acme Flash · sample-worker', 'Beta', {
      badge: { text: { en: 'Account verified', zh: '账号已核实' }, tone: 'neutral' },
    }),
    ...Array.from({ length: 221 }, (_, i) => make(
      `model-${i}`,
      `Sample model ${(i % 73) + 1} · sample-host-${Math.floor(i / 73) + 1}`,
      'Sample provider',
    )),
  ];
  ctx.effect(() => ctx.llm.registerAdapter([provider], {
    providerInfo: () => ({ id: provider, name: 'Shared fixture' }),
    providerRetryPolicy: () => undefined,
    listModels: async () => models,
    resolveModel: async (_, id) => models.find(entry => entry.id === id),
    async *stream() {},
  }), 'shared model picker fixture');
}
