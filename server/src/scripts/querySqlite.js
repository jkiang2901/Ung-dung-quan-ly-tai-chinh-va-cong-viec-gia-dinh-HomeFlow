import { getSqliteDb } from '../db/sqlite.js';

const db = getSqliteDb();

console.log('\n--- 1. PROFILES TRONG SQLITE ---');
console.table(db.prepare('SELECT id, email, display_name, created_at FROM profiles').all());

console.log('\n--- 2. DANH SÁCH VÍ & SỐ DƯ (TÍNH TỰ ĐỘNG BẰNG SQL VIEW) ---');
console.table(db.prepare(`
  SELECT account_name, account_type, initial_balance, total_income, total_expense, current_balance 
  FROM v_account_balances
`).all());

console.log('\n--- 3. 5 GIAO DỊCH GẦN NHẤT (JOIN TRANSACTIONS VÀ ACCOUNTS) ---');
console.table(db.prepare(`
  SELECT t.id, a.name AS vi_tien, t.type AS loai, t.amount AS so_tien, t.note, t.transaction_date 
  FROM transactions t
  JOIN accounts a ON t.account_id = a.id
  ORDER BY t.transaction_date DESC
  LIMIT 5
`).all());

