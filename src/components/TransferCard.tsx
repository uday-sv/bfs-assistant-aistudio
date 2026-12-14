import { AlertTriangle, ArrowRight, Check, X } from 'lucide-react';
import type { PendingTransferView } from '../lib/types';

interface TransferCardProps {
  transfer: PendingTransferView;
  isResolving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function TransferCard({
  transfer,
  isResolving,
  onConfirm,
  onCancel,
}: TransferCardProps) {
  return (
    <section
      aria-label="Pending transfer confirmation"
      data-testid="transfer-confirmation-card"
      className="bfs-surface-card my-4 rounded-xl border border-[var(--bfs-border)] p-5 sm:p-6"
    >
      <p className="text-xs font-semibold text-[var(--bfs-accent)]">
        Review before moving
      </p>
      <h3 className="mt-1 text-lg font-bold tracking-[-0.02em] text-[var(--bfs-text)]">
        Confirm transfer
      </h3>

      <div className="my-3.5 font-mono-tabular text-[clamp(1.85rem,5vw,2.6rem)] font-bold leading-none tracking-[-0.04em] text-[var(--bfs-text)]">
        {transfer.amountFormatted}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--bfs-text)]">
        <span>{transfer.sourceName}</span>
        <ArrowRight
          className="h-4 w-4 text-[var(--bfs-accent)]"
          aria-hidden="true"
        />
        <span>{transfer.destinationName}</span>
      </div>

      <div className="mt-4 divide-y divide-[var(--bfs-border)] border-y border-[var(--bfs-border)] text-xs sm:text-[0.82rem]">
        <div className="flex items-center justify-between gap-3 py-2.5">
          <span className="text-[var(--bfs-muted)]">
            {transfer.sourceName} after transfer
          </span>
          <span className="font-mono-tabular font-semibold text-[var(--bfs-text)]">
            {transfer.sourceBalanceBeforeFormatted} →{' '}
            {transfer.sourceBalanceAfterFormatted}
          </span>
        </div>

        {transfer.destinationBalanceAfterFormatted && (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-[var(--bfs-muted)]">
              {transfer.destinationName} after transfer
            </span>
            <span className="font-mono-tabular font-semibold text-[var(--bfs-text)]">
              {transfer.destinationBalanceAfterFormatted}
            </span>
          </div>
        )}
      </div>

      {transfer.creditCardOverpaymentWarning && (
        <div
          role="alert"
          className="mt-3.5 flex items-start gap-2.5 rounded-lg border border-[var(--bfs-alert-border)] bg-[var(--bfs-alert-bg)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--bfs-text)]"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <span>{transfer.creditCardOverpaymentWarning}</span>
        </div>
      )}

      <p className="mt-3 text-xs leading-relaxed text-[var(--bfs-muted)]">
        Nothing moves until you choose Confirm. Balances and transfer limits are
        re-verified before execution.
      </p>

      <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={isResolving}
          className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--bfs-accent)] px-4 py-2 text-sm font-semibold text-[var(--bfs-accent-contrast)] transition-colors hover:bg-[var(--bfs-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>{isResolving ? 'Processing…' : 'Confirm transfer'}</span>
        </button>

        <button
          type="button"
          onClick={onCancel}
          disabled={isResolving}
          className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-4 py-2 text-sm font-semibold text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          <span>Cancel transfer</span>
        </button>
      </div>
    </section>
  );
}
