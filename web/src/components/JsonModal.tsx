import { type ReactNode } from 'react';
import { Dialog, IconButton, LinearProgress, toast } from './m3';

/**
 * Tokenizes pretty-printed JSON into colored React spans (no innerHTML —
 * card text is arbitrary user content). Token kinds: object keys, strings,
 * numbers, booleans/null; everything else (punctuation/whitespace) is muted.
 */
function highlightJson(pretty: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const re =
    /("(?:[^"\\]|\\.)*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(pretty)) !== null) {
    if (m.index > last) {
      nodes.push(
        <span key={i++} className="text-ink-muted">
          {pretty.slice(last, m.index)}
        </span>,
      );
    }
    const [whole, str, colon] = m;
    if (str !== undefined) {
      if (colon !== undefined) {
        nodes.push(
          <span key={i++} className="text-accent-deep">
            {str}
          </span>,
          <span key={i++} className="text-ink-muted">
            {colon}
          </span>,
        );
      } else {
        nodes.push(
          <span key={i++} className="text-secondary">
            {str}
          </span>,
        );
      }
    } else if (whole === 'true' || whole === 'false' || whole === 'null') {
      nodes.push(
        <span key={i++} className="text-tertiary">
          {whole}
        </span>,
      );
    } else {
      nodes.push(
        <span key={i++} className="text-accent">
          {whole}
        </span>,
      );
    }
    last = m.index + whole.length;
  }
  if (last < pretty.length) {
    nodes.push(
      <span key={i++} className="text-ink-muted">
        {pretty.slice(last)}
      </span>,
    );
  }
  return nodes;
}

/** Wide modal dialog rendering formatted + highlighted JSON. */
export function JsonModal({
  title,
  data,
  loading = false,
  error,
  onClose,
}: {
  title: string;
  data: unknown;
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
}) {
  const pretty = data !== undefined ? JSON.stringify(data, null, 2) : '';

  return (
    <Dialog
      wide
      onClose={onClose}
      header={
        <span className="flex items-center gap-2">
          <span className="min-w-0 truncate">{title}</span>
          {pretty && (
            <IconButton
              icon="content_copy"
              label="Copy JSON"
              onClick={() => {
                void navigator.clipboard.writeText(pretty).then(() => toast('JSON copied'));
              }}
            />
          )}
        </span>
      }
    >
      <div className="overflow-x-auto rounded-card bg-surface-2 p-4">
        {loading && <LinearProgress className="block w-full" />}
        {error && <p className="text-sm text-danger">Could not load: {error}</p>}
        {pretty && (
          <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed">{highlightJson(pretty)}</pre>
        )}
      </div>
    </Dialog>
  );
}