import { CachedCricketDataProvider } from './providers';
import type { CricketDataProvider } from './cricket-data-provider.interface';

describe('CachedCricketDataProvider', () => {
  it('returns cached result without invoking delegate repeatedly', async () => {
    const store = new Map<string, unknown>();
    const delegate: Partial<CricketDataProvider> = {
      providerName: 'MOCK',
      isSimulated: true,
      getTeams: jest.fn().mockResolvedValue([{ externalId: '1', code: 'CSK', name: 'Chennai', city: 'Chennai' }]),
    };

    const cached = new CachedCricketDataProvider(
      delegate as CricketDataProvider,
      async (key) => (store.has(key) ? (store.get(key) as never) : null),
      async (key, val) => {
        store.set(key, val);
      },
      60,
    );

    const first = await cached.getTeams();
    const second = await cached.getTeams();

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(delegate.getTeams).toHaveBeenCalledTimes(1);
  });
});
