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
  'Check my PPF, NPS, and FD amounts.',
  'Show my credit card bills and payments.',
  'What is my mutual fund balance and stock portfolio?',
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

export interface PpfAccount {
  readonly accountMask: string;
  readonly balancePaise: number;
  readonly interestRatePct: string;
  readonly fyContributionPaise: number;
  readonly fyLimitPaise: number;
  readonly maturityDate: string;
}

export interface NpsAccount {
  readonly pranMask: string;
  readonly tier1Paise: number;
  readonly tier2Paise: number;
  readonly allocation: string;
  readonly lastContributionPaise: number;
  readonly lastContributionDate: string;
}

export interface FixedDeposit {
  readonly id: string;
  readonly name: string;
  readonly principalPaise: number;
  readonly interestRatePct: string;
  readonly maturityAmountPaise: number;
  readonly maturityDate: string;
  readonly autoRenew: boolean;
}

export interface CreditCardAccount {
  readonly id: string;
  readonly payeeId: string;
  readonly name: string;
  readonly mask: string;
  readonly creditLimitPaise: number;
  billDuePaise: number;
  minimumDuePaise: number;
  readonly unbilledPaise: number;
  readonly dueDate: string;
  lastPaymentPaise: number;
  lastPaymentDate: string;
  status: 'Due' | 'Paid';
}

export interface MutualFundHolding {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly investedPaise: number;
  readonly currentPaise: number;
  readonly monthlySipPaise: number;
  readonly sipDayOfMonth: number | null;
}

export interface StockHolding {
  readonly symbol: string;
  readonly name: string;
  readonly sector: string;
  readonly quantity: number;
  readonly avgPricePaise: number;
  readonly currentPricePaise: number;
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
  private readonly _ppf: PpfAccount;
  private readonly _nps: NpsAccount;
  private readonly _fixedDeposits: FixedDeposit[];
  private readonly _creditCards: CreditCardAccount[];
  private readonly _mutualFunds: MutualFundHolding[];
  private readonly _stocks: StockHolding[];

