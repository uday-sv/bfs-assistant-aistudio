import type { DestinationType, Direction } from './types.ts';

export const CURRENCY_CODE = 'INR';
export const CURRENCY_SYMBOL = '₹';
export const CUSTOMER_NAME = 'Uday';
export const MAX_TRANSFER_PAISE = 20_000_000; // ₹2,00,000.00

export const ACCOUNT_MASKS: Record<string, string> = {
  checking: '•••• 2048',
  savings: '•••• 7312',
};

export const EXAMPLE_PROMPTS: string[] = [
  'What are my balances?',
  'Show my last 5 transactions.',
  'Find grocery transactions over ₹4,000 from last month.',
  'Search debits between ₹1,000 and ₹5,000 from the last 30 days.',
  'Transfer ₹10,000 from checking to savings.',
];

export class BankingError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'BankingError';
    this.code = code;
  }
}

export interface Account {
  readonly id: string;
  readonly name: string;
}

export interface Payee {
  readonly id: string;
  readonly name: string;
  readonly category: string;
}

export interface Transaction {
  readonly id: string;
  readonly accountId: string;
  readonly occurredOn: string; // YYYY-MM-DD
  readonly description: string;
  readonly amountPaise: number;
  readonly direction: Direction;
  readonly sortIndex: number;
}

export interface TransferQuote {
  readonly sourceId: string;
  readonly sourceName: string;
  readonly destinationId: string;
  readonly destinationName: string;
  readonly destinationType: DestinationType;
  readonly amountPaise: number;
}

export interface TransferQuoteDict {
  source_id: string;
  source_name: string;
  destination_id: string;
  destination_name: string;
  destination_type: DestinationType;
  amount: string;
  currency: string;
}

export function signedAmountPaise(transaction: Transaction): number {
  return transaction.direction === 'credit'
    ? transaction.amountPaise
    : -transaction.amountPaise;
}

