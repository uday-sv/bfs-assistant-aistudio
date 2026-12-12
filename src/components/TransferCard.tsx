import { ArrowRight, Check, X } from 'lucide-react';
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
      className="my-4 rounded-[24px] border border-[var(--bfs-border)] bg-[var(--bfs-surface)] p-5 shadow-[var(--bfs-chat-shadow)] sm:p-6"
    >
      <p className="mb-1 text-xs font-bold tracking-[0.06em] text-[var(--bfs-accent)]">
        Review before moving
      </p>
      <h3 className="text-[1.35rem] font-extrabold tracking-[-0.03em] text-[var(--bfs-text)]">
        Confirm transfer
      </h3>

      <div className="my-3 tabular-nums text-[clamp(2rem,6vw,3rem)] font-extrabold leading-none tracking-[-0.04em] text-[var(--bfs-accent)]">
        {transfer.amountFormatted}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 text-[0.98rem] font-bold text-[var(--bfs-text)]">
        <span>{transfer.sourceName}</span>
        <ArrowRight
          className="h-4 w-4 text-[var(--bfs-accent)]"
          aria-hidden="true"
        />
        <span>{transfer.destinationName}</span>
      </div>

      <p className="mt-3 text-[0.9rem] leading-[1.55] text-[var(--bfs-muted)]">
        This is a mock transfer. Nothing moves until you choose Confirm, and the
        bank checks the rules again first.
      </p>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={isResolving}
          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[var(--bfs-accent)] bg-[var(--bfs-accent)] px-5 py-2.5 text-sm font-bold text-[var(--bfs-accent-contrast)] transition-all duration-150 hover:-translate-y-px hover:bg-[var(--bfs-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>{isResolving ? 'Processing…' : 'Confirm transfer'}</span>
        </button>

        <button
          type="button"
          onClick={onCancel}
          disabled={isResolving}
          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-5 py-2.5 text-sm font-bold text-[var(--bfs-text)] transition-all duration-150 hover:-translate-y-px hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          <span>Cancel transfer</span>
        </button>
      </div>
    </section>
  );
}
