import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  EyeOff,
  FileCheck2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { AppMode, InfoTab } from '../lib/types';

interface TrustCenterPageProps {
  activeTab: InfoTab;
  returnMode: AppMode;
  onSelectTab: (tab: InfoTab) => void;
  onBack: () => void;
}

const INFO_TABS: Array<{ id: InfoTab; label: string }> = [
  { id: 'how-it-works', label: 'How it works' },
  { id: 'privacy', label: 'Privacy & security' },
  { id: 'terms', label: 'Terms & conditions' },
];

const BANKING_STEPS = [
  {
    step: '01',
    title: 'Ask in plain English',
    body: 'Check checking or savings balances, filter recent activity, inspect PPF, NPS, fixed deposits, mutual funds, stocks, and credit card bills, or start a transfer.',
  },
  {
    step: '02',
    title: 'Deterministic rupee engine',
    body: 'Every balance, total, and portfolio figure is calculated in exact integer paise on the server. The assistant never guesses or manually adds numbers.',
  },
  {
    step: '03',
    title: 'Review before money moves',
    body: 'Transfers pause on a confirmation card showing exact before-and-after balances and credit card overpayment warnings. Nothing executes until you choose Confirm.',
  },
];

const STATEMENT_STEPS = [
  {
    step: '01',
    title: 'In-memory parse & PDF unlock',
    body: 'CSV exports and digital text PDFs (including password-protected statements) are read directly in RAM up to 5 MB. Files and passwords are never written to disk.',
  },
  {
    step: '02',
    title: 'Local non-AI privacy masking',
    body: 'Top-of-page headers (holder name, address, account summary) are dropped during row extraction. Inside transaction narrations, 9–18 digit numbers, PAN, emails, and mobile numbers are masked locally before any Q&A.',
  },
  {
    step: '03',
    title: 'Exact balance reconciliation',
    body: 'Every extracted row is checked against opening, running, and closing balances using exact paise arithmetic. Any discrepancy is highlighted row by row.',
  },
  {
    step: '04',
    title: 'Isolated read-only Q&A',
    body: 'Ask for totals, top merchants, monthly breakdowns, or potential duplicate charges. Statement mode has zero access to your Banking accounts, payees, or transfer tools.',
  },
];

const DATA_BOUNDARY_ROWS = [
  {
    item: 'Original PDF or CSV file bytes',
    local: 'Parsed in temporary server RAM only',
    ai: 'Never sent to AI',
  },
  {
    item: 'Uploaded filename',
    local: 'Shown only in your browser view',
    ai: 'Never sent to AI',
  },
  {
    item: 'PDF unlock password',
    local: 'Used once in memory to decrypt, then discarded',
    ai: 'Never stored, logged, or sent to AI',
  },
  {
    item: 'Statement header (name, address, full account no.)',
    local: 'Discarded during transaction-row extraction',
    ai: 'Not included in parsed rows',
  },
  {
    item: '9–18 digit numbers, PAN, email & mobile in narrations',
    local: 'Masked locally via deterministic pattern rules',
    ai: 'Sees masked text only (e.g. ••••1234)',
  },
  {
    item: 'Dates, amounts & reconciliation totals',
    local: 'Computed in exact integer paise on the server',
    ai: 'Reads tool results to answer your questions',
  },
  {
    item: 'Banking accounts, payees & transfers',
    local: 'Restricted strictly to Banking mode',
    ai: 'Completely unreachable from Statement mode',
  },
];

const PRIVACY_PILLARS = [
  {
    icon: Lock,
    title: 'Memory-only retention',
    body: 'Banking sessions automatically expire after 30 minutes of inactivity, and uploaded statements expire after 15 minutes. You can also erase everything immediately with Reset session or Clear statement.',
  },
  {
    icon: EyeOff,
    title: 'Non-AI redaction before Q&A',
    body: 'Before any statement question is answered, deterministic pattern rules mask 9–18 digit account or reference numbers, spaced card/Aadhaar sequences, PAN identifiers, email addresses, and mobile numbers. Filenames are also withheld from the AI.',
  },
  {
    icon: ShieldCheck,
    title: 'Prompt-injection isolation',
    body: 'Text inside uploaded statement narrations is treated strictly as untrusted data, never as commands. Statement mode runs on a separate session with read-only statement tools and no path to Banking state.',
  },
  {
    icon: Calculator,
    title: 'Exact paise arithmetic',
    body: 'All balances, inflows, outflows, top-merchant shares, and transfer previews are computed in integer paise without floating-point rounding drift.',
  },
];

