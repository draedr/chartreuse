import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import type { PersonaGroupWithCount, PersonaSummary } from '@chartreuse/shared';
import { api, personaAvatarUrl } from '../api/client';
import {
  contrastText,
  EmptyState,
  GroupChip,
  Monogram,
  Pagination,
  SearchBar,
} from '../components/ui';
import { Segmented } from '../components/filters';
import { Button, Dialog, IconButton, LinkButton, Select, TextField } from '../components/m3';
import { CardGridSkeleton, RowsSkeleton } from '../components/skeletons';

type ShowMode = 'both' | 'personas' | 'groups';

export function PersonasPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const groupId = params.get('group_id');
  const sort = params.get('sort') ?? '';
  const page = Number(params.get('page') ?? '1');
  const showParam = params.get('show');
  const show: ShowMode = showParam === 'personas' || showParam === 'groups' ? showParam : 'both';
  const [showGroupManager, setShowGroupManager] = useState(false);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const queryParams = new URLSearchParams();
  if (q) queryParams.set('q', q);
  if (groupId) queryParams.set('group_id', groupId);
  if (sort) queryParams.set('sort', sort);
  queryParams.set('page', String(page));
  queryParams.set('limit', '24');

  const wantPersonas = show !== 'groups';
  const list = useQuery({
    queryKey: ['personas', queryParams.toString()],
    queryFn: () => api.personas(queryParams),
    enabled: wantPersonas,
    placeholderData: keepPreviousData,
  });
  const groups = useQuery({ queryKey: ['persona-groups'], queryFn: api.personaGroups });

  // Group folders show in the grid unless searching, inside a group, or personas-only.
  const showFolders = show !== 'personas' && !q && !groupId;
  const activeGroup = groupId
    ? (groups.data ?? []).find((g) => String(g.id) === groupId)
    : undefined;

  return (
    <div>
      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl">Personas</h1>
          <div className="min-w-56 flex-1">
            <SearchBar
              value={q}
              onChange={(v) => update({ q: v || null })}
              placeholder="Search persona names and descriptions…"
            />
          </div>
          <Select
            label="Sort by"
            className="w-40"
            value={sort}
            onChange={(v) => update({ sort: v || null })}
            options={[
              { value: '', label: 'Name' },
              { value: 'created_at', label: 'Created' },
              { value: 'updated_at', label: 'Updated' },
            ]}
          />
          <Segmented
            label="Show"
            options={[
              { value: 'both' as ShowMode, label: 'All' },
              { value: 'personas' as ShowMode, label: 'Personas' },
              { value: 'groups' as ShowMode, label: 'Groups' },
            ]}
            value={show}
            onChange={(v) => update({ show: v === 'both' ? null : v })}
          />
          <Button variant="outlined" icon="palette" onClick={() => setShowGroupManager(true)}>
            Manage groups
          </Button>
          <LinkButton to="/personas/new" variant="filled" icon="add">
            New persona
          </LinkButton>
        </div>

        {activeGroup && (
          <div className="flex items-center gap-2 text-sm">
            <Button variant="text" icon="arrow_back" onClick={() => update({ group_id: null })}>
              All personas
            </Button>
            <span className="text-ink-muted">Inside group:</span>
            <GroupChip name={activeGroup.name} color={activeGroup.color} />
          </div>
        )}
      </div>

      {/* group folders, part of the grid */}
      {showFolders && (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {(groups.data ?? []).map((g) => (
              <GroupFolderTile key={g.id} group={g} onOpen={() => update({ group_id: String(g.id) })} />
            ))}
          </div>
          {(groups.data?.length ?? 0) === 0 && show === 'groups' && (
            <EmptyState title="No groups yet" hint="Create one with the Manage groups button." />
          )}
          {show === 'both' && (
            <hr className="my-5 border-line" />
          )}
        </>
      )}

      {wantPersonas && (
        <>
          {list.isLoading && <CardGridSkeleton view="grid" count={10} />}
          {list.isError && <EmptyState title="Could not load personas" hint={String(list.error)} />}
          {list.data && list.data.items.length === 0 && (
            <EmptyState
              title={activeGroup ? 'No personas in this group' : 'No personas yet'}
              hint={activeGroup ? undefined : 'Create your first persona with the New persona button.'}
            />
          )}

          <div
            className={`grid grid-cols-2 gap-4 transition-opacity sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 ${
              list.isPlaceholderData ? 'opacity-60' : ''
            }`}
          >
            {(list.data?.items ?? []).map((p) => (
              <PersonaTile key={p.id} persona={p} />
            ))}
          </div>

          {list.data && (
            <Pagination
              page={list.data.page}
              total={list.data.total}
              limit={list.data.limit}
              onPage={(p) => update({ page: String(p) })}
            />
          )}
        </>
      )}

      {showGroupManager && <GroupManagerModal onClose={() => setShowGroupManager(false)} />}
    </div>
  );
}

