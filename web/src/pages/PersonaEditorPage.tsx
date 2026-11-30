import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import type { PersonaDetail } from '@chartreuse/shared';
import { api, personaAvatarUrl } from '../api/client';
import { EmptyState, Monogram, Section } from '../components/ui';
import { RemovablePill } from '../components/filters';
import { MarkdownEditor } from '../components/MarkdownEditor';
import { Button, LinkButton, Select, TextField, toast } from '../components/m3';
import { PersonaEditorSkeleton } from '../components/skeletons';

interface CharacterRef {
  id: number;
  name: string;
}

const NEW_GROUP = '__new__';

export function PersonaEditorPage() {
  const { id } = useParams();
  const isCreate = id === undefined;
  const personaId = isCreate ? null : Number(id);

  const detail = useQuery({
    queryKey: ['persona', personaId],
    queryFn: () => api.persona(personaId!),
    enabled: personaId !== null,
  });

  if (!isCreate && detail.isLoading) {
    return (
      <div className="space-y-4">
        <BackLink />
        <PersonaEditorSkeleton />
      </div>
    );
  }
  if (!isCreate && (detail.isError || !detail.data)) {
    return <EmptyState title="Persona not found" hint={String(detail.error ?? '')} />;
  }
  // key remounts the form when navigating between personas
  return <PersonaForm key={personaId ?? 'new'} persona={detail.data ?? null} />;
}

function BackLink() {
  return (
    <div className="mb-2">
      <LinkButton to="/personas" variant="text" icon="arrow_back">
        Back to personas
      </LinkButton>
    </div>
  );
}

