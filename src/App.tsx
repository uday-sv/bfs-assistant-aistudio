import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Landmark,
  ListOrdered,
  Menu,
  Moon,
  RotateCcw,
  Send,
  Sun,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { EmptyState } from './components/EmptyState';
import { ChatPanel } from './components/ChatPanel';
import { TransferCard } from './components/TransferCard';
import { StatementPanel } from './components/StatementPanel';
import { TrustCenterPage } from './components/TrustCenterPage';
import { formatMoney } from './lib/banking';
import {
  apiFetch,
  formatClientError,
  type BufferedUploadFile,
} from './lib/apiClient';
import type {
  AppMode,
  InfoTab,
  SessionStateResponse,
  StatementSessionResponse,
  ThemeMode,
} from './lib/types';

const SESSION_STORAGE_KEY = 'bfs_session_id';
const THEME_STORAGE_KEY = 'bfs_ui_theme';
const HIDE_BALANCES_STORAGE_KEY = 'bfs_hide_balances';
const MASKED_AMOUNT = '₹••••••';

function resolveInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'light';
  }
  const params = new URLSearchParams(window.location.search);
  const queryTheme = params.get('theme');
  if (queryTheme === 'dark' || queryTheme === 'light') {
    return queryTheme;
  }
  try {
    const saved = window.sessionStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

function resolveInitialHideBalances(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.sessionStorage.getItem(HIDE_BALANCES_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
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
  const [mode, setMode] = useState<AppMode>('banking');
  const [activeView, setActiveView] = useState<'workspace' | 'info'>('workspace');
  const [infoTab, setInfoTab] = useState<InfoTab>('how-it-works');
  const [theme, setTheme] = useState<ThemeMode>(resolveInitialTheme);
  const [hideBalances, setHideBalances] = useState<boolean>(
    resolveInitialHideBalances,
  );

  // Banking mode state
  const [session, setSession] = useState<SessionStateResponse | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryPrompt, setRetryPrompt] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // Isolated Statement mode state (session ID held in memory only)
  const [statementSession, setStatementSession] =
    useState<StatementSessionResponse | null>(null);
  const [statementInput, setStatementInput] = useState('');
  const [statementError, setStatementError] = useState<string | null>(null);
  const [statementRetryPrompt, setStatementRetryPrompt] = useState<
    string | null
  >(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSendingStatement, setIsSendingStatement] = useState(false);
  const [isClearingStatement, setIsClearingStatement] = useState(false);
  const [pendingLockedFile, setPendingLockedFile] =
    useState<BufferedUploadFile | null>(null);
  const [retryUploadFile, setRetryUploadFile] =
    useState<BufferedUploadFile | null>(null);

  // Shared UI chrome state
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.sessionStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        HIDE_BALANCES_STORAGE_KEY,
        hideBalances ? '1' : '0',
      );
    } catch {
      // Ignore storage errors
    }
  }, [hideBalances]);

  const openInfoPage = useCallback((tab: InfoTab) => {
    setInfoTab(tab);
    setActiveView('info');
    setMenuOpen(false);
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const switchMode = useCallback((nextMode: AppMode) => {
    setMode(nextMode);
    setActiveView('workspace');
    setMenuOpen(false);
  }, []);

  const fetchBankingSession = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) {
      setLoadingSession(true);
    }
    try {
      const storedId = readStoredSessionId();
      const headers: Record<string, string> = {};
      if (storedId) {
        headers['x-session-id'] = storedId;
      }
      const response = await apiFetch('/api/session', {
        headers,
        retries: showSpinner ? 3 : 1,
        timeoutMs: 15_000,
      });
      if (!response.ok) {
        throw new Error('Could not initialize your banking session.');
      }
      const data = (await response.json()) as SessionStateResponse;
      storeSessionId(data.sessionId);
      setSession(data);
      setLoadError(null);
    } catch (err) {
      if (showSpinner) {
        setLoadError(
          formatClientError(err, 'Could not connect to the banking service.'),
        );
      }
    } finally {
      if (showSpinner) {
        setLoadingSession(false);
      }
    }
  }, []);

  const fetchStatementSession = useCallback(async (existingId?: string) => {
    try {
      const headers: Record<string, string> = {};
      if (existingId) {
        headers['x-statement-session-id'] = existingId;
      }
      const response = await apiFetch('/api/statement/session', {
        headers,
        retries: 2,
        timeoutMs: 15_000,
      });
      if (!response.ok) return;
      const data = (await response.json()) as StatementSessionResponse;
      setStatementSession(data);
    } catch {
      // Ignore transient background fetch errors
    }
  }, []);

  useEffect(() => {
    void fetchBankingSession(true);
    void fetchStatementSession();
  }, [fetchBankingSession, fetchStatementSession]);

  const needsConfigRefresh =
    !loadingSession && (!session || !session.geminiConfigured);

  useEffect(() => {
    if (!needsConfigRefresh) return;

    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void fetchBankingSession(false);
        void fetchStatementSession(statementSession?.statementSessionId);
      }
    };

    const intervalId = window.setInterval(refresh, 4000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [
    needsConfigRefresh,
    fetchBankingSession,
    fetchStatementSession,
    statementSession?.statementSessionId,
  ]);

  useEffect(() => {
    if (activeView !== 'workspace') return;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [
    activeView,
    mode,
    session?.messages.length,
    session?.pendingTransfer,
    isSending,
    statementSession?.messages.length,
    isSendingStatement,
  ]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  // ── Banking Handlers ──────────────────────────────────────────────────

  async function sendBankingPrompt(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || !session || isSending || isResolving) {
      return;
    }

    setActiveView('workspace');

    const optimisticId = `pending-${Date.now()}`;
    const optimisticUserMessage = {
      id: optimisticId,
      role: 'user' as const,
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    setInputValue('');
    setIsSending(true);
    setLoadError(null);
    setRetryPrompt(null);
    setSession((prev) =>
      prev
        ? {
            ...prev,
            messages: [...prev.messages, optimisticUserMessage],
          }
        : prev,
    );

    try {
      const response = await apiFetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-session-id': session.sessionId,
        },
        retries: 1,
        timeoutMs: 45_000,
        body: JSON.stringify({
          sessionId: session.sessionId,
          message: trimmed,
        }),
      });
      if (!response.ok) {
        const errBody = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errBody?.error || 'Could not reach the banking assistant.',
        );
      }
      const updated = (await response.json()) as SessionStateResponse;
      storeSessionId(updated.sessionId);
      setSession(updated);
    } catch (err) {
      setSession((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.filter((m) => m.id !== optimisticId),
            }
          : prev,
      );
      setRetryPrompt(trimmed);
      setLoadError(
        formatClientError(
          err,
          'Something went wrong while sending your message.',
        ),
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
      const response = await apiFetch('/api/transfer/resolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-session-id': session.sessionId,
        },
        retries: 1,
        timeoutMs: 20_000,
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
        formatClientError(err, 'Could not finish that transfer decision.'),
      );
    } finally {
      setIsResolving(false);
    }
  }

  async function handleResetBanking() {
    if (isResetting) return;
    setIsResetting(true);
    setLoadError(null);
    setRetryPrompt(null);
    try {
      const currentSessionId = session?.sessionId ?? readStoredSessionId();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (currentSessionId) {
        headers['x-session-id'] = currentSessionId;
      }
      const response = await apiFetch('/api/reset', {
        method: 'POST',
        headers,
        retries: 2,
        timeoutMs: 15_000,
        body: JSON.stringify(
          currentSessionId ? { sessionId: currentSessionId } : {},
        ),
      });
      if (!response.ok) {
        throw new Error('Could not reset the session.');
      }
      const fresh = (await response.json()) as SessionStateResponse;
      storeSessionId(fresh.sessionId);
      setSession(fresh);
      setInputValue('');
      setMobileDrawerOpen(false);
    } catch (err) {
      setLoadError(formatClientError(err, 'Could not reset the session.'));
    } finally {
      setIsResetting(false);
    }
  }

  // ── Statement Analyzer Handlers (Completely Isolated) ─────────────────

  async function uploadStatementFile(
    buffered: BufferedUploadFile,
    password?: string,
  ) {
    if (isUploading) return;
    setIsUploading(true);
    setUploadError(null);
    setRetryUploadFile(null);
    setStatementError(null);
    setStatementRetryPrompt(null);

    try {
      // Build FormData from an in-memory Blob copy so Android content:// handles never drop mid-upload
      const formData = new FormData();
      const blob = new Blob([buffered.buffer], { type: buffered.type });
      formData.append('file', blob, buffered.name);
      if (password !== undefined) {
        formData.append('password', password);
      }

      const headers: Record<string, string> = {};
      if (statementSession?.statementSessionId) {
        headers['x-statement-session-id'] = statementSession.statementSessionId;
      }

      const response = await apiFetch('/api/statement/upload', {
        method: 'POST',
        headers,
        retries: 2,
        timeoutMs: 45_000,
        body: formData,
      });

      const payload = (await response.json().catch(() => null)) as
        | (StatementSessionResponse & { error?: string; code?: string })
        | null;

      if (!response.ok) {
        const code = payload?.code;
        if (code === 'password_required' || code === 'invalid_password') {
          setPendingLockedFile(buffered);
          setUploadError(
            code === 'invalid_password'
              ? payload?.error || 'Incorrect PDF password. Please try again.'
              : null,
          );
          return;
        }
        setPendingLockedFile(null);
        setUploadError(
          payload?.error ||
            'Could not read this statement file. Try a digital text PDF or CSV export.',
        );
        return;
      }

      if (payload) {
        setPendingLockedFile(null);
        setRetryUploadFile(null);
        setStatementSession(payload);
        setStatementInput('');
      }
    } catch (err) {
      if (!password) {
        setRetryUploadFile(buffered);
      }
      setUploadError(
        formatClientError(
          err,
          'Could not upload the statement file. Please try again.',
        ),
      );
    } finally {
      setIsUploading(false);
    }
  }

  async function sendStatementPrompt(rawText: string) {
    const trimmed = rawText.trim();
    if (
      !trimmed ||
      !statementSession?.document ||
      isSendingStatement ||
      isUploading
    ) {
      return;
    }

    setActiveView('workspace');

    const optimisticId = `stmt-pending-${Date.now()}`;
    const optimisticUserMessage = {
      id: optimisticId,
      role: 'user' as const,
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    setStatementInput('');
    setIsSendingStatement(true);
    setStatementError(null);
    setStatementRetryPrompt(null);
    setStatementSession((prev) =>
      prev
        ? {
            ...prev,
            messages: [...prev.messages, optimisticUserMessage],
          }
        : prev,
    );

    try {
      const response = await apiFetch('/api/statement/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-statement-session-id': statementSession.statementSessionId,
        },
        retries: 1,
        timeoutMs: 45_000,
        body: JSON.stringify({
          statementSessionId: statementSession.statementSessionId,
          message: trimmed,
        }),
      });
      if (!response.ok) {
        const errBody = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errBody?.error || 'Could not reach the statement analyzer.',
        );
      }
      const updated = (await response.json()) as StatementSessionResponse;
      setStatementSession(updated);
    } catch (err) {
      setStatementSession((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.filter((m) => m.id !== optimisticId),
            }
          : prev,
      );
      setStatementRetryPrompt(trimmed);
      setStatementError(
        formatClientError(
          err,
          'Something went wrong while analyzing your statement.',
        ),
      );
    } finally {
      setIsSendingStatement(false);
      inputRef.current?.focus();
    }
  }

  async function handleClearStatement() {
    if (isClearingStatement) return;
    setIsClearingStatement(true);
    setUploadError(null);
    setRetryUploadFile(null);
    setStatementError(null);
    setStatementRetryPrompt(null);
    setPendingLockedFile(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (statementSession?.statementSessionId) {
        headers['x-statement-session-id'] = statementSession.statementSessionId;
      }
      const response = await apiFetch('/api/statement/clear', {
        method: 'POST',
        headers,
        retries: 2,
        timeoutMs: 15_000,
        body: JSON.stringify(
          statementSession?.statementSessionId
            ? { statementSessionId: statementSession.statementSessionId }
            : {},
        ),
      });
      if (response.ok) {
        const fresh = (await response.json()) as StatementSessionResponse;
        setStatementSession(fresh);
        setStatementInput('');
      }
    } catch (err) {
      setStatementError(
        formatClientError(err, 'Could not clear the statement right now.'),
      );
    } finally {
      setIsClearingStatement(false);
    }
  }

  function handleComposerSubmit(event: FormEvent) {
    event.preventDefault();
    if (mode === 'banking') {
      void sendBankingPrompt(inputValue);
    } else {
      void sendStatementPrompt(statementInput);
    }
  }

  const bankingChatDisabled =
    !session ||
    !session.geminiConfigured ||
    session.pendingTransfer !== null ||
    session.messageCount >= session.maxMessages ||
    isSending ||
    isResolving;

  const statementChatDisabled =
    !statementSession ||
    !statementSession.geminiConfigured ||
    !statementSession.document ||
    statementSession.messageCount >= statementSession.maxMessages ||
    isSendingStatement ||
    isUploading;

  const activeInput = mode === 'banking' ? inputValue : statementInput;
  const activeDisabled =
    mode === 'banking' ? bankingChatDisabled : statementChatDisabled;

  const bankingPlaceholder = !session
    ? 'Loading your banking session…'
    : !session.geminiConfigured
      ? 'Gemini is not configured for this session'
      : session.pendingTransfer
        ? 'Confirm or cancel the pending transfer above'
        : session.messageCount >= session.maxMessages
          ? 'Session limit reached — use Reset session to continue'
          : 'Ask about balances, PPF/NPS, FDs, cards, stocks, or a transfer';

  const statementPlaceholder = !statementSession?.geminiConfigured
    ? 'Gemini is not configured for this session'
    : !statementSession.document
      ? 'Upload a CSV or PDF statement above to ask questions'
      : statementSession.messageCount >= statementSession.maxMessages
        ? 'Statement message limit reached — clear and re-upload to continue'
        : 'Ask about totals, top merchants, monthly spend, or duplicates';

  const activePlaceholder =
    mode === 'banking' ? bankingPlaceholder : statementPlaceholder;

  const totalLiquidPaise = (session?.accounts ?? []).reduce(
    (sum, acc) => sum + acc.balancePaise,
    0,
  );
  const totalLiquidFormatted = formatMoney(totalLiquidPaise);

  return (
    <div className="flex h-full min-h-screen w-full overflow-hidden bg-[var(--bfs-bg)] text-[var(--bfs-text)]">
      <Sidebar
        mode={mode}
        accounts={session?.accounts ?? []}
        portfolioSummary={session?.portfolioSummary ?? null}
        currencyCode={session?.currencyCode ?? 'INR'}
        hideBalances={hideBalances}
        onToggleHideBalances={() => setHideBalances((prev) => !prev)}
        messageCount={session?.messageCount ?? 0}
        maxMessages={session?.maxMessages ?? 20}
        isResetting={isResetting}
        quickActionsDisabled={bankingChatDisabled}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        onQuickPrompt={(prompt) => void sendBankingPrompt(prompt)}
        onReset={() => void handleResetBanking()}
        statementDoc={statementSession?.document ?? null}
        statementMessageCount={statementSession?.messageCount ?? 0}
        statementMaxMessages={statementSession?.maxMessages ?? 20}
        isClearingStatement={isClearingStatement}
        onClearStatement={() => void handleClearStatement()}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Slim sticky workspace top bar */}
        <header className="sticky top-0 z-20 shrink-0 border-b border-[var(--bfs-border)] bg-[var(--bfs-bg)]/90 backdrop-blur-md">
          <div className="mx-auto max-w-[900px] px-4 py-3 sm:px-8 lg:px-10">
            <div className="flex items-center justify-between gap-2">
              <div
                ref={menuRef}
                className="relative flex min-w-0 items-center gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-label="Open menu"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title="Menu"
                  className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)]"
                >
                  <Menu className="h-[17px] w-[17px]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveView('workspace')}
                  className="flex min-w-0 cursor-pointer items-baseline gap-2 text-left"
                >
                  <span className="text-base font-extrabold tracking-[-0.04em] text-[var(--bfs-text)] lg:hidden">
                    BFS
                  </span>
                  <span className="truncate text-xs font-semibold text-[var(--bfs-muted)]">
                    {activeView === 'info'
                      ? 'Guide & Terms'
                      : mode === 'banking'
                        ? 'Private Banking'
                        : 'Statement Analyzer'}
                  </span>
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    aria-label="Quick actions"
                    className="absolute top-11 left-0 z-30 w-60 rounded-xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)] p-1.5 shadow-[var(--bfs-menu-shadow)]"
                  >
                    {mode === 'banking' ? (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            setMobileDrawerOpen(true);
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] lg:hidden"
                        >
                          <Wallet
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>View accounts</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          disabled={bankingChatDisabled}
                          onClick={() => {
                            setMenuOpen(false);
                            void sendBankingPrompt('What are my balances?');
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Wallet
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>Check balances</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          disabled={bankingChatDisabled}
                          onClick={() => {
                            setMenuOpen(false);
                            void sendBankingPrompt(
                              'Show my last 5 transactions.',
                            );
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <ListOrdered
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>Recent transactions</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          disabled={bankingChatDisabled}
                          onClick={() => {
                            setMenuOpen(false);
                            void sendBankingPrompt(
                              'Check my PPF, NPS, and FD amounts.',
                            );
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Landmark
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>PPF, NPS &amp; FDs</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          disabled={bankingChatDisabled}
                          onClick={() => {
                            setMenuOpen(false);
                            void sendBankingPrompt(
                              'Show my credit card bills and payments.',
                            );
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CreditCard
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>Credit card bills</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          disabled={bankingChatDisabled}
                          onClick={() => {
                            setMenuOpen(false);
                            void sendBankingPrompt(
                              'What is my mutual fund balance and stock portfolio?',
                            );
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <TrendingUp
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>MF &amp; stock portfolio</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          disabled={bankingChatDisabled}
                          onClick={() => {
                            setMenuOpen(false);
                            setActiveView('workspace');
                            setInputValue('Transfer ₹');
                            inputRef.current?.focus();
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <ArrowLeftRight
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>New transfer</span>
                        </button>

                        <hr className="my-1.5 border-[var(--bfs-border)]" />

                        <button
                          type="button"
                          role="menuitem"
                          disabled={isResetting}
                          onClick={() => {
                            setMenuOpen(false);
                            void handleResetBanking();
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <RotateCcw
                            className="h-4 w-4 text-[var(--bfs-muted)]"
                            aria-hidden="true"
                          />
                          <span>
                            {isResetting ? 'Resetting…' : 'Reset session'}
                          </span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            setMobileDrawerOpen(true);
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] lg:hidden"
                        >
                          <FileSpreadsheet
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>Statement summary</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          disabled={statementChatDisabled}
                          onClick={() => {
                            setMenuOpen(false);
                            void sendStatementPrompt(
                              'Summarize my total inflows, outflows, and top merchants.',
                            );
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <ListOrdered
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>Summarize statement</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          disabled={statementChatDisabled}
                          onClick={() => {
                            setMenuOpen(false);
                            void sendStatementPrompt(
                              'Check for any potential duplicate charges.',
                            );
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <AlertTriangle
                            className="h-4 w-4 text-[var(--bfs-accent)]"
                            aria-hidden="true"
                          />
                          <span>Check duplicates</span>
                        </button>

                        <hr className="my-1.5 border-[var(--bfs-border)]" />

                        <button
                          type="button"
                          role="menuitem"
                          disabled={
                            isClearingStatement || !statementSession?.document
                          }
                          onClick={() => {
                            setMenuOpen(false);
                            void handleClearStatement();
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Trash2
                            className="h-4 w-4 text-[var(--bfs-muted)]"
                            aria-hidden="true"
                          />
                          <span>Clear statement</span>
                        </button>
                      </>
                    )}

                    <hr className="my-1.5 border-[var(--bfs-border)]" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openInfoPage('how-it-works')}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:bg-[var(--bfs-surface-soft)]"
                    >
                      <BookOpen
                        className="h-4 w-4 text-[var(--bfs-muted)]"
                        aria-hidden="true"
                      />
                      <span>How it works &amp; Terms</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Desktop inline mode switcher (sm and up) */}
              <div
                role="tablist"
                aria-label="Workspace mode"
                className="hidden items-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)] p-0.5 sm:inline-flex"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'workspace' && mode === 'banking'}
                  onClick={() => switchMode('banking')}
                  className={`min-h-[32px] cursor-pointer whitespace-nowrap rounded-md px-3.5 text-xs font-semibold transition-colors ${
                    activeView === 'workspace' && mode === 'banking'
                      ? 'bg-[var(--bfs-surface)] text-[var(--bfs-text)] shadow-[var(--bfs-shadow)]'
                      : 'text-[var(--bfs-muted)] hover:text-[var(--bfs-text)]'
                  }`}
                >
                  Banking
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={
                    activeView === 'workspace' && mode === 'statement'
                  }
                  onClick={() => switchMode('statement')}
                  className={`min-h-[32px] cursor-pointer whitespace-nowrap rounded-md px-3.5 text-xs font-semibold transition-colors ${
                    activeView === 'workspace' && mode === 'statement'
                      ? 'bg-[var(--bfs-surface)] text-[var(--bfs-text)] shadow-[var(--bfs-shadow)]'
                      : 'text-[var(--bfs-muted)] hover:text-[var(--bfs-text)]'
                  }`}
                >
                  Statement
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label={
                    mode === 'banking'
                      ? 'Open accounts panel'
                      : 'Open statement summary panel'
                  }
                  className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-3 text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] lg:hidden"
                >
                  {mode === 'banking' ? (
                    <>
                      <Wallet
                        className="h-3.5 w-3.5 text-[var(--bfs-accent)]"
                        aria-hidden="true"
                      />
                      <span>Accounts</span>
                    </>
                  ) : (
                    <>
                      <FileSpreadsheet
                        className="h-3.5 w-3.5 text-[var(--bfs-accent)]"
                        aria-hidden="true"
                      />
                      <span>Summary</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
                  }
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
                  className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)]"
                >
                  {theme === 'dark' ? (
                    <Sun className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Dedicated mobile mode switcher row (< sm) so nothing overlaps */}
            <div
              role="tablist"
              aria-label="Workspace mode"
              className="mt-2.5 grid grid-cols-2 rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)] p-0.5 sm:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'workspace' && mode === 'banking'}
                onClick={() => switchMode('banking')}
                className={`min-h-[36px] cursor-pointer whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                  activeView === 'workspace' && mode === 'banking'
                    ? 'bg-[var(--bfs-surface)] text-[var(--bfs-text)] shadow-[var(--bfs-shadow)]'
                    : 'text-[var(--bfs-muted)] hover:text-[var(--bfs-text)]'
                }`}
              >
                Banking
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={
                  activeView === 'workspace' && mode === 'statement'
                }
                onClick={() => switchMode('statement')}
                className={`min-h-[36px] cursor-pointer whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                  activeView === 'workspace' && mode === 'statement'
                    ? 'bg-[var(--bfs-surface)] text-[var(--bfs-text)] shadow-[var(--bfs-shadow)]'
                    : 'text-[var(--bfs-muted)] hover:text-[var(--bfs-text)]'
                }`}
              >
                Statement
              </button>
            </div>
          </div>
        </header>

        <main
          ref={mainScrollRef}
          className="flex-1 overflow-y-auto px-4 pt-2 pb-8 sm:px-8 lg:px-10"
        >
          <div className="mx-auto max-w-[900px]">
            {activeView === 'info' ? (
              <TrustCenterPage
                activeTab={infoTab}
                returnMode={mode}
                onSelectTab={setInfoTab}
                onBack={() => setActiveView('workspace')}
              />
            ) : mode === 'banking' ? (
              <>
                {/* Mobile Total Liquid Balance glance strip (< lg) */}
                {session && session.accounts.length > 0 && (
                  <div className="bfs-surface-card mt-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--bfs-border)] px-4 py-3 lg:hidden">
                    <button
                      type="button"
                      onClick={() => setMobileDrawerOpen(true)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 text-left"
                    >
                      <div className="min-w-0">
                        <div className="text-[0.72rem] font-medium text-[var(--bfs-muted)]">
                          Total liquid balance
                        </div>
                        <div className="mt-0.5 font-mono-tabular text-base font-bold tracking-[-0.02em] text-[var(--bfs-text)]">
                          {hideBalances ? MASKED_AMOUNT : totalLiquidFormatted}
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[var(--bfs-accent)]">
                        <span>Details</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setHideBalances((prev) => !prev)}
                      aria-label={
                        hideBalances ? 'Show balances' : 'Hide balances'
                      }
                      aria-pressed={hideBalances}
                      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)] text-[var(--bfs-muted)] transition-colors hover:text-[var(--bfs-text)]"
                    >
                      {hideBalances ? (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                )}

                {loadError && (
                  <div
                    role="alert"
                    className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bfs-alert-border)] bg-[var(--bfs-alert-bg)] px-4 py-3 text-sm text-[var(--bfs-text)]"
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>{loadError}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {retryPrompt && (
                        <button
                          type="button"
                          onClick={() => void sendBankingPrompt(retryPrompt)}
                          disabled={isSending}
                          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--bfs-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--bfs-accent-contrast)] transition-colors hover:bg-[var(--bfs-accent-hover)] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}
                      {!session && (
                        <button
                          type="button"
                          onClick={() => void fetchBankingSession(true)}
                          disabled={loadingSession}
                          className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--bfs-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--bfs-accent-contrast)] transition-colors hover:bg-[var(--bfs-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {session && !session.geminiConfigured && (
                  <div
                    role="status"
                    className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bfs-alert-border)] bg-[var(--bfs-alert-bg)] px-4 py-3 text-sm text-[var(--bfs-text)]"
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>
                        Gemini is not configured for this environment yet. Check
                        your API key in Settings &gt; Secrets, then reset the
                        session.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleResetBanking()}
                      disabled={isResetting}
                      className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isResetting ? 'Resetting…' : 'Reset session'}
                      </span>
                    </button>
                  </div>
                )}

                {loadingSession ? (
                  <div className="my-6 space-y-3" aria-busy="true">
                    <div className="h-24 animate-pulse rounded-xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)]" />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="h-12 animate-pulse rounded-xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)]" />
                      <div className="h-12 animate-pulse rounded-xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)]" />
                    </div>
                  </div>
                ) : (
                  <>
                    {session && session.messages.length === 0 && (
                      <EmptyState
                        customerName={session.customerName}
                        disabled={bankingChatDisabled}
                        onSelectPrompt={(prompt) =>
                          void sendBankingPrompt(prompt)
                        }
                      />
                    )}

                    {session && (
                      <ChatPanel
                        messages={session.messages}
                        isSending={isSending}
                        loadingText="Checking your accounts…"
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
              </>
            ) : (
              <>
                {statementError && (
                  <div
                    role="alert"
                    className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bfs-alert-border)] bg-[var(--bfs-alert-bg)] px-4 py-3 text-sm text-[var(--bfs-text)]"
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>{statementError}</span>
                    </div>
                    {statementRetryPrompt && (
                      <button
                        type="button"
                        onClick={() =>
                          void sendStatementPrompt(statementRetryPrompt)
                        }
                        disabled={isSendingStatement}
                        className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--bfs-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--bfs-accent-contrast)] transition-colors hover:bg-[var(--bfs-accent-hover)] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                )}

                {statementSession && !statementSession.geminiConfigured && (
                  <div
                    role="status"
                    className="my-4 flex items-start gap-3 rounded-xl border border-[var(--bfs-alert-border)] bg-[var(--bfs-alert-bg)] px-4 py-3 text-sm text-[var(--bfs-text)]"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>
                      Gemini is not configured yet. You can still upload and
                      reconcile a statement now; add GEMINI_API_KEY in Settings
                      &gt; Secrets to ask Q&amp;A.
                    </span>
                  </div>
                )}

                <StatementPanel
                  document={statementSession?.document ?? null}
                  messages={statementSession?.messages ?? []}
                  isUploading={isUploading}
                  isSending={isSendingStatement}
                  isClearing={isClearingStatement}
                  chatDisabled={statementChatDisabled}
                  uploadError={uploadError}
                  canRetryUpload={retryUploadFile !== null}
                  passwordRequired={pendingLockedFile !== null}
                  pendingFileName={pendingLockedFile?.name ?? null}
                  onSelectFile={(file) => void uploadStatementFile(file)}
                  onFileReadError={(message) => {
                    setRetryUploadFile(null);
                    setPendingLockedFile(null);
                    setUploadError(message);
                  }}
                  onRetryUpload={() => {
                    if (retryUploadFile) {
                      void uploadStatementFile(retryUploadFile);
                    }
                  }}
                  onSubmitPassword={(pwd) => {
                    if (pendingLockedFile) {
                      void uploadStatementFile(pendingLockedFile, pwd);
                    }
                  }}
                  onCancelPassword={() => {
                    setPendingLockedFile(null);
                    setRetryUploadFile(null);
                    setUploadError(null);
                  }}
                  onSelectPrompt={(prompt) => void sendStatementPrompt(prompt)}
                  onClearStatement={() => void handleClearStatement()}
                />
              </>
            )}

            <div ref={bottomRef} />
          </div>
        </main>

        {activeView === 'workspace' && (
          <div className="shrink-0 border-t border-[var(--bfs-border)] bg-[var(--bfs-bg)] px-4 py-3 sm:px-8 lg:px-10">
            <div className="mx-auto max-w-[900px]">
              <form
                onSubmit={handleComposerSubmit}
                className="bfs-surface-card flex items-center gap-2 rounded-xl border border-[var(--bfs-border)] p-1.5 transition-colors focus-within:border-[var(--bfs-accent)]"
              >
                <label htmlFor="chat-prompt-input" className="sr-only">
                  {activePlaceholder}
                </label>
                <input
                  ref={inputRef}
                  id="chat-prompt-input"
                  type="text"
                  value={activeInput}
                  onChange={(e) =>
                    mode === 'banking'
                      ? setInputValue(e.target.value)
                      : setStatementInput(e.target.value)
                  }
                  disabled={activeDisabled}
                  placeholder={activePlaceholder}
                  autoComplete="off"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-[var(--bfs-text)] placeholder:text-[var(--bfs-muted)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={activeDisabled || !activeInput.trim()}
                  aria-label="Send message"
                  className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--bfs-accent)] text-[var(--bfs-accent-contrast)] transition-colors hover:bg-[var(--bfs-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>

              <footer className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-[0.73rem] text-[var(--bfs-muted)]">
                <span>
                  {mode === 'banking'
                    ? 'Transfers always pause for your Confirm decision.'
                    : 'Isolated, read-only, in-memory statement analysis.'}
                </span>
                <nav
                  aria-label="Guide and legal links"
                  className="flex items-center gap-2"
                >
                  <button
                    type="button"
                    onClick={() => openInfoPage('how-it-works')}
                    className="cursor-pointer underline-offset-4 transition-colors hover:text-[var(--bfs-text)] hover:underline"
                  >
                    How it works
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => openInfoPage('privacy')}
                    className="cursor-pointer underline-offset-4 transition-colors hover:text-[var(--bfs-text)] hover:underline"
                  >
                    Privacy
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => openInfoPage('terms')}
                    className="cursor-pointer underline-offset-4 transition-colors hover:text-[var(--bfs-text)] hover:underline"
                  >
                    Terms
                  </button>
                </nav>
              </footer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