/** Rough plain-text rendering of a markdown snippet for tile previews. */
function stripMarkdown(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A persona group rendered as a folder-style tile in the grid. */
function GroupFolderTile({
  group,
  onOpen,
}: {
  group: PersonaGroupWithCount;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="m3-tile group overflow-hidden text-left"
    >
      <div
        className="flex aspect-square items-center justify-center"
        style={{ backgroundColor: `${group.color}22` }}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-1/2 w-1/2 transition-transform duration-300 group-hover:scale-[1.06]"
          fill={group.color}
          aria-hidden
        >
          <path d="M3 6a2 2 0 0 1 2-2h4.2a2 2 0 0 1 1.4.6L12 6h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z" />
        </svg>
      </div>
      <div className="space-y-1.5 p-3">
        <p className="font-display leading-tight">{group.name}</p>
        <span
          className="inline-block rounded-full px-2 py-0.5 text-[11px]"
          style={{ backgroundColor: group.color, color: contrastText(group.color) }}
        >
          {group.personaCount} persona{group.personaCount === 1 ? '' : 's'}
        </span>
      </div>
    </button>
  );
}

function PersonaTile({ persona: p }: { persona: PersonaSummary }) {
  return (
    <Link
      to={`/personas/${p.id}`}
      className="m3-tile group overflow-hidden"
    >
      <div className="aspect-square overflow-hidden bg-surface-2">
        {p.hasAvatar ? (
          <img
            src={personaAvatarUrl(p.id, p.updatedAt)}
            alt={p.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <Monogram name={p.name} className="h-full w-full" />
        )}
      </div>
      <div className="space-y-1.5 p-3">
        <p className="font-display leading-tight">{p.name}</p>
        {p.subtitle.trim() ? (
          <p className="line-clamp-2 text-xs text-ink-muted">{p.subtitle}</p>
        ) : (
          p.descriptionSnippet.trim() && (
            <p className="line-clamp-2 text-xs text-ink-muted">
              {stripMarkdown(p.descriptionSnippet)}
            </p>
          )
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          {p.group && <GroupChip name={p.group.name} color={p.group.color} />}
          <span className="text-[11px] text-ink-muted">
            {p.characterCount} character{p.characterCount === 1 ? '' : 's'}
          </span>
        </div>
      </div>
    </Link>
  );
}

function GroupManagerModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const groups = useQuery({ queryKey: ['persona-groups'], queryFn: api.personaGroups });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['persona-groups'] });
    void queryClient.invalidateQueries({ queryKey: ['personas'] });
  };
  const create = useMutation({
    mutationFn: (body: { name: string; color: string }) => api.createPersonaGroup(body),
    onSuccess: invalidate,
  });
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#d97757');

  const add = () => {
    if (!newName.trim()) return;
    create.mutate({ name: newName.trim(), color: newColor });
    setNewName('');
  };

  return (
    <Dialog header="Persona groups" onClose={onClose}>
      <div className="max-h-[60vh] space-y-3 overflow-y-auto py-1">
        {groups.isLoading && <RowsSkeleton rows={3} />}
        {(groups.data ?? []).map((g) => (
          <GroupRow key={g.id} group={g} onChanged={invalidate} />
        ))}
        {groups.data && groups.data.length === 0 && (
          <p className="text-sm text-ink-muted">No groups yet — create one below.</p>
        )}
      </div>
      <div className="mt-4 flex items-center gap-2 border-t border-line pt-4">
        <ColorWell value={newColor} onChange={setNewColor} title="Group color" />
        <TextField
          value={newName}
          onChange={setNewName}
          placeholder="New group name…"
          onEnter={add}
          dense
          className="flex-1"
        />
        <Button variant="filled" icon="add" disabled={!newName.trim() || create.isPending} onClick={add}>
          Add
        </Button>
      </div>
    </Dialog>
  );
}

/** Native color picker styled as an M3 swatch. */
function ColorWell({
  value,
  onChange,
  title,
}: {
  value: string;
  onChange: (v: string) => void;
  title: string;
}) {
  return (
    <label
      title={title}
      className="relative h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-line"
      style={{ backgroundColor: value }}
    >
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={title}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  );
}

function GroupRow({
  group,
  onChanged,
}: {
  group: PersonaGroupWithCount;
  onChanged: () => void;
}) {
  const [name, setName] = useState(group.name);
  const [color, setColor] = useState(group.color);
  const dirty = name.trim() !== group.name || color.toLowerCase() !== group.color;

  const save = useMutation({
    mutationFn: () => api.updatePersonaGroup(group.id, { name: name.trim(), color }),
    onSuccess: onChanged,
  });
  const remove = useMutation({
    mutationFn: () => api.deletePersonaGroup(group.id),
    onSuccess: onChanged,
  });

  return (
    <div className="flex items-center gap-2">
      <ColorWell value={color} onChange={setColor} title="Group color" />
      <TextField value={name} onChange={setName} dense className="flex-1" placeholder="Group name" />
      <span className="w-16 text-right text-xs text-ink-muted">
        {group.personaCount} persona{group.personaCount === 1 ? '' : 's'}
      </span>
      <IconButton
        icon="check"
        label="Save group"
        variant="tonal"
        disabled={!dirty || !name.trim() || save.isPending}
        onClick={() => save.mutate()}
      />
      <IconButton
        icon="delete"
        label="Delete group"
        className="danger-icon"
        onClick={() => {
          if (
            confirm(
              `Delete group "${group.name}"? Its ${group.personaCount} persona(s) keep working, just ungrouped.`,
            )
          ) {
            remove.mutate();
          }
        }}
      />
    </div>
  );
}
