import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import type { ChatMessage } from '@chartreuse/shared';
import { api, chatDownloadUrl } from '../api/client';
import { RichText, useRenderHtml } from '../components/RichText';
import { EmptyState } from '../components/ui';
import { Button, IconButton, LinkButton } from '../components/m3';
import { ChatViewSkeleton } from '../components/skeletons';

export function ChatViewPage() {
  const { id, chatId } = useParams();
  const characterId = Number(id);
  const cid = Number(chatId);

  const chat = useQuery({
    queryKey: ['chat', cid],
    queryFn: () => api.chat(cid),
    enabled: Number.isInteger(cid),
  });
  const renderHtml = useRenderHtml();

  const back = (
    <div className="mb-2">
      <LinkButton to={`/characters/${characterId}`} variant="text" icon="arrow_back">
        Back to character
      </LinkButton>
    </div>
  );

  if (chat.isLoading) {
    return (
      <div className="space-y-4">
        {back}
        <ChatViewSkeleton />
      </div>
    );
  }
  if (chat.isError || !chat.data) {
    return <EmptyState title="Chat not found" hint={String(chat.error ?? '')} />;
  }
  const c = chat.data;

  return (
    <div className="space-y-4">
      {back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-2xl leading-snug" title={c.originalFilename}>
            {c.originalFilename}
          </h1>
          <p className="text-xs text-ink-muted">
            {c.userName && <>persona: {c.userName} · </>}
            {c.messageCount} messages
            {c.createDate && <> · {c.createDate}</>}
          </p>
        </div>
        <Button variant="filled" icon="download" href={chatDownloadUrl(c.id)} download>
          Download .jsonl
        </Button>
      </div>

      <div className="space-y-3">
        {c.messages.map((m, i) => (
          <MessageBubble key={i} message={m} renderHtml={renderHtml} />
        ))}
      </div>
    </div>
  );
}

function MessageBubble({ message, renderHtml }: { message: ChatMessage; renderHtml: boolean }) {
  // The active swipe is the source of truth when a message has alternatives;
  // fall back to `mes` (and keep them in sync as the user swipes).
  const hasSwipes = message.swipes.length > 1;
  const [swipe, setSwipe] = useState(
    hasSwipes ? Math.min(message.swipeId, message.swipes.length - 1) : 0,
  );
  const text = hasSwipes ? (message.swipes[swipe] ?? message.mes) : message.mes;

  const mine = message.isUser;
  const align = mine ? 'items-end' : 'items-start';
  // M3 chat bubbles: user = primary container, character = surface container,
  // with the corner nearest the speaker tightened.
  const bubble = mine
    ? 'bg-primary-container text-on-primary-container rounded-[var(--radius-xl-m3)] rounded-br-md'
    : 'bg-surface-2 rounded-[var(--radius-xl-m3)] rounded-bl-md';

  return (
    <div className={`flex flex-col gap-1 ${align}`}>
      <div className="flex items-center gap-2 px-1 text-xs text-ink-muted">
        <span className="font-medium text-ink">{message.name || (mine ? 'You' : 'Character')}</span>
        {message.model && <span className="font-mono">{message.model}</span>}
        {message.sendDate && <span>{message.sendDate}</span>}
      </div>
      <div className={`max-w-[85%] px-4 py-3 text-sm leading-relaxed ${bubble}`}>
        {text.trim() ? (
          <RichText text={text} allowHtml={renderHtml} />
        ) : (
          <span className="opacity-70">(empty message)</span>
        )}
      </div>
      {hasSwipes && (
        <div className="flex items-center gap-1 text-xs">
          <IconButton
            icon="chevron_left"
            label="Previous swipe"
            disabled={swipe <= 0}
            onClick={() => setSwipe(swipe - 1)}
          />
          <span className="text-ink-muted">
            {swipe + 1} / {message.swipes.length}
          </span>
          <IconButton
            icon="chevron_right"
            label="Next swipe"
            disabled={swipe >= message.swipes.length - 1}
            onClick={() => setSwipe(swipe + 1)}
          />
        </div>
      )}
    </div>
  );
}
