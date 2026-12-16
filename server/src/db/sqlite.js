import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SQLITE_DB_DIR = path.resolve(__dirname, '../../data');
export const SQLITE_DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.resolve(SQLITE_DB_DIR, 'homeflow.sqlite');

const targetDir = path.dirname(SQLITE_DB_PATH);
if (!fs.existsSync(targetDir)) {
  fs.mkdirSync(targetDir, { recursive: true });
}

let sqliteDbInstance = null;

export const getSqliteDb = () => {
  if (!sqliteDbInstance) {
    sqliteDbInstance = new Database(SQLITE_DB_PATH);
    // Bật foreign keys và WAL mode để hiệu năng cao nhất
    sqliteDbInstance.pragma('foreign_keys = ON');
    sqliteDbInstance.pragma('journal_mode = WAL');
    initSqliteSchema(sqliteDbInstance);
  }
  return sqliteDbInstance;
};

/**
 * Khởi tạo Schema CSDL Quan Hệ SQLite cho HomeFlow
 * Chuẩn hóa từ cấu trúc MongoDB sang SQL chuẩn (Primary key, Foreign key, Index)
 */
export const initSqliteSchema = (db) => {
  db.exec(`
    -- 1. Bảng hồ sơ người dùng (Profiles)
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_url TEXT,
      phone TEXT,
      is_banned INTEGER DEFAULT 0,
      timezone TEXT DEFAULT 'Asia/Ho_Chi_Minh',
      created_at TEXT NOT NULL,
      updated_at TEXT
    );

    -- 2. Bảng nhóm gia đình (Households)
    CREATE TABLE IF NOT EXISTS households (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_by TEXT,
      currency TEXT DEFAULT 'VND',
      created_at TEXT NOT NULL,
      updated_at TEXT,
      FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL
    );

    -- 3. Bảng thành viên gia đình (Household Members)
    CREATE TABLE IF NOT EXISTS household_members (
      id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT CHECK(role IN ('owner', 'admin', 'member', 'viewer')) DEFAULT 'member',
      status TEXT CHECK(status IN ('active', 'invited')) DEFAULT 'active',
      joined_at TEXT,
      created_at TEXT,
      updated_at TEXT,
      FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    -- 4. Bảng lời mời tham gia gia đình (Household Invitations)
    CREATE TABLE IF NOT EXISTS household_invitations (
      id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL,
      invited_by_user_id TEXT NOT NULL,
      email TEXT,
      role TEXT DEFAULT 'member',
      invite_code TEXT,
      status TEXT DEFAULT 'pending',
      expires_at TEXT,
      created_at TEXT,
      updated_at TEXT,
      FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE CASCADE,
      FOREIGN KEY (invited_by_user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    -- 5. Bảng ví tiền / tài khoản (Accounts)
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT,
      household_id TEXT,
      name TEXT NOT NULL,
      type TEXT CHECK(type IN ('cash', 'bank', 'e_wallet', 'savings', 'other')) DEFAULT 'cash',
      initial_balance REAL DEFAULT 0,
      currency TEXT DEFAULT 'VND',
      is_archived INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_user_id) REFERENCES profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE CASCADE
    );

    -- 6. Bảng danh mục thu/chi (Categories)
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT,
      household_id TEXT,
      name TEXT NOT NULL,
      type TEXT CHECK(type IN ('income', 'expense')) DEFAULT 'expense',
      icon TEXT DEFAULT 'tag',
      color TEXT DEFAULT '#3B82F6',
      is_default INTEGER DEFAULT 0,
      monthly_budget REAL,
      created_at TEXT,
      FOREIGN KEY (owner_user_id) REFERENCES profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE CASCADE
    );

    -- 7. Bảng giao dịch thu/chi (Transactions)
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      category_id TEXT,
      user_id TEXT NOT NULL,
      household_id TEXT,
      amount REAL NOT NULL,
      type TEXT CHECK(type IN ('income', 'expense')) NOT NULL,
      note TEXT,
      transaction_date TEXT NOT NULL,
      is_transfer INTEGER DEFAULT 0,
      transfer_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE SET NULL
    );

    -- 8. Bảng chuyển tiền giữa các ví (Transaction Transfers)
    CREATE TABLE IF NOT EXISTS transaction_transfers (
      id TEXT PRIMARY KEY,
      from_account_id TEXT NOT NULL,
      to_account_id TEXT NOT NULL,
      amount REAL NOT NULL,
      fee REAL DEFAULT 0,
      user_id TEXT NOT NULL,
      note TEXT,
      transfer_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (from_account_id) REFERENCES accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (to_account_id) REFERENCES accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    -- 9. Bảng việc nhà (Tasks)
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      household_id TEXT,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      time TEXT,
      amount REAL DEFAULT 0,
      assigned_to TEXT,
      avatar_url TEXT,
      tag TEXT DEFAULT 'Gia đình',
      priority INTEGER DEFAULT 0,
      completed INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT,
      FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE SET NULL,
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    -- 10. Bảng công nợ (Debts: cho vay / đi vay)
    CREATE TABLE IF NOT EXISTS debts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT CHECK(type IN ('lend', 'borrow')) NOT NULL,
      person_name TEXT NOT NULL,
      phone_number TEXT,
      amount REAL NOT NULL,
      paid_amount REAL DEFAULT 0,
      start_date TEXT NOT NULL,
      due_date TEXT,
      note TEXT,
      status TEXT CHECK(status IN ('pending', 'partial', 'completed')) DEFAULT 'pending',
      wallet_id TEXT,
      payments_json TEXT DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT,
      FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    -- 11. Bảng cài đặt quản trị (Admin Settings)
    CREATE TABLE IF NOT EXISTS admin_settings (
      id TEXT PRIMARY KEY,
      key TEXT UNIQUE NOT NULL,
      value_json TEXT NOT NULL,
      updated_at TEXT
    );

    -- TẠO CHỈ MỤC (INDEXES) ĐỂ TRUY VẤN CỰC NHANH
    CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);
    CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id);
    CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(transaction_date);
    CREATE INDEX IF NOT EXISTS idx_accounts_owner ON accounts(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_accounts_hh ON accounts(household_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id);
    CREATE INDEX IF NOT EXISTS idx_debts_user ON debts(user_id);

    -- VIEW TÍNH TOÁN SỐ DƯ TỰ ĐỘNG THEO CHUẨN SQL
    CREATE VIEW IF NOT EXISTS v_account_balances AS
    SELECT 
      a.id AS account_id,
      a.name AS account_name,
      a.type AS account_type,
      a.initial_balance,
      COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0) AS total_income,
      COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0) AS total_expense,
      (a.initial_balance + 
       COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0) - 
       COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)
      ) AS current_balance
    FROM accounts a
    LEFT JOIN transactions t ON a.id = t.account_id
    GROUP BY a.id, a.name, a.type, a.initial_balance;
  `);

  // Migration: cho phép household_invitations.email có thể NULL (với lời mời qua link)
  const invCols = db.prepare(`PRAGMA table_info(household_invitations)`).all();
  const emailCol = invCols.find((c) => c.name === 'email');
  if (emailCol && emailCol.notnull === 1) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN TRANSACTION;
      CREATE TABLE household_invitations_new (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL,
        invited_by_user_id TEXT NOT NULL,
        email TEXT,
        role TEXT DEFAULT 'member',
        invite_code TEXT,
        status TEXT DEFAULT 'pending',
        expires_at TEXT,
        created_at TEXT,
        updated_at TEXT,
        FOREIGN KEY (household_id) REFERENCES households(id) ON DELETE CASCADE,
        FOREIGN KEY (invited_by_user_id) REFERENCES profiles(id) ON DELETE CASCADE
      );
      INSERT INTO household_invitations_new SELECT * FROM household_invitations;
      DROP TABLE household_invitations;
      ALTER TABLE household_invitations_new RENAME TO household_invitations;
      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }

  // Migration: bổ sung client_request_id cho transactions & transaction_transfers (chống trùng khi timeout/retry)
  const txCols = db.prepare(`PRAGMA table_info(transactions)`).all();
  if (!txCols.some((c) => c.name === 'client_request_id')) {
    db.exec(`ALTER TABLE transactions ADD COLUMN client_request_id TEXT;`);
  }
  const transferCols = db.prepare(`PRAGMA table_info(transaction_transfers)`).all();
  if (!transferCols.some((c) => c.name === 'client_request_id')) {
    db.exec(`ALTER TABLE transaction_transfers ADD COLUMN client_request_id TEXT;`);
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_client_req
      ON transactions(user_id, client_request_id) WHERE client_request_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_transfer_client_req
      ON transaction_transfers(user_id, client_request_id) WHERE client_request_id IS NOT NULL;
  `);
};

