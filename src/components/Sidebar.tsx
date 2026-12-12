import { RotateCcw, X } from 'lucide-react';
import type { AccountView } from '../lib/types';

interface SidebarProps {
  accounts: AccountView[];
  currencyCode: string;
  messageCount: number;
  maxMessages: number;
  isResetting: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onReset: () => void;
}

export function Sidebar({
  accounts,
  currencyCode,
  messageCount,
  maxMessages,
  isResetting,
  mobileOpen,
  onCloseMobile,
  onReset,
}: SidebarProps) {
  const progressPct = Math.min(100, Math.round((messageCount / Math.max(1, maxMessages)) * 100));

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between overflow-y-auto px-5 py-7">
      <div>
        <div className="mb-7 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <strong className="text-[1.4rem] font-extrabold tracking-[-0.04em] text-[var(--bfs-text)]">
              BFS
            </strong>
            <span className="text-[0.82rem] font-medium text-[var(--bfs-muted)]">
              demo banking
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close accounts panel"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--bfs-border)] bg-[var(--bfs-surface)] text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2 className="mb-3 text-xs font-bold tracking-[0.06em] text-[var(--bfs-accent)]">
          Your accounts
        </h2>

        <div className="space-y-3.5" data-testid="account-cards">
          {accounts.map((account) => (
            <div
              key={account.id}
              data-testid={`account-card-${account.id}`}
              className="bfs-account-card rounded-[20px] border border-[var(--bfs-border)] p-4"
            >
              <div className="mb-2 flex items-center justify-between gap-2 text-[0.82rem]">
                <span className="font-bold text-[var(--bfs-text)]">
                  {account.name}
                </span>
                <span className="font-mono-tabular text-[var(--bfs-muted)]">
                  {account.mask}
                </span>
              </div>
              <div className="tabular-nums text-[1.55rem] font-extrabold tracking-[-0.03em] text-[var(--bfs-text)]">
                {account.balanceFormatted}
              </div>
              <div className="mt-1 text-[0.75rem] font-semibold text-[var(--bfs-muted)]">
                {currencyCode} · Mock balance
              </div>
            </div>
          ))}
        </div>

        <p className="mt-3 text-[0.78rem] leading-[1.45] text-[var(--bfs-muted)]">
          Every visitor receives an isolated demo bank and chat history.
        </p>

        <hr className="my-5 border-[var(--bfs-border)]" />

        <h2 className="mb-2.5 text-xs font-bold tracking-[0.06em] text-[var(--bfs-accent)]">
          Session
        </h2>

        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between text-[0.8rem] text-[var(--bfs-muted)]">
            <span className="tabular-nums">
              {messageCount} of {maxMessages} messages used
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[var(--bfs-surface-soft)]"
            role="progressbar"
            aria-label="Session message usage"
            aria-valuenow={messageCount}
            aria-valuemin={0}
            aria-valuemax={maxMessages}
          >
            <div
              className="h-full rounded-full bg-[var(--bfs-accent)] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onReset}
          disabled={isResetting}
          className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-4 py-2 text-sm font-bold text-[var(--bfs-text)] transition-all duration-150 hover:-translate-y-px hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>{isResetting ? 'Resetting…' : 'Reset demo'}</span>
        </button>

        <p className="mt-4 text-[0.78rem] leading-[1.5] text-[var(--bfs-muted)]">
          Transfers always pause for your Confirm or Cancel decision. Mock data
          only; no real money moves.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-label="Accounts and session"
        className="hidden w-[300px] shrink-0 border-r border-[var(--bfs-border)] bg-[var(--bfs-surface)] lg:block"
      >
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Accounts and session"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-full w-[min(320px,88vw)] flex-col border-r border-[var(--bfs-border)] bg-[var(--bfs-surface)] shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