  constructor(today?: string) {
    this.today = today ?? todayIsoDate();
    this.accounts = {
      checking: { id: 'checking', name: 'Everyday Checking' },
      savings: { id: 'savings', name: 'High-Yield Savings' },
    };
    this.payees = {
      aarav: { id: 'aarav', name: 'Aarav Sharma', category: 'Person' },
      lakshmi: { id: 'lakshmi', name: 'Lakshmi', category: 'Person' },
      vasundhara: { id: 'vasundhara', name: 'Vasundhara', category: 'Person' },
      madhu: { id: 'madhu', name: 'Madhu', category: 'Person' },
      akarsh: { id: 'akarsh', name: 'Akarsh', category: 'Person' },
      praneeth: { id: 'praneeth', name: 'Praneeth', category: 'Person' },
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
      'hdfc-regalia-cc': {
        id: 'hdfc-regalia-cc',
        name: 'HDFC Regalia Gold Card',
        category: 'Credit Card',
      },
      'icici-apay-cc': {
        id: 'icici-apay-cc',
        name: 'ICICI Amazon Pay Card',
        category: 'Credit Card',
      },
    };
    this._transactions = this._seedTransactions();
    this._ppf = {
      accountMask: 'PPF •••• 4819',
      balancePaise: 64_285_000, // ₹6,42,850.00
      interestRatePct: '7.1% p.a.',
      fyContributionPaise: 11_000_000, // ₹1,10,000.00
      fyLimitPaise: 15_000_000, // ₹1,50,000.00
      maturityDate: '2036-03-31',
    };
    this._nps = {
      pranMask: 'PRAN •••• 9024',
      tier1Paise: 48_560_000, // ₹4,85,600.00
      tier2Paise: 11_840_000, // ₹1,18,400.00
      allocation: 'Equity 75% · Corporate Bonds 15% · Govt Securities 10%',
      lastContributionPaise: 1_250_000, // ₹12,500.00
      lastContributionDate: addDays(this.today, -12),
    };
    this._fixedDeposits = [
      {
        id: 'FD-01',
        name: '1-Year Regular FD',
        principalPaise: 20_000_000, // ₹2,00,000.00
        interestRatePct: '7.25% p.a.',
        maturityAmountPaise: 21_480_000, // ₹2,14,800.00
        maturityDate: addDays(this.today, 145),
        autoRenew: true,
      },
      {
        id: 'FD-02',
        name: '3-Year Tax Saver FD',
        principalPaise: 15_000_000, // ₹1,50,000.00
        interestRatePct: '7.50% p.a.',
        maturityAmountPaise: 18_690_000, // ₹1,86,900.00
        maturityDate: addDays(this.today, 520),
        autoRenew: false,
      },
      {
        id: 'FD-03',
        name: '6-Month Short-Term FD',
        principalPaise: 10_000_000, // ₹1,00,000.00
        interestRatePct: '6.70% p.a.',
        maturityAmountPaise: 10_335_000, // ₹1,03,350.00
        maturityDate: addDays(this.today, 58),
        autoRenew: true,
      },
    ];
    this._creditCards = [
      {
        id: 'cc-regalia',
        payeeId: 'hdfc-regalia-cc',
        name: 'HDFC Regalia Gold',
        mask: '•••• 8841',
        creditLimitPaise: 35_000_000, // ₹3,50,000.00
        billDuePaise: 1_842_000, // ₹18,420.00
        minimumDuePaise: 92_100, // ₹921.00
        unbilledPaise: 615_000, // ₹6,150.00
        dueDate: addDays(this.today, 9),
        lastPaymentPaise: 2_485_000, // ₹24,850.00
        lastPaymentDate: addDays(this.today, -11),
        status: 'Due',
      },
      {
        id: 'cc-apay',
        payeeId: 'icici-apay-cc',
        name: 'ICICI Amazon Pay',
        mask: '•••• 5519',
        creditLimitPaise: 20_000_000, // ₹2,00,000.00
        billDuePaise: 0,
        minimumDuePaise: 0,
        unbilledPaise: 438_000, // ₹4,380.00
        dueDate: addDays(this.today, 16),
        lastPaymentPaise: 1_140_000, // ₹11,400.00
        lastPaymentDate: addDays(this.today, -40),
        status: 'Paid',
      },
    ];
    this._mutualFunds = [
      {
        id: 'mf-nifty50',
        name: 'UTI Nifty 50 Index Fund',
        category: 'Large Cap Index',
        investedPaise: 28_000_000, // ₹2,80,000.00
        currentPaise: 34_925_000, // ₹3,49,250.00
        monthlySipPaise: 1_500_000, // ₹15,000.00
        sipDayOfMonth: 5,
      },
      {
        id: 'mf-ppfas',
        name: 'Parag Parikh Flexi Cap Fund',
        category: 'Flexi Cap',
        investedPaise: 16_500_000, // ₹1,65,000.00
        currentPaise: 21_150_000, // ₹2,11,500.00
        monthlySipPaise: 1_000_000, // ₹10,000.00
        sipDayOfMonth: 14,
      },
      {
        id: 'mf-midcap',
        name: 'HDFC Mid-Cap Opportunities',
        category: 'Mid Cap',
        investedPaise: 7_500_000, // ₹75,000.00
        currentPaise: 8_800_000, // ₹88,000.00
        monthlySipPaise: 0,
        sipDayOfMonth: null,
      },
    ];
    this._stocks = [
      {
        symbol: 'TCS',
        name: 'Tata Consultancy Services',
        sector: 'IT Services',
        quantity: 18,
        avgPricePaise: 362_000,
        currentPricePaise: 412_500,
      },
      {
        symbol: 'HDFCBANK',
        name: 'HDFC Bank',
        sector: 'Banking',
        quantity: 45,
        avgPricePaise: 154_000,
        currentPricePaise: 176_000,
      },
      {
        symbol: 'RELIANCE',
        name: 'Reliance Industries',
        sector: 'Energy & Retail',
        quantity: 30,
        avgPricePaise: 248_000,
        currentPricePaise: 271_000,
      },
      {
        symbol: 'INFY',
        name: 'Infosys',
        sector: 'IT Services',
        quantity: 35,
        avgPricePaise: 149_000,
        currentPricePaise: 184_000,
      },
      {
        symbol: 'ICICIBANK',
        name: 'ICICI Bank',
        sector: 'Banking',
        quantity: 50,
        avgPricePaise: 102_000,
        currentPricePaise: 128_500,
      },
      {
        symbol: 'ITC',
        name: 'ITC Ltd',
        sector: 'FMCG',
        quantity: 120,
        avgPricePaise: 41_500,
        currentPricePaise: 47_800,
      },
    ];
  }

  ppfAccount(): PpfAccount {
    return { ...this._ppf };
  }

  npsAccount(): NpsAccount & { totalPaise: number } {
    return {
      ...this._nps,
      totalPaise: this._nps.tier1Paise + this._nps.tier2Paise,
    };
  }

  fixedDeposits(): {
    deposits: FixedDeposit[];
    totalPrincipalPaise: number;
    totalMaturityPaise: number;
  } {
    const deposits = this._fixedDeposits.map((item) => ({ ...item }));
    const totalPrincipalPaise = deposits.reduce(
      (sum, item) => sum + item.principalPaise,
      0,
    );
    const totalMaturityPaise = deposits.reduce(
      (sum, item) => sum + item.maturityAmountPaise,
      0,
    );
    return { deposits, totalPrincipalPaise, totalMaturityPaise };
  }

