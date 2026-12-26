// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useSearchParams } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { SearchPage } from './SearchPage';
import type { DiscoverySearchPage } from '@/lib/discovery';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), convertFileSrc: (s: string) => s }));
vi.mock('@/components/music/TrackList', () => ({
  TrackList: ({ tracks }: { tracks: { title: string }[] }) => <div>{tracks.map(t => t.title).join(', ')}</div>,
}));

const page = (label: string, continuation: string | null): [DiscoverySearchPage, []] => [{
  tracks: [{ key: { source: 'test', id: label }, title: label, artist: 'Fixture', album: null, duration_sec: 2,
    thumbnail_url: null, artists: [], album_id: null, is_video: false, explicit: false, playable: true }],
  cards: [{ kind: 'album', browse_id: label, title: label + ' card', subtitle: null, thumbnail_url: null }],
  queries: [], continuation,
}, []];
const nextPage = () => {
  let resolve!: (value: ReturnType<typeof page>) => void;
  const promise = new Promise<ReturnType<typeof page>>(r => { resolve = r; });
  return { promise, resolve };
};
let pending: ReturnType<typeof nextPage>;
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let client: QueryClient;
function View() {
  const [, setParams] = useSearchParams();
  return <><button onClick={() => setParams({ q: 'second' })}>Change query</button><SearchPage /></>;
}
const button = (label: string) => Array.from(host.querySelectorAll('button')).find(b => b.textContent === label)!;
const tick = () => new Promise<void>(r => setTimeout(r, 10));
async function settle(label: string) {
  for (let i = 0; i < 30 && !host.textContent?.includes(label); i++) await act(tick);
  expect(host.textContent).toContain(label);
}
beforeEach(async () => {
  pending = nextPage();
  vi.mocked(invoke).mockReset().mockImplementation(async (_cmd, raw) => {
    const args = raw as { query: string; continuation: string | null };
    return args.continuation ? pending.promise : page(args.query, args.query === 'first' ? 'more' : null);
  });
  host = document.createElement('div'); document.body.append(host);
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/search?q=first']}><View /></MemoryRouter></QueryClientProvider>));
  await settle('Load more');
});
afterEach(() => { act(() => root.unmount()); client.clear(); host.remove(); });
it('adds cards as well as songs and sends only one request for a pending page', async () => {
  await act(async () => { button('Load more').click(); button('Load more').click(); });
  expect(vi.mocked(invoke).mock.calls.filter(([, a]) => (a as { continuation?: string })?.continuation)).toHaveLength(1);
  await act(async () => { pending.resolve(page('extra', null)); await tick(); });
  await settle('extra card');
  expect(host.textContent).toContain('first, extra');
});
it('never appends a late page to the next search', async () => {
  await act(async () => button('Load more').click());
  await act(async () => button('Change query').click());
  await settle('second card');
  await act(async () => { pending.resolve(page('obsolete', null)); await tick(); });
  expect(host.textContent).not.toContain('obsolete');
  expect(host.textContent).toContain('second');
});
