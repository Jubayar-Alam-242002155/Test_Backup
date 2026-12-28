import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { RunState, RunSummary } from '@gitvault/contracts';
import { RunTable } from '../components/RunTable';
import { Button, Card, Empty, ErrorState, PageHeader, SearchInput, Select, SkeletonRows, Spinner } from '../components/ui';
import { api } from '../lib/api';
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
      <PageHeader title="Backup history" description="Every backup attempt, newest first. Automatic retries are listed as separate runs." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={searchText} onChange={setSearchText} placeholder="Search repository, error message or #run" label="Search runs" className="w-full sm:w-96" />
        <Select value={state} onChange={(e) => setState(e.target.value)} className="w-full sm:w-56" aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="needs_attention,failed,interrupted">Problems only</option>
          {(Object.keys(RUN_STATE) as RunState[]).map((s) => <option key={s} value={s}>{RUN_STATE[s].label}</option>)}
        </Select>
      </div>
      <Card flush
        title={<span className="flex items-center gap-2">Runs{q.isFetching && !q.isPending && <span className="inline-flex items-center gap-1.5 text-xs font-normal text-muted"><Spinner className="h-3 w-3" />Updating</span>}</span>}>
        {q.isPending ? <SkeletonRows rows={8} /> : q.isError ? <ErrorState title="Could not load the history" error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
          : runs.length === 0 ? (search || state
            ? <Empty title="No runs match" icon="search" action={<Button size="sm" variant="secondary" onClick={() => { setSearchText(''); setState(''); }}>Clear filters</Button>}>Try another search or status.</Empty>
            : <Empty title="No backups have run yet" icon="history">Runs appear here when a backup starts, on schedule or when you press Run.</Empty>) : (
            <>
              <RunTable runs={runs} />
              {q.hasNextPage && (
                <div className="border-t border-line px-5 py-3 text-center">
                  <Button variant="secondary" size="sm" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Load older runs</Button>
                </div>
              )}
            </>
          )}
      </Card>
    </>
  );
}