export function paiseToDecimalString(paise: number): string {
  const negative = paise < 0;
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}${rupees}.${fraction}`;
}

function indianGroupingFromPaise(paise: number): string {
  const abs = Math.abs(Math.trunc(paise));
  const integer = String(Math.floor(abs / 100));
  const fraction = String(abs % 100).padStart(2, '0');
  if (integer.length <= 3) {
    return `${integer}.${fraction}`;
  }
  const lastThree = integer.slice(-3);
  let remaining = integer.slice(0, -3);
  const groups: string[] = [];
  while (remaining.length > 0) {
    groups.unshift(remaining.slice(-2));
    remaining = remaining.slice(0, -2);
  }
  return `${groups.join(',')},${lastThree}.${fraction}`;
}

export function formatMoney(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  return `${sign}${CURRENCY_SYMBOL}${indianGroupingFromPaise(paise)}`;
}

export function parseMoneyToPaise(
  value: unknown,
  options: { field?: string; allowZero?: boolean } = {},
): number {
  const field = options.field ?? 'amount';
  const allowZero = options.allowZero ?? false;

  if (value === null || value === undefined) {
    throw new BankingError('missing_amount', 'How much money should be used?');
  }
  if (typeof value === 'boolean') {
    throw new BankingError('invalid_amount', 'Please enter a valid rupee amount.');
  }

  let rawStr: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new BankingError('invalid_amount', 'Please enter a finite rupee amount.');
    }
    rawStr = value.toString();
  } else if (typeof value === 'string') {
    const cleaned = value
      .trim()
      .replace(new RegExp(`\\b${CURRENCY_CODE}\\b`, 'gi'), '')
      .replaceAll(CURRENCY_SYMBOL, '')
      .replaceAll(',', '')
      .trim();
    if (!cleaned) {
      throw new BankingError('missing_amount', 'How much money should be used?');
    }
    const lower = cleaned.toLowerCase();
    if (
      lower === 'nan' ||
      lower === '+nan' ||
      lower === '-nan' ||
      lower === 'infinity' ||
      lower === '+infinity' ||
      lower === '-infinity' ||
      lower === 'inf' ||
      lower === '+inf' ||
      lower === '-inf'
    ) {
      throw new BankingError('invalid_amount', 'Please enter a finite rupee amount.');
    }
    rawStr = cleaned;
  } else {
    throw new BankingError('invalid_amount', 'Please enter a valid rupee amount.');
  }

  const match = rawStr.match(/^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))$/);
  if (!match) {
    throw new BankingError('invalid_amount', 'Please enter a valid rupee amount.');
  }

  const sign = match[1] === '-' ? -1 : 1;
  const intPart = match[2] ?? '0';
  const fracPart = match[3] ?? match[4] ?? '';

  if (intPart.length > 12) {
    throw new BankingError('invalid_amount', 'Please enter a valid rupee amount.');
  }

  const paddedFrac = (fracPart + '000').slice(0, 3);
  const cents = Number(paddedFrac.slice(0, 2));
  const thirdDigit = Number(paddedFrac[2]);

  let absPaise = Number(intPart) * 100 + cents;
  if (thirdDigit >= 5) {
    absPaise += 1;
  }

  const paise = absPaise === 0 ? 0 : sign * absPaise;

  if (allowZero) {
    if (paise < 0) {
      throw new BankingError('invalid_amount', `The ${field} cannot be negative.`);
    }
  } else if (paise <= 0) {
    throw new BankingError('invalid_amount', `The ${field} must be greater than zero.`);
  }

  return paise;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isoToUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function utcMsToIso(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(iso: string, deltaDays: number): string {
  return utcMsToIso(isoToUtcMs(iso) + deltaDays * 86_400_000);
}

function weekdayMondayZero(iso: string): number {
  const jsDay = new Date(isoToUtcMs(iso)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7; // 0=Mon..6=Sun
}

function firstDayOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function parseIsoDate(
  value: unknown,
  field: string,
): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BankingError('invalid_date', `Use YYYY-MM-DD for the ${field}.`);
  }
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw new BankingError('invalid_date', `Use YYYY-MM-DD for the ${field}.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new BankingError('invalid_date', `Use YYYY-MM-DD for the ${field}.`);
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function resolveDateRange(
  expression: string | null | undefined,
  today: string,
): [string | null, string | null] {
  if (!expression) {
    return [null, null];
  }
  const text = expression
    .trim()
    .toLowerCase()
    .replace(/[?.]+$/, '')
    .replace(/\s+/g, ' ');

  if (text === 'today') {
    return [today, today];
  }
  if (text === 'yesterday') {
    const day = addDays(today, -1);
    return [day, day];
  }
  if (text === 'this week') {
    return [addDays(today, -weekdayMondayZero(today)), today];
  }
  if (text === 'last week') {
    const end = addDays(today, -(weekdayMondayZero(today) + 1));
    return [addDays(end, -6), end];
  }
  if (text === 'this month') {
    return [firstDayOfMonth(today), today];
  }
  if (text === 'last month') {
    const end = addDays(firstDayOfMonth(today), -1);
    return [firstDayOfMonth(end), end];
  }
  const match = text.match(/^(?:last|past) (\d+) days$/);
  if (match) {
    const days = Number(match[1]);
    if (days <= 0) {
      throw new BankingError('invalid_date', 'Use a positive number of days.');
    }
    return [addDays(today, -(days - 1)), today];
  }
  throw new BankingError(
    'invalid_date',
    "I can use today, yesterday, this week, last week, this month, last month, or a phrase like 'last 30 days'.",
  );
}

export function quoteToDict(quote: TransferQuote): TransferQuoteDict {
  return {
    source_id: quote.sourceId,
    source_name: quote.sourceName,
    destination_id: quote.destinationId,
    destination_name: quote.destinationName,
    destination_type: quote.destinationType,
    amount: paiseToDecimalString(quote.amountPaise),
    currency: CURRENCY_CODE,
  };
}

export function quoteFromDict(value: TransferQuoteDict): TransferQuote {
  return {
    sourceId: value.source_id,
    sourceName: value.source_name,
    destinationId: value.destination_id,
    destinationName: value.destination_name,
    destinationType: value.destination_type,
    amountPaise: parseMoneyToPaise(value.amount),
  };
}

export interface SearchTransactionsOptions {
  keyword?: unknown;
  minAmount?: unknown;
  maxAmount?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  direction?: unknown;
  dateRange?: unknown;
  accountId?: unknown;
}