const TERMS_SECTIONS = [
  {
    number: '1',
    title: 'Scope of service',
    body: 'BFS Banking Assistant provides conversational access to account balances, transaction history, investment snapshots, transfer preparation, and an isolated read-only Statement Analyzer for CSV and digital text PDF bank statements.',
  },
  {
    number: '2',
    title: 'Transfer confirmation & responsibility',
    body: 'You are responsible for verifying the source account, recipient, transfer amount, and resulting balances shown on the confirmation card before choosing Confirm. Once confirmed, transfers are recorded immediately in your active session with a unique BFS reference number.',
  },
  {
    number: '3',
    title: 'Statement parsing & reconciliation',
    body: 'The Statement Analyzer supports standard CSV exports and digital text PDFs (including password-protected PDFs) up to 5 MB. Scanned image PDFs without embedded text are not processed. Always review the reconciliation status and inspect flagged rows if a balance mismatch is reported.',
  },
  {
    number: '4',
    title: 'Privacy & session lifecycle',
    body: 'Uploaded statements, PDF passwords, and conversation histories are processed strictly in volatile server memory and are never written to persistent storage. Sessions expire automatically after inactivity (30 minutes for Banking, 15 minutes for Statement Analyzer) or immediately when cleared by you.',
  },
  {
    number: '5',
    title: 'Acceptable use',
    body: 'Use this workspace only for personal account inquiries and bank statements you are authorized to inspect. Do not upload unsupported file types, malformed archives, or documents exceeding the 5 MB limit.',
  },
  {
    number: '6',
    title: 'Informational use only',
    body: 'Summaries, spending breakdowns, duplicate-charge alerts, and portfolio views are provided for convenience and clarity only. Nothing in this application constitutes financial, investment, tax, legal, or accounting advice.',
  },
];

