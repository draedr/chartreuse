import { useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { CharacterDetail } from '@chartreuse/shared';
import {
  api,
  avatarUrl,
  characterExportUrl,
  chatDownloadUrl,
  personaAvatarUrl,
} from '../api/client';
import {
  Badge,
  EmptyState,
  GroupChip,
  Monogram,
  Section,
  TagChip,
  formatDate,
} from '../components/ui';
import { Segmented } from '../components/filters';
import { Button, Icon, IconButton, LinkButton, toast } from '../components/m3';
import { CharacterDetailSkeleton, RowsSkeleton } from '../components/skeletons';
import { RichText, useRenderHtml } from '../components/RichText';
import { JsonModal } from '../components/JsonModal';
import { PersonaLinkModal } from '../components/PersonaLinkModal';

const FIELD_SECTIONS: { key: keyof CharacterDetail; label: string }[] = [
  { key: 'creatorNotes', label: 'Creator Notes' },
  { key: 'description', label: 'Description' },
  { key: 'personality', label: 'Personality' },
  { key: 'scenario', label: 'Scenario' },
  { key: 'firstMes', label: 'First Message' },
  { key: 'mesExample', label: 'Example Messages' },
  { key: 'systemPrompt', label: 'System Prompt' },
  { key: 'postHistoryInstructions', label: 'Post-History Instructions' },
];

/** Stops a click inside a <summary> from toggling the surrounding <details>. */
function SummaryActions({ children }: { children: ReactNode }) {
  return (
    <span
      className="flex items-center gap-1"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {children}
    </span>
  );
}

export function CharacterDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const characterId = Number(id);
  const [showRaw, setShowRaw] = useState(false);
  const [showPersonaLink, setShowPersonaLink] = useState(false);
  const [tab, setTab] = useState<'card' | 'chats'>('card');

  const detail = useQuery({
    queryKey: ['character', characterId],
    queryFn: () => api.character(characterId),
    enabled: Number.isInteger(characterId),
  });
  // Shared with ChatsSection (same key → one fetch); used for the tab count.
  const chats = useQuery({
    queryKey: ['character-chats', characterId],
    queryFn: () => api.characterChats(characterId),
    enabled: Number.isInteger(characterId),
  });
  const chatCount = chats.data?.length ?? 0;
  const renderHtml = useRenderHtml();
  const raw = useQuery({
    queryKey: ['character-raw', characterId],
    queryFn: () => api.characterRaw(characterId),
    enabled: showRaw, // fetched only when the modal is first opened
    staleTime: Infinity,
  });
  const remove = useMutation({
    mutationFn: () => api.deleteCharacter(characterId),
    onSuccess: () => {
      toast('Character removed from the library');
      navigate('/');
    },
  });

  const back = (
    <div className="mb-2">
      <LinkButton to="/" variant="text" icon="arrow_back">
        Back to library
      </LinkButton>
    </div>
  );

  if (detail.isLoading) {
    return (
      <div className="space-y-4">
        {back}
        <CharacterDetailSkeleton />
      </div>
    );
  }
  if (detail.isError || !detail.data) {
    return <EmptyState title="Character not found" hint={String(detail.error ?? '')} />;
  }
  const ch = detail.data;

  return (
    <div className="space-y-4">
      {back}
      <div className="grid gap-6 md:grid-cols-[280px_1fr]">
        <aside className="space-y-4">
          <div className="overflow-hidden rounded-[var(--radius-xl-m3)] bg-surface">
            {ch.hasAvatar ? (
              <img src={avatarUrl(ch.id, ch.updatedAt)} alt={ch.name} className="w-full" />
            ) : (
              <Monogram name={ch.name} className="aspect-[2/3] w-full" />
            )}
          </div>
          <Section as="div" className="space-y-2 text-sm">
            <h1 className="font-display text-2xl leading-snug">{ch.name}</h1>
            {ch.creator && <p className="text-ink-muted">by {ch.creator}</p>}
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Badge tone="accent">{ch.spec === 'chara_card_v3' ? 'V3' : 'V2'}</Badge>
              {ch.characterVersion && <Badge>v{ch.characterVersion}</Badge>}
            </div>
            <div className="flex flex-wrap gap-1 pt-1">
              {ch.tags.map((t) => (
                <TagChip key={t} tag={t} />
              ))}
            </div>
            <dl className="space-y-1 pt-2 text-xs text-ink-muted">
              <div>imported {formatDate(ch.createdAt)}</div>
              <div className="break-all">
                source: <span className="font-mono">{ch.originalFilename}</span>
              </div>
            </dl>
            <div className="flex flex-col gap-2 pt-3">
              <Button variant="filled" icon="download" href={characterExportUrl(ch.id)} download>
                Export
              </Button>
              <div className="flex gap-2">
                <Button variant="tonal" icon="code" className="flex-1" onClick={() => setShowRaw(true)}>
                  Raw JSON
                </Button>
                <Button
                  variant="outlined"
                  icon="delete"
                  className="danger-button"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (
                      confirm(
                        `Remove "${ch.name}" from the library? The original file in the watch folder is not touched.`,
                      )
                    ) {
                      remove.mutate();
                    }
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          </Section>
          {ch.lorebooks.length > 0 && (
            <Section as="div">
              <h2 className="mb-2 font-display text-lg">Lorebooks</h2>
              <ul className="space-y-2 text-sm">
                {ch.lorebooks.map((lb) => (
                  <li key={lb.id}>
                    <Link
                      to={`/lorebooks/${lb.id}`}
                      className="flex items-center gap-2 rounded-card bg-surface-2 px-3 py-2 transition-colors hover:bg-surface-3"
                    >
                      <Icon name="menu_book" />
                      <span className="min-w-0 flex-1 truncate">{lb.name}</span>
                      <span className="text-xs text-ink-muted">{lb.entryCount} entries</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section as="div">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-display text-lg">Personas</h2>
              <Button variant="tonal" size="extra-small" icon="link" onClick={() => setShowPersonaLink(true)}>
                Link persona
              </Button>
            </div>
            {ch.personas.length === 0 ? (
              <p className="text-xs text-ink-muted">No personas connected.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {ch.personas.map((p) => (
                  <li key={p.id}>
                    <Link
                      to={`/personas/${p.id}`}
                      className="flex items-center gap-2.5 rounded-card bg-surface-2 px-3 py-2 transition-colors hover:bg-surface-3"
                    >
                      <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-surface-3">
                        {p.hasAvatar ? (
                          <img
                            src={personaAvatarUrl(p.id, '')}
                            alt={p.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Monogram name={p.name} className="h-full w-full [&>span]:text-sm" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      {p.group && <GroupChip dot name={p.group.name} color={p.group.color} />}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </aside>

        <section className="min-w-0 space-y-3">
          <Segmented
            label="Character view"
            options={[
              { value: 'card', label: 'Card' },
              { value: 'chats', label: chatCount > 0 ? `Chats (${chatCount})` : 'Chats' },
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === 'card' ? (
            <>
              {FIELD_SECTIONS.map(({ key, label }) => (
                <FieldSection
                  key={key}
                  label={label}
                  value={String(ch[key] ?? '')}
                  renderHtml={renderHtml}
                />
              ))}
              <GreetingsSection greetings={ch.alternateGreetings} renderHtml={renderHtml} />
              <details className="group overflow-hidden rounded-[var(--radius-xl-m3)] bg-surface">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3 font-display">
                  <Icon name="chevron_right" className="transition-transform group-open:rotate-90" />
                  Extensions{' '}
                  {Object.keys(ch.extensions).length === 0 && (
                    <span className="text-xs font-sans text-ink-muted">(empty)</span>
                  )}
                </summary>
                <pre className="overflow-x-auto bg-surface-2 p-5 font-mono text-xs">
                  {JSON.stringify(ch.extensions, null, 2)}
                </pre>
              </details>
            </>
          ) : (
            <ChatsSection characterId={ch.id} />
          )}
        </section>

        {showPersonaLink && (
          <PersonaLinkModal
            characterId={ch.id}
            characterName={ch.name}
            linkedIds={ch.personas.map((p) => p.id)}
            onClose={() => setShowPersonaLink(false)}
          />
        )}
        {showRaw && (
          <JsonModal
            title={`${ch.name} — raw card JSON`}
            data={raw.data}
            loading={raw.isLoading}
            error={raw.isError ? String(raw.error) : null}
            onClose={() => setShowRaw(false)}
          />
        )}
      </div>
    </div>
  );
}

function FieldSection({
  label,
  value,
  renderHtml,
}: {
  label: string;
  value: string;
  renderHtml: boolean;
}) {
  const empty = !value.trim();
  // Every field is shown and foldable; empty ones start folded.
  return (
    <details open={!empty} className="group overflow-hidden rounded-[var(--radius-xl-m3)] bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-2.5">
        <Icon name="chevron_right" className="transition-transform group-open:rotate-90" />
        <span className="flex-1 font-display">
          {label} {empty && <span className="font-sans text-xs text-ink-muted">(empty)</span>}
        </span>
        {!empty && (
          <SummaryActions>
            <IconButton
              icon="content_copy"
              label={`Copy ${label}`}
              onClick={() => {
                void navigator.clipboard.writeText(value).then(() => toast(`${label} copied`));
              }}
            />
          </SummaryActions>
        )}
      </summary>
      <div className="px-5 pb-4 pt-1 text-sm leading-relaxed">
        {empty ? (
          <span className="text-xs text-ink-muted">This field is empty.</span>
        ) : (
          <RichText text={value} allowHtml={renderHtml} markdown={false} />
        )}
      </div>
    </details>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function ChatsSection({ characterId }: { characterId: number }) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const chats = useQuery({
    queryKey: ['character-chats', characterId],
    queryFn: () => api.characterChats(characterId),
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['character-chats', characterId] });

  const upload = useMutation({
    mutationFn: (file: File) => api.uploadChat(characterId, file),
    onSuccess: () => {
      setError(null);
      toast('Chat uploaded');
      void invalidate();
    },
    onError: (e) => setError(String(e instanceof Error ? e.message : e)),
  });
  const rename = useMutation({
    mutationFn: ({ chatId, name }: { chatId: number; name: string }) =>
      api.renameChat(chatId, name),
    onSuccess: () => {
      setError(null);
      void invalidate();
    },
    onError: (e) => setError(String(e instanceof Error ? e.message : e)),
  });
  const remove = useMutation({
    mutationFn: (chatId: number) => api.deleteChat(chatId),
    onSuccess: () => {
      toast('Chat deleted');
      void invalidate();
    },
  });

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-uploading the same filename
    if (file) upload.mutate(file);
  };

  const onRename = (chatId: number, current: string) => {
    const name = prompt('Rename chat', current)?.trim();
    if (name && name !== current) rename.mutate({ chatId, name });
  };

  const items = chats.data ?? [];

  return (
    <Section as="div" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg">Chats</h2>
        <Button
          variant="tonal"
          icon="upload"
          onClick={() => fileInput.current?.click()}
          disabled={upload.isPending}
        >
          {upload.isPending ? 'Uploading…' : 'Upload .jsonl'}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".jsonl,application/jsonl,application/x-ndjson"
          className="hidden"
          onChange={onPick}
        />
      </div>
      <div className="text-sm">
        {error && (
          <p className="mb-3 rounded-card bg-danger-container px-3 py-2 text-xs text-on-danger-container">
            {error}
          </p>
        )}
        {chats.isLoading ? (
          <RowsSkeleton rows={3} />
        ) : items.length === 0 ? (
          <p className="text-xs text-ink-muted">
            No chats yet. Upload a SillyTavern .jsonl backup to view it here.
          </p>
        ) : (
          <ul className="space-y-2">
            {items.map((chat) => (
              <li
                key={chat.id}
                className="flex items-center gap-1 rounded-card bg-surface-2 py-1.5 pl-3 pr-1"
              >
                <Icon name="chat" className="mr-1 text-ink-muted" />
                <Link
                  to={`/characters/${characterId}/chats/${chat.id}`}
                  className="min-w-0 flex-1 hover:text-accent-deep"
                >
                  <div className="truncate font-medium" title={chat.originalFilename}>
                    {chat.originalFilename}
                  </div>
                  <div className="text-xs text-ink-muted">
                    {chat.messageCount} messages · {formatBytes(chat.fileSize)}
                    {chat.createDate && <> · {chat.createDate}</>}
                  </div>
                </Link>
                <IconButton icon="edit" label="Rename chat" onClick={() => onRename(chat.id, chat.originalFilename)} />
                <IconButton icon="download" label="Download chat" href={chatDownloadUrl(chat.id)} />
                <IconButton
                  icon="delete"
                  label="Delete chat"
                  className="danger-icon"
                  onClick={() => {
                    if (confirm(`Delete chat "${chat.originalFilename}"?`)) remove.mutate(chat.id);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

function GreetingsSection({
  greetings,
  renderHtml,
}: {
  greetings: string[];
  renderHtml: boolean;
}) {
  const [index, setIndex] = useState(0);
  const empty = greetings.length === 0;
  const current = greetings[index] ?? '';
  return (
    <details open={!empty} className="group overflow-hidden rounded-[var(--radius-xl-m3)] bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-2.5">
        <Icon name="chevron_right" className="transition-transform group-open:rotate-90" />
        <span className="flex-1 font-display">
          Alternate Greetings{' '}
          {empty && <span className="font-sans text-xs text-ink-muted">(empty)</span>}
        </span>
        {!empty && (
          <SummaryActions>
            <IconButton
              icon="chevron_left"
              label="Previous greeting"
              disabled={index <= 0}
              onClick={() => setIndex(index - 1)}
            />
            <span className="text-xs text-ink-muted">
              {index + 1} / {greetings.length}
            </span>
            <IconButton
              icon="chevron_right"
              label="Next greeting"
              disabled={index >= greetings.length - 1}
              onClick={() => setIndex(index + 1)}
            />
          </SummaryActions>
        )}
      </summary>
      <div className="px-5 pb-4 pt-1 text-sm leading-relaxed">
        {empty ? (
          <span className="text-xs text-ink-muted">No alternate greetings.</span>
        ) : (
          <RichText text={current} allowHtml={renderHtml} markdown={false} />
        )}
      </div>
    </details>
  );
}
