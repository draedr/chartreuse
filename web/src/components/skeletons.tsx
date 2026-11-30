/**
 * Page-shaped loading placeholders (M3 skeletons). Each mirrors the layout of
 * the content it stands in for, so nothing shifts when data arrives. Shown on
 * first load only — refetches keep the previous data on screen.
 */
import type { ViewMode } from './ui';
import { Skeleton } from './m3';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** A single text-line placeholder. */
export function LineSkeleton({ className = 'h-3 w-full' }: { className?: string }) {
  return (
    <Skeleton className="block">
      <div className={className} />
    </Skeleton>
  );
}

/** Block placeholder with explicit size classes. */
export function BlockSkeleton({
  className,
  shape = 'rounded',
}: {
  className: string;
  shape?: 'rounded' | 'circular' | 'square';
}) {
  return (
    <Skeleton shape={shape} className="block">
      <div className={className} />
    </Skeleton>
  );
}

/** Grid of portrait tiles / list of rows (Library, Lorebooks, Personas). */
export function CardGridSkeleton({
  view,
  count,
  variant = 'portrait',
}: {
  view: ViewMode;
  count: number;
  /** portrait: 2:3 card art (characters) · compact: text tiles (lorebooks/personas). */
  variant?: 'portrait' | 'compact';
}) {
  if (view === 'list') {
    return (
      <ul className="space-y-2" aria-busy="true" aria-label="Loading">
        {range(Math.min(count, 10)).map((i) => (
          <li key={i} className="flex items-center gap-4 rounded-[var(--radius-card)] bg-surface px-4 py-3">
            <BlockSkeleton className={variant === 'portrait' ? 'h-16 w-12' : 'h-10 w-10'} />
            <div className="flex-1 space-y-2">
              <LineSkeleton className="h-4 w-1/3" />
              <LineSkeleton className="h-3 w-1/2" />
            </div>
            <div className="hidden gap-1 sm:flex">
              <BlockSkeleton className="h-6 w-14" />
              <BlockSkeleton className="h-6 w-12" />
            </div>
          </li>
        ))}
      </ul>
    );
  }
  if (variant === 'compact') {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
        {range(count).map((i) => (
          <div key={i} className="space-y-3 rounded-[var(--radius-card)] bg-surface p-4">
            <div className="flex items-center gap-3">
              <BlockSkeleton className="h-12 w-12" shape="circular" />
              <div className="flex-1 space-y-2">
                <LineSkeleton className="h-4 w-2/3" />
                <LineSkeleton className="h-3 w-1/3" />
              </div>
            </div>
            <LineSkeleton className="h-3 w-full" />
            <LineSkeleton className="h-3 w-4/5" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div
      className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
      aria-busy="true"
      aria-label="Loading"
    >
      {range(count).map((i) => (
        <div key={i} className="overflow-hidden rounded-[var(--radius-card)] bg-surface">
          <Skeleton shape="square" className="block">
            <div className="aspect-[2/3] w-full" />
          </Skeleton>
          <div className="space-y-2 p-3">
            <LineSkeleton className="h-4 w-3/4" />
            <LineSkeleton className="h-3 w-1/2" />
            <div className="flex gap-1 pt-1">
              <BlockSkeleton className="h-6 w-12" />
              <BlockSkeleton className="h-6 w-10" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Character detail: avatar column + title, tags and field sections. */
export function CharacterDetailSkeleton() {
  return (
    <div className="grid gap-8 md:grid-cols-[18rem_1fr]" aria-busy="true" aria-label="Loading">
      <div className="space-y-4">
        <BlockSkeleton className="aspect-[2/3] w-full" />
        <div className="flex gap-2">
          <BlockSkeleton className="h-10 flex-1" />
          <BlockSkeleton className="h-10 flex-1" />
        </div>
        <BlockSkeleton className="h-28 w-full" />
      </div>
      <div className="space-y-6">
        <div className="space-y-3">
          <LineSkeleton className="h-8 w-2/3" />
          <LineSkeleton className="h-4 w-1/3" />
          <div className="flex gap-2">
            {range(4).map((i) => (
              <BlockSkeleton key={i} className="h-7 w-16" />
            ))}
          </div>
        </div>
        {range(3).map((i) => (
          <div key={i} className="space-y-2 rounded-[var(--radius-xl-m3)] bg-surface p-5">
            <LineSkeleton className="h-4 w-32" />
            <LineSkeleton className="h-3 w-full" />
            <LineSkeleton className="h-3 w-full" />
            <LineSkeleton className="h-3 w-5/6" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Lorebook detail: header + entry cards. */
export function LorebookDetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-3">
        <LineSkeleton className="h-8 w-1/2" />
        <LineSkeleton className="h-4 w-1/3" />
        <div className="flex gap-2">
          <BlockSkeleton className="h-10 w-32" />
          <BlockSkeleton className="h-10 w-24" />
        </div>
      </div>
      <BlockSkeleton className="h-10 w-full" />
      {range(6).map((i) => (
        <div key={i} className="space-y-2 rounded-[var(--radius-card)] bg-surface p-4">
          <div className="flex gap-2">
            <BlockSkeleton className="h-6 w-20" />
            <BlockSkeleton className="h-6 w-16" />
          </div>
          <LineSkeleton className="h-3 w-full" />
          <LineSkeleton className="h-3 w-3/4" />
        </div>
      ))}
    </div>
  );
}

/** Persona editor: avatar + fields + editor area. */
export function PersonaEditorSkeleton() {
  return (
    <div className="grid gap-6 md:grid-cols-[14rem_1fr]" aria-busy="true" aria-label="Loading">
      <div className="space-y-3">
        <BlockSkeleton className="aspect-square w-full" />
        <BlockSkeleton className="h-10 w-full" />
      </div>
      <div className="space-y-4">
        <BlockSkeleton className="h-14 w-full" />
        <BlockSkeleton className="h-14 w-full" />
        <BlockSkeleton className="h-14 w-1/2" />
        <BlockSkeleton className="h-72 w-full" />
      </div>
    </div>
  );
}

/** Chat transcript: alternating message bubbles. */
export function ChatViewSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <LineSkeleton className="h-7 w-1/3" />
      {range(6).map((i) => {
        const user = i % 2 === 1;
        return (
          <div key={i} className={`flex ${user ? 'justify-end' : 'justify-start'}`}>
            <div className={`space-y-2 rounded-[var(--radius-xl-m3)] bg-surface p-4 ${user ? 'w-1/2' : 'w-3/4'}`}>
              <LineSkeleton className="h-3 w-24" />
              <LineSkeleton className="h-3 w-full" />
              <LineSkeleton className="h-3 w-5/6" />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Imports page: progress cards + log rows. */
export function ImportLogSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <ul className="divide-y divide-line" aria-busy="true" aria-label="Loading">
      {range(rows).map((i) => (
        <li key={i} className="flex items-center gap-4 px-4 py-3">
          <LineSkeleton className="h-3 w-28" />
          <BlockSkeleton className="h-5 w-20" />
          <LineSkeleton className="h-3 flex-1" />
        </li>
      ))}
    </ul>
  );
}

/** Settings page: counters + sections. */
export function SettingsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="grid grid-cols-3 gap-3">
        {range(3).map((i) => (
          <BlockSkeleton key={i} className="h-20 w-full" />
        ))}
      </div>
      <BlockSkeleton className="h-80 w-full" />
    </div>
  );
}

/** Generic stacked rows for small panels (persona links, chats, quarantine). */
export function RowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading">
      {range(rows).map((i) => (
        <BlockSkeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}