export class Bank {
  readonly today: string;
  readonly accounts: Record<string, Account>;
  readonly payees: Record<string, Payee>;
  private readonly _transactions: Transaction[];

  constructor(today?: string) {
    this.today = today ?? todayIsoDate();
    this.accounts = {
      checking: { id: 'checking', name: 'Everyday Checking' },
      savings: { id: 'savings', name: 'High-Yield Savings' },
    };
    this.payees = {
      aarav: { id: 'aarav', name: 'Aarav Sharma', category: 'Person' },
      'maharashtra-power': {
        id: 'maharashtra-power',
        name: 'Maharashtra Power',
        category: 'Utility',
      },
      lakeview: {
        id: 'lakeview',
        name: 'Lakeview Apartments',
        category: 'Landlord',
      },
    };
    this._transactions = this._seedTransactions();
  }

  balances(): Record<string, number> {
    const result: Record<string, number> = {};
    for (const accountId of Object.keys(this.accounts)) {
      result[accountId] = 0;
    }
    for (const txn of this._transactions) {
      result[txn.accountId] += signedAmountPaise(txn);
    }
    return result;
  }

  transactions(): Transaction[] {
    return [...this._transactions].sort((a, b) => {
      if (a.occurredOn !== b.occurredOn) {
        return a.occurredOn > b.occurredOn ? -1 : 1;
      }
      return b.sortIndex - a.sortIndex;
    });
  }

  recentTransactions(limit = 8, accountId?: string | null): Transaction[] {
    if (limit <= 0) {
      return [];
    }
    const account = this._resolveOptionalAccount(accountId);
    const rows = this.transactions().filter(
      (item) => account === null || item.accountId === account.id,
    );
    return rows.slice(0, limit);
  }

  searchTransactions(options: SearchTransactionsOptions = {}): Transaction[] {
    const minimum =
      options.minAmount !== undefined &&
      options.minAmount !== null &&
      options.minAmount !== ''
        ? parseMoneyToPaise(options.minAmount, {
            field: 'minimum amount',
            allowZero: true,
          })
        : null;
    const maximum =
      options.maxAmount !== undefined &&
      options.maxAmount !== null &&
      options.maxAmount !== ''
        ? parseMoneyToPaise(options.maxAmount, {
            field: 'maximum amount',
            allowZero: true,
          })
        : null;

    if (minimum !== null && maximum !== null && minimum > maximum) {
      throw new BankingError(
        'invalid_amount_range',
        'The minimum amount cannot exceed the maximum.',
      );
    }

    let start = parseIsoDate(options.startDate, 'start date');
    let end = parseIsoDate(options.endDate, 'end date');

    if (
      options.dateRange !== undefined &&
      options.dateRange !== null &&
      typeof options.dateRange !== 'string'
    ) {
      throw new BankingError('invalid_date', 'Use a supported date range phrase.');
    }

    const [rangeStart, rangeEnd] = resolveDateRange(
      options.dateRange as string | null | undefined,
      this.today,
    );
    start = start ?? rangeStart;
    end = end ?? rangeEnd;

    if (start !== null && end !== null && start > end) {
      throw new BankingError(
        'invalid_date_range',
        'The start date cannot be after the end date.',
      );
    }

    if (
      options.direction !== undefined &&
      options.direction !== null &&
      typeof options.direction !== 'string'
    ) {
      throw new BankingError(
        'invalid_direction',
        'Direction must be debit or credit.',
      );
    }
    const normalizedDirection =
      typeof options.direction === 'string' && options.direction.trim()
        ? options.direction.trim().toLowerCase()
        : null;
    if (
      normalizedDirection !== null &&
      normalizedDirection !== 'debit' &&
      normalizedDirection !== 'credit'
    ) {
      throw new BankingError(
        'invalid_direction',
        'Direction must be debit or credit.',
      );
    }

    const account = this._resolveOptionalAccount(options.accountId);

    if (
      options.keyword !== undefined &&
      options.keyword !== null &&
      typeof options.keyword !== 'string'
    ) {
      throw new BankingError(
        'invalid_keyword',
        'Use text for the transaction keyword.',
      );
    }
    const needle =
      typeof options.keyword === 'string' && options.keyword.trim()
        ? options.keyword.trim().toLowerCase()
        : null;

    return this.transactions().filter((txn) => {
      if (account !== null && txn.accountId !== account.id) {
        return false;
      }
      if (normalizedDirection !== null && txn.direction !== normalizedDirection) {
        return false;
      }
      if (minimum !== null && txn.amountPaise < minimum) {
        return false;
      }
      if (maximum !== null && txn.amountPaise > maximum) {
        return false;
      }
      if (start !== null && txn.occurredOn < start) {
        return false;
      }
      if (end !== null && txn.occurredOn > end) {
        return false;
      }
      if (needle !== null) {
        const haystack = [
          txn.description,
          this.accounts[txn.accountId].name,
          txn.occurredOn,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(needle)) {
          return false;
        }
      }
      return true;
    });
  }

