import SQLite, {
  type ResultSet,
  type ResultSetRowList,
  type SQLiteDatabase,
} from 'react-native-sqlite-storage';

const DATABASE_NAME = 'udhaar.db';
type SqlValue = string | number | null;
type DatabaseExecuteSql = (
  sql: string,
  params: SqlValue[],
  success: (result: ResultSet) => void,
  error: (error: unknown) => void,
) => void;

let initializationPromise: Promise<SQLiteDatabase> | undefined;

const openDatabase = (): Promise<SQLiteDatabase> =>
  new Promise((resolve, reject) => {
    SQLite.openDatabase(
      {name: DATABASE_NAME, location: 'default'},
      resolve,
      reject,
    );
  });

const runDatabaseSql = (
  database: SQLiteDatabase,
  sql: string,
  params: SqlValue[],
  success: (result: ResultSet) => void,
  error: (reason: unknown) => void,
): void => {
  const execute = database.executeSql.bind(database) as DatabaseExecuteSql;
  execute(sql, params, success, error);
};

const enableForeignKeys = (database: SQLiteDatabase): Promise<void> =>
  new Promise((resolve, reject) => {
    runDatabaseSql(
      database,
      'PRAGMA foreign_keys = ON',
      [],
      () => resolve(),
      reject,
    );
  });

const createTables = (database: SQLiteDatabase): Promise<SQLiteDatabase> =>
  new Promise((resolve, reject) => {
    database.transaction(
      transaction => {
        transaction.executeSql(`
          CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            phone TEXT,
            balance REAL NOT NULL DEFAULT 0,
            createdAt TEXT NOT NULL
          )
        `);

        transaction.executeSql(`
          CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customerId INTEGER NOT NULL,
            amount REAL NOT NULL CHECK (amount > 0),
            type TEXT NOT NULL CHECK (type IN ('credit', 'debit')),
            rawTranscript TEXT,
            isDeleted INTEGER NOT NULL DEFAULT 0 CHECK (isDeleted IN (0, 1)),
            timestamp TEXT NOT NULL,
            FOREIGN KEY (customerId) REFERENCES customers(id) ON DELETE CASCADE
          )
        `);

        transaction.executeSql(`
          CREATE INDEX IF NOT EXISTS idx_transactions_customer_timestamp
          ON transactions(customerId, timestamp DESC)
        `);

        transaction.executeSql(`
          CREATE INDEX IF NOT EXISTS idx_transactions_timestamp
          ON transactions(timestamp DESC)
        `);
      },
      reject,
      () => resolve(database),
    );
  });

export const initializeDatabase = () => {
  if (!initializationPromise) {
    initializationPromise = openDatabase()
      .then(async database => {
        await enableForeignKeys(database);
        return createTables(database);
      })
      .catch(error => {
        initializationPromise = undefined;
        throw error;
      });
  }

  return initializationPromise;
};

export const getDatabase = initializeDatabase;

export const executeSql = async (
  sql: string,
  params: SqlValue[] = [],
): Promise<ResultSet> => {
  const database = await getDatabase();

  return new Promise((resolve, reject) => {
    runDatabaseSql(database, sql, params, resolve, reject);
  });
};

export const rowsToArray = <Row>(rows: ResultSetRowList): Row[] => {
  const items: Row[] = [];

  for (let index = 0; index < rows.length; index += 1) {
    items.push(rows.item(index) as Row);
  }

  return items;
};
