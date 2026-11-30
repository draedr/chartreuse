import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import type { ImportAction, KindProgress } from '@chartreuse/shared';
import { api } from '../api/client';
import { Badge, EmptyState, Section, formatDate } from '../components/ui';
import { Segmented } from '../components/filters';
import { Button, Icon, LinearProgress, toast } from '../components/m3';
import { BlockSkeleton, ImportLogSkeleton } from '../components/skeletons';

const ACTION_TONE: Record<ImportAction, 'accent' | 'neutral'> = {
  imported: 'accent',
  updated: 'accent',
  duplicate: 'neutral',
  quarantined: 'neutral',
  removed: 'neutral',
  error: 'neutral',
};

type KindFilter = 'both' | 'card' | 'lorebook';

const KIND_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'card', label: 'Character cards' },
  { value: 'lorebook', label: 'Lorebooks' },
];

function basename(p: string): string {
  return p.replaceAll('\\', '/').split('/').pop() ?? p;
}

export function ImportsPage() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const kindParam = params.get('kind');
  const kind: KindFilter = kindParam === 'card' || kindParam === 'lorebook' ? kindParam : 'both';
  const apiKind = kind === 'both' ? undefined : kind;

  const setKind = (next: KindFilter) => {
    const p = new URLSearchParams(params);
    if (next === 'both') p.delete('kind');
    else p.set('kind', next);
    setParams(p, { replace: true });
  };

  const status = useQuery({
    queryKey: ['import-status'],
    queryFn: api.importStatus,
    refetchInterval: (q) =>
      q.state.data && (q.state.data.card.active || q.state.data.lorebook.active) ? 1_000 : 2_000,
  });
  const importing = status.data?.card.active || status.data?.lorebook.active;

  const logParams = new URLSearchParams({ limit: '100' });
  if (apiKind) logParams.set('kind', apiKind);
  const log = useQuery({
    queryKey: ['imports', apiKind ?? 'both'],
    queryFn: () => api.imports(logParams),
    refetchInterval: importing ? 1_500 : 5_000,
    placeholderData: keepPreviousData,
  });
  const quarantine = useQuery({
    queryKey: ['quarantine', apiKind ?? 'both'],
    queryFn: () => api.quarantine(apiKind),
    refetchInterval: 5_000,
  });

  const rescan = useMutation({
    mutationFn: api.rescan,
    onSuccess: () => {
      toast('Rescan started');
      void queryClient.invalidateQueries({ queryKey: ['imports'] });
      void queryClient.invalidateQueries({ queryKey: ['import-status'] });
    },
  });
  const retry = useMutation({
    mutationFn: (id: number) => api.retryQuarantine(id),
    onSuccess: () => {
      toast('Retry queued');
      void queryClient.invalidateQueries({ queryKey: ['quarantine'] });
      void queryClient.invalidateQueries({ queryKey: ['imports'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="font-display text-2xl">Imports</h1>
        <Segmented label="Kind" options={KIND_OPTIONS} value={kind} onChange={setKind} />
        <div className="ml-auto">
          <Button variant="filled" icon="refresh" onClick={() => rescan.mutate()} disabled={rescan.isPending}>
            {rescan.isPending ? 'Rescanning…' : 'Rescan now'}
          </Button>
        </div>
      </div>

      {status.isLoading && (
        <div className="grid gap-3 sm:grid-cols-2">
          <BlockSkeleton className="h-20 w-full" />
          <BlockSkeleton className="h-20 w-full" />
        </div>
      )}
      {status.data && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(kind === 'both' || kind === 'card') && (
            <ProgressCard label="Character cards" progress={status.data.card} />
          )}
          {(kind === 'both' || kind === 'lorebook') && (
            <ProgressCard label="Lorebooks" progress={status.data.lorebook} />
          )}
        </div>
      )}

      {(quarantine.data?.length ?? 0) > 0 && (
        <section className="rounded-[var(--radius-xl-m3)] bg-danger-container/40 p-5">
          <h2 className="mb-2 font-display text-lg text-danger">Quarantine</h2>
          <ul className="space-y-2 text-sm">
            {quarantine.data!.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-xs" title={row.path}>
                  {basename(row.path)}
                </span>
                <Badge>{row.kind}</Badge>
                <span className="min-w-0 flex-1 truncate text-xs text-danger" title={row.error ?? ''}>
                  {row.error}
                </span>
                <Button
                  variant="tonal"
                  size="extra-small"
                  icon="refresh"
                  onClick={() => retry.mutate(row.id)}
                >
                  Retry
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-display text-lg">Activity log</h2>
        {log.isLoading && (
          <Section as="div" className="p-0">
            <ImportLogSkeleton rows={10} />
          </Section>
        )}
        {log.data && log.data.items.length === 0 && (
          <EmptyState
            title="Nothing imported yet"
            hint="Drop character cards or lorebooks into the watch folders — they show up here automatically."
          />
        )}
        {log.data && log.data.items.length > 0 && (
          <div className="overflow-x-auto rounded-[var(--radius-xl-m3)] bg-surface">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs font-medium text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-normal">time</th>
                  <th className="px-3 py-2 font-normal">kind</th>
                  <th className="px-3 py-2 font-normal">action</th>
                  <th className="px-3 py-2 font-normal">file</th>
                  <th className="px-3 py-2 font-normal">detail</th>
                </tr>
              </thead>
              <tbody>
                {log.data.items.map((row) => (
                  <tr key={row.id} className="border-t border-line">
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-ink-muted">
                      {formatDate(row.at)}
                    </td>
                    <td className="px-3 py-2 text-xs text-ink-muted">
                      <span className="inline-flex items-center gap-1 [--m3e-icon-size:16px]">
                        <Icon name={row.kind === 'card' ? 'image' : 'menu_book'} />
                        {row.kind}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={ACTION_TONE[row.action]}>{row.action}</Badge>
                    </td>
                    <td className="max-w-48 truncate px-3 py-2 font-mono text-xs" title={row.path}>
                      {basename(row.path)}
                    </td>
                    <td className="max-w-64 truncate px-3 py-2 text-xs text-ink-muted">
                      {row.entityType && row.entityId !== null ? (
                        <Link
                          to={
                            row.entityType === 'character'
                              ? `/characters/${row.entityId}`
                              : `/lorebooks/${row.entityId}`
                          }
                          className="text-accent-deep underline-offset-2 hover:underline"
                        >
                          {row.detail}
                        </Link>
                      ) : (
                        row.detail
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function ProgressCard({ label, progress }: { label: string; progress: KindProgress }) {
  const pct =
    progress.total > 0 ? Math.round((progress.processed / progress.total) * 100) : 0;
  return (
    <div className="rounded-[var(--radius-xl-m3)] bg-surface p-4">
      <div className="flex items-center justify-between text-sm">
        <span className="font-display">{label}</span>
        {progress.active ? (
          <span className="text-accent-deep">
            importing {progress.processed} / {progress.total}
          </span>
        ) : (
          <span className="text-xs text-ink-muted">
            {progress.watching ? 'watching for new files' : 'watcher paused'}
            {progress.total > 0 && ` · last batch: ${progress.total} file(s)`}
          </span>
        )}
      </div>
      {progress.active && (
        <>
          <LinearProgress value={pct} className="mt-3 block w-full" />
          <p className="mt-1.5 text-xs text-ink-muted">
            found {progress.total} file(s) — watching is paused until the batch finishes
          </p>
        </>
      )}
    </div>
  );
}