  prepareTransfer(
    source: unknown,
    destination: unknown,
    amount: unknown,
  ): TransferQuote {
    if (typeof source !== 'string' || !source.trim()) {
      throw new BankingError(
        'missing_source',
        'Which account should the money come from?',
      );
    }
    if (typeof destination !== 'string' || !destination.trim()) {
      throw new BankingError(
        'missing_destination',
        'Where should the money go?',
      );
    }

    const sourceAccount = this._resolveAccount(source);
    const [destinationId, destinationName, destinationType] =
      this._resolveDestination(destination);
    const transferAmountPaise = parseMoneyToPaise(amount);

    if (transferAmountPaise > MAX_TRANSFER_PAISE) {
      throw new BankingError(
        'over_limit',
        `Transfers are limited to ${formatMoney(MAX_TRANSFER_PAISE)} each.`,
      );
    }
    if (destinationType === 'account' && destinationId === sourceAccount.id) {
      throw new BankingError(
        'same_account',
        'Choose a different destination account.',
      );
    }
    if (this.balances()[sourceAccount.id] < transferAmountPaise) {
      throw new BankingError(
        'insufficient_funds',
        `${sourceAccount.name} does not have enough available funds.`,
      );
    }

    return {
      sourceId: sourceAccount.id,
      sourceName: sourceAccount.name,
      destinationId,
      destinationName,
      destinationType,
      amountPaise: transferAmountPaise,
    };
  }

  executeTransfer(quote: TransferQuote): Transaction[] {
    const freshQuote = this.prepareTransfer(
      quote.sourceId,
      quote.destinationId,
      paiseToDecimalString(quote.amountPaise),
    );
    const nextIndex =
      this._transactions.reduce((max, item) => Math.max(max, item.sortIndex), 0) +
      1;

    const created: Transaction[] = [
      {
        id: `txn-${String(nextIndex).padStart(3, '0')}`,
        accountId: freshQuote.sourceId,
        occurredOn: this.today,
        description: `Transfer to ${freshQuote.destinationName}`,
        amountPaise: freshQuote.amountPaise,
        direction: 'debit',
        sortIndex: nextIndex,
      },
    ];

    if (freshQuote.destinationType === 'account') {
      created.push({
        id: `txn-${String(nextIndex + 1).padStart(3, '0')}`,
        accountId: freshQuote.destinationId,
        occurredOn: this.today,
        description: `Transfer from ${freshQuote.sourceName}`,
        amountPaise: freshQuote.amountPaise,
        direction: 'credit',
        sortIndex: nextIndex + 1,
      });
    }

    this._transactions.push(...created);
    return created;
  }

  accountLabel(accountId: string): string {
    return this.accounts[accountId].name;
  }

  private _resolveOptionalAccount(value: unknown): Account | null {
    if (value === null || value === undefined) {
      return null;
    }
    if (typeof value !== 'string' || !value.trim()) {
      return null;
    }
    return this._resolveAccount(value);
  }

  private _resolveAccount(value: string): Account {
    const normalized = Bank._normalize(value);
    const aliases: Record<string, string> = {
      checking: 'checking',
      everydaychecking: 'checking',
      'everyday checking': 'checking',
      savings: 'savings',
      highyieldsavings: 'savings',
      'high-yieldsavings': 'savings',
      'high yield savings': 'savings',
    };
    let accountId: string | undefined =
      aliases[normalized] ?? aliases[normalized.replaceAll(' ', '')];
    if (!accountId) {
      for (const candidate of Object.values(this.accounts)) {
        if (
          normalized === candidate.id ||
          normalized === Bank._normalize(candidate.name)
        ) {
          accountId = candidate.id;
          break;
        }
      }
    }
    if (!accountId) {
      throw new BankingError('invalid_account', 'Choose checking or savings.');
    }
    return this.accounts[accountId];
  }

