import { useEffect, useRef, useState } from 'react';
import type { TagCount } from '@chartreuse/shared';
import { M3eInputChip } from '@m3e/react/chips';
import { M3eMenu, M3eMenuItemCheckbox, M3eMenuItem } from '@m3e/react/menu';
import { Button, TextField } from './m3';

export { Segmented } from './m3';

/** Autocomplete input: type to filter known tags, pick via click/Enter. */
export function TagSuggest({
  options,
  taken,
  onAdd,
  placeholder,
}: {
  options: TagCount[];
  /** Tags already used (in either list) — hidden from suggestions. */
  taken: string[];
  onAdd: (tag: string) => void;
  placeholder: string;
}) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  const needle = text.trim().toLowerCase();
  const matches = options
    .filter((t) => !taken.includes(t.name))
    .filter((t) => !needle || t.name.toLowerCase().includes(needle))
    .slice(0, 8);

  const pick = (tag: string) => {
    onAdd(tag);
    setText('');
    setOpen(false);
    setActive(0);
  };

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <div
      ref={wrapRef}
      className="relative"
      onFocus={() => setOpen(true)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActive((a) => Math.min(a + 1, matches.length - 1));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActive((a) => Math.max(a - 1, 0));
        } else if (e.key === 'Escape') {
          setOpen(false);
        }
      }}
    >
      <TextField
        value={text}
        dense
        className="w-full"
        placeholder={placeholder}
        onChange={(v) => {
          setText(v);
          setOpen(true);
          setActive(0);
        }}
        onEnter={() => {
          const m = matches[active] ?? matches[0];
          if (m) pick(m.name);
        }}
      />
      {open && matches.length > 0 && (
        // Hand-built M3 menu surface: m3e-menu needs an imperative anchor, and
        // this list must stay open while the input keeps focus.
        <ul
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-[var(--radius-card)] bg-surface-3 py-2 shadow-lg shadow-black/20"
        >
          {matches.map((t, i) => (
            <li key={t.name} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(t.name);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-center justify-between px-4 py-2 text-left text-sm ${
                  i === active ? 'bg-accent/10' : ''
                }`}
              >
                <span>{t.name}</span>
                <span className="text-xs text-ink-muted">{t.count}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Removable tag pill (M3 input chip). `excluded` renders the "not:" variant. */
export function RemovablePill({
  tag,
  excluded = false,
  onRemove,
}: {
  tag: string;
  excluded?: boolean;
  onRemove: () => void;
}) {
  return (
    <M3eInputChip
      removable
      removeLabel={`Remove ${tag}`}
      className={`density-3 ${excluded ? 'excluded-chip' : ''}`}
      onRemove={onRemove}
    >
      {excluded ? `not: ${tag}` : tag}
    </M3eInputChip>
  );
}

/** Menu with checkboxes selecting which columns fulltext search applies to. */
export function FieldsDropdown({
  allFields,
  selected,
  onChange,
}: {
  allFields: readonly string[];
  selected: string[];
  onChange: (fields: string[]) => void;
}) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLElement & { show: (t: HTMLElement) => Promise<void> }>(null);

  const toggle = (f: string) => {
    onChange(selected.includes(f) ? selected.filter((x) => x !== f) : [...selected, f]);
  };

  return (
    <>
      <span ref={triggerRef} className="inline-block">
        <Button
          variant="outlined"
          icon="tune"
          onClick={() => triggerRef.current && void menuRef.current?.show(triggerRef.current)}
        >
          {selected.length === 0 ? 'All fields' : `${selected.length} field(s)`}
        </Button>
      </span>
      <M3eMenu ref={menuRef as never}>
        {allFields.map((f) => (
          <M3eMenuItemCheckbox
            key={f}
            checked={selected.includes(f)}
            onClick={(e: Event) => {
              e.preventDefault();
              toggle(f);
            }}
          >
            {f.replaceAll('_', ' ')}
          </M3eMenuItemCheckbox>
        ))}
        {selected.length > 0 && (
          <M3eMenuItem onClick={() => onChange([])}>Reset (search all fields)</M3eMenuItem>
        )}
      </M3eMenu>
    </>
  );
}

/** Number input that commits on blur/Enter (avoids a refetch per keystroke). */
export function CommitNumberInput({
  value,
  onCommit,
  placeholder,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder: string;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  const commit = () => {
    const clean = local.trim() === '' ? '' : String(Math.max(0, Number(local) || 0));
    setLocal(clean);
    if (clean !== value) onCommit(clean);
  };
  return (
    <TextField
      type="number"
      min={0}
      value={local}
      placeholder={placeholder}
      onChange={setLocal}
      onBlur={commit}
      onEnter={commit}
      dense
      className="w-32"
    />
  );
}
