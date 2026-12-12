export type Direction = 'debit' | 'credit';
export type DestinationType = 'account' | 'payee';
export type ThemeMode = 'light' | 'dark';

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
}

export interface SessionStateResponse {
  sessionId: string;
  customerName: string;
  currencyCode: string;
  accounts: AccountView[];
  payees: PayeeView[];
  messages: ChatMessage[];
  messageCount: number;
  maxMessages: number;
  pendingTransfer: PendingTransferView | null;
  geminiConfigured: boolean;
}
