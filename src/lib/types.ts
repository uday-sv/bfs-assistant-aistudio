export type Direction = 'debit' | 'credit';
export type DestinationType = 'account' | 'payee';
export type ThemeMode = 'light' | 'dark';
export type AppMode = 'banking' | 'statement';
export type InfoTab = 'how-it-works' | 'privacy' | 'terms';

export interface AccountView {
  id: string;
  name: string;
  mask: string;
  balancePaise: number;
  balanceFormatted: string;
  currency: string;
}

export interface PayeeView {
  id: string;
  name: string;
  category: string;
}

export interface PortfolioSnapshotView {
  ppfTotalFormatted: string;
  npsTotalFormatted: string;
  ppfAndNpsTotalFormatted: string;
  fdTotalFormatted: string;
  fdCount: number;
  mfCurrentFormatted: string;
  stocksCurrentFormatted: string;
  stocksCount: number;
  ccBillDueFormatted: string;
  ccBillDuePaise: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface PendingTransferView {
  sourceId: string;
  sourceName: string;
  destinationId: string;
  destinationName: string;
  destinationType: DestinationType;
  amount: string;
  amountFormatted: string;
  currency: string;
  sourceBalanceBeforeFormatted: string;
  sourceBalanceAfterFormatted: string;
  destinationBalanceAfterFormatted?: string;
  creditCardOverpaymentWarning?: string;
}

export interface SessionStateResponse {
  sessionId: string;
  customerName: string;
  currencyCode: string;
  accounts: AccountView[];
  payees: PayeeView[];
  portfolioSummary: PortfolioSnapshotView;
  messages: ChatMessage[];
  messageCount: number;
  maxMessages: number;
  pendingTransfer: PendingTransferView | null;
  geminiConfigured: boolean;
}

export type StatementReconciliationStatus =
  | 'verified'
  | 'mismatch'
  | 'partial_no_balances';

export interface StatementRowView {
  rowIndex: number;
  date: string;
  description: string;
  debitPaise: number;
  creditPaise: number;
  debitFormatted: string;
  creditFormatted: string;
  balancePaise: number | null;
  balanceFormatted: string | null;
  reconciliationFlag: 'ok' | 'mismatch';
}

export interface StatementReconciliationView {
  status: StatementReconciliationStatus;
  openingBalancePaise: number | null;
  openingBalanceFormatted: string | null;
  closingBalancePaise: number | null;
  closingBalanceFormatted: string | null;
  computedClosingPaise: number | null;
  computedClosingFormatted: string | null;
  totalCreditsPaise: number;
  totalCreditsFormatted: string;
  totalDebitsPaise: number;
  totalDebitsFormatted: string;
  netChangePaise: number;
  netChangeFormatted: string;
  differencePaise: number;
  differenceFormatted: string;
  rowCount: number;
  mismatchRows: number[];
  note: string;
}

export interface StatementMerchantSummaryView {
  name: string;
  count: number;
  totalPaise: number;
  totalFormatted: string;
  sharePct: number;
}

export interface StatementDocumentView {
  fileName: string;
  fileType: 'csv' | 'pdf';
  uploadedAt: string;
  periodStart: string | null;
  periodEnd: string | null;
  redactedCount: number;
  inflowPct: number;
  outflowPct: number;
  topMerchants: StatementMerchantSummaryView[];
  reconciliation: StatementReconciliationView;
  rows: StatementRowView[];
}

export interface StatementSessionResponse {
  statementSessionId: string;
  document: StatementDocumentView | null;
  messages: ChatMessage[];
  messageCount: number;
  maxMessages: number;
  geminiConfigured: boolean;
}
