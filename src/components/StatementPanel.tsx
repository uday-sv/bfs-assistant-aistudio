import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  Info,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChatPanel } from './ChatPanel';
import {
  readFileToMemory,
  type BufferedUploadFile,
} from '../lib/apiClient';
import type { ChatMessage, StatementDocumentView } from '../lib/types';

const STATEMENT_PROMPTS = [
  'Summarize my total inflows, outflows, and top merchants.',
  'What are my 5 largest debits in this statement?',
  'Break down my spending by month.',
  'Check for any potential duplicate charges.',
];

interface StatementPanelProps {
  document: StatementDocumentView | null;
  messages: ChatMessage[];
  isUploading: boolean;
  isSending: boolean;
  isClearing: boolean;
  chatDisabled: boolean;
  uploadError: string | null;
  canRetryUpload: boolean;
  passwordRequired: boolean;
  pendingFileName: string | null;
  onSelectFile: (file: BufferedUploadFile) => void;
  onFileReadError: (message: string) => void;
  onRetryUpload: () => void;
  onSubmitPassword: (password: string) => void;
  onCancelPassword: () => void;
  onSelectPrompt: (prompt: string) => void;
  onClearStatement: () => void;
}

export function StatementPanel({
  document: doc,
  messages,
  isUploading,
  isSending,
  isClearing,
  chatDisabled,
  uploadError,
  canRetryUpload,
  passwordRequired,
  pendingFileName,
  onSelectFile,
  onFileReadError,
  onRetryUpload,
  onSubmitPassword,
  onCancelPassword,
  onSelectPrompt,
  onClearStatement,
}: StatementPanelProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [password, setPassword] = useState('');
  const [showTable, setShowTable] = useState(false);
  const [tableFilter, setTableFilter] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function processSelectedFile(
    rawFile: File,
    resetInput?: () => void,
  ) {
    setPassword('');
    try {
      // Read bytes into RAM BEFORE clearing input.value so Android content:// URIs never fail with ERR_UPLOAD_FILE_CHANGED
      const buffered = await readFileToMemory(rawFile);
      resetInput?.();
      onSelectFile(buffered);
    } catch (err) {
      resetInput?.();
      onFileReadError(
        err instanceof Error
          ? err.message
          : 'Could not read the selected file from your device.',
      );
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (file) {
      void processSelectedFile(file, () => {
        input.value = '';
      });
    } else {
      input.value = '';
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  }

  function handleUnlockSubmit(event: FormEvent) {
    event.preventDefault();
    if (!password || isUploading) return;
    const submitted = password;
    setPassword('');
    onSubmitPassword(submitted);
  }

  const filteredRows = doc
    ? doc.rows.filter((row) => {
        if (flaggedOnly && row.reconciliationFlag !== 'mismatch') {
          return false;
        }
        const q = tableFilter.trim().toLowerCase();
        if (!q) return true;
        return (
          row.description.toLowerCase().includes(q) ||
          row.date.includes(q) ||
          row.debitFormatted.toLowerCase().includes(q) ||
          row.creditFormatted.toLowerCase().includes(q)
        );
      })
    : [];

  const hasCashflowVolume =
    doc !== null &&
    doc.reconciliation.totalCreditsPaise + doc.reconciliation.totalDebitsPaise >
      0;

  return (
    <div className="my-5 space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.pdf,text/csv,application/pdf"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Upload CSV or PDF bank statement"
      />

      {uploadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bfs-alert-border)] bg-[var(--bfs-alert-bg)] px-4 py-3 text-sm text-[var(--bfs-text)]"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <span>{uploadError}</span>
          </div>
          {canRetryUpload && (
            <button
              type="button"
              disabled={isUploading}
              onClick={onRetryUpload}
              className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--bfs-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--bfs-accent-contrast)] transition-colors hover:bg-[var(--bfs-accent-hover)] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry upload</span>
            </button>
          )}
        </div>
      )}

      {passwordRequired && pendingFileName && (
        <section
          aria-label="Unlock password-protected PDF"
          className="bfs-surface-card rounded-xl border border-[var(--bfs-border)] p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)] text-[var(--bfs-accent)]">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[var(--bfs-accent)]">
                Password-protected PDF
              </p>
              <h2 className="mt-0.5 truncate text-base font-bold tracking-[-0.02em] text-[var(--bfs-text)]">
                Unlock {pendingFileName}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--bfs-muted)]">
                Your password is used once in memory to decrypt this file and is
                never saved, logged, or sent to AI.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleUnlockSubmit}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row"
          >
            <label htmlFor="pdf-unlock-password" className="sr-only">
              PDF password
            </label>
            <input
              id="pdf-unlock-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
              autoFocus
              disabled={isUploading}
              placeholder="Enter PDF statement password"
              className="min-h-[42px] flex-1 rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-input)] px-3.5 py-2 text-sm text-[var(--bfs-text)] placeholder:text-[var(--bfs-muted)] focus:border-[var(--bfs-accent)] focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={isUploading || !password}
                className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--bfs-accent)] px-4 py-2 text-sm font-semibold text-[var(--bfs-accent-contrast)] transition-colors hover:bg-[var(--bfs-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>{isUploading ? 'Unlocking…' : 'Unlock'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPassword('');
                  onCancelPassword();
                }}
                disabled={isUploading}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-4 py-2 text-sm font-semibold text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {!doc && !passwordRequired && (
        <section className="space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[var(--bfs-accent)]">
              Isolated statement analyzer
            </p>
            <h1 className="text-[clamp(1.5rem,3vw,2rem)] font-bold leading-[1.15] tracking-[-0.03em] text-[var(--bfs-text)] [text-wrap:balance]">
              Upload a bank statement to verify and query
            </h1>
            <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--bfs-muted)]">
              Drop a CSV or digital text PDF statement (including password-locked
              PDFs). Every row is checked in exact paise, sensitive numbers are
              masked locally, and data stays completely separate from Banking.
            </p>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`bfs-surface-card flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors ${
              isDragging
                ? 'border-[var(--bfs-accent)] bg-[var(--bfs-accent-soft)]'
                : 'border-[var(--bfs-border)]'
            }`}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)] text-[var(--bfs-accent)]">
              <Upload className="h-5 w-5" aria-hidden="true" />
            </div>

            <p className="mt-3.5 text-sm font-semibold text-[var(--bfs-text)]">
              {isUploading
                ? 'Parsing and reconciling your statement…'
                : 'Drag and drop your CSV or PDF statement here'}
            </p>
            <p className="mt-1 text-xs text-[var(--bfs-muted)]">
              Digital text PDFs &amp; CSV exports · Up to 5 MB · No scanned
              image OCR
            </p>

            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="mt-5 inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--bfs-primary)] px-4 py-2 text-sm font-semibold text-[var(--bfs-primary-contrast)] transition-colors hover:bg-[var(--bfs-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{isUploading ? 'Processing…' : 'Choose CSV or PDF'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--bfs-muted)]">
            <ShieldCheck
              className="h-3.5 w-3.5 shrink-0 text-[var(--bfs-accent)]"
              aria-hidden="true"
            />
            <span>Memory only (never saved to disk)</span>
            <span aria-hidden="true">·</span>
            <span>Filename &amp; 9+ digit numbers masked before Q&amp;A</span>
            <span aria-hidden="true">·</span>
            <span>Read-only, separate from Banking</span>
          </div>
        </section>
      )}

      {doc && (
        <>
          <section className="bfs-surface-card rounded-xl border border-[var(--bfs-border)] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)] text-[var(--bfs-accent)]">
                  {doc.fileType === 'pdf' ? (
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-bold text-[var(--bfs-text)] sm:text-base">
                    {doc.fileName}
                  </h2>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--bfs-muted)]">
                    <span>{doc.fileType.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {doc.reconciliation.rowCount} rows
                    </span>
                    {doc.periodStart && doc.periodEnd && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {doc.periodStart} to {doc.periodEnd}
                        </span>
                      </>
                    )}
                    {doc.redactedCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {doc.redactedCount} item
                          {doc.redactedCount === 1 ? '' : 's'} masked locally
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isUploading || isClearing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Replace</span>
                </button>
                <button
                  type="button"
                  disabled={isClearing}
                  onClick={onClearStatement}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:border-red-500/60 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isClearing ? 'Clearing…' : 'Clear'}</span>
                </button>
              </div>
            </div>

            {/* Reconciliation status strip */}
            <div
              role="status"
              className={`mt-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                doc.reconciliation.status === 'verified'
                  ? 'border-[var(--bfs-accent)]/30 bg-[var(--bfs-accent-soft)] text-[var(--bfs-text)]'
                  : doc.reconciliation.status === 'mismatch'
                    ? 'border-[var(--bfs-alert-border)] bg-[var(--bfs-alert-bg)] text-[var(--bfs-text)]'
                    : 'border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)] text-[var(--bfs-text)]'
              }`}
            >
              {doc.reconciliation.status === 'verified' ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bfs-accent)]"
                  aria-hidden="true"
                />
              ) : doc.reconciliation.status === 'mismatch' ? (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
              ) : (
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bfs-muted)]"
                  aria-hidden="true"
                />
              )}
              <div>
                <p className="font-semibold">
                  {doc.reconciliation.status === 'verified'
                    ? 'Balance check verified'
                    : doc.reconciliation.status === 'mismatch'
                      ? `Balance mismatch (${doc.reconciliation.differenceFormatted})`
                      : 'Row totals summed (no balance column to cross-check)'}
                </p>
                <p className="mt-0.5 text-[var(--bfs-muted)]">
                  {doc.reconciliation.note}
                </p>
              </div>
            </div>

            {/* 4-column tabular KPI strip */}
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--bfs-border)] pt-4 sm:grid-cols-4">
              <div>
                <div className="text-[0.72rem] font-medium text-[var(--bfs-muted)]">
                  Opening balance
                </div>
                <div className="mt-1 font-mono-tabular text-[0.95rem] font-bold text-[var(--bfs-text)]">
                  {doc.reconciliation.openingBalanceFormatted ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[0.72rem] font-medium text-[var(--bfs-muted)]">
                  Total inflows
                </div>
                <div className="mt-1 font-mono-tabular text-[0.95rem] font-bold text-[var(--bfs-accent)]">
                  {doc.reconciliation.totalCreditsFormatted}
                </div>
              </div>
              <div>
                <div className="text-[0.72rem] font-medium text-[var(--bfs-muted)]">
                  Total outflows
                </div>
                <div className="mt-1 font-mono-tabular text-[0.95rem] font-bold text-[var(--bfs-text)]">
                  {doc.reconciliation.totalDebitsFormatted}
                </div>
              </div>
              <div>
                <div className="text-[0.72rem] font-medium text-[var(--bfs-muted)]">
                  {doc.reconciliation.closingBalanceFormatted
                    ? 'Closing balance'
                    : 'Net change'}
                </div>
                <div className="mt-1 font-mono-tabular text-[0.95rem] font-bold text-[var(--bfs-text)]">
                  {doc.reconciliation.closingBalanceFormatted ??
                    doc.reconciliation.netChangeFormatted}
                </div>
              </div>
            </div>

            {/* Inflows vs Outflows ratio bar */}
            {hasCashflowVolume && (
              <div className="mt-4 border-t border-[var(--bfs-border)] pt-4">
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[var(--bfs-accent)] tabular-nums">
                    Inflows {doc.inflowPct}%
                  </span>
                  <span className="font-medium text-[var(--bfs-muted)] tabular-nums">
                    Outflows {doc.outflowPct}%
                  </span>
                </div>
                <div
                  className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--bfs-surface-soft)]"
                  aria-label={`Inflows ${doc.inflowPct} percent, Outflows ${doc.outflowPct} percent`}
                >
                  {doc.inflowPct > 0 && (
                    <div
                      className="h-full bg-[var(--bfs-accent)] transition-all duration-300"
                      style={{ width: `${doc.inflowPct}%` }}
                    />
                  )}
                  {doc.outflowPct > 0 && (
                    <div
                      className="h-full bg-zinc-400 dark:bg-zinc-600 transition-all duration-300"
                      style={{ width: `${doc.outflowPct}%` }}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Top 3 Outflow Merchants strip */}
            {doc.topMerchants.length > 0 && (
              <div className="mt-4 border-t border-[var(--bfs-border)] pt-4">
                <div className="mb-2.5 text-xs font-semibold text-[var(--bfs-muted)]">
                  Top outflow merchants
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {doc.topMerchants.map((merchant, idx) => (
                    <div
                      key={`${merchant.name}-${idx}`}
                      className="flex flex-col justify-between rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-surface-soft)]/50 px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-[var(--bfs-text)]">
                          {merchant.name}
                        </span>
                        <span className="shrink-0 font-mono-tabular text-[0.7rem] text-[var(--bfs-muted)]">
                          {merchant.sharePct}%
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <span className="font-mono-tabular text-xs font-bold text-[var(--bfs-text)]">
                          {merchant.totalFormatted}
                        </span>
                        <span className="text-[0.7rem] text-[var(--bfs-muted)] tabular-nums">
                          {merchant.count} tx
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Collapsible parsed ledger preview */}
            <div className="mt-4 border-t border-[var(--bfs-border)] pt-3">
              <button
                type="button"
                onClick={() => setShowTable((prev) => !prev)}
                className="flex min-h-[36px] w-full cursor-pointer items-center justify-between gap-2 text-left text-xs font-semibold text-[var(--bfs-text)] transition-colors hover:text-[var(--bfs-accent)]"
              >
                <span>
                  {showTable ? 'Hide' : 'Inspect'} parsed rows (
                  {doc.rows.length})
                  {doc.reconciliation.mismatchRows.length > 0
                    ? ` · ${doc.reconciliation.mismatchRows.length} flagged`
                    : ''}
                </span>
                {showTable ? (
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {showTable && (
                <div className="mt-3 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[180px] flex-1">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--bfs-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={tableFilter}
                        onChange={(e) => setTableFilter(e.target.value)}
                        placeholder="Filter parsed rows…"
                        className="w-full rounded-lg border border-[var(--bfs-border)] bg-[var(--bfs-input)] py-1.5 pr-3 pl-8 text-xs text-[var(--bfs-text)] placeholder:text-[var(--bfs-muted)] focus:border-[var(--bfs-accent)] focus:outline-none"
                      />
                    </div>
                    {doc.reconciliation.mismatchRows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFlaggedOnly((prev) => !prev)}
                        className={`min-h-[32px] cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors ${
                          flaggedOnly
                            ? 'border-[var(--bfs-accent)] bg-[var(--bfs-accent-soft)] text-[var(--bfs-accent)]'
                            : 'border-[var(--bfs-border)] text-[var(--bfs-muted)] hover:border-[var(--bfs-accent)]'
                        }`}
                      >
                        Flagged only ({doc.reconciliation.mismatchRows.length})
                      </button>
                    )}
                  </div>

                  <div className="max-h-72 overflow-auto rounded-lg border border-[var(--bfs-border)]">
                    <table className="w-full min-w-[540px] border-collapse text-left text-xs tabular-nums">
                      <thead className="sticky top-0 bg-[var(--bfs-surface-soft)] text-[var(--bfs-muted)]">
                        <tr>
                          <th className="px-3 py-2 font-semibold">#</th>
                          <th className="px-3 py-2 font-semibold">Date</th>
                          <th className="px-3 py-2 font-semibold">
                            Description
                          </th>
                          <th className="px-3 py-2 text-right font-semibold">
                            Debit
                          </th>
                          <th className="px-3 py-2 text-right font-semibold">
                            Credit
                          </th>
                          <th className="px-3 py-2 text-right font-semibold">
                            Balance
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--bfs-border)]">
                        {filteredRows.map((row) => (
                          <tr
                            key={row.rowIndex}
                            className={
                              row.reconciliationFlag === 'mismatch'
                                ? 'bg-[var(--bfs-alert-bg)]'
                                : 'hover:bg-[var(--bfs-surface-soft)]/50'
                            }
                          >
                            <td className="px-3 py-2 font-mono-tabular text-[var(--bfs-muted)]">
                              {row.rowIndex}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 font-mono-tabular text-[var(--bfs-text)]">
                              {row.date}
                            </td>
                            <td className="max-w-[260px] truncate px-3 py-2 text-[var(--bfs-text)]">
                              {row.description}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right font-mono-tabular font-medium text-[var(--bfs-text)]">
                              {row.debitFormatted}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right font-mono-tabular font-medium text-[var(--bfs-accent)]">
                              {row.creditFormatted}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right font-mono-tabular text-[var(--bfs-muted)]">
                              {row.balanceFormatted ?? '—'}
                            </td>
                          </tr>
                        ))}
                        {filteredRows.length === 0 && (
                          <tr>
                            <td
                              colSpan={6}
                              className="px-3 py-4 text-center text-[var(--bfs-muted)]"
                            >
                              No rows match your filter.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </section>

          {messages.length === 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STATEMENT_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={chatDisabled}
                  onClick={() => onSelectPrompt(prompt)}
                  className="bfs-surface-card group flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--bfs-border)] px-4 py-3 text-left text-[0.88rem] font-medium text-[var(--bfs-text)] transition-colors hover:border-[var(--bfs-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bfs-accent)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="leading-snug">{prompt}</span>
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-[var(--bfs-muted)] transition-colors group-hover:text-[var(--bfs-accent)]"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          )}

          <ChatPanel
            messages={messages}
            isSending={isSending}
            loadingText="Analyzing your statement…"
          />
        </>
      )}
    </div>
  );
}
