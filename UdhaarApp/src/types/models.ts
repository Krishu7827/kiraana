export interface Customer {
  id: number;
  name: string;
  phone: string | null;
  balance: number;
  createdAt: string;
}

export type TransactionType = 'credit' | 'debit';

export interface LedgerTransaction {
  id: number;
  customerId: number;
  amount: number;
  type: TransactionType;
  rawTranscript: string | null;
  isDeleted: 0 | 1;
  timestamp: string;
}

export interface TodayTransaction extends LedgerTransaction {
  customerName: string;
}
