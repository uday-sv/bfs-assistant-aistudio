import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ChatMessage } from '../lib/types';

interface ChatPanelProps {
  messages: ChatMessage[];
  isSending: boolean;
}

export function ChatPanel({ messages, isSending }: ChatPanelProps) {
  if (messages.length === 0 && !isSending) {
    return null;
  }

  return (
    <div
      className="my-4 space-y-3.5"
      role="log"
      aria-label="Conversation history"
      data-testid="chat-messages"
    >
      {messages.map((message) => {
        const isUser = message.role === 'user';
        return (
          <div
            key={message.id}
            data-testid={`chat-message-${message.role}`}
            className={`flex items-end gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
          >
            {!isUser && (
              <div
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--bfs-border)] bg-[var(--bfs-surface)] text-xs font-extrabold text-[var(--bfs-accent)]"
              >
                ₹
              </div>
            )}

            <div
              className={`max-w-[88%] rounded-[20px] px-4 py-3 text-[0.95rem] sm:max-w-[80%] ${
                isUser
                  ? 'bfs-user-bubble rounded-br-[6px] font-medium'
                  : 'bfs-assistant-bubble bfs-markdown rounded-bl-[6px] border border-[var(--bfs-border)] text-[var(--bfs-text)]'
              }`}
            >
              {isUser ? (
                <p className="whitespace-pre-wrap leading-relaxed">
                  {message.content}
                </p>
              ) : (
                <Markdown remarkPlugins={[remarkGfm]}>
                  {message.content}
                </Markdown>
              )}
            </div>
          </div>
        );
      })}

      {isSending && (
        <div className="flex items-end gap-2.5" aria-live="polite">
          <div
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--bfs-border)] bg-[var(--bfs-surface)] text-xs font-extrabold text-[var(--bfs-accent)]"
          >
            ₹
          </div>
          <div className="bfs-assistant-bubble rounded-[20px] rounded-bl-[6px] border border-[var(--bfs-border)] px-4 py-3 text-sm text-[var(--bfs-muted)]">
            Checking your mock accounts…
          </div>
        </div>
      )}
    </div>
  );
}