  creditCards(): {
    cards: CreditCardAccount[];
    totalBillDuePaise: number;
    totalUnbilledPaise: number;
  } {
    const cards = this._creditCards.map((item) => ({ ...item }));
    const totalBillDuePaise = cards.reduce(
      (sum, item) => sum + item.billDuePaise,
      0,
    );
    const totalUnbilledPaise = cards.reduce(
      (sum, item) => sum + item.unbilledPaise,
      0,
    );
    return { cards, totalBillDuePaise, totalUnbilledPaise };
  }

  mutualFundSummary(): {
    holdings: MutualFundHolding[];
    totalInvestedPaise: number;
    totalCurrentPaise: number;
    totalGainPaise: number;
    gainPct: string;
    monthlySipTotalPaise: number;
  } {
    const holdings = this._mutualFunds.map((item) => ({ ...item }));
    const totalInvestedPaise = holdings.reduce(
      (sum, item) => sum + item.investedPaise,
      0,
    );
    const totalCurrentPaise = holdings.reduce(
      (sum, item) => sum + item.currentPaise,
      0,
    );
    const totalGainPaise = totalCurrentPaise - totalInvestedPaise;
    const gainPct =
      totalInvestedPaise > 0
        ? `${totalGainPaise >= 0 ? '+' : ''}${((totalGainPaise / totalInvestedPaise) * 100).toFixed(2)}%`
        : '0.00%';
    const monthlySipTotalPaise = holdings.reduce(
      (sum, item) => sum + item.monthlySipPaise,
      0,
    );
    return {
      holdings,
      totalInvestedPaise,
      totalCurrentPaise,
      totalGainPaise,
      gainPct,
      monthlySipTotalPaise,
    };
  }

  stockPortfolio(): {
    holdings: Array<
      StockHolding & {
        investedPaise: number;
        currentValuePaise: number;
        pnlPaise: number;
        pnlPct: string;
      }
    >;
    totalInvestedPaise: number;
    totalCurrentPaise: number;
    totalPnlPaise: number;
    totalPnlPct: string;
  } {
    const holdings = this._stocks.map((stock) => {
      const investedPaise = stock.quantity * stock.avgPricePaise;
      const currentValuePaise = stock.quantity * stock.currentPricePaise;
      const pnlPaise = currentValuePaise - investedPaise;
      const pnlPct =
        investedPaise > 0
          ? `${pnlPaise >= 0 ? '+' : ''}${((pnlPaise / investedPaise) * 100).toFixed(2)}%`
          : '0.00%';
      return {
        ...stock,
        investedPaise,
        currentValuePaise,
        pnlPaise,
        pnlPct,
      };
    });
    const totalInvestedPaise = holdings.reduce(
      (sum, item) => sum + item.investedPaise,
      0,
    );
    const totalCurrentPaise = holdings.reduce(
      (sum, item) => sum + item.currentValuePaise,
      0,
    );
    const totalPnlPaise = totalCurrentPaise - totalInvestedPaise;
    const totalPnlPct =
      totalInvestedPaise > 0
        ? `${totalPnlPaise >= 0 ? '+' : ''}${((totalPnlPaise / totalInvestedPaise) * 100).toFixed(2)}%`
        : '0.00%';
    return {
      holdings,
      totalInvestedPaise,
      totalCurrentPaise,
      totalPnlPaise,
      totalPnlPct,
    };
  }