  private _resolveDestination(
    value: string,
  ): [string, string, DestinationType] {
    try {
      const account = this._resolveAccount(value);
      return [account.id, account.name, 'account'];
    } catch (err) {
      if (!(err instanceof BankingError)) {
        throw err;
      }
    }

    const normalized = Bank._normalize(value);
    for (const payee of Object.values(this.payees)) {
      if (
        normalized === payee.id ||
        normalized === Bank._normalize(payee.name)
      ) {
        return [payee.id, payee.name, 'payee'];
      }
    }

    throw new BankingError(
      'invalid_destination',
      'Choose checking, savings, or one of the saved payees.',
    );
  }

  private static _normalize(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  private _seedTransactions(): Transaction[] {
    const rows: Transaction[] = [];
    const add = (
      accountId: string,
      daysAgo: number,
      description: string,
      amount: string,
      direction: Direction,
    ) => {
      const sortIndex = rows.length + 1;
      rows.push({
        id: `seed-${String(sortIndex).padStart(3, '0')}`,
        accountId,
        occurredOn: addDays(this.today, -daysAgo),
        description,
        amountPaise: parseMoneyToPaise(amount),
        direction,
        sortIndex,
      });
    };

    add('checking', 68, 'Opening balance', '50000.00', 'credit');
    add('checking', 67, 'Payroll deposit - TechNova India', '115000.00', 'credit');
    add('checking', 65, 'Rent payment - Lakeview Apartments', '35000.00', 'debit');
    add('checking', 64, 'UPI - Fresh Mart groceries', '4850.75', 'debit');
    add('checking', 60, 'Transfer to High-Yield Savings', '75000.00', 'debit');
    add('checking', 45, 'Maharashtra Power bill', '3240.50', 'debit');
    add('checking', 42, 'UPI - Chaayos Coffee', '420.00', 'debit');
    add('checking', 38, 'UPI - Noodle House', '1850.00', 'debit');
    add('checking', 35, 'Payroll deposit - TechNova India', '115000.00', 'credit');
    add('checking', 30, 'UPI - Fresh Mart groceries', '3965.25', 'debit');
    add('checking', 28, 'Bharat Broadband', '1499.00', 'debit');
    add('checking', 25, 'UPI - Metro Fuel', '2350.00', 'debit');
    add('checking', 22, 'UPI - Chaayos Coffee', '380.00', 'debit');
    add('checking', 20, 'Transfer to High-Yield Savings', '25000.00', 'debit');
    add('checking', 15, 'ATM withdrawal', '10000.00', 'debit');
    add('checking', 12, 'UPI - Fresh Mart groceries', '2840.60', 'debit');
    add('checking', 10, 'Maharashtra Power bill', '2960.40', 'debit');
    add('checking', 8, 'UPI - Spicy Route dinner', '1650.00', 'debit');
    add('checking', 6, 'UPI - Chaayos Coffee', '365.00', 'debit');
    add('checking', 4, 'Ironhouse Fitness membership', '1500.00', 'debit');

    add('savings', 80, 'Initial savings deposit', '400000.00', 'credit');
    add('savings', 60, 'Transfer from Everyday Checking', '75000.00', 'credit');
    add('savings', 45, 'Interest payment', '10250.50', 'credit');
    add('savings', 20, 'Transfer from Everyday Checking', '25000.00', 'credit');
    add('savings', 5, 'Emergency fund withdrawal', '25000.00', 'debit');

    return rows;
  }
}

export function transactionToRecord(bank: Bank, transaction: Transaction) {
  const signed = signedAmountPaise(transaction);
  return {
    id: transaction.id,
    date: transaction.occurredOn,
    account: bank.accountLabel(transaction.accountId),
    description: transaction.description,
    direction: transaction.direction,
    amount: formatMoney(transaction.amountPaise),
    signed_amount: formatMoney(signed),
    currency: CURRENCY_CODE,
  };
}
