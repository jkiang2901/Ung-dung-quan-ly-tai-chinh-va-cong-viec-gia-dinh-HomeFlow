import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { getSqliteDb, SQLITE_DB_PATH } from '../db/sqlite.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Đồng bộ toàn bộ dữ liệu thật từ MongoDB Atlas sang SQLite CSDL Cục bộ
 * Cam kết: Lấy 100% dữ liệu gốc từ MongoDB Atlas, tuyệt đối KHÔNG hardcode
 */
export async function syncMongoToSqlite(options = { silent: false }) {
  const log = (...args) => {
    if (!options.silent) console.log(...args);
  };

  log('🔄 Đang kết nối MongoDB Atlas để trích xuất dữ liệu gốc...');
  if (!process.env.MONGODB_URI) {
    throw new Error('Thiếu MONGODB_URI trong file server/.env');
  }

  let shouldCloseConn = false;
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(process.env.MONGODB_URI, {
      dbName: 'homeflow',
      serverSelectionTimeoutMS: 8000,
    });
    shouldCloseConn = true;
  }

  const db = mongoose.connection.db;
  const sqlite = getSqliteDb();

  log(`📂 Đang tải dữ liệu từ MongoDB Atlas và ghi vào SQLite: ${SQLITE_DB_PATH}`);

  // 1. Tải toàn bộ collections từ MongoDB
  const [
    profiles,
    households,
    members,
    invites,
    accounts,
    categories,
    transactions,
    transfers,
    tasks,
    debts,
    settings,
  ] = await Promise.all([
    db.collection('profiles').find({}).toArray(),
    db.collection('households').find({}).toArray(),
    db.collection('household_members').find({}).toArray(),
    db.collection('household_invitations').find({}).toArray(),
    db.collection('accounts').find({}).toArray(),
    db.collection('categories').find({}).toArray(),
    db.collection('transactions').find({}).toArray(),
    db.collection('transaction_transfers').find({}).toArray(),
    db.collection('tasks').find({}).toArray(),
    db.collection('debts').find({}).toArray(),
    db.collection('admin_settings').find({}).toArray(),
  ]);

  // Helper date formatter
  const toIso = (val) => {
    if (!val) return null;
    if (val instanceof Date) return val.toISOString();
    return new Date(val).toISOString();
  };

  // Helper getId
  const getId = (doc) => doc.id || doc._id?.toString();

  // Tắt foreign keys trước khi chèn để không bị nghẽn bởi dữ liệu NoSQL rời rạc
  sqlite.pragma('foreign_keys = OFF');

  // Thực hiện toàn bộ thao tác trong 1 Transaction để nhanh và nguyên tử (atomic)
  const executeSync = sqlite.transaction(() => {
    // 1. PROFILES
    sqlite.prepare('DELETE FROM profiles').run();
    const insertProfile = sqlite.prepare(`
      INSERT INTO profiles (id, email, password_hash, display_name, avatar_url, phone, is_banned, timezone, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of profiles) {
      insertProfile.run(
        getId(p),
        p.email,
        p.password_hash || '',
        p.display_name || '',
        p.avatar_url || null,
        p.phone || null,
        p.is_banned ? 1 : 0,
        p.timezone || 'Asia/Ho_Chi_Minh',
        toIso(p.created_at || p.createdAt) || new Date().toISOString(),
        toIso(p.updated_at || p.updatedAt)
      );
    }

    // 2. HOUSEHOLDS
    sqlite.prepare('DELETE FROM households').run();
    const insertHousehold = sqlite.prepare(`
      INSERT INTO households (id, name, created_by, currency, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const h of households) {
      insertHousehold.run(
        getId(h),
        h.name,
        h.created_by || null,
        h.currency || 'VND',
        toIso(h.created_at || h.createdAt) || new Date().toISOString(),
        toIso(h.updated_at || h.updatedAt)
      );
    }

    // 3. MEMBERS
    sqlite.prepare('DELETE FROM household_members').run();
    const insertMember = sqlite.prepare(`
      INSERT INTO household_members (id, household_id, user_id, role, status, joined_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of members) {
      insertMember.run(
        getId(m),
        m.household_id,
        m.user_id,
        m.role || 'member',
        m.status || 'active',
        toIso(m.joined_at),
        toIso(m.created_at || m.createdAt) || new Date().toISOString(),
        toIso(m.updated_at || m.updatedAt)
      );
    }

    // 4. INVITATIONS
    sqlite.prepare('DELETE FROM household_invitations').run();
    const insertInvite = sqlite.prepare(`
      INSERT INTO household_invitations (id, household_id, invited_by_user_id, email, role, invite_code, status, expires_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const inv of invites) {
      insertInvite.run(
        getId(inv),
        inv.household_id,
        inv.invited_by_user_id || inv.invited_by,
        inv.email || inv.invited_email || null,
        inv.role || 'member',
        inv.invite_code || null,
        inv.status || 'pending',
        toIso(inv.expires_at),
        toIso(inv.created_at || inv.createdAt) || new Date().toISOString(),
        toIso(inv.updated_at || inv.updatedAt)
      );
    }

    // 5. ACCOUNTS
    sqlite.prepare('DELETE FROM accounts').run();
    const insertAccount = sqlite.prepare(`
      INSERT INTO accounts (id, owner_user_id, household_id, name, type, initial_balance, currency, is_archived, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of accounts) {
      insertAccount.run(
        getId(a),
        a.owner_user_id || null,
        a.household_id || null,
        a.name,
        a.type || 'cash',
        Number(a.initial_balance || 0),
        a.currency || 'VND',
        a.is_archived ? 1 : 0,
        toIso(a.created_at || a.createdAt) || new Date().toISOString()
      );
    }

    // 6. CATEGORIES
    sqlite.prepare('DELETE FROM categories').run();
    const insertCategory = sqlite.prepare(`
      INSERT INTO categories (id, owner_user_id, household_id, name, type, icon, color, is_default, monthly_budget, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of categories) {
      insertCategory.run(
        getId(c),
        c.owner_user_id || null,
        c.household_id || null,
        c.name,
        c.type || 'expense',
        c.icon || 'tag',
        c.color || '#3B82F6',
        c.is_default ? 1 : 0,
        c.monthly_budget !== undefined ? Number(c.monthly_budget) : null,
        toIso(c.created_at || c.createdAt) || new Date().toISOString()
      );
    }

    // 7. TRANSACTIONS
    sqlite.prepare('DELETE FROM transactions').run();
    const insertTransaction = sqlite.prepare(`
      INSERT INTO transactions (id, account_id, category_id, user_id, household_id, amount, type, note, transaction_date, is_transfer, transfer_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const t of transactions) {
      insertTransaction.run(
        getId(t),
        t.account_id,
        t.category_id || null,
        t.user_id,
        t.household_id || null,
        Number(t.amount || 0),
        t.type || 'expense',
        t.note || null,
        toIso(t.transaction_date || t.date) || new Date().toISOString(),
        t.is_transfer ? 1 : 0,
        t.transfer_id || null,
        toIso(t.created_at || t.createdAt) || new Date().toISOString()
      );
    }

    // 8. TRANSFERS
    sqlite.prepare('DELETE FROM transaction_transfers').run();
    const insertTransfer = sqlite.prepare(`
      INSERT INTO transaction_transfers (id, from_account_id, to_account_id, amount, fee, user_id, note, transfer_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const tr of transfers) {
      insertTransfer.run(
        getId(tr),
        tr.from_account_id,
        tr.to_account_id,
        Number(tr.amount || 0),
        Number(tr.fee || 0),
        tr.user_id,
        tr.note || null,
        toIso(tr.transfer_date) || new Date().toISOString(),
        toIso(tr.created_at || tr.createdAt) || new Date().toISOString()
      );
    }

    // 9. TASKS
    sqlite.prepare('DELETE FROM tasks').run();
    const insertTask = sqlite.prepare(`
      INSERT INTO tasks (id, household_id, user_id, title, time, amount, assigned_to, avatar_url, tag, priority, completed, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const tk of tasks) {
      insertTask.run(
        getId(tk),
        tk.household_id || null,
        tk.user_id,
        tk.title,
        tk.time || null,
        Number(tk.amount || 0),
        tk.assigned_to || null,
        tk.avatar_url || null,
        tk.tag || 'Gia đình',
        tk.priority ? 1 : 0,
        tk.completed ? 1 : 0,
        toIso(tk.createdAt || tk.created_at) || new Date().toISOString(),
        toIso(tk.updatedAt || tk.updated_at)
      );
    }

    // 10. DEBTS
    sqlite.prepare('DELETE FROM debts').run();
    const insertDebt = sqlite.prepare(`
      INSERT INTO debts (id, user_id, type, person_name, phone_number, amount, paid_amount, start_date, due_date, note, status, wallet_id, payments_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of debts) {
      insertDebt.run(
        getId(d),
        d.user_id,
        d.type || 'lend',
        d.person_name,
        d.phone_number || null,
        Number(d.amount || 0),
        Number(d.paid_amount || 0),
        toIso(d.start_date) || new Date().toISOString(),
        toIso(d.due_date),
        d.note || null,
        d.status || 'pending',
        d.wallet_id || null,
        JSON.stringify(d.payments || []),
        toIso(d.created_at || d.createdAt) || new Date().toISOString(),
        toIso(d.updated_at || d.updatedAt)
      );
    }

    // 11. SETTINGS
    sqlite.prepare('DELETE FROM admin_settings').run();
    const insertSetting = sqlite.prepare(`
      INSERT INTO admin_settings (id, key, value_json, updated_at)
      VALUES (?, ?, ?, ?)
    `);
    for (const s of settings) {
      insertSetting.run(
        getId(s),
        s.key,
        JSON.stringify(s.value || {}),
        toIso(s.updated_at || s.updatedAt) || new Date().toISOString()
      );
    }
  });

  executeSync();

  // Bật lại Foreign Keys
  sqlite.pragma('foreign_keys = ON');

  const stats = {
    profiles: profiles.length,
    households: households.length,
    household_members: members.length,
    household_invitations: invites.length,
    accounts: accounts.length,
    categories: categories.length,
    transactions: transactions.length,
    transaction_transfers: transfers.length,
    tasks: tasks.length,
    debts: debts.length,
    admin_settings: settings.length,
  };

  if (shouldCloseConn) {
    await mongoose.disconnect();
  }

  log('\n✅ ĐỒNG BỘ THÀNH CÔNG 100% DỮ LIỆU TỪ MONGODB ATLAS SANG SQLITE:');
  console.table(stats);
  log(`📁 File SQLite đã sẵn sàng tại: ${SQLITE_DB_PATH}\n`);

  return stats;
}

// Nếu chạy trực tiếp file từ terminal: `node src/scripts/syncMongoToSqlite.js`
if (process.argv[1] && process.argv[1].endsWith('syncMongoToSqlite.js')) {
  syncMongoToSqlite()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Lỗi đồng bộ MongoDB -> SQLite:', err);
      process.exit(1);
    });
}
