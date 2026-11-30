import { useEffect, useState, type ReactNode } from 'react';
import { M3eFilterChip } from '@m3e/react/chips';
import { Icon, IconButton, Segmented, TextField } from './m3';

/** Renders server snippets: control-char marker spans (0x01/0x02) become highlighted marks. */
export function Snippet({ text, className = '' }: { text: string; className?: string }) {
  const nodes: ReactNode[] = [];
  const re = new RegExp(String.fromCharCode(1) + '([^]*?)' + String.fromCharCode(2), 'g');
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    nodes.push(
      <mark key={i++} className="snippet-mark">
        {m[1]}
      </mark>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <span className={`text-ink-muted ${className}`}>{nodes}</span>;
}

/** Localized short date-time for ISO / SQL timestamps (falls back to the raw string). */
export function formatDate(value: string): string {
  const d = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Tag chip: a static M3 chip, or a filter chip when clickable. */
export function TagChip({
  tag,
  active = false,
  onClick,
}: {
  tag: string;
  active?: boolean;
  onClick?: () => void;
}) {
  if (!onClick) {
    // Static chips are plain spans styled to the M3 chip spec: lists render
    // hundreds of them (lorebook keys), which is too many web components.
    return <span className="m3-chip">{tag}</span>;
  }
  return (
    <M3eFilterChip className="density-3" selected={active} onClick={onClick}>
      {tag}
    </M3eFilterChip>
  );
}

/** Small uppercase status label (tonal for accent). */
export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'accent' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide ${
        tone === 'accent'
          ? 'bg-primary-container text-on-primary-container'
          : 'bg-surface-3 text-ink-muted'
      }`}
    >
      {children}
    </span>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-[var(--radius-xl-m3)] bg-surface p-10 text-center">
      <p className="font-display text-lg text-ink">{title}</p>
      {hint && <p className="mt-2 text-sm text-ink-muted">{hint}</p>}
    </div>
  );
}

export function Pagination({
  page,
  total,
  limit,
  onPage,
}: {
  page: number;
  total: number;
  limit: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <nav className="mt-6 flex items-center justify-center gap-2 text-sm" aria-label="Pagination">
      <IconButton
        icon="chevron_left"
        label="Previous page"
        variant="tonal"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      />
      <span className="px-2 text-ink-muted">
        Page {page} of {pages} · {total} total
      </span>
      <IconButton
        icon="chevron_right"
        label="Next page"
        variant="tonal"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      />
    </nav>
  );
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'Search…',
  autoFocus = false,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  // Debounce keystrokes before pushing upstream (URL params / queries).
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (local !== value) onChange(local);
    }, 300);
    return () => clearTimeout(t);
  }, [local, value, onChange]);

  return (
    <TextField
      type="search"
      value={local}
      onChange={setLocal}
      placeholder={placeholder}
      autoFocus={autoFocus}
      prefixIcon="search"
      dense
      className="w-full"
    />
  );
}

export function Monogram({ name, className = '' }: { name: string; className?: string }) {
  const letter = (name.trim()[0] ?? '?').toUpperCase();
  return (
    <div
      className={`flex items-center justify-center bg-primary-container text-on-primary-container ${className}`}
    >
      <span className="font-display text-5xl">{letter}</span>
    </div>
  );
}

/** Readable text color (near-black or white) for an arbitrary #rrggbb background. */
export function contrastText(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
  return luminance > 0.45 ? '#1a1a18' : '#ffffff';
}

/** Colored persona-group chip (runtime colors can't come from Tailwind classes). */
export function GroupChip({
  name,
  color,
  dot = false,
  onClick,
  active = false,
}: {
  name: string;
  color: string;
  /** Render as a small color dot with a title instead of a full chip. */
  dot?: boolean;
  onClick?: () => void;
  active?: boolean;
}) {
  if (dot) {
    return (
      <span
        title={name}
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
    );
  }
  const style = { backgroundColor: color, color: contrastText(color) };
  const cls = `inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-medium transition-shadow ${
    active ? 'ring-2 ring-accent ring-offset-2 ring-offset-paper' : ''
  }`;
  if (!onClick) {
    return (
      <span className={cls} style={style}>
        {name}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${cls} cursor-pointer hover:shadow-md`}
      style={style}
      aria-pressed={active}
    >
      {active && <Icon name="check" className="[--m3e-icon-size:16px]" />}
      {name}
    </button>
  );
}

export type ViewMode = 'grid' | 'list';

/** Grid/list preference, persisted per page. */
export function useViewMode(storageKey: string, fallback: ViewMode = 'grid'): [ViewMode, (v: ViewMode) => void] {
  const [mode, setMode] = useState<ViewMode>(() => {
    const stored = localStorage.getItem(storageKey);
    return stored === 'grid' || stored === 'list' ? stored : fallback;
  });
  const set = (v: ViewMode) => {
    setMode(v);
    localStorage.setItem(storageKey, v);
  };
  return [mode, set];
}

export function ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (v: ViewMode) => void }) {
  return (
    <Segmented<ViewMode>
      label="View mode"
      value={mode}
      onChange={onChange}
      options={[
        { value: 'grid', icon: 'grid_view', title: 'Grid view' },
        { value: 'list', icon: 'view_list', title: 'List view' },
      ]}
    />
  );
}

/** M3 surface section (replaces the bordered `rounded-card` boxes). */
export function Section({
  children,
  className = '',
  as: As = 'section',
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'aside';
}) {
  return <As className={`rounded-[var(--radius-xl-m3)] bg-surface p-5 ${className}`}>{children}</As>;
}
