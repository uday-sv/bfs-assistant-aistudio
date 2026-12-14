import {
  CURRENCY_CODE,
  formatMoney,
  parseIsoDate,
  parseMoneyToPaise,
} from './banking.ts';
import type {
  StatementDocumentView,
  StatementMerchantSummaryView,
  StatementReconciliationStatus,
  StatementReconciliationView,
  StatementRowView,
} from './types.ts';

export class StatementParseError extends Error {
  readonly code:
    | 'empty_file'
    | 'invalid_format'
    | 'password_required'
    | 'invalid_password'
    | 'scanned_or_empty_pdf'
    | 'no_transactions_found'
    | 'file_too_large';

  constructor(
    code: StatementParseError['code'],
    message: string,
  ) {
    super(message);
    this.name = 'StatementParseError';
    this.code = code;
  }
}

export interface ParsedStatementRow {
  rowIndex: number;
  date: string; // YYYY-MM-DD
  description: string; // PII-redacted, sanitized untrusted narration
  debitPaise: number;
  creditPaise: number;
  balancePaise: number | null;
  reconciliationFlag: 'ok' | 'mismatch';
}

export interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
}

export interface PdfExtractedLine {
  y: number;
  page: number;
  items: PositionedTextItem[];
  text: string;
}

const MONTHS: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

const MAX_DESCRIPTION_LEN = 220;

export function redactAndSanitizeText(raw: string): {
  text: string;
  redactions: number;
} {
  let redactions = 0;
  let cleaned = raw
    // Strip ASCII control chars except basic whitespace
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Mask PAN (Indian Permanent Account Number: 5 letters + 4 digits + 1 letter)
  cleaned = cleaned.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, () => {
    redactions += 1;
    return '[REDACTED-PAN]';
  });

  // Mask email addresses
  cleaned = cleaned.replace(
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    () => {
      redactions += 1;
      return '[REDACTED-EMAIL]';
    },
  );

  // Mask +91 / 10-digit Indian mobile numbers (starting 6-9) when standalone
  cleaned = cleaned.replace(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g, (match) => {
    redactions += 1;
    const digits = match.replace(/\D/g, '');
    return `••••••${digits.slice(-4)}`;
  });

  // Mask 9–18 digit continuous numbers (bank account numbers, customer IDs, card numbers, Aadhaar)
  cleaned = cleaned.replace(/\b\d{9,18}\b/g, (match) => {
    redactions += 1;
    return `••••${match.slice(-4)}`;
  });

  // Mask spaced 12-16 digit card/Aadhaar patterns like 1234 5678 9012
  cleaned = cleaned.replace(
    /\b\d{4}[\s-]\d{4}[\s-]\d{4}(?:[\s-]\d{4})?\b/g,
    (match) => {
      redactions += 1;
      const digits = match.replace(/\D/g, '');
      return `••••${digits.slice(-4)}`;
    },
  );

  if (cleaned.length > MAX_DESCRIPTION_LEN) {
    cleaned = `${cleaned.slice(0, MAX_DESCRIPTION_LEN - 1)}…`;
  }

  return { text: cleaned, redactions };
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() + 1 === month &&
    check.getUTCDate() === day
  );
}