function PersonaForm({ persona }: { persona: PersonaDetail | null }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(persona?.name ?? '');
  const [subtitle, setSubtitle] = useState(persona?.subtitle ?? '');
  const [description, setDescription] = useState(persona?.description ?? '');
  const [groupId, setGroupId] = useState<number | null>(persona?.group?.id ?? null);
  const [characters, setCharacters] = useState<CharacterRef[]>(persona?.characters ?? []);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  const groups = useQuery({ queryKey: ['persona-groups'], queryFn: api.personaGroups });
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupColor, setNewGroupColor] = useState('#d97757');
  const createGroup = useMutation({
    mutationFn: () => api.createPersonaGroup({ name: newGroupName.trim(), color: newGroupColor }),
    onSuccess: (g) => {
      void queryClient.invalidateQueries({ queryKey: ['persona-groups'] });
      setGroupId(g.id);
      setNewGroupOpen(false);
      setNewGroupName('');
    },
  });

  useEffect(() => () => {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        name: name.trim(),
        subtitle: subtitle.trim(),
        description,
        groupId,
        characterIds: characters.map((c) => c.id),
      };
      const saved = persona
        ? await api.updatePersona(persona.id, body)
        : await api.createPersona(body);
      if (avatarFile) await api.putPersonaAvatar(saved.id, avatarFile);
      return saved;
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['personas'] });
      void queryClient.invalidateQueries({ queryKey: ['persona', saved.id] });
      void queryClient.invalidateQueries({ queryKey: ['persona-groups'] });
      if (persona) toast('Persona saved');
      else navigate(`/personas/${saved.id}`, { replace: true });
    },
    onError: (err) => toast(`Save failed: ${err instanceof Error ? err.message : String(err)}`),
  });

  const remove = useMutation({
    mutationFn: () => api.deletePersona(persona!.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['personas'] });
      toast('Persona deleted');
      navigate('/personas');
    },
  });

  const existingAvatar =
    persona?.hasAvatar && !avatarPreview ? personaAvatarUrl(persona.id, persona.updatedAt) : null;

  return (
    <div className="space-y-4">
      <BackLink />
      <div className="grid gap-6 md:grid-cols-[260px_1fr]">
        <aside className="space-y-4">
          <div className="overflow-hidden rounded-[var(--radius-xl-m3)] bg-surface">
            {avatarPreview ? (
              <img src={avatarPreview} alt="avatar preview" className="aspect-square w-full object-cover" />
            ) : existingAvatar ? (
              <img src={existingAvatar} alt={persona!.name} className="aspect-square w-full object-cover" />
            ) : (
              <Monogram name={name || '?'} className="aspect-square w-full" />
            )}
          </div>
          <Button variant="tonal" icon="image" className="w-full" onClick={() => fileInput.current?.click()}>
            {avatarFile ? `PNG ready: ${avatarFile.name}` : 'Choose avatar PNG…'}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="image/png"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              setAvatarFile(file);
              setAvatarPreview(file ? URL.createObjectURL(file) : null);
            }}
          />
          {avatarFile && <p className="text-xs text-ink-muted">Uploaded when you save.</p>}

          <Section as="div" className="space-y-2 p-4">
            <Select
              label="Group"
              className="w-full"
              value={newGroupOpen ? NEW_GROUP : groupId === null ? '' : String(groupId)}
              onChange={(v) => {
                if (v === NEW_GROUP) {
                  setNewGroupOpen(true);
                } else {
                  setNewGroupOpen(false);
                  setGroupId(v === '' ? null : Number(v));
                }
              }}
              options={[
                { value: '', label: 'No group' },
                ...(groups.data ?? []).map((g) => ({ value: String(g.id), label: g.name })),
                { value: NEW_GROUP, label: '+ New group…' },
              ]}
            />
            {newGroupOpen && (
              <div className="flex items-center gap-1.5 pt-1">
                <label
                  title="Group color"
                  className="relative h-9 w-9 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-line"
                  style={{ backgroundColor: newGroupColor }}
                >
                  <input
                    type="color"
                    value={newGroupColor}
                    aria-label="Group color"
                    onChange={(e) => setNewGroupColor(e.target.value)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>
                <TextField
                  value={newGroupName}
                  onChange={setNewGroupName}
                  placeholder="Group name…"
                  onEnter={() => newGroupName.trim() && createGroup.mutate()}
                  dense
                  className="min-w-0 flex-1"
                />
                <Button
                  variant="filled"
                  size="extra-small"
                  disabled={!newGroupName.trim() || createGroup.isPending}
                  onClick={() => createGroup.mutate()}
                >
                  Add
                </Button>
              </div>
            )}
          </Section>

          <div className="flex gap-2">
            <Button
              variant="filled"
              icon="check"
              className="flex-1"
              disabled={!name.trim() || save.isPending}
              onClick={() => save.mutate()}
            >
              {save.isPending ? 'Saving…' : persona ? 'Save' : 'Create persona'}
            </Button>
            {persona && (
              <Button
                variant="outlined"
                icon="delete"
                className="danger-button"
                onClick={() => {
                  if (confirm(`Delete persona "${persona.name}"?`)) remove.mutate();
                }}
              >
                Delete
              </Button>
            )}
          </div>
        </aside>

        <section className="min-w-0 space-y-4">
          <TextField
            label="Persona name"
            value={name}
            onChange={setName}
            className="w-full"
            inputClassName="font-display text-xl"
          />
          <TextField
            label="Subtitle"
            value={subtitle}
            onChange={setSubtitle}
            placeholder="Shown under the name…"
            className="w-full"
          />

          {/* existing personas open on the rendered preview; new ones start writing */}
          <MarkdownEditor
            value={description}
            onChange={setDescription}
            defaultTab={persona && persona.description.trim() ? 'preview' : 'write'}
          />

          <Section as="div" className="space-y-3">
            <h2 className="font-display text-lg">Connected characters</h2>
            <CharacterSuggest
              taken={characters.map((c) => c.id)}
              onAdd={(c) => setCharacters((prev) => [...prev, c])}
            />
            <div className="flex flex-wrap gap-1.5">
              {characters.map((c) => (
                <RemovablePill
                  key={c.id}
                  tag={c.name}
                  onRemove={() => setCharacters((prev) => prev.filter((x) => x.id !== c.id))}
                />
              ))}
              {characters.length === 0 && (
                <p className="text-xs text-ink-muted">No characters connected.</p>
              )}
            </div>
          </Section>
        </section>
      </div>
    </div>
  );
}

function CharacterSuggest({
  taken,
  onAdd,
}: {
  taken: number[];
  onAdd: (c: CharacterRef) => void;
}) {
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  const results = useQuery({
    queryKey: ['character-suggest', debounced],
    queryFn: () =>
      api.characters(
        new URLSearchParams({ q: debounced, fields: 'name', limit: '8' }),
      ),
    enabled: debounced.length > 0,
  });
  const matches = (results.data?.items ?? []).filter((c) => !taken.includes(c.id));

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const pick = (c: { id: number; name: string }) => {
    onAdd({ id: c.id, name: c.name });
    setText('');
    setOpen(false);
  };

  return (
    <div
      ref={wrapRef}
      className="relative"
      onFocus={() => setOpen(true)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <TextField
        value={text}
        placeholder="Search characters by name to connect…"
        prefixIcon="search"
        dense
        className="w-full"
        onChange={(v) => {
          setText(v);
          setOpen(true);
        }}
        onEnter={() => {
          if (matches[0]) pick(matches[0]);
        }}
      />
      {open && debounced.length > 0 && matches.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-[var(--radius-card)] bg-surface-3 py-2 shadow-lg shadow-black/20">
          {matches.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(c);
                }}
                className="flex w-full items-center justify-between px-4 py-2 text-left text-sm hover:bg-accent/10"
              >
                <span>{c.name}</span>
                {c.creator && <span className="text-xs text-ink-muted">by {c.creator}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
