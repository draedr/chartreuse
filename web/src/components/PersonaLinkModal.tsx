import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, personaAvatarUrl } from '../api/client';
import { GroupChip, Monogram, SearchBar } from './ui';
import { Button, Dialog } from './m3';
import { RowsSkeleton } from './skeletons';

/**
 * Connect/disconnect personas for one character. Writes go through the
 * persona-side endpoints — the connection stays owned by the persona.
 */
export function PersonaLinkModal({
  characterId,
  characterName,
  linkedIds,
  onClose,
}: {
  characterId: number;
  characterName: string;
  linkedIds: number[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');

  const params = new URLSearchParams({ limit: '100' });
  if (q) params.set('q', q);
  const personas = useQuery({
    queryKey: ['personas', 'link-modal', q],
    queryFn: () => api.personas(params),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['character', characterId] });
    void queryClient.invalidateQueries({ queryKey: ['personas'] });
  };
  const link = useMutation({
    mutationFn: (personaId: number) => api.linkPersonaCharacter(personaId, characterId),
    onSuccess: invalidate,
  });
  const unlink = useMutation({
    mutationFn: (personaId: number) => api.unlinkPersonaCharacter(personaId, characterId),
    onSuccess: invalidate,
  });

  return (
    <Dialog
      header={`Link personas to ${characterName}`}
      onClose={onClose}
      actions={
        <Button variant="text" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="space-y-3">
        <SearchBar value={q} onChange={setQ} placeholder="Search personas…" autoFocus />
        <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto">
          {personas.isLoading && <RowsSkeleton rows={4} />}
          {(personas.data?.items ?? []).map((p) => {
            const connected = linkedIds.includes(p.id);
            return (
              <li
                key={p.id}
                className={`flex items-center gap-2.5 rounded-card px-3 py-2 ${
                  connected ? 'bg-secondary-container' : 'bg-surface-2'
                }`}
              >
                <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-surface-3">
                  {p.hasAvatar ? (
                    <img
                      src={personaAvatarUrl(p.id, p.updatedAt)}
                      alt={p.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Monogram name={p.name} className="h-full w-full [&>span]:text-sm" />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                {p.group && <GroupChip dot name={p.group.name} color={p.group.color} />}
                {connected ? (
                  <Button
                    variant="outlined"
                    size="extra-small"
                    className="danger-button"
                    onClick={() => unlink.mutate(p.id)}
                  >
                    Disconnect
                  </Button>
                ) : (
                  <Button variant="filled" size="extra-small" icon="link" onClick={() => link.mutate(p.id)}>
                    Connect
                  </Button>
                )}
              </li>
            );
          })}
          {personas.data && personas.data.items.length === 0 && (
            <p className="text-sm text-ink-muted">
              No personas{q ? ' match the search' : ' yet — create one on the Personas page'}.
            </p>
          )}
        </ul>
      </div>
    </Dialog>
  );
}
