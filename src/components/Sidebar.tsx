import {
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AccountView,
  AppMode,
  PortfolioSnapshotView,
  StatementDocumentView,
} from '../lib/types';

const MASKED_AMOUNT = '₹••••••';

interface SidebarProps {
  mode: AppMode;
  accounts: AccountView[];
  portfolioSummary: PortfolioSnapshotView | null;
  currencyCode: string;
  hideBalances: boolean;
  onToggleHideBalances: () => void;
  messageCount: number;
  maxMessages: number;
  isResetting: boolean;
  quickActionsDisabled: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onQuickPrompt: (prompt: string) => void;
  onReset: () => void;
  statementDoc: StatementDocumentView | null;
  statementMessageCount: number;
  statementMaxMessages: number;
  isClearingStatement: boolean;
  onClearStatement: () => void;
}

export function Sidebar({
  mode,
  accounts,
  portfolioSummary,
  currencyCode,
  hideBalances,
  onToggleHideBalances,
  messageCount,
  maxMessages,
  isResetting,
  quickActionsDisabled,
  mobileOpen,
  onCloseMobile,
  onQuickPrompt,
  onReset,
  statementDoc,
  statementMessageCount,
  statementMaxMessages,
  isClearingStatement,
  onClearStatement,
}: SidebarProps) {
  const activeCount = mode === 'banking' ? messageCount : statementMessageCount;
  const activeMax = mode === 'banking' ? maxMessages : statementMaxMessages;
  const progressPct = Math.min(
    100,
    Math.round((activeCount / Math.max(1, activeMax)) * 100),
  );

  const wealthRows = portfolioSummary
    ? [
        {
          label: 'PPF & NPS',
          value: portfolioSummary.ppfAndNpsTotalFormatted,
          prompt: 'Show my PPF and NPS balances with details.',
        },
        {
          label: `Fixed Deposits (${portfolioSummary.fdCount})`,
          value: portfolioSummary.fdTotalFormatted,
          prompt: 'Show all my fixed deposit amounts and maturity dates.',
        },
        {
          label: 'Mutual Funds',
          value: portfolioSummary.mfCurrentFormatted,
          prompt: 'What is my mutual fund balance?',
        },
        {
          label: `Stocks (${portfolioSummary.stocksCount})`,
          value: portfolioSummary.stocksCurrentFormatted,
          prompt: 'Show my stock portfolio list.',
        },
        {
          label: 'CC Bill Due',
          value: portfolioSummary.ccBillDueFormatted,
          prompt: 'Show my credit card bills and recent CC payments.',
        },
      ]
    : [];

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between overflow-y-auto px-5 py-6">
      <div>
        <div className="mb-6 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <strong className="text-lg font-extrabold tracking-[-0.04em] text-[var(--bfs-text)]">
              BFS
            </strong>
            <span className="text-xs font-medium text-[var(--bfs-muted)]">
              {mode === 'banking' ? 'Private Banking' : 'Statement Analyzer'}
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close panel"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === 'banking' ? (
          <>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-[var(--bfs-muted)]">
                Your accounts
              </h2>
              <button
                type="button"
                onClick={onToggleHideBalances}
                aria-label={hideBalances ? 'Show balances' : 'Hide balances'}
                aria-pressed={hideBalances}
                title={hideBalances ? 'Show balances' : 'Hide balances'}
                className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium text-[var(--bfs-muted)] transition-colors hover:bg-[var(--bfs-surface-soft)] hover:text-[var(--bfs-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)]"
              >
                {hideBalances ? (
                  <>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Show</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hide</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2.5" data-testid="account-cards">
              {accounts.map((account) => (
                <div
                  key={account.id}
                  data-testid={`account-card-${account.id}`}
                  className="rounded-xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)] p-4"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--bfs-text)]">
                      {account.name}
                    </span>
                    <span className="font-mono-tabular text-[var(--bfs-muted)]">
                      {account.mask}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-[1.35rem] font-bold tracking-[-0.03em] text-[var(--bfs-text)]">
                    {hideBalances ? MASKED_AMOUNT : account.balanceFormatted}
                  </div>
                  <div className="mt-1 text-[0.72rem] font-medium text-[var(--bfs-muted)]">
                    {currencyCode} · Available balance
                  </div>
                </div>
              ))}
            </div>

            {wealthRows.length > 0 && (
              <>
                <hr className="my-5 border-[var(--bfs-border)]" />

                <h2 className="mb-2 text-xs font-semibold text-[var(--bfs-muted)]">
                  Wealth &amp; cards
                </h2>

                <div className="divide-y divide-[var(--bfs-border)]">
                  {wealthRows.map((row) => (
                    <button
                      key={row.label}
                      type="button"
                      disabled={quickActionsDisabled}
                      onClick={() => {
                        onCloseMobile();
                        onQuickPrompt(row.prompt);
                      }}
                      className="group flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 py-2 text-left transition-colors hover:text-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="truncate text-xs font-medium text-[var(--bfs-muted)] transition-colors group-hover:text-[var(--bfs-text)]">
                        {row.label}
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <span className="font-mono-tabular text-xs font-semibold text-[var(--bfs-text)]">
                          {hideBalances ? MASKED_AMOUNT : row.value}
                        </span>
                        <ChevronRight
                          className="h-3.5 w-3.5 text-[var(--bfs-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--bfs-accent)]"
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <h2 className="mb-3 text-xs font-semibold text-[var(--bfs-muted)]">
              Uploaded statement
            </h2>

            {statementDoc ? (
              <div className="rounded-xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--bfs-text)]">
                  {statementDoc.fileType === 'pdf' ? (
                    <FileText
                      className="h-4 w-4 shrink-0 text-[var(--bfs-accent)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <FileSpreadsheet
                      className="h-4 w-4 shrink-0 text-[var(--bfs-accent)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{statementDoc.fileName}</span>
                </div>

                <div className="mt-3 divide-y divide-[var(--bfs-border)] text-xs">
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-[var(--bfs-muted)]">Rows parsed</span>
                    <span className="font-mono-tabular font-semibold text-[var(--bfs-text)]">
                      {statementDoc.reconciliation.rowCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-[var(--bfs-muted)]">Total debits</span>
                    <span className="font-mono-tabular font-semibold text-[var(--bfs-text)]">
                      {statementDoc.reconciliation.totalDebitsFormatted}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-[var(--bfs-muted)]">Total credits</span>
                    <span className="font-mono-tabular font-semibold text-[var(--bfs-accent)]">
                      {statementDoc.reconciliation.totalCreditsFormatted}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-[var(--bfs-muted)]">Balance check</span>
                    <span
                      className={`font-semibold ${
                        statementDoc.reconciliation.status === 'verified'
                          ? 'text-[var(--bfs-accent)]'
                          : 'text-[var(--bfs-text)]'
                      }`}
                    >
                      {statementDoc.reconciliation.status === 'verified'
                        ? 'Verified'
                        : statementDoc.reconciliation.status === 'mismatch'
                          ? 'Mismatch'
                          : 'Totals only'}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[var(--bfs-border)] p-4 text-xs leading-relaxed text-[var(--bfs-muted)]">
                No statement loaded. Upload a CSV or digital text PDF in the
                main panel to begin.
              </div>
            )}

            <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-[var(--bfs-muted)]">
              <div className="flex items-start gap-2">
                <ShieldCheck
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--bfs-accent)]"
                  aria-hidden="true"
                />
                <span>
                  Isolated from your Banking accounts, balances, and transfers.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--bfs-accent)]"
                  aria-hidden="true"
                />
                <span>
                  Kept strictly in memory (auto-expires after 15 minutes of
                  inactivity).
                </span>
              </div>
            </div>
          </>
        )}

        <hr className="my-5 border-[var(--bfs-border)]" />

        <h2 className="mb-2.5 text-xs font-semibold text-[var(--bfs-muted)]">
          {mode === 'banking' ? 'Banking session' : 'Statement session'}
        </h2>

        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--bfs-muted)]">
            <span className="tabular-nums">
              {activeCount} of {activeMax} messages used
            </span>
          </div>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bfs-surface-soft)]"
            role="progressbar"
            aria-label="Session message usage"
            aria-valuenow={activeCount}
            aria-valuemin={0}
            aria-valuemax={activeMax}
          >
            <div
              className="h-full rounded-full bg-[var(--bfs-accent)] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {mode === 'banking' ? (
          <>
            <button
              type="button"
              onClick={onReset}
              disabled={isResetting}
              className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isResetting ? 'Resetting…' : 'Reset session'}</span>
            </button>

            <p className="mt-3.5 text-xs leading-relaxed text-[var(--bfs-muted)]">
              Transfers always pause for your Confirm or Cancel decision before
              funds move.
            </p>
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onClearStatement();
            }}
            disabled={isClearingStatement || !statementDoc}
            className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:border-red-500/60 hover:text-red-600 dark:hover:text-red-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isClearingStatement ? 'Clearing…' : 'Clear statement'}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-label={
          mode === 'banking' ? 'Accounts and session' : 'Statement summary'
        }
        className="hidden w-[288px] shrink-0 border-r border-[var(--bfs-border)] bg-[var(--bfs-surface)] lg:block"
      >
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={
            mode === 'banking' ? 'Accounts and session' : 'Statement summary'
          }
        >
          <div
            className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-full w-[min(308px,88vw)] flex-col border-r border-[var(--bfs-border)] bg-[var(--bfs-surface)] shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
