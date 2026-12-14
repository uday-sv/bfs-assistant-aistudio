import { useState } from 'react';
import { Check, Copy, ReceiptText } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ChatMessage } from '../lib/types';

interface ChatPanelProps {
  messages: ChatMessage[];
  isSending: boolean;
  loadingText?: string;
}

function extractTransferReference(content: string): string | null {
  const match =
    content.match(/Reference:\s*`?(BFS-[A-Z0-9-]+)`?/i) ??
    content.match(/\b(BFS-[A-Z0-9]{4,})\b/);
  return match ? match[1].toUpperCase() : null;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy selection copy
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ChatPanel({
  messages,
  isSending,
  loadingText = 'Checking your accounts…',
}: ChatPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (messages.length === 0 && !isSending) {
    return null;
  }

  async function handleCopy(key: string, text: string) {
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1800);
  }

  return (
    <div
      className="my-4 space-y-4"
      role="log"
      aria-label="Conversation history"
      data-testid="chat-messages"
    >
      {messages.map((message) => {
        const isUser = message.role === 'user';
        const transferRef = !isUser
          ? extractTransferReference(message.content)
          : null;
        const answerCopyKey = `msg-${message.id}`;
        const refCopyKey = `ref-${message.id}`;

        return (
          <div
            key={message.id}
            data-testid={`chat-message-${message.role}`}
            className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
          >
            {!isUser && (
              <div
                aria-hidden="true"
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] font-mono-tabular text-xs font-bold text-[var(--bfs-accent)]"
              >
                ₹
              </div>
            )}

            <div className={`min-w-0 ${isUser ? 'max-w-[84%] sm:max-w-[74%]' : 'max-w-[90%] sm:max-w-[82%]'}`}>
              <div
                className={`rounded-2xl px-4 py-3 text-[0.93rem] ${
                  isUser
                    ? 'bfs-user-bubble rounded-br-sm font-medium'
                    : 'bfs-assistant-bubble bfs-markdown rounded-tl-sm border border-[var(--bfs-border)] text-[var(--bfs-text)]'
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

              {!isUser && (
                <div className="mt-1.5 flex flex-wrap items-center gap-3 px-1">
                  <button
                    type="button"
                    onClick={() => void handleCopy(answerCopyKey, message.content)}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-[0.73rem] font-medium text-[var(--bfs-muted)] transition-colors hover:text-[var(--bfs-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)]"
                  >
                    {copiedKey === answerCopyKey ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-[var(--bfs-accent)]"
                          aria-hidden="true"
                        />
                        <span className="text-[var(--bfs-accent)]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy answer</span>
                      </>
                    )}
                  </button>

                  {transferRef && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(refCopyKey, transferRef)}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-[0.73rem] font-medium text-[var(--bfs-muted)] transition-colors hover:text-[var(--bfs-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)]"
                    >
                      {copiedKey === refCopyKey ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span className="text-[var(--bfs-accent)]">
                            Ref copied
                          </span>
                        </>
                      ) : (
                        <>
                          <ReceiptText
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span className="font-mono-tabular">
                            Copy ref {transferRef}
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {isSending && (
        <div className="flex items-start gap-2.5" aria-live="polite">
          <div
            aria-hidden="true"
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] font-mono-tabular text-xs font-bold text-[var(--bfs-accent)]"
          >
            ₹
          </div>
          <div className="bfs-assistant-bubble rounded-2xl rounded-tl-sm border border-[var(--bfs-border)] px-4 py-3 text-sm text-[var(--bfs-muted)]">
            {loadingText}
          </div>
        </div>
      )}
    </div>
  );
}