function toIso(year: number, month: number, day: number): string | null {
  if (!isValidCalendarDate(year, month, day)) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseStatementDate(raw: string): string | null {
  const value = raw
    .trim()
    .replace(/^['"]|['"]$/g, '')
    // Strip optional trailing timestamp like "14:32:10" or "08:42 PM"
    .replace(/\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?$/i, '')
    // Normalize spaced separators like "01 / 11 / 2026"
    .replace(/\s*([-/.])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!value) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) {
    return toIso(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (standard Indian format)
  m = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const first = Number(m[1]);
    const second = Number(m[2]);
    let year = Number(m[3]);
    if (year < 100) {
      year += year >= 70 ? 1900 : 2000;
    }
    // Prefer DD/MM/YYYY; fall back to MM/DD/YYYY only if second > 12
    if (second <= 12) {
      return toIso(year, second, first);
    }
    if (first <= 12) {
      return toIso(year, first, second);
    }
    return null;
  }

  // DD MMM YYYY, DD-MMM-YYYY, DD MMM, YYYY, DD MMM 'YY, DD-MMM-YY
  m = value.match(/^(\d{1,2})[\s,./-]+([A-Za-z]{3,9})[\s,./'-]+(\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const monthStr = MONTHS[m[2].toLowerCase()];
    if (!monthStr) return null;
    let year = Number(m[3]);
    if (year < 100) {
      year += year >= 70 ? 1900 : 2000;
    }
    return toIso(year, Number(monthStr), day);
  }

  // MMM DD, YYYY or MMM DD YYYY or MMM DD, YY (PhonePe / Paytm / Amex / ICICI CC)
  m = value.match(/^([A-Za-z]{3,9})[\s.-]+(\d{1,2}),?[\s'-]+(\d{2,4})$/);
  if (m) {
    const monthStr = MONTHS[m[1].toLowerCase()];
    if (!monthStr) return null;
    let year = Number(m[3]);
    if (year < 100) {
      year += year >= 70 ? 1900 : 2000;
    }
    return toIso(year, Number(monthStr), Number(m[2]));
  }

  return null;
}

export function parseStatementAmount(raw: string): {
  paise: number;
  marker: 'debit' | 'credit' | null;
  signed: boolean;
} | null {
  let s = raw.trim();
  if (!s || s === '-' || s === '--' || s === '—' || s.toLowerCase() === 'nil') {
    return null;
  }

  let marker: 'debit' | 'credit' | null = null;
  let negative = false;
  let signed = false;

  // Parenthesized negative e.g. (1,200.00)
  if (/^\([^a-zA-Z]*\d[^a-zA-Z]*\)$/.test(s)) {
    negative = true;
    signed = true;
    s = s.slice(1, -1).trim();
  }

  // Trailing Dr / Cr / (Dr) / (Cr) / Debit / Credit
  const trailingDr = s.match(/(?:^|\s)\(?(dr|debit)\.?\)?$/i);
  if (trailingDr) {
    marker = 'debit';
    s = s.slice(0, s.length - trailingDr[0].length).trim();
  } else {
    const trailingCr = s.match(/(?:^|\s)\(?(cr|credit)\.?\)?$/i);
    if (trailingCr) {
      marker = 'credit';
      s = s.slice(0, s.length - trailingCr[0].length).trim();
    }
  }

  // Leading Dr / Cr / Debit / Credit
  if (!marker) {
    const leadingDr = s.match(/^\(?(dr|debit)\.?\)?(?:\s+|$)/i);
    if (leadingDr) {
      marker = 'debit';
      s = s.slice(leadingDr[0].length).trim();
    } else {
      const leadingCr = s.match(/^\(?(cr|credit)\.?\)?(?:\s+|$)/i);
      if (leadingCr) {
        marker = 'credit';
        s = s.slice(leadingCr[0].length).trim();
      }
    }
  }

  // Check sign before currency symbol (e.g. "- ₹2,500.00" or "+Rs. 500")
  if (s.startsWith('-')) {
    negative = true;
    signed = true;
    s = s.slice(1).trim();
  } else if (s.startsWith('+')) {
    signed = true;
    s = s.slice(1).trim();
  }

  s = s
    .replace(/\b(?:INR|RS)\.?/gi, '')
    .replaceAll('₹', '')
    .replaceAll(',', '')
    .replace(/\s+/g, '')
    .trim();

  if (!s) return null;

  // Check sign after currency symbol (e.g. "₹-2,500.00")
  if (s.startsWith('-')) {
    negative = true;
    signed = true;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    signed = true;
    s = s.slice(1);
  }

  const numMatch = s.match(/^(?:(\d+)(?:\.(\d*))?|\.(\d+))$/);
  if (!numMatch) return null;

  const intPart = numMatch[1] ?? '0';
  const fracPart = numMatch[2] ?? numMatch[3] ?? '';
  if (intPart.length > 12) return null;

  const paddedFrac = (fracPart + '000').slice(0, 3);
  const cents = Number(paddedFrac.slice(0, 2));
  const thirdDigit = Number(paddedFrac[2]);
  let absPaise = Number(intPart) * 100 + cents;
  if (thirdDigit >= 5) {
    absPaise += 1;
  }

  const paise = absPaise === 0 ? 0 : negative ? -absPaise : absPaise;
  if (negative && marker === null) {
    marker = 'debit';
  }
  return { paise, marker, signed };
}

function parseCsvMatrix(csvText: string): string[][] {
  const input = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') {
        i += 1;
      }
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

interface CsvColumnMap {
  headerRowIndex: number;
  dateCol: number;
  descCol: number;
  debitCol: number;
  creditCol: number;
  amountCol: number;
  typeCol: number;
  balanceCol: number;
}

function normalizeHeader(cell: string): string {
  return cell
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim();
}

function detectCsvColumns(matrix: string[][]): CsvColumnMap | null {
  const scanLimit = Math.min(matrix.length, 30);

  for (let r = 0; r < scanLimit; r += 1) {
    const cells = matrix[r].map(normalizeHeader);
    let dateCol = -1;
    let descCol = -1;
    let debitCol = -1;
    let creditCol = -1;
    let amountCol = -1;
    let typeCol = -1;
    let balanceCol = -1;

    for (let c = 0; c < cells.length; c += 1) {
      const h = cells[c];
      if (!h) continue;

      if (
        dateCol === -1 &&
        (h === 'date' ||
          h === 'txn date' ||
          h === 'transaction date' ||
          h === 'tran date' ||
          h === 'posting date' ||
          h === 'value date' ||
          h === 'value dt')
      ) {
        dateCol = c;
      } else if (
        descCol === -1 &&
        (h.includes('narration') ||
          h.includes('description') ||
          h.includes('particular') ||
          h.includes('remark') ||
          h.includes('detail'))
      ) {
        descCol = c;
      } else if (
        debitCol === -1 &&
        (h.includes('withdrawal') ||
          h === 'debit' ||
          h === 'dr' ||
          h.includes('debit amt') ||
          h.includes('debit amount') ||
          h.includes('paid out'))
      ) {
        debitCol = c;
      } else if (
        creditCol === -1 &&
        (h.includes('deposit') ||
          h === 'credit' ||
          h === 'cr' ||
          h.includes('credit amt') ||
          h.includes('credit amount') ||
          h.includes('paid in'))
      ) {
        creditCol = c;
      } else if (
        balanceCol === -1 &&
        (h.includes('closing balance') ||
          h.includes('running balance') ||
          h.includes('available balance') ||
          h === 'balance' ||
          h === 'bal')
      ) {
        balanceCol = c;
      } else if (
        typeCol === -1 &&
        (h === 'dr/cr' ||
          h === 'cr/dr' ||
          h === 'type' ||
          h === 'direction' ||
          h === 'd/c' ||
          h === 'txn type')
      ) {
        typeCol = c;
      } else if (
        amountCol === -1 &&
        (h === 'amount' ||
          h === 'txn amount' ||
          h === 'transaction amount' ||
          h === 'amt')
      ) {
        amountCol = c;
      }
    }

    const hasAmountColumns =
      (debitCol !== -1 && creditCol !== -1) || amountCol !== -1;
    if (dateCol !== -1 && hasAmountColumns) {
      return {
        headerRowIndex: r,
        dateCol,
        descCol,
        debitCol,
        creditCol,
        amountCol,
        typeCol,
        balanceCol,
      };
    }
  }

  return null;
}

function extractBalanceFromLabelRow(cells: string[]): {
  kind: 'opening' | 'closing';
  paise: number;
} | null {
  const joined = cells.join(' ').toLowerCase();
  const isOpening =
    joined.includes('opening balance') ||
    joined.includes('brought forward') ||
    joined.includes('b/f');
  const isClosing =
    joined.includes('closing balance') ||
    joined.includes('carried forward') ||
    joined.includes('c/f');
  if (!isOpening && !isClosing) return null;

  for (let i = cells.length - 1; i >= 0; i -= 1) {
    const parsed = parseStatementAmount(cells[i]);
    if (parsed !== null) {
      return {
        kind: isOpening ? 'opening' : 'closing',
        paise: parsed.paise,
      };
    }
  }
  return null;
}

export function reconcileStatementRows(
  rawRows: Array<{
    date: string;
    description: string;
    debitPaise: number;
    creditPaise: number;
    balancePaise: number | null;
  }>,
  explicitOpeningPaise: number | null,
  explicitClosingPaise: number | null,
): {
  rows: ParsedStatementRow[];
  reconciliation: StatementReconciliationView;
} {
  const totalDebitsPaise = rawRows.reduce((sum, r) => sum + r.debitPaise, 0);
  const totalCreditsPaise = rawRows.reduce((sum, r) => sum + r.creditPaise, 0);
  const netChangePaise = totalCreditsPaise - totalDebitsPaise;

  const hasAllRunningBalances =
    rawRows.length > 0 && rawRows.every((r) => r.balancePaise !== null);

  // Determine chronological order (ascending vs descending) if running balances exist
  let isDescending = false;
  if (rawRows.length >= 2) {
    const firstDate = rawRows[0].date;
    const lastDate = rawRows[rawRows.length - 1].date;
    if (firstDate > lastDate) {
      isDescending = true;
    } else if (firstDate === lastDate && hasAllRunningBalances) {
      // Check which direction satisfies running balance continuity
      const r0 = rawRows[0];
      const r1 = rawRows[1];
      const ascMatch =
        r0.balancePaise! + r1.creditPaise - r1.debitPaise === r1.balancePaise!;
      const descMatch =
        r1.balancePaise! + r0.creditPaise - r0.debitPaise === r0.balancePaise!;
      if (!ascMatch && descMatch) {
        isDescending = true;
      }
    }
  }

  const ordered = isDescending ? [...rawRows].reverse() : [...rawRows];

  const rows: ParsedStatementRow[] = ordered.map((item, idx) => ({
    rowIndex: idx + 1,
    date: item.date,
    description: item.description,
    debitPaise: item.debitPaise,
    creditPaise: item.creditPaise,
    balancePaise: item.balancePaise,
    reconciliationFlag: 'ok',
  }));

  let openingBalancePaise = explicitOpeningPaise;
  let closingBalancePaise = explicitClosingPaise;

  if (openingBalancePaise === null && rows.length > 0 && rows[0].balancePaise !== null) {
    openingBalancePaise =
      rows[0].balancePaise - rows[0].creditPaise + rows[0].debitPaise;
  }
  if (
    closingBalancePaise === null &&
    rows.length > 0 &&
    rows[rows.length - 1].balancePaise !== null
  ) {
    closingBalancePaise = rows[rows.length - 1].balancePaise;
  }

  const mismatchRows: number[] = [];

  // Row-by-row running balance check
  if (rows.length > 0 && openingBalancePaise !== null) {
    let expectedBalance = openingBalancePaise;
    for (const row of rows) {
      expectedBalance = expectedBalance + row.creditPaise - row.debitPaise;
      if (row.balancePaise !== null && row.balancePaise !== expectedBalance) {
        row.reconciliationFlag = 'mismatch';
        mismatchRows.push(row.rowIndex);
        // Re-sync expected balance to actual row balance so a single dropped row
        // does not cascade false mismatches onto every subsequent row
        expectedBalance = row.balancePaise;
      }
    }
  }

  const computedClosingPaise =
    openingBalancePaise !== null ? openingBalancePaise + netChangePaise : null;

  let status: StatementReconciliationStatus;
  let differencePaise = 0;
  let note: string;

  if (openingBalancePaise !== null && closingBalancePaise !== null && computedClosingPaise !== null) {
    differencePaise = closingBalancePaise - computedClosingPaise;
    if (differencePaise === 0 && mismatchRows.length === 0) {
      status = 'verified';
      note = `Verified: all ${rows.length} rows reconcile exactly to closing balance ${formatMoney(closingBalancePaise)}.`;
    } else {
      status = 'mismatch';
      const diffText = formatMoney(Math.abs(differencePaise));
      note =
        differencePaise !== 0
          ? `Balance mismatch of ${diffText} detected between parsed rows and closing balance. Review flagged rows before relying on totals.`
          : `Running balance discontinuity detected on ${mismatchRows.length} row(s). Review flagged rows before relying on totals.`;
    }
  } else {
    status = 'partial_no_balances';
    note = `Parsed ${rows.length} rows with exact totals, but this file did not include opening/closing balance columns for balance cross-verification.`;
  }

  const reconciliation: StatementReconciliationView = {
    status,
    openingBalancePaise,
    openingBalanceFormatted:
      openingBalancePaise !== null ? formatMoney(openingBalancePaise) : null,
    closingBalancePaise,
    closingBalanceFormatted:
      closingBalancePaise !== null ? formatMoney(closingBalancePaise) : null,
    computedClosingPaise,
    computedClosingFormatted:
      computedClosingPaise !== null ? formatMoney(computedClosingPaise) : null,
    totalCreditsPaise,
    totalCreditsFormatted: formatMoney(totalCreditsPaise),
    totalDebitsPaise,
    totalDebitsFormatted: formatMoney(totalDebitsPaise),
    netChangePaise,
    netChangeFormatted: formatMoney(netChangePaise),
    differencePaise,
    differenceFormatted: formatMoney(Math.abs(differencePaise)),
    rowCount: rows.length,
    mismatchRows,
    note,
  };

  return { rows, reconciliation };
}

export function parseCsvStatement(
  csvText: string,
  fileName: string,
): StatementLedger {
  if (!csvText || !csvText.trim()) {
    throw new StatementParseError('empty_file', 'The uploaded CSV file is empty.');
  }

  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    throw new StatementParseError(
      'invalid_format',
      'Could not find a transaction table in this CSV file.',
    );
  }

  const cols = detectCsvColumns(matrix);
  if (!cols) {
    throw new StatementParseError(
      'invalid_format',
      'Could not recognize Date and Debit/Credit or Amount columns in this CSV. Check that it is a bank statement export.',
    );
  }

  let explicitOpeningPaise: number | null = null;
  let explicitClosingPaise: number | null = null;
  let totalRedactions = 0;

  // Scan metadata rows above header for explicit Opening/Closing balances
  for (let r = 0; r < cols.headerRowIndex; r += 1) {
    const meta = extractBalanceFromLabelRow(matrix[r]);
    if (meta?.kind === 'opening' && explicitOpeningPaise === null) {
      explicitOpeningPaise = meta.paise;
    } else if (meta?.kind === 'closing' && explicitClosingPaise === null) {
      explicitClosingPaise = meta.paise;
    }
  }

  const extracted: Array<{
    date: string;
    description: string;
    debitPaise: number;
    creditPaise: number;
    balancePaise: number | null;
  }> = [];

  for (let r = cols.headerRowIndex + 1; r < matrix.length; r += 1) {
    const row = matrix[r];
    const rowLower = row.join(' ').toLowerCase();

    const maybeBalance = extractBalanceFromLabelRow(row);
    if (maybeBalance && !parseStatementDate(row[cols.dateCol] ?? '')) {
      if (maybeBalance.kind === 'opening' && explicitOpeningPaise === null) {
        explicitOpeningPaise = maybeBalance.paise;
      } else if (maybeBalance.kind === 'closing') {
        explicitClosingPaise = maybeBalance.paise;
      }
      continue;
    }

    if (
      rowLower.includes('statement summary') ||
      rowLower.startsWith('total') ||
      rowLower.includes('end of statement')
    ) {
      continue;
    }

    const isoDate = parseStatementDate(row[cols.dateCol] ?? '');
    if (!isoDate) {
      continue;
    }

    const rawDesc =
      cols.descCol !== -1 ? row[cols.descCol] ?? '' : 'Bank transaction';
    const descLower = rawDesc.toLowerCase();
    if (
      descLower === 'opening balance' ||
      descLower === 'brought forward' ||
      descLower === 'balance b/f'
    ) {
      const balCell =
        cols.balanceCol !== -1
          ? parseStatementAmount(row[cols.balanceCol] ?? '')
          : null;
      if (balCell) {
        explicitOpeningPaise = balCell.paise;
      }
      continue;
    }

    let debitPaise = 0;
    let creditPaise = 0;

    if (cols.debitCol !== -1 && cols.creditCol !== -1) {
      const d = parseStatementAmount(row[cols.debitCol] ?? '');
      const c = parseStatementAmount(row[cols.creditCol] ?? '');
      debitPaise = d ? Math.abs(d.paise) : 0;
      creditPaise = c ? Math.abs(c.paise) : 0;
    } else if (cols.amountCol !== -1) {
      const amt = parseStatementAmount(row[cols.amountCol] ?? '');
      if (!amt) continue;
      const typeCell =
        cols.typeCol !== -1 ? (row[cols.typeCol] ?? '').trim().toLowerCase() : '';
      const isDebit =
        typeCell === 'dr' ||
        typeCell === 'debit' ||
        typeCell === 'd' ||
        amt.marker === 'debit' ||
        amt.paise < 0;
      const isCredit =
        typeCell === 'cr' ||
        typeCell === 'credit' ||
        typeCell === 'c' ||
        amt.marker === 'credit' ||
        (!isDebit && amt.paise > 0);
      if (isDebit) {
        debitPaise = Math.abs(amt.paise);
      } else if (isCredit) {
        creditPaise = Math.abs(amt.paise);
      }
    }

    if (debitPaise === 0 && creditPaise === 0) {
      continue;
    }

    const balParsed =
      cols.balanceCol !== -1
        ? parseStatementAmount(row[cols.balanceCol] ?? '')
        : null;
    const balancePaise = balParsed ? balParsed.paise : null;

    const { text: cleanDesc, redactions } = redactAndSanitizeText(
      rawDesc || 'Bank transaction',
    );
    totalRedactions += redactions;

    extracted.push({
      date: isoDate,
      description: cleanDesc,
      debitPaise,
      creditPaise,
      balancePaise,
    });
  }

  if (extracted.length === 0) {
    throw new StatementParseError(
      'no_transactions_found',
      'No valid transaction rows could be read from this CSV file. Verify the date and amount columns.',
    );
  }

  const { rows, reconciliation } = reconcileStatementRows(
    extracted,
    explicitOpeningPaise,
    explicitClosingPaise,
  );

  return new StatementLedger({
    fileName,
    fileType: 'csv',
    redactedCount: totalRedactions,
    rows,
    reconciliation,
  });
}

// Supports optional leading serial number (e.g. "1  01/11/2026" in ICICI/Kotak/Canara),
// DD/MM/YYYY, DD-MMM-YYYY, DD MMM, YYYY, YYYY-MM-DD, and MMM DD, YYYY (PhonePe/Paytm/CC)
const LEADING_DATE_RE =
  /^(?:(\d{1,5})\s+)?(\d{4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{1,2}|\d{1,2}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{2,4}|\d{1,2}[\s,./-]+[A-Za-z]{3,9}[\s,./'-]+\d{2,4}|[A-Za-z]{3,9}[\s.-]+\d{1,2},?[\s'-]+\d{2,4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?(?=\s|$)/i;

const AMOUNT_TOKEN_RE =
  /^(?:\(?(?:Dr|Cr|Debit|Credit)\.?\)?\s*)?[+-]?\s*(?:(?:INR|Rs\.?|₹)\s*)?[+-]?\(?(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?\)?(?:\s*\(?(?:Dr|Cr|Debit|Credit)\.?\)?)?$/i;

const CURRENCY_PREFIX_ONLY_RE = /^[+-]?\s*(?:INR|Rs\.?|₹)\s*[+-]?$|^[+-]$/i;
const DIRECTION_ONLY_RE = /^\(?(dr|cr|debit|credit)\.?\)?$/i;
const PLAIN_NUMBER_RE = /^\(?(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?\)?$/;

function isAmountToken(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  // Require either a decimal point, comma grouping, currency symbol, or Dr/Cr/Debit/Credit marker
  // so bare years (2026), serial numbers (1), or reference numbers aren't misread as amounts
  if (!/[.,₹]|(?:^|\s|\()(?:dr|cr|debit|credit|inr|rs\.?)(?:\s|\)|\.|$)/i.test(trimmed)) {
    return false;
  }
  return AMOUNT_TOKEN_RE.test(trimmed);
}

function parseDirectionToken(token: string): 'debit' | 'credit' | null {
  const m = token.trim().match(DIRECTION_ONLY_RE);
  if (!m) return null;
  const word = m[1].toLowerCase();
  return word === 'cr' || word === 'credit' ? 'credit' : 'debit';
}

function extractLeadingDate(text: string): {
  isoDate: string;
  matchedLength: number;
  serialPrefix: string | null;
} | null {
  const m = text.match(LEADING_DATE_RE);
  if (!m) return null;
  const isoDate = parseStatementDate(m[2]);
  if (!isoDate) return null;
  return {
    isoDate,
    matchedLength: m[0].length,
    serialPrefix: m[1] ?? null,
  };
}

interface PdfParsedAmountItem {
  x: number;
  paise: number;
  marker: 'debit' | 'credit' | null;
}

/**
 * Normalize and merge adjacent complementary PDF text runs on a single visual line:
 * - "₹" + "500" -> "₹500"
 * - "-" + "₹" + "1,200" -> "-₹1,200"
 * - "2,500.00" + "Cr" -> "2,500.00 Cr"
 * - "DEBIT" + "₹500" -> "DEBIT ₹500"
 */
function mergeAdjacentPdfItems(
  items: PositionedTextItem[],
): PositionedTextItem[] {
  const merged: PositionedTextItem[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const cur = items[i];
    const curStr = cur.str.trim();
    if (!curStr) continue;

    // Merge currency/sign prefix with following numeric item (e.g. "₹" + "2,500" or "-" + "₹2,500")
    if (CURRENCY_PREFIX_ONLY_RE.test(curStr) && i + 1 < items.length) {
      const next = items[i + 1];
      const nextStr = next.str.trim();
      if (PLAIN_NUMBER_RE.test(nextStr) || isAmountToken(nextStr)) {
        merged.push({ str: `${curStr}${nextStr}`, x: cur.x, y: cur.y });
        i += 1;
        continue;
      }
      if (CURRENCY_PREFIX_ONLY_RE.test(nextStr) && i + 2 < items.length) {
        const third = items[i + 2];
        const thirdStr = third.str.trim();
        if (PLAIN_NUMBER_RE.test(thirdStr) || isAmountToken(thirdStr)) {
          merged.push({
            str: `${curStr}${nextStr}${thirdStr}`,
            x: cur.x,
            y: cur.y,
          });
          i += 2;
          continue;
        }
      }
    }

    // Merge leading DEBIT/CREDIT/DR/CR with immediate numeric/amount item
    if (DIRECTION_ONLY_RE.test(curStr) && i + 1 < items.length) {
      const next = items[i + 1];
      const nextStr = next.str.trim();
      if (PLAIN_NUMBER_RE.test(nextStr) || isAmountToken(nextStr)) {
        merged.push({ str: `${curStr} ${nextStr}`, x: next.x, y: next.y });
        i += 1;
        continue;
      }
      if (
        CURRENCY_PREFIX_ONLY_RE.test(nextStr) &&
        i + 2 < items.length &&
        (PLAIN_NUMBER_RE.test(items[i + 2].str.trim()) ||
          isAmountToken(items[i + 2].str.trim()))
      ) {
        merged.push({
          str: `${curStr} ${nextStr}${items[i + 2].str.trim()}`,
          x: next.x,
          y: next.y,
        });
        i += 2;
        continue;
      }
    }

    // Merge trailing Dr/Cr/Debit/Credit into previous amount item
    if (DIRECTION_ONLY_RE.test(curStr) && merged.length > 0) {
      const prev = merged[merged.length - 1];
      if (isAmountToken(prev.str) || PLAIN_NUMBER_RE.test(prev.str)) {
        prev.str = `${prev.str} ${curStr}`;
        continue;
      }
    }

    merged.push({ ...cur, str: curStr });
  }
  return merged;
}

function extractLineComponents(
  line: PdfExtractedLine,
  skipLeadingDate?: { isoDate: string; matchedLength: number; serialPrefix: string | null },
): {
  amountItems: PdfParsedAmountItem[];
  descParts: string[];
  lineDirectionHint: 'debit' | 'credit' | null;
} {
  const merged = mergeAdjacentPdfItems(line.items);
  const amountItems: PdfParsedAmountItem[] = [];
  const descParts: string[] = [];
  let lineDirectionHint: 'debit' | 'credit' | null = null;
  let skippedSerial = !skipLeadingDate?.serialPrefix;
  let skippedFirstDate = !skipLeadingDate;

  for (const item of merged) {
    const piece = item.str.trim();
    if (!piece) continue;

    if (!skippedSerial && piece === skipLeadingDate?.serialPrefix) {
      skippedSerial = true;
      continue;
    }

    if (!skippedFirstDate && parseStatementDate(piece) === skipLeadingDate?.isoDate) {
      skippedFirstDate = true;
      continue;
    }

    const dirOnly = parseDirectionToken(piece);
    if (dirOnly) {
      lineDirectionHint = dirOnly;
      continue;
    }

    if (isAmountToken(piece)) {
      const parsed = parseStatementAmount(piece);
      if (parsed) {
        amountItems.push({ x: item.x, paise: parsed.paise, marker: parsed.marker });
        continue;
      }
    }

    // Skip secondary value-date column right after txn date
    if (skipLeadingDate && descParts.length === 0 && parseStatementDate(piece)) {
      continue;
    }

    // Skip standalone timestamps like "08:42 PM" or "14:32:10"
    if (/^\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?$/i.test(piece)) {
      continue;
    }

    descParts.push(piece);
  }

  // Fallback when a bank PDF packs an entire row (or amount + narration) into a single PDF text run
  if (amountItems.length === 0) {
    const trimmed = line.text.trim();
    const remainder = skipLeadingDate
      ? trimmed.slice(skipLeadingDate.matchedLength).trim()
      : trimmed;
    const tokens = remainder.split(/\s+/).filter(Boolean);
    const fallbackDesc: string[] = [];
    let cursorX = 100;

    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      const nextTok = tokens[i + 1];
      const thirdTok = tokens[i + 2];

      // Handle "DEBIT ₹ 500" or "₹ 500" or "500.00 Cr"
      let candidate = tok;
      let consumed = 1;

      if (CURRENCY_PREFIX_ONLY_RE.test(tok) && nextTok && PLAIN_NUMBER_RE.test(nextTok)) {
        candidate = `${tok}${nextTok}`;
        consumed = 2;
        if (thirdTok && DIRECTION_ONLY_RE.test(thirdTok)) {
          candidate = `${candidate} ${thirdTok}`;
          consumed = 3;
        }
      } else if (
        DIRECTION_ONLY_RE.test(tok) &&
        nextTok &&
        (PLAIN_NUMBER_RE.test(nextTok) || isAmountToken(nextTok))
      ) {
        candidate = `${tok} ${nextTok}`;
        consumed = 2;
      } else if (
        DIRECTION_ONLY_RE.test(tok) &&
        nextTok &&
        CURRENCY_PREFIX_ONLY_RE.test(nextTok) &&
        thirdTok &&
        PLAIN_NUMBER_RE.test(thirdTok)
      ) {
        candidate = `${tok} ${nextTok}${thirdTok}`;
        consumed = 3;
      } else if (
        (isAmountToken(tok) || PLAIN_NUMBER_RE.test(tok)) &&
        nextTok &&
        DIRECTION_ONLY_RE.test(nextTok)
      ) {
        candidate = `${tok} ${nextTok}`;
        consumed = 2;
      }

      if (isAmountToken(candidate)) {
        const parsed = parseStatementAmount(candidate);
        if (parsed) {
          amountItems.push({
            x: cursorX,
            paise: parsed.paise,
            marker: parsed.marker,
          });
          i += consumed - 1;
          cursorX += 80;
          continue;
        }
      }

      const dirOnly = parseDirectionToken(tok);
      if (dirOnly) {
        lineDirectionHint = dirOnly;
        continue;
      }

      if (skipLeadingDate && fallbackDesc.length === 0 && parseStatementDate(tok)) {
        continue;
      }

      if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(tok)) {
        if (nextTok && /^[AP]M$/i.test(nextTok)) {
          i += 1;
        }
        continue;
      }

      fallbackDesc.push(tok);
      cursorX += 20;
    }

    if (amountItems.length > 0) {
      descParts.length = 0;
      descParts.push(...fallbackDesc);
    }
  }

  return { amountItems, descParts, lineDirectionHint };
}

export function parsePdfLinesToStatement(
  lines: PdfExtractedLine[],
  fileName: string,
): StatementLedger {
  const totalChars = lines.reduce((sum, l) => sum + l.text.trim().length, 0);
  if (lines.length === 0 || totalChars < 30) {
    throw new StatementParseError(
      'scanned_or_empty_pdf',
      'This PDF appears to be scanned or contains no readable text. Please upload a digital text PDF or CSV export from your bank.',
    );
  }

  let explicitOpeningPaise: number | null = null;
  let explicitClosingPaise: number | null = null;
  let debitHeaderX: number | null = null;
  let creditHeaderX: number | null = null;
  let balanceHeaderX: number | null = null;

  // Detect column header X positions and explicit opening/closing balance lines
  for (const line of lines) {
    const lower = line.text.toLowerCase();
    const startsWithTxnDate = extractLeadingDate(line.text.trim()) !== null;

    if (
      !startsWithTxnDate &&
      /\bdate\b/.test(lower) &&
      /\b(debit|withdrawal|credit|deposit|balance|bal|amount|amt|dr|cr)\b/.test(lower)
    ) {
      for (const item of line.items) {
        const t = item.str.trim().toLowerCase();
        if (!t) continue;
        if (
          debitHeaderX === null &&
          (t.includes('withdrawal') || t === 'debit' || t === 'dr' || /\bdebit\b/.test(t))
        ) {
          debitHeaderX = item.x;
        } else if (
          creditHeaderX === null &&
          (t.includes('deposit') || t === 'credit' || t === 'cr' || /\bcredit\b/.test(t))
        ) {
          creditHeaderX = item.x;
        } else if (
          balanceHeaderX === null &&
          (t.includes('balance') || t === 'bal' || /\bbal\b/.test(t))
        ) {
          balanceHeaderX = item.x;
        }
      }
    }

    if (
      (lower.includes('opening balance') ||
        lower.includes('brought forward') ||
        /\bb\/f\b/.test(lower)) &&
      explicitOpeningPaise === null
    ) {
      const { amountItems } = extractLineComponents(line);
      const lastAmt = amountItems[amountItems.length - 1];
      if (lastAmt) {
        explicitOpeningPaise = lastAmt.paise;
      }
    } else if (
      lower.includes('closing balance') ||
      lower.includes('carried forward') ||
      /\bc\/f\b/.test(lower)
    ) {
      const { amountItems } = extractLineComponents(line);
      const lastAmt = amountItems[amountItems.length - 1];
      if (lastAmt) {
        explicitClosingPaise = lastAmt.paise;
      }
    }
  }

  interface RawPdfRow {
    date: string;
    descriptionParts: string[];
    amountItems: PdfParsedAmountItem[];
    directionHint: 'debit' | 'credit' | null;
    continuationLines: number;
  }

  const rawRows: RawPdfRow[] = [];
  let current: RawPdfRow | null = null;

  const isHeaderOrSummaryLine = (text: string): boolean => {
    const l = text.toLowerCase();
    return (
      /\bpage\s+\d+(?:\s*(?:of|\/)\s*\d+)?\b/.test(l) ||
      l.includes('statement summary') ||
      l.includes('account summary') ||
      l.includes('end of statement') ||
      l.includes('opening balance') ||
      l.includes('closing balance') ||
      l.includes('brought forward') ||
      l.includes('carried forward') ||
      l.includes('total debit') ||
      l.includes('total credit') ||
      l.includes('generated on') ||
      l.includes('computer generated') ||
      (/\bdate\b/.test(l) &&
        /\b(balance|withdrawal|debit|deposit|credit|amount|narration|particulars)\b/.test(l))
    );
  };

  for (const line of lines) {
    const trimmed = line.text.trim();
    if (!trimmed) continue;

    const leadingDate = extractLeadingDate(trimmed);

    // Check explicit summary/header lines only when the line does NOT start with a transaction date
    // (avoids dropping narrations like "01/11/2026 MANDATE DEBIT ...")
    if (!leadingDate && isHeaderOrSummaryLine(trimmed)) {
      const lower = trimmed.toLowerCase();
      if (
        lower.includes('closing balance') ||
        lower.includes('statement summary') ||
        lower.includes('end of statement') ||
        lower.includes('total debit') ||
        lower.includes('total credit')
      ) {
        current = null;
      }
      continue;
    }

    if (leadingDate) {
      // Skip explicit "Opening Balance" / "Brought Forward" rows that happen to carry a date
      const restLower = trimmed.slice(leadingDate.matchedLength).trim().toLowerCase();
      if (
        restLower.startsWith('opening balance') ||
        restLower.startsWith('brought forward') ||
        restLower.startsWith('balance b/f')
      ) {
        const { amountItems } = extractLineComponents(line, leadingDate);
        if (amountItems.length > 0 && explicitOpeningPaise === null) {
          explicitOpeningPaise = amountItems[amountItems.length - 1].paise;
        }
        current = null;
        continue;
      }

      const { amountItems, descParts, lineDirectionHint } = extractLineComponents(
        line,
        leadingDate,
      );

      current = {
        date: leadingDate.isoDate,
        descriptionParts: descParts,
        amountItems,
        directionHint: lineDirectionHint,
        continuationLines: 0,
      };
      rawRows.push(current);
    } else if (current && current.continuationLines < 6) {
      current.continuationLines += 1;
      const { amountItems, descParts, lineDirectionHint } =
        extractLineComponents(line);

      if (lineDirectionHint && !current.directionHint) {
        current.directionHint = lineDirectionHint;
      }

      if (current.amountItems.length === 0 && amountItems.length > 0) {
        // Multi-line table row or card layout (SBI, HDFC, PhonePe, Paytm, Kotak):
        // Date appeared on line 1; amounts & remaining narration appear on line 2/3
        current.amountItems.push(...amountItems);
        if (descParts.length > 0) {
          current.descriptionParts.push(...descParts);
        }
      } else if (amountItems.length === 0 && trimmed.length <= 140) {
        // Wrapped narration continuation line
        if (descParts.length > 0) {
          current.descriptionParts.push(...descParts);
        } else {
          current.descriptionParts.push(trimmed);
        }
      }
    }
  }

  const candidateRows = rawRows.filter((r) => r.amountItems.length > 0);
  if (candidateRows.length === 0) {
    throw new StatementParseError(
      'no_transactions_found',
      'No structured transaction rows could be extracted from this PDF. If this is an unusual layout, try exporting as CSV from your bank.',
    );
  }

  // Detect chronological direction BEFORE inferring debit/credit from running balance deltas
  let isDescending = false;
  if (candidateRows.length >= 2) {
    const firstDate = candidateRows[0].date;
    const lastDate = candidateRows[candidateRows.length - 1].date;
    if (firstDate > lastDate) {
      isDescending = true;
    }
  }
  const orderedCandidates = isDescending
    ? [...candidateRows].reverse()
    : candidateRows;

  // Auto-detect whether 2-amount rows have [txnAmount, runningBalance] even if header lacked "Balance"
  let inferredHasBalanceCol =
    balanceHeaderX !== null || explicitOpeningPaise !== null;
  if (!inferredHasBalanceCol) {
    const twoAmtRows = orderedCandidates.filter((r) => r.amountItems.length === 2);
    for (let i = 1; i < twoAmtRows.length; i += 1) {
      const prevSorted = [...twoAmtRows[i - 1].amountItems].sort((a, b) => a.x - b.x);
      const currSorted = [...twoAmtRows[i].amountItems].sort((a, b) => a.x - b.x);
      const prevBal = prevSorted[1].paise;
      const currAmt = Math.abs(currSorted[0].paise);
      const currBal = currSorted[1].paise;
      if (prevBal - currAmt === currBal || prevBal + currAmt === currBal) {
        inferredHasBalanceCol = true;
        break;
      }
    }
  }

  // Convert raw PDF rows into structured debit/credit/balance rows
  const extracted: Array<{
    date: string;
    description: string;
    debitPaise: number;
    creditPaise: number;
    balancePaise: number | null;
  }> = [];

  let totalRedactions = 0;
  let prevBalance: number | null = explicitOpeningPaise;

  for (const row of orderedCandidates) {
    let debitPaise = 0;
    let creditPaise = 0;
    let balancePaise: number | null = null;
    const sorted = [...row.amountItems].sort((a, b) => a.x - b.x);

    if (sorted.length >= 3) {
      // Typically: Debit, Credit, Balance (take the rightmost 3 columns if extra numbers appeared)
      const tail = sorted.slice(-3);
      debitPaise = Math.abs(tail[0].paise);
      creditPaise = Math.abs(tail[1].paise);
      balancePaise = tail[2].paise;
    } else if (sorted.length === 2) {
      const txnAmt = sorted[0];
      const maybeBal = sorted[1];
      const absAmt = Math.abs(txnAmt.paise);
      const effectiveMarker = txnAmt.marker ?? row.directionHint;

      const hasBalanceCol = inferredHasBalanceCol || prevBalance !== null;

      if (hasBalanceCol) {
        balancePaise = maybeBal.paise;
        if (effectiveMarker === 'debit') {
          debitPaise = absAmt;
        } else if (effectiveMarker === 'credit') {
          creditPaise = absAmt;
        } else if (
          prevBalance !== null &&
          prevBalance - absAmt === balancePaise
        ) {
          debitPaise = absAmt;
        } else if (
          prevBalance !== null &&
          prevBalance + absAmt === balancePaise
        ) {
          creditPaise = absAmt;
        } else if (debitHeaderX !== null && creditHeaderX !== null) {
          const distDebit = Math.abs(txnAmt.x - debitHeaderX);
          const distCredit = Math.abs(txnAmt.x - creditHeaderX);
          if (distDebit <= distCredit) {
            debitPaise = absAmt;
          } else {
            creditPaise = absAmt;
          }
        } else {
          debitPaise = absAmt;
        }
      } else {
        // Two amount columns without balance -> Debit and Credit
        debitPaise = Math.abs(sorted[0].paise);
        creditPaise = Math.abs(sorted[1].paise);
      }
    } else {
      const only = sorted[0];
      const absAmt = Math.abs(only.paise);
      const effectiveMarker = only.marker ?? row.directionHint;
      if (
        effectiveMarker === 'credit' ||
        (!effectiveMarker &&
          only.paise > 0 &&
          debitHeaderX !== null &&
          creditHeaderX !== null &&
          Math.abs(only.x - creditHeaderX) < Math.abs(only.x - debitHeaderX))
      ) {
        creditPaise = absAmt;
      } else {
        debitPaise = absAmt;
      }
    }

    if (debitPaise === 0 && creditPaise === 0) {
      continue;
    }

    if (balancePaise !== null) {
      prevBalance = balancePaise;
    }

    const { text: cleanDesc, redactions } = redactAndSanitizeText(
      row.descriptionParts.join(' ') || 'Bank transaction',
    );
    totalRedactions += redactions;

    extracted.push({
      date: row.date,
      description: cleanDesc,
      debitPaise,
      creditPaise,
      balancePaise,
    });
  }

  if (extracted.length === 0) {
    throw new StatementParseError(
      'no_transactions_found',
      'No structured transaction rows could be extracted from this PDF. If this is an unusual layout, try exporting as CSV from your bank.',
    );
  }

  const { rows, reconciliation } = reconcileStatementRows(
    extracted,
    explicitOpeningPaise,
    explicitClosingPaise,
  );

  return new StatementLedger({
    fileName,
    fileType: 'pdf',
    redactedCount: totalRedactions,
    rows,
    reconciliation,
  });
}

export class StatementLedger {
  readonly fileName: string;
  readonly fileType: 'csv' | 'pdf';
  readonly uploadedAt: string;
  readonly redactedCount: number;
  readonly rows: ParsedStatementRow[];
  readonly reconciliation: StatementReconciliationView;

  constructor(params: {
    fileName: string;
    fileType: 'csv' | 'pdf';
    redactedCount: number;
    rows: ParsedStatementRow[];
    reconciliation: StatementReconciliationView;
  }) {
    this.fileName = params.fileName;
    this.fileType = params.fileType;
    this.uploadedAt = new Date().toISOString();
    this.redactedCount = params.redactedCount;
    this.rows = params.rows;
    this.reconciliation = params.reconciliation;
  }

  period(): { start: string | null; end: string | null } {
    if (this.rows.length === 0) return { start: null, end: null };
    let start = this.rows[0].date;
    let end = this.rows[0].date;
    for (const row of this.rows) {
      if (row.date < start) start = row.date;
      if (row.date > end) end = row.date;
    }
    return { start, end };
  }

  private normalizeMerchantLabel(description: string): string {
    return (
      description
        .replace(
          /^(?:UPI|NEFT|IMPS|RTGS|POS|ATM|ACH|AUTO-DEBIT|PAID TO|RECEIVED FROM)\s*[-/:]?\s*/i,
          '',
        )
        .split(/[-/|]/)[0]
        .trim()
        .slice(0, 48) || 'Other'
    );
  }

  toDocumentView(): StatementDocumentView {
    const { start, end } = this.period();
    const rowViews: StatementRowView[] = this.rows.map((r) => ({
      rowIndex: r.rowIndex,
      date: r.date,
      description: r.description,
      debitPaise: r.debitPaise,
      creditPaise: r.creditPaise,
      debitFormatted: r.debitPaise > 0 ? formatMoney(r.debitPaise) : '—',
      creditFormatted: r.creditPaise > 0 ? formatMoney(r.creditPaise) : '—',
      balancePaise: r.balancePaise,
      balanceFormatted:
        r.balancePaise !== null ? formatMoney(r.balancePaise) : null,
      reconciliationFlag: r.reconciliationFlag,
    }));

    const totalVolume =
      this.reconciliation.totalCreditsPaise + this.reconciliation.totalDebitsPaise;
    const inflowPct =
      totalVolume > 0
        ? Math.round((this.reconciliation.totalCreditsPaise / totalVolume) * 100)
        : 0;
    const outflowPct = totalVolume > 0 ? 100 - inflowPct : 0;

    const debitGroups = new Map<
      string,
      { name: string; count: number; totalPaise: number }
    >();
    for (const row of this.rows) {
      if (row.debitPaise <= 0) continue;
      const label = this.normalizeMerchantLabel(row.description);
      const key = label.toLowerCase();
      const existing = debitGroups.get(key) ?? {
        name: label,
        count: 0,
        totalPaise: 0,
      };
      existing.count += 1;
      existing.totalPaise += row.debitPaise;
      debitGroups.set(key, existing);
    }

    const totalDebits = this.reconciliation.totalDebitsPaise;
    const topMerchants: StatementMerchantSummaryView[] = [...debitGroups.values()]
      .sort((a, b) => b.totalPaise - a.totalPaise)
      .slice(0, 3)
      .map((entry) => ({
        name: entry.name,
        count: entry.count,
        totalPaise: entry.totalPaise,
        totalFormatted: formatMoney(entry.totalPaise),
        sharePct:
          totalDebits > 0 ? Math.round((entry.totalPaise / totalDebits) * 100) : 0,
      }));

    return {
      fileName: this.fileName,
      fileType: this.fileType,
      uploadedAt: this.uploadedAt,
      periodStart: start,
      periodEnd: end,
      redactedCount: this.redactedCount,
      inflowPct,
      outflowPct,
      topMerchants,
      reconciliation: this.reconciliation,
      rows: rowViews,
    };
  }

  search(options: {
    keyword?: unknown;
    minAmount?: unknown;
    maxAmount?: unknown;
    startDate?: unknown;
    endDate?: unknown;
    direction?: unknown;
  }): ParsedStatementRow[] {
    const minPaise =
      options.minAmount !== undefined &&
      options.minAmount !== null &&
      options.minAmount !== ''
        ? parseMoneyToPaise(options.minAmount, {
            field: 'minimum amount',
            allowZero: true,
          })
        : null;
    const maxPaise =
      options.maxAmount !== undefined &&
      options.maxAmount !== null &&
      options.maxAmount !== ''
        ? parseMoneyToPaise(options.maxAmount, {
            field: 'maximum amount',
            allowZero: true,
          })
        : null;

    const start = parseIsoDate(options.startDate, 'start date');
    const end = parseIsoDate(options.endDate, 'end date');
    const direction =
      typeof options.direction === 'string' && options.direction.trim()
        ? options.direction.trim().toLowerCase()
        : null;
    const needle =
      typeof options.keyword === 'string' && options.keyword.trim()
        ? options.keyword.trim().toLowerCase()
        : null;

    return this.rows.filter((row) => {
      if (direction === 'debit' && row.debitPaise <= 0) return false;
      if (direction === 'credit' && row.creditPaise <= 0) return false;
      const amt = row.debitPaise > 0 ? row.debitPaise : row.creditPaise;
      if (minPaise !== null && amt < minPaise) return false;
      if (maxPaise !== null && amt > maxPaise) return false;
      if (start !== null && row.date < start) return false;
      if (end !== null && row.date > end) return false;
      if (needle !== null) {
        const hay = `${row.description} ${row.date}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }

  aggregate(options: {
    groupBy?: 'merchant' | 'month' | 'direction';
    direction?: 'debit' | 'credit';
    keyword?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
  }) {
    const matched = this.search({
      keyword: options.keyword,
      direction: options.direction,
      startDate: options.startDate,
      endDate: options.endDate,
    });

    const totalDebitsPaise = matched.reduce((s, r) => s + r.debitPaise, 0);
    const totalCreditsPaise = matched.reduce((s, r) => s + r.creditPaise, 0);
    const groupBy = options.groupBy ?? 'merchant';
    const groups = new Map<
      string,
      { label: string; count: number; debitsPaise: number; creditsPaise: number }
    >();

    for (const row of matched) {
      let key: string;
      if (groupBy === 'month') {
        key = row.date.slice(0, 7);
      } else if (groupBy === 'direction') {
        key = row.debitPaise > 0 ? 'Debits' : 'Credits';
      } else {
        // Normalize merchant label from description
        key = this.normalizeMerchantLabel(row.description);
      }

      const existing = groups.get(key) ?? {
        label: key,
        count: 0,
        debitsPaise: 0,
        creditsPaise: 0,
      };
      existing.count += 1;
      existing.debitsPaise += row.debitPaise;
      existing.creditsPaise += row.creditPaise;
      groups.set(key, existing);
    }

    const limit = Math.max(1, Math.min(25, options.limit ?? 10));
    const ranked = [...groups.values()]
      .sort((a, b) => {
        const aVal =
          options.direction === 'credit'
            ? a.creditsPaise
            : a.debitsPaise + a.creditsPaise;
        const bVal =
          options.direction === 'credit'
            ? b.creditsPaise
            : b.debitsPaise + b.creditsPaise;
        return bVal - aVal;
      })
      .slice(0, limit)
      .map((g) => ({
        group: g.label,
        count: g.count,
        total_debits: formatMoney(g.debitsPaise),
        total_credits: formatMoney(g.creditsPaise),
      }));

    return {
      currency: CURRENCY_CODE,
      matched_rows: matched.length,
      total_debits: formatMoney(totalDebitsPaise),
      total_credits: formatMoney(totalCreditsPaise),
      net_change: formatMoney(totalCreditsPaise - totalDebitsPaise),
      groups: ranked,
    };
  }

  detectPotentialDuplicates() {
    const seen = new Map<string, ParsedStatementRow[]>();
    for (const row of this.rows) {
      if (row.debitPaise <= 0) continue;
      const key = `${row.date}|${row.debitPaise}|${row.description.toLowerCase().slice(0, 24)}`;
      const list = seen.get(key) ?? [];
      list.push(row);
      seen.set(key, list);
    }

    const duplicates: Array<{
      date: string;
      amount: string;
      description: string;
      row_indices: number[];
    }> = [];

    for (const list of seen.values()) {
      if (list.length > 1) {
        duplicates.push({
          date: list[0].date,
          amount: formatMoney(list[0].debitPaise),
          description: list[0].description,
          row_indices: list.map((r) => r.rowIndex),
        });
      }
    }

    return duplicates;
  }
}
