import { ArrowUpRight } from 'lucide-react';
import { EXAMPLE_PROMPTS } from '../lib/banking';

interface EmptyStateProps {
  customerName: string;
  disabled: boolean;
  onSelectPrompt: (prompt: string) => void;
}

export function EmptyState({
  customerName,
  disabled,
  onSelectPrompt,
}: EmptyStateProps) {
  return (
    <div className="my-6 space-y-5">
      <section className="space-y-1.5">
        <p className="text-xs font-semibold text-[var(--bfs-accent)]">
          Good to see you, {customerName}
        </p>
        <h1 className="text-[clamp(1.5rem,3vw,2rem)] font-bold leading-[1.15] tracking-[-0.03em] text-[var(--bfs-text)] [text-wrap:balance]">
          What would you like to review?
        </h1>
        <p className="max-w-[58ch] text-sm leading-relaxed text-[var(--bfs-muted)]">
          Check balances, recent transactions, PPF &amp; NPS, fixed deposits,
          credit card bills, mutual funds, stocks, or prepare a transfer.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {EXAMPLE_PROMPTS.map((prompt, index) => {
          const isFullWidthTail =
            EXAMPLE_PROMPTS.length % 2 === 1 &&
            index === EXAMPLE_PROMPTS.length - 1;
          return (
            <button
              key={prompt}
              type="button"
              disabled={disabled}
              onClick={() => onSelectPrompt(prompt)}
              className={`bfs-surface-card group flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--bfs-border)] px-4 py-3 text-left text-[0.88rem] font-medium text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50 ${
                isFullWidthTail ? 'sm:col-span-2' : ''
              }`}
            >
              <span className="leading-snug">{prompt}</span>
              <ArrowUpRight
                className="h-4 w-4 shrink-0 text-[var(--bfs-muted)] transition-colors group-hover:text-[var(--bfs-accent)]"
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
