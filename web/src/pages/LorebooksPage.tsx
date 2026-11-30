import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import type { LorebookSummary } from '@chartreuse/shared';
import { api } from '../api/client';
import { Select } from '../components/m3';
import { CardGridSkeleton } from '../components/skeletons';
import {
  Badge,
  EmptyState,
  Pagination,
  SearchBar,
  Snippet,
  ViewToggle,
  formatDate,
  useViewMode,
} from '../components/ui';

export function LorebooksPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const origin = params.get('origin') ?? '';
  const sort = params.get('sort') ?? '';
  const page = Number(params.get('page') ?? '1');

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const queryParams = new URLSearchParams();
  if (q) queryParams.set('q', q);
  if (origin) queryParams.set('origin', origin);
  if (sort) queryParams.set('sort', sort);
  queryParams.set('page', String(page));
  queryParams.set('limit', '30');

  const list = useQuery({
    queryKey: ['lorebooks', queryParams.toString()],
    queryFn: () => api.lorebooks(queryParams),
    placeholderData: keepPreviousData,
  });
  const [view, setView] = useViewMode('chartreuse-view-lorebooks', 'list');

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl">Lorebooks</h1>
        <div className="min-w-64 flex-1">
          <SearchBar
            value={q}
            onChange={(v) => update({ q: v || null })}
            placeholder="Search names, entry keys, content…"
          />
        </div>
        <Select
          label="Origin"
          className="w-40"
          value={origin}
          onChange={(v) => update({ origin: v || null })}
          options={[
            { value: '', label: 'All' },
            { value: 'standalone', label: 'Standalone' },
            { value: 'embedded', label: 'Embedded' },
          ]}
        />
        <Select
          label="Sort by"
          className="w-48"
          value={sort}
          onChange={(v) => update({ sort: v || null })}
          options={[
            { value: '', label: q ? 'Relevance' : 'Name' },
            ...(q ? [{ value: 'name', label: 'Name' }] : []),
            { value: 'created_at', label: 'Newest import' },
            { value: 'updated_at', label: 'Recently updated' },
            { value: 'entry_count', label: 'Entry count' },
            { value: 'text_length', label: 'Total length' },
          ]}
        />
        <ViewToggle mode={view} onChange={setView} />
      </div>

      {list.isLoading && <CardGridSkeleton view={view} count={12} variant="compact" />}
      {list.isError && <EmptyState title="Could not load lorebooks" hint={String(list.error)} />}
      {list.data && list.data.items.length === 0 && (
        <EmptyState
          title="No lorebooks found"
          hint="Drop world-info .json files into the lorebook watch folder, or import cards with embedded books."
        />
      )}

      <div className={`transition-opacity ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
        {view === 'list' ? (
          <ul className="space-y-2">
            {(list.data?.items ?? []).map((lb) => (
              <LorebookRow key={lb.id} lorebook={lb} />
            ))}
          </ul>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(list.data?.items ?? []).map((lb) => (
              <LorebookTile key={lb.id} lorebook={lb} />
            ))}
          </div>
        )}
      </div>

      {list.data && (
        <Pagination
          page={list.data.page}
          total={list.data.total}
          limit={list.data.limit}
          onPage={(p) => update({ page: String(p) })}
        />
      )}
    </div>
  );
}

function formatLength(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function CharacterLink({ lorebook: lb }: { lorebook: LorebookSummary }) {
  if (!lb.character) return null;
  return (
    <span className="text-xs text-ink-muted">
      from{' '}
      <Link
        to={`/characters/${lb.character.id}`}
        className="text-accent-deep underline-offset-2 hover:underline"
        onClick={(e) => e.stopPropagation()}
      >
        {lb.character.name}
      </Link>
    </span>
  );
}

function LorebookRow({ lorebook: lb }: { lorebook: LorebookSummary }) {
  return (
    <li>
      <Link to={`/lorebooks/${lb.id}`} className="m3-tile block px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display">{lb.name}</span>
          <Badge tone={lb.origin === 'standalone' ? 'accent' : 'neutral'}>{lb.origin}</Badge>
          <span className="text-xs text-ink-muted">{lb.entryCount} entries</span>
          <span className="text-xs text-ink-muted">{formatLength(lb.textLength)} chars</span>
          <CharacterLink lorebook={lb} />
          <span className="ml-auto text-xs text-ink-muted">updated {formatDate(lb.updatedAt)}</span>
        </div>
        {lb.snippet && (
          <p className="mt-1 line-clamp-2 text-xs">
            <Snippet text={lb.snippet} />
          </p>
        )}
      </Link>
    </li>
  );
}

function LorebookTile({ lorebook: lb }: { lorebook: LorebookSummary }) {
  return (
    <Link to={`/lorebooks/${lb.id}`} className="m3-tile flex flex-col gap-2 p-4">
      <span className="font-display leading-tight">{lb.name}</span>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={lb.origin === 'standalone' ? 'accent' : 'neutral'}>{lb.origin}</Badge>
        <span className="text-xs text-ink-muted">{lb.entryCount} entries</span>
        <span className="text-xs text-ink-muted">{formatLength(lb.textLength)} chars</span>
      </div>
      {lb.snippet && (
        <p className="line-clamp-3 text-xs">
          <Snippet text={lb.snippet} />
        </p>
      )}
      <div className="mt-auto flex items-center justify-between pt-1">
        <CharacterLink lorebook={lb} />
        <span className="text-[11px] text-ink-muted">updated {formatDate(lb.updatedAt)}</span>
      </div>
    </Link>
  );
}
