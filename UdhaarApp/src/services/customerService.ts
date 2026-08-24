import {executeSql, rowsToArray} from '../database/database';
import type {Customer} from '../types/models';

const normalizeCustomerId = (id: number | string): number => {
  const customerId = Number(id);

  if (!Number.isInteger(customerId) || customerId <= 0) {
    throw new Error('Customer id must be a positive integer');
  }

  return customerId;
};

export const addCustomer = async (
  name: string,
  phone?: string,
): Promise<Customer> => {
  const normalizedName = name?.trim();
  const normalizedPhone = phone?.trim() || null;

  if (!normalizedName) {
    throw new Error('Customer name is required');
  }

  console.info('[customer] Add started', {hasPhone: normalizedPhone !== null});

  try {
    const createdAt = new Date().toISOString();
    const result = await executeSql(
      `INSERT INTO customers (name, phone, balance, createdAt)
       VALUES (?, ?, 0, ?)`,
      [normalizedName, normalizedPhone, createdAt],
    );

    console.info('[customer] Add succeeded', {customerId: result.insertId});

    return {
      id: result.insertId,
      name: normalizedName,
      phone: normalizedPhone,
      balance: 0,
      createdAt,
    };
  } catch (error) {
    console.error('[customer] Add failed', error);
    throw error;
  }
};

export const getAllCustomers = async (): Promise<Customer[]> => {
  const result = await executeSql(
    'SELECT * FROM customers ORDER BY createdAt DESC, id DESC',
  );

  return rowsToArray<Customer>(result.rows);
};

export const getCustomerById = async (
  id: number | string,
): Promise<Customer | null> => {
  const customerId = normalizeCustomerId(id);
  const result = await executeSql('SELECT * FROM customers WHERE id = ?', [
    customerId,
  ]);

  return result.rows.length === 0
    ? null
    : (result.rows.item(0) as Customer);
};

export const getBalance = async (
  customerId: number | string,
): Promise<number> => {
  const normalizedId = normalizeCustomerId(customerId);
  const result = await executeSql('SELECT balance FROM customers WHERE id = ?', [
    normalizedId,
  ]);

  if (result.rows.length === 0) {
    throw new Error(`Customer ${normalizedId} not found`);
  }

  return (result.rows.item(0) as Pick<Customer, 'balance'>).balance;
};
