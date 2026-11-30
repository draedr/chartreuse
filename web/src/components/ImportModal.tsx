import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { ImportUploadResult } from '@chartreuse/shared';
import { api } from '../api/client';
import { Button, Dialog, Icon, IconButton, LinearProgress } from './m3';

const OUTCOME_LABEL: Record<ImportUploadResult['outcome'], string> = {
  imported: 'Imported',
  duplicate: 'Skipped (already in library)',
  quarantined: 'Quarantined',
  error: 'Failed',
};

const OUTCOME_CLASS: Record<ImportUploadResult['outcome'], string> = {
  imported: 'text-accent',
  duplicate: 'text-ink-muted',
  quarantined: 'text-danger',
  error: 'text-danger',
};

/** Upload character cards (.png/.json) into the watched folder from the UI. */
export function ImportModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<ImportUploadResult[] | null>(null);
  const [dragging, setDragging] = useState(false);

  const isCard = (f: File) => /\.(png|json)$/i.test(f.name);

  const addFiles = (incoming: FileList | File[]) => {
    const cards = [...incoming].filter(isCard);
    setResults(null);
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      return [...prev, ...cards.filter((f) => !seen.has(`${f.name}:${f.size}`))];
    });
  };

  const importMutation = useMutation({
    mutationFn: () => api.importCards(files),
    onSuccess: (data) => {
      setResults(data.results);
      setFiles([]);
      // Anything actually added to the library should refresh the listings.
      if (data.results.some((r) => r.outcome === 'imported')) {
        void queryClient.invalidateQueries({ queryKey: ['characters'] });
        void queryClient.invalidateQueries({ queryKey: ['tags'] });
      }
    },
  });

  const summary = results && {
    imported: results.filter((r) => r.outcome === 'imported').length,
    duplicate: results.filter((r) => r.outcome === 'duplicate').length,
    failed: results.filter((r) => r.outcome === 'error' || r.outcome === 'quarantined').length,
  };

  return (
    <Dialog
      header="Import character cards"
      onClose={onClose}
      disableClose={importMutation.isPending}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="filled"
            icon="upload"
            disabled={files.length === 0 || importMutation.isPending}
            onClick={() => importMutation.mutate()}
          >
            {importMutation.isPending ? 'Importing…' : `Import${files.length ? ` (${files.length})` : ''}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          className={`flex w-full flex-col items-center justify-center gap-1 rounded-[var(--radius-xl-m3)] border-2 border-dashed px-4 py-8 text-sm transition-all ${
            dragging
              ? 'scale-[1.01] border-accent bg-primary-container text-on-primary-container'
              : 'border-outline hover:border-accent hover:bg-surface-2'
          }`}
        >
          <Icon name="upload" className="[--m3e-icon-size:32px]" />
          <span className="font-medium">Drop cards here or click to browse</span>
          <span className="text-xs text-ink-muted">.png or .json — saved to the watch folder</span>
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".png,.json,image/png,application/json"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {importMutation.isPending && <LinearProgress className="block w-full" />}

        {files.length > 0 && (
          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-ink-muted">
              <span>
                {files.length} file{files.length === 1 ? '' : 's'} ready
              </span>
              <Button variant="text" size="extra-small" onClick={() => setFiles([])}>
                Clear
              </Button>
            </div>
            <ul className="max-h-40 space-y-1 overflow-auto">
              {files.map((f, i) => (
                <li
                  key={`${f.name}:${f.size}`}
                  className="flex items-center gap-2 rounded-card bg-surface-2 py-0.5 pl-3 pr-0.5 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate" title={f.name}>
                    {f.name}
                  </span>
                  <IconButton
                    icon="close"
                    label={`Remove ${f.name}`}
                    onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}

        {importMutation.isError && (
          <p className="rounded-card bg-danger-container px-3 py-2 text-xs text-on-danger-container">
            {String(importMutation.error instanceof Error ? importMutation.error.message : importMutation.error)}
          </p>
        )}

        {results && (
          <div className="space-y-2">
            {summary && (
              <p className="text-xs text-ink-muted">
                {summary.imported} imported · {summary.duplicate} skipped
                {summary.failed > 0 && ` · ${summary.failed} failed`}
              </p>
            )}
            <ul className="max-h-48 space-y-1 overflow-auto">
              {results.map((r, i) => (
                <li
                  key={i}
                  className="flex items-center gap-2 rounded-card bg-surface-2 px-3 py-1.5 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate" title={r.filename}>
                    {r.characterId && r.outcome === 'imported' ? (
                      <Link
                        to={`/characters/${r.characterId}`}
                        onClick={onClose}
                        className="hover:text-accent-deep"
                      >
                        {r.filename}
                      </Link>
                    ) : (
                      r.filename
                    )}
                  </span>
                  <span className={`shrink-0 text-xs font-medium ${OUTCOME_CLASS[r.outcome]}`} title={r.error}>
                    {OUTCOME_LABEL[r.outcome]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Dialog>
  );
}
