import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { RunState, RunSummary } from '@gitvault/contracts';
import { RunTable } from '../components/RunTable';
import { Alert, Button, Card, Empty, Loading, PageHeader, SearchInput, Select } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { RUN_STATE } from '../lib/format';

type Page = { items: RunSummary[]; nextBefore: number | null };

export function RunsPage() {
  const [state, setState] = useState('');
  const [searchText, setSearchText] = useState('');
  // Search on the server (job name, error text, or #run-id), 300 ms after typing stops.
  const [search, setSearch] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearch(searchText.trim()), 300); return () => clearTimeout(t); }, [searchText]);
  const q = useInfiniteQuery({
    queryKey: ['runs-history', state, search],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ limit: '50' });
      if (state) p.set('state', state);
      if (search) p.set('search', search);
      if (pageParam) p.set('before', String(pageParam));
      return api.get<Page>(`/runs?${p}`);
    },
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    refetchInterval: 10_000,
  });
  const runs = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <>
      <PageHeader title="Run history" subtitle="Every backup attempt, newest first. Each retry is its own run." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={searchText} onChange={setSearchText} placeholder="Search by job name, error message or #run" label="Search runs" className="min-w-64 flex-1" />
          <Select value={state} onChange={(e) => setState(e.target.value)} className="w-56" aria-label="Filter by state">
            <option value="">All states</option>
            <option value="needs_attention,failed,interrupted">Problems only</option>
            {(Object.keys(RUN_STATE) as RunState[]).map((s) => <option key={s} value={s}>{RUN_STATE[s].label}</option>)}
          </Select>
      </div>
      <Card title={<span className="flex items-center gap-2">Runs{q.isFetching && !q.isPending && <span className="text-xs font-normal text-slate-600 dark:text-slate-400">updating…</span>}</span>}>
        {q.isPending ? <Loading /> : q.isError ? <Alert kind="error">{errorMessage(q.error)}</Alert>
          : runs.length === 0 ? (search || state ? <Empty title="No runs match">Try another search or state.</Empty> : <Empty title="No runs yet" />) : (
            <>
              <RunTable runs={runs} />
              {q.hasNextPage && (
                <div className="mt-4 text-center">
                  <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Load older runs</Button>
                </div>
              )}
            </>
          )}
      </Card>
    </>
  );
}