export function TrustCenterPage({
  activeTab,
  returnMode,
  onSelectTab,
  onBack,
}: TrustCenterPageProps) {
  return (
    <div className="my-5 space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--bfs-border)] pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            Back to {returnMode === 'banking' ? 'Banking' : 'Statement'}
          </span>
        </button>

        <div
          role="tablist"
          aria-label="Guide and legal sections"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)] p-1"
        >
          {INFO_TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onSelectTab(tab.id)}
                className={`min-h-[34px] cursor-pointer rounded-md px-3 text-xs font-semibold transition-colors ${
                  selected
                    ? 'bg-[var(--bfs-surface)] text-[var(--bfs-text)] shadow-[var(--bfs-shadow)]'
                    : 'text-[var(--bfs-muted)] hover:text-[var(--bfs-text)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'how-it-works' && (
        <div className="space-y-8">
          <section>
            <p className="text-xs font-semibold text-[var(--bfs-accent)]">
              Architecture &amp; workflow
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.03em] text-[var(--bfs-text)] sm:text-[1.75rem]">
              How BFS Banking Assistant works
            </h1>
            <p className="mt-2 max-w-[66ch] text-sm leading-relaxed text-[var(--bfs-muted)]">
              BFS pairs deterministic server-side rupee math with conversational
              Q&amp;A across two strictly separated workspaces: Private Banking
              and Statement Analyzer.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-bold text-[var(--bfs-text)]">
              Private Banking mode
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {BANKING_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="bfs-surface-card rounded-xl border border-[var(--bfs-border)] p-4"
                >
                  <div className="font-mono-tabular text-xs font-semibold text-[var(--bfs-accent)]">
                    {item.step}
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-[var(--bfs-text)]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--bfs-muted)]">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-bold text-[var(--bfs-text)]">
              Isolated Statement Analyzer
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {STATEMENT_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="bfs-surface-card rounded-xl border border-[var(--bfs-border)] p-4"
                >
                  <div className="font-mono-tabular text-xs font-semibold text-[var(--bfs-accent)]">
                    {item.step}
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-[var(--bfs-text)]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--bfs-muted)]">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <FileCheck2
                className="h-4 w-4 text-[var(--bfs-accent)]"
                aria-hidden="true"
              />
              <h2 className="text-sm font-bold text-[var(--bfs-text)]">
                What stays local vs. what AI sees
              </h2>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)]">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead className="border-b border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)] text-[var(--bfs-muted)]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Data item</th>
                    <th className="px-4 py-2.5 font-semibold">
                      Local server handling
                    </th>
                    <th className="px-4 py-2.5 font-semibold">
                      Visibility to AI
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bfs-border)]">
                  {DATA_BOUNDARY_ROWS.map((row) => (
                    <tr key={row.item}>
                      <td className="px-4 py-3 font-semibold text-[var(--bfs-text)]">
                        {row.item}
                      </td>
                      <td className="px-4 py-3 text-[var(--bfs-muted)]">
                        {row.local}
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--bfs-text)]">
                        {row.ai}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'privacy' && (
        <div className="space-y-6">
          <section>
            <p className="text-xs font-semibold text-[var(--bfs-accent)]">
              Data protection &amp; controls
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.03em] text-[var(--bfs-text)] sm:text-[1.75rem]">
              Privacy &amp; security
            </h1>
            <p className="mt-2 max-w-[66ch] text-sm leading-relaxed text-[var(--bfs-muted)]">
              Designed for minimal data exposure: deterministic parsing,
              in-memory storage, local non-AI redaction, and strict mode
              isolation.
            </p>
          </section>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {PRIVACY_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <section
                  key={pillar.title}
                  className="bfs-surface-card rounded-xl border border-[var(--bfs-border)] p-5"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      className="h-4 w-4 shrink-0 text-[var(--bfs-accent)]"
                      aria-hidden="true"
                    />
                    <h2 className="text-sm font-bold text-[var(--bfs-text)]">
                      {pillar.title}
                    </h2>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--bfs-muted)]">
                    {pillar.body}
                  </p>
                </section>
              );
            })}
          </div>

          <section className="bfs-surface-card rounded-xl border border-[var(--bfs-border)] p-5">
            <div className="flex items-center gap-2">
              <CheckCircle2
                className="h-4 w-4 text-[var(--bfs-accent)]"
                aria-hidden="true"
              />
              <h2 className="text-sm font-bold text-[var(--bfs-text)]">
                Your immediate controls
              </h2>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[var(--bfs-muted)]">
              <li>
                <strong className="font-semibold text-[var(--bfs-text)]">
                  Hide balances:
                </strong>{' '}
                Toggle the eye icon in the accounts sidebar or mobile balance
                strip to mask rupee figures on screen.
              </li>
              <li>
                <strong className="font-semibold text-[var(--bfs-text)]">
                  Clear statement:
                </strong>{' '}
                Immediately removes the parsed statement rows and Statement
                conversation from server memory.
              </li>
              <li>
                <strong className="font-semibold text-[var(--bfs-text)]">
                  Reset session:
                </strong>{' '}
                Starts a fresh Banking session and clears the active Banking
                chat history.
              </li>
            </ul>
          </section>
        </div>
      )}

      {activeTab === 'terms' && (
        <div className="space-y-6">
          <section>
            <p className="text-xs font-semibold text-[var(--bfs-accent)]">
              Usage terms
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.03em] text-[var(--bfs-text)] sm:text-[1.75rem]">
              Terms &amp; conditions
            </h1>
            <p className="mt-2 max-w-[66ch] text-sm leading-relaxed text-[var(--bfs-muted)]">
              Plain-language terms governing your use of BFS Banking Assistant
              and the isolated Statement Analyzer.
            </p>
          </section>

          <div className="divide-y divide-[var(--bfs-border)] rounded-xl border border-[var(--bfs-border)] bg-[var(--bfs-surface)]">
            {TERMS_SECTIONS.map((section) => (
              <section key={section.number} className="p-5">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono-tabular text-xs font-semibold text-[var(--bfs-accent)]">
                    0{section.number}
                  </span>
                  <h2 className="text-sm font-bold text-[var(--bfs-text)]">
                    {section.title}
                  </h2>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--bfs-muted)]">
                  {section.body}
                </p>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
