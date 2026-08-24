import {executeSql, getDatabase, rowsToArray} from '../database/database';
import type {
  LedgerTransaction,
  TodayTransaction,
  TransactionType,
} from '../types/models';

const TRANSACTION_TYPES: Record<TransactionType, number> = {
  credit: 1,
  debit: -1,
};

const normalizeCustomerId = (id: number | string): number => {
  const customerId = Number(id);

  if (!Number.isInteger(customerId) || customerId <= 0) {
    throw new Error('Customer id must be a positive integer');
  }

  return customerId;
};

const normalizeAmount = (value: number | string): number => {
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Transaction amount must be greater than zero');
  }

  return amount;
};

const normalizeType = (type: string): TransactionType => {
  const normalizedType = type.trim().toLowerCase();

  if (normalizedType !== 'credit' && normalizedType !== 'debit') {
    throw new Error('Transaction type must be credit or debit');
  }

  return normalizedType;
};

export const addTransaction = async (
  customerId: number | string,
  amount: number | string,
  type: TransactionType,
  rawTranscript?: string | null,
): Promise<LedgerTransaction> => {
  const normalizedCustomerId = normalizeCustomerId(customerId);
  const normalizedAmount = normalizeAmount(amount);
  const normalizedType = normalizeType(type);
  const normalizedTranscript = rawTranscript?.trim() || null;
  const balanceDelta = normalizedAmount * TRANSACTION_TYPES[normalizedType];
  const timestamp = new Date().toISOString();
  const database = await getDatabase();
  let transactionId: number | undefined;

  await new Promise<void>((resolve, reject) => {
    database.transaction(
      transaction => {
        transaction.executeSql(
          `INSERT INTO transactions
            (customerId, amount, type, rawTranscript, isDeleted, timestamp)
           VALUES (?, ?, ?, ?, 0, ?)`,
          [
            normalizedCustomerId,
            normalizedAmount,
            normalizedType,
            normalizedTranscript,
            timestamp,
          ],
          (_transaction, result) => {
            transactionId = result.insertId;
          },
        );

        transaction.executeSql(
          'UPDATE customers SET balance = balance + ? WHERE id = ?',
          [balanceDelta, normalizedCustomerId],
        );
      },
      reject,
      () => resolve(),
    );
  });

  if (transactionId === undefined) {
    throw new Error('Transaction was saved without an id');
  }

  return {
    id: transactionId,
    customerId: normalizedCustomerId,
    amount: normalizedAmount,
    type: normalizedType,
    rawTranscript: normalizedTranscript,
    isDeleted: 0,
    timestamp,
  };
};

export const getCustomerTransactions = async (
  customerId: number | string,
): Promise<LedgerTransaction[]> => {
  const normalizedCustomerId = normalizeCustomerId(customerId);
  const result = await executeSql(
    `SELECT * FROM transactions
     WHERE customerId = ? AND isDeleted = 0
     ORDER BY timestamp DESC, id DESC`,
    [normalizedCustomerId],
  );

  return rowsToArray<LedgerTransaction>(result.rows);
};

export const getTodayTransactions = async (): Promise<TodayTransaction[]> => {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const startOfTomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  );
  const result = await executeSql(
    `SELECT transactions.*, customers.name AS customerName
     FROM transactions
     JOIN customers ON customers.id = transactions.customerId
     WHERE transactions.isDeleted = 0
       AND transactions.timestamp >= ?
       AND transactions.timestamp < ?
     ORDER BY transactions.timestamp DESC, transactions.id DESC`,
    [startOfToday.toISOString(), startOfTomorrow.toISOString()],
  );

  return rowsToArray<TodayTransaction>(result.rows);
};
