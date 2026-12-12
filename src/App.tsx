import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Moon, Send, Sun, Wallet } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { EmptyState } from './components/EmptyState';
import { ChatPanel } from './components/ChatPanel';
import { TransferCard } from './components/TransferCard';
import type { SessionStateResponse, ThemeMode } from './lib/types';

const SESSION_STORAGE_KEY = 'bfs_session_id';
const THEME_STORAGE_KEY = 'bfs_ui_theme';

function resolveInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'light';
  }
  const params = new URLSearchParams(window.location.search);
  const queryTheme = params.get('theme');
  if (queryTheme === 'dark' || queryTheme === 'light') {
    return queryTheme;
  }
  const saved = window.sessionStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'dark' || saved === 'light') {
    return saved;
  }
  return 'light';
}

function readStoredSessionId(): string | null {
  try {
    return window.sessionStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeSessionId(id: string): void {
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, id);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(resolveInitialTheme);
  const [session, setSession] = useState<SessionStateResponse | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.sessionStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    async function loadInitialSession() {
      setLoadingSession(true);
      setLoadError(null);
      try {
        const storedId = readStoredSessionId();
        const headers: Record<string, string> = {};
        if (storedId) {
          headers['x-session-id'] = storedId;
        }
        const response = await fetch('/api/session', { headers });
        if (!response.ok) {
          throw new Error('Could not initialize your demo banking session.');
        }
        const data = (await response.json()) as SessionStateResponse;
        if (!active) return;
        storeSessionId(data.sessionId);
        setSession(data);
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Could not connect to the banking service.',
        );
      } finally {
        if (active) setLoadingSession(false);
      }
    }
    void loadInitialSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [session?.messages.length, session?.pendingTransfer, isSending]);

  async function sendPrompt(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || !session || isSending || isResolving) {
      return;
    }

    const optimisticUserMessage = {
      id: `pending-${Date.now()}`,
      role: 'user' as const,
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    setInputValue('');
    setIsSending(true);
    setLoadError(null);
    setSession((prev) =>
      prev
        ? {
            ...prev,
            messages: [...prev.messages, optimisticUserMessage],
          }
        : prev,
    );

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-session-id': session.sessionId,
        },
        body: JSON.stringify({
          sessionId: session.sessionId,
          message: trimmed,
        }),
      });
      if (!response.ok) {
        throw new Error('Could not reach the banking assistant.');
      }
      const updated = (await response.json()) as SessionStateResponse;
      storeSessionId(updated.sessionId);
      setSession(updated);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while sending your message.',
      );
    } finally {
      setIsSending(false);
      inputRef.current?.focus();
    }
  }

  async function handleTransferDecision(approved: boolean) {
    if (!session || isResolving) return;
    setIsResolving(true);
    setLoadError(null);
    try {
      const response = await fetch('/api/transfer/resolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-session-id': session.sessionId,
        },
        body: JSON.stringify({
          sessionId: session.sessionId,
          approved,
        }),
      });
      if (!response.ok) {
        throw new Error('Could not process that transfer decision.');
      }
      const updated = (await response.json()) as SessionStateResponse;
      storeSessionId(updated.sessionId);
      setSession(updated);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not finish that transfer decision.',
      );
    } finally {
      setIsResolving(false);
    }
  }

  async function handleReset() {
    if (!session || isResetting) return;
    setIsResetting(true);
    setLoadError(null);
    try {
      const response = await fetch('/api/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-session-id': session.sessionId,
        },
        body: JSON.stringify({ sessionId: session.sessionId }),
      });
      if (!response.ok) {
        throw new Error('Could not reset the demo session.');
      }
      const fresh = (await response.json()) as SessionStateResponse;
      storeSessionId(fresh.sessionId);
      setSession(fresh);
      setInputValue('');
      setMobileDrawerOpen(false);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Could not reset the demo session.',
      );
    } finally {
      setIsResetting(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void sendPrompt(inputValue);
  }

  const chatDisabled =
    !session ||
    !session.geminiConfigured ||
    session.pendingTransfer !== null ||
    session.messageCount >= session.maxMessages ||
    isSending ||
    isResolving;

  const placeholder = !session
    ? 'Loading mock banking session…'
    : !session.geminiConfigured
      ? 'Gemini is not configured for this session'
      : session.pendingTransfer
        ? 'Confirm or cancel the pending transfer above'
        : session.messageCount >= session.maxMessages
          ? 'Session limit reached — use Reset demo to continue'
          : 'Ask about balances, transactions, or a demo transfer';

  return (
    <div className="flex h-full min-h-screen w-full overflow-hidden bg-[var(--bfs-bg)] text-[var(--bfs-text)]">
      <Sidebar
        accounts={session?.accounts ?? []}
        currencyCode={session?.currencyCode ?? 'INR'}
        messageCount={session?.messageCount ?? 0}
        maxMessages={session?.maxMessages ?? 20}
        isResetting={isResetting}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        onReset={handleReset}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <main className="flex-1 overflow-y-auto px-4 pt-6 pb-8 sm:px-8 lg:px-10">
          <div className="mx-auto max-w-[920px]">
            <header className="pb-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-bold tracking-[0.06em] text-[var(--bfs-accent)]">
                  Private mock banking
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(true)}
                    aria-label="Open accounts panel"
                    className="inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-3.5 text-sm font-bold text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] lg:hidden"
                  >
                    <Wallet className="h-4 w-4 text-[var(--bfs-accent)]" aria-hidden="true" />
                    <span>Accounts</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                    aria-label={
                      theme === 'dark'
                        ? 'Switch to light theme'
                        : 'Switch to dark theme'
                    }
                    title={
                      theme === 'dark'
                        ? 'Switch to light theme'
                        : 'Switch to dark theme'
                    }
                    className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--bfs-border)] bg-[var(--bfs-surface)] text-[var(--bfs-text)] transition-all duration-150 hover:-translate-y-px hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)]"
                  >
                    {theme === 'dark' ? (
                      <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
                    ) : (
                      <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <h1 className="mt-1.5 text-[clamp(1.9rem,4.2vw,3.1rem)] font-extrabold leading-[1.06] tracking-[-0.035em] text-[var(--bfs-text)] [text-wrap:balance]">
                BFS Banking Assistant
              </h1>
              <p className="mt-2 text-[0.98rem] leading-relaxed text-[var(--bfs-muted)]">
                <strong className="font-bold text-[var(--bfs-text)]">
                  Hi {session?.customerName ?? 'Uday'}
                </strong>{' '}
                — calm, clear help with demo balances, transactions, and
                transfers.
              </p>
            </header>

            {loadError && (
              <div
                role="alert"
                className="my-3 flex items-start gap-3 rounded-2xl border border-[var(--bfs-alert-border)] bg-[var(--bfs-alert-bg)] px-4 py-3 text-sm text-[var(--bfs-text)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{loadError}</span>
              </div>
            )}

            {session && !session.geminiConfigured && (
              <div
                role="status"
                className="my-3 flex items-start gap-3 rounded-2xl border border-[var(--bfs-alert-border)] bg-[var(--bfs-alert-bg)] px-4 py-3 text-sm text-[var(--bfs-text)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Gemini is not configured for this environment yet. Check your
                  API key in Settings &gt; Secrets, then reset the demo.
                </span>
              </div>
            )}

            {loadingSession ? (
              <div className="my-6 space-y-3" aria-busy="true">
                <div className="h-44 animate-pulse rounded-[26px] border border-[var(--bfs-border)] bg-[var(--bfs-surface)]" />
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="h-12 animate-pulse rounded-2xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)]" />
                  <div className="h-12 animate-pulse rounded-2xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)]" />
                </div>
              </div>
            ) : (
              <>
                {session && session.messages.length === 0 && (
                  <EmptyState
                    customerName={session.customerName}
                    disabled={chatDisabled}
                    onSelectPrompt={(prompt) => void sendPrompt(prompt)}
                  />
                )}

                {session && (
                  <ChatPanel
                    messages={session.messages}
                    isSending={isSending}
                  />
                )}

                {session?.pendingTransfer && (
                  <TransferCard
                    transfer={session.pendingTransfer}
                    isResolving={isResolving}
                    onConfirm={() => void handleTransferDecision(true)}
                    onCancel={() => void handleTransferDecision(false)}
                  />
                )}
              </>
            )}

            <div ref={bottomRef} />
          </div>
        </main>

        <div className="shrink-0 border-t border-[var(--bfs-border)] bg-[var(--bfs-bg)] px-4 py-3.5 sm:px-8 lg:px-10">
          <div className="mx-auto max-w-[920px]">
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 rounded-full border border-[var(--bfs-border)] bg-[var(--bfs-surface)] p-1.5 shadow-[var(--bfs-chat-shadow)] focus-within:border-[var(--bfs-accent)]"
            >
              <label htmlFor="chat-prompt-input" className="sr-only">
                Ask about balances, transactions, or a demo transfer
              </label>
              <input
                ref={inputRef}
                id="chat-prompt-input"
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                disabled={chatDisabled}
                placeholder={placeholder}
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent px-4 py-2 text-[0.95rem] text-[var(--bfs-text)] placeholder:text-[var(--bfs-muted)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={chatDisabled || !inputValue.trim()}
                aria-label="Send message"
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--bfs-accent)] text-[var(--bfs-accent-contrast)] transition-all duration-150 hover:bg-[var(--bfs-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>

            <p className="mt-2.5 text-center text-[0.76rem] text-[var(--bfs-muted)]">
              Mock banking demo · No real accounts or money.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
