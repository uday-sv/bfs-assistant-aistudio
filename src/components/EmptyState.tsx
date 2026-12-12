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
    <div className="my-5 space-y-4">
      <section className="bfs-empty-hero rounded-[26px] border border-[var(--bfs-border)] p-6 sm:p-8">
        <p className="mb-1.5 text-xs font-bold tracking-[0.06em] text-[var(--bfs-accent)]">
          Welcome back, {customerName}
        </p>
        <h2 className="text-[clamp(1.5rem,3.4vw,2.2rem)] font-extrabold leading-[1.12] tracking-[-0.03em] text-[var(--bfs-text)] [text-wrap:balance]">
          What would you like to check?
        </h2>
        <p className="mt-2.5 max-w-[620px] text-[0.98rem] leading-[1.6] text-[var(--bfs-muted)]">
          Ask about balances, recent activity, searches by amount or date, or
          prepare a safe demo transfer.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
              className={`group flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-4 py-3 text-left text-[0.9rem] font-semibold text-[var(--bfs-text)] transition-all duration-150 hover:-translate-y-px hover:border-[var(--bfs-accent)] hover:shadow-[0_8px_18px_rgba(15,118,110,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50 ${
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