  portfolioSnapshot() {
    const ppf = this.ppfAccount();
    const nps = this.npsAccount();
    const fd = this.fixedDeposits();
    const mf = this.mutualFundSummary();
    const stocks = this.stockPortfolio();
    const cc = this.creditCards();
    return {
      ppfTotalFormatted: formatMoney(ppf.balancePaise),
      npsTotalFormatted: formatMoney(nps.totalPaise),
      ppfAndNpsTotalFormatted: formatMoney(ppf.balancePaise + nps.totalPaise),
      fdTotalFormatted: formatMoney(fd.totalPrincipalPaise),
      fdCount: fd.deposits.length,
      mfCurrentFormatted: formatMoney(mf.totalCurrentPaise),
      stocksCurrentFormatted: formatMoney(stocks.totalCurrentPaise),
      stocksCount: stocks.holdings.length,
      ccBillDueFormatted: formatMoney(cc.totalBillDuePaise),
      ccBillDuePaise: cc.totalBillDuePaise,
    };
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

    // If paying a credit card payee, reflect payment immediately on that card
    if (freshQuote.destinationType === 'payee') {
      const card = this._creditCards.find(
        (item) => item.payeeId === freshQuote.destinationId,
      );
      if (card) {
        card.billDuePaise = Math.max(0, card.billDuePaise - freshQuote.amountPaise);
        card.minimumDuePaise = Math.min(card.minimumDuePaise, card.billDuePaise);
        card.lastPaymentPaise = freshQuote.amountPaise;
        card.lastPaymentDate = this.today;
        card.status = card.billDuePaise === 0 ? 'Paid' : 'Due';
      }
    }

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
    const payeeAliases: Record<string, string> = {
      'hdfc regalia': 'hdfc-regalia-cc',
      'hdfc regalia gold': 'hdfc-regalia-cc',
      'hdfc credit card': 'hdfc-regalia-cc',
      'regalia gold': 'hdfc-regalia-cc',
      regalia: 'hdfc-regalia-cc',
      'icici amazon pay': 'icici-apay-cc',
      'icici credit card': 'icici-apay-cc',
      'amazon pay card': 'icici-apay-cc',
      'amazon pay credit card': 'icici-apay-cc',
      'aarav sharma': 'aarav',
    };
    const aliasId = payeeAliases[normalized];
    if (aliasId && this.payees[aliasId]) {
      const payee = this.payees[aliasId];
      return [payee.id, payee.name, 'payee'];
    }

    for (const payee of Object.values(this.payees)) {
      if (
        normalized === payee.id ||
        normalized === Bank._normalize(payee.id) ||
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

    // Opening balance offset keeps starting balances exact:
    // Everyday Checking ₹1,07,128.50 | High-Yield Savings ₹4,85,250.50
    add('checking', 68, 'Opening balance', '154135.00', 'credit');
    add('checking', 67, 'Payroll deposit - TechNova India', '115000.00', 'credit');
    add('checking', 65, 'Rent payment - Lakeview Apartments', '35000.00', 'debit');
    add('checking', 64, 'UPI - Fresh Mart groceries', '4850.75', 'debit');
    add('checking', 60, 'Transfer to High-Yield Savings', '75000.00', 'debit');
    add('checking', 45, 'Maharashtra Power bill', '3240.50', 'debit');
    add('checking', 44, 'UPI - IndianOil Petrol', '2550.00', 'debit');
    add('checking', 42, 'UPI - Chaayos Coffee', '420.00', 'debit');
    add('checking', 40, 'Credit card bill payment - ICICI Amazon Pay', '11400.00', 'debit');
    add('checking', 38, 'UPI - Noodle House', '1850.00', 'debit');
    add('checking', 36, 'Auto-debit - MF SIP EMI (Nifty 50 Index)', '15000.00', 'debit');
    add('checking', 35, 'Payroll deposit - TechNova India', '115000.00', 'credit');
    add('checking', 34, 'UPI - Madhu (trip reimbursement)', '4500.00', 'credit');
    add('checking', 31, 'UPI - Gladia Brewery', '4120.00', 'debit');
    add('checking', 30, 'UPI - Fresh Mart groceries', '3965.25', 'debit');
    add('checking', 28, 'Bharat Broadband', '1499.00', 'debit');
    add('checking', 26, 'UPI transfer to Akarsh', '3200.00', 'debit');
    add('checking', 25, 'UPI - Metro Fuel', '2350.00', 'debit');
    add('checking', 23, 'UPI - Taco Street', '960.00', 'debit');
    add('checking', 22, 'UPI - Chaayos Coffee', '380.00', 'debit');
    add('checking', 20, 'Transfer to High-Yield Savings', '25000.00', 'debit');
    add('checking', 19, 'UPI transfer to Vasundhara', '8500.00', 'debit');
    add('checking', 17, 'UPI - HPCL Petrol Pump', '2400.00', 'debit');
    add('checking', 15, 'ATM withdrawal', '10000.00', 'debit');
    add('checking', 14, 'Auto-debit - MF SIP EMI (Parag Parikh Flexi Cap)', '10000.00', 'debit');
    add('checking', 12, 'UPI - Fresh Mart groceries', '2840.60', 'debit');
    add('checking', 11, 'Credit card bill payment - HDFC Regalia Gold', '24850.00', 'debit');
    add('checking', 10, 'Maharashtra Power bill', '2960.40', 'debit');
    add('checking', 9, 'UPI - Praneeth (Gladia dinner split)', '1725.00', 'credit');
    add('checking', 8, 'UPI - Spicy Route dinner', '1650.00', 'debit');
    add('checking', 7, 'UPI transfer to Lakshmi', '5000.00', 'debit');
    add('checking', 6, 'UPI - Chaayos Coffee', '365.00', 'debit');
    add('checking', 6, 'UPI - Taco Street', '1280.00', 'debit');
    add('checking', 5, 'Auto-debit - MF SIP EMI (Nifty 50 Index)', '15000.00', 'debit');
    add('checking', 4, 'Ironhouse Fitness membership', '1500.00', 'debit');
    add('checking', 3, 'UPI - IndianOil Petrol', '2650.00', 'debit');
    add('checking', 2, 'UPI - Gladia Brewery', '3450.00', 'debit');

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
