import { validateBalance, WalletError } from '../utils/walletWrite.js';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { getSqliteDb } from './sqlite.js';

export const sqliteFallbackRouter = express.Router();

const generateToken = (userId, email) => {
  return jwt.sign(
    { id: userId, email },
    process.env.JWT_SECRET || 'homeflow_secret_key',
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
};

// Middleware kiểm tra token trong chế độ SQLite
const requireSqliteAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Chưa đăng nhập (Token không tồn tại)' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'homeflow_secret_key');
    const db = getSqliteDb();
    const user = db.prepare('SELECT id, email, display_name FROM profiles WHERE id = ?').get(decoded.id);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Người dùng không tồn tại trong SQLite' });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Token không hợp lệ hoặc đã hết hạn' });
  }
};

// ==========================================
// 1. AUTH ROUTES (SQLITE)
// ==========================================
sqliteFallbackRouter.post('/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ success: false, message: 'Vui lòng nhập email và mật khẩu' });
  }

  const db = getSqliteDb();
  const user = db.prepare('SELECT * FROM profiles WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (!user) {
    return res.status(401).json({ success: false, message: 'Email hoặc mật khẩu không chính xác' });
  }

  const isMatch = bcrypt.compareSync(password, user.password_hash);
  if (!isMatch) {
    return res.status(401).json({ success: false, message: 'Email hoặc mật khẩu không chính xác' });
  }

  const token = generateToken(user.id, user.email);
  return res.json({
    success: true,
    token,
    user: {
      id: user.id,
      email: user.email,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      timezone: user.timezone,
    },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.post('/auth/register', (req, res) => {
  const { email, password, display_name } = req.body;
  if (!email || !password || !display_name) {
    return res.status(400).json({ success: false, message: 'Vui lòng cung cấp đầy đủ thông tin' });
  }

  const db = getSqliteDb();
  const existing = db.prepare('SELECT id FROM profiles WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (existing) {
    return res.status(409).json({ success: false, message: 'Email này đã được sử dụng' });
  }

  const salt = bcrypt.genSaltSync(10);
  const password_hash = bcrypt.hashSync(password, salt);
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO profiles (id, email, password_hash, display_name, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, email.toLowerCase().trim(), password_hash, display_name.trim(), now);

  const hhId = uuidv4();
  db.prepare(`
    INSERT INTO households (id, name, created_by, currency, created_at)
    VALUES (?, ?, ?, 'VND', ?)
  `).run(hhId, `Gia đình của ${display_name.trim()}`, id, now);

  db.prepare(`
    INSERT INTO household_members (id, household_id, user_id, role, status, joined_at, created_at)
    VALUES (?, ?, ?, 'owner', 'active', ?, ?)
  `).run(uuidv4(), hhId, id, now, now);

  db.prepare(`
    INSERT INTO accounts (id, owner_user_id, household_id, name, type, initial_balance, currency, is_archived, created_at)
    VALUES (?, NULL, ?, 'Quỹ gia đình chung', 'bank', 0, 'VND', 0, ?)
  `).run(uuidv4(), hhId, now);

  const token = generateToken(id, email);
  return res.status(201).json({
    success: true,
    message: 'Đăng ký tài khoản thành công (Lưu trên CSDL SQLite Cục bộ)',
    token,
    user: { id, email, display_name },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.get('/auth/me', requireSqliteAuth, (req, res) => {
  return res.json({ success: true, user: req.user, mode: 'sqlite_offline' });
});

// ==========================================
// 2. ACCOUNTS / VÍ TIỀN ROUTES (SQLITE)
// ==========================================
// Helper: Kiểm tra quyền truy cập/ghi vào tài khoản SQLite
const checkSqliteAccountAccess = (db, userId, accountId, requireWrite = false) => {
  const account = db.prepare(`SELECT * FROM accounts WHERE id = ?`).get(accountId);
  if (!account) return { allowed: false, account: null, message: 'Không tìm thấy ví tiền.' };
  if (account.owner_user_id) {
    if (account.owner_user_id !== userId) {
      return { allowed: false, account, message: 'Bạn không có quyền truy cập ví cá nhân của người khác.' };
    }
    return { allowed: true, account };
  }
  if (account.household_id) {
    const member = db.prepare(`
      SELECT * FROM household_members WHERE household_id = ? AND user_id = ? AND status = 'active'
    `).get(account.household_id, userId);
    if (!member) {
      return { allowed: false, account, message: 'Bạn không phải thành viên của gia đình sở hữu ví này.' };
    }
    if (requireWrite && member.role === 'viewer') {
      return { allowed: false, account, message: 'Tài khoản chỉ xem không có quyền thực hiện thao tác này.' };
    }
    return { allowed: true, account };
  }
  return { allowed: false, account, message: 'Bạn không có quyền thao tác trên ví này.' };
};

const getSqliteAccountBalance = (db, accountId, initialBalance = 0) => {
  const row = db.prepare(`SELECT current_balance FROM v_account_balances WHERE account_id = ?`).get(accountId);
  return row && row.current_balance !== null ? Number(row.current_balance) : Number(initialBalance || 0);
};

// BEGIN IMMEDIATE serializes balance checks with other SQLite writers.
function writeWallets(db, ids, write) {
  db.transaction(() => {
    const previous = ids.map(id => getSqliteAccountBalance(db, id));
    write();
    ids.forEach((id, index) => validateBalance(previous[index], getSqliteAccountBalance(db, id)));
  }).immediate();
}

sqliteFallbackRouter.get('/accounts', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const userId = req.user.id;
  const { household_id, include_archived } = req.query;

  // Lấy các hộ gia đình mà user tham gia
  const memberHh = db.prepare(`
    SELECT household_id FROM household_members WHERE user_id = ? AND status = 'active'
  `).all(userId).map((m) => m.household_id);

  // Đảm bảo mỗi gia đình có ít nhất 1 ví Quỹ gia đình chung (không tự ý hợp nhất hay xóa ví hợp lệ)
  for (const hhId of memberHh) {
    const hasFund = db.prepare(`SELECT id FROM accounts WHERE household_id = ? LIMIT 1`).get(hhId);
    if (!hasFund) {
      const newFundId = uuidv4();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO accounts (id, owner_user_id, household_id, name, type, initial_balance, currency, is_archived, created_at)
        VALUES (?, NULL, ?, 'Quỹ gia đình chung', 'bank', 0, 'VND', 0, ?)
      `).run(newFundId, hhId, now);
    }
  }

  const archiveFilter = include_archived === 'true' ? '' : 'AND COALESCE(a.is_archived, 0) = 0';
  let accounts;
  if (household_id) {
    if (!memberHh.includes(household_id)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập ví của gia đình này.' });
    }
    accounts = db.prepare(`
      SELECT a.*, v.current_balance as dynamic_balance
      FROM accounts a
      LEFT JOIN v_account_balances v ON a.id = v.account_id
      WHERE a.household_id = ? ${archiveFilter}
      ORDER BY a.created_at DESC
    `).all(household_id);
  } else if (memberHh.length > 0) {
    const placeholders = memberHh.map(() => '?').join(',');
    accounts = db.prepare(`
      SELECT a.*, v.current_balance as dynamic_balance
      FROM accounts a
      LEFT JOIN v_account_balances v ON a.id = v.account_id
      WHERE (a.owner_user_id = ? OR a.household_id IN (${placeholders})) ${archiveFilter}
      ORDER BY a.created_at DESC
    `).all(userId, ...memberHh);
  } else {
    accounts = db.prepare(`
      SELECT a.*, v.current_balance as dynamic_balance
      FROM accounts a
      LEFT JOIN v_account_balances v ON a.id = v.account_id
      WHERE a.owner_user_id = ? ${archiveFilter}
      ORDER BY a.created_at DESC
    `).all(userId);
  }

  const mapped = accounts.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type,
    balance: a.dynamic_balance !== null && a.dynamic_balance !== undefined ? a.dynamic_balance : a.initial_balance,
    initial_balance: a.initial_balance,
    currency: a.currency,
    owner_user_id: a.owner_user_id,
    household_id: a.household_id,
    is_archived: Boolean(a.is_archived),
    created_at: a.created_at,
  }));

  return res.json({ success: true, data: mapped, mode: 'sqlite_offline' });
});

sqliteFallbackRouter.get('/accounts/:id', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const access = checkSqliteAccountAccess(db, req.user.id, req.params.id, false);
  if (!access.account) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy ví tiền.' });
  }
  if (!access.allowed) {
    return res.status(403).json({ success: false, message: access.message });
  }
  const balance = getSqliteAccountBalance(db, access.account.id, access.account.initial_balance);
  const recentTransactions = db.prepare(`
    SELECT * FROM transactions WHERE account_id = ? ORDER BY transaction_date DESC LIMIT 10
  `).all(access.account.id);

  return res.json({
    success: true,
    data: {
      ...access.account,
      is_archived: Boolean(access.account.is_archived),
      balance,
      recent_transactions: recentTransactions,
    },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.post('/accounts', requireSqliteAuth, (req, res) => {
  const { name, type, initial_balance, currency, household_id } = req.body;
  if (!name) {
    return res.status(400).json({ success: false, message: 'Tên ví không được để trống.' });
  }
  const db = getSqliteDb();
  if (household_id) {
    const member = db.prepare(`
      SELECT id FROM household_members WHERE household_id = ? AND user_id = ? AND status = 'active'
    `).get(household_id, req.user.id);
    if (!member) {
      return res.status(403).json({ success: false, message: 'Bạn không phải là thành viên của gia đình này.' });
    }
  }
  const id = uuidv4();
  const now = new Date().toISOString();
  const initBal = Number(initial_balance || 0);
  if (!Number.isFinite(initBal) || initBal < 0) {
    throw new WalletError('Số dư ban đầu không hợp lệ.');
  }

  db.prepare(`
    INSERT INTO accounts (id, owner_user_id, household_id, name, type, initial_balance, currency, is_archived, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    household_id ? null : req.user.id,
    household_id || null,
    name,
    type || 'cash',
    initBal,
    currency || 'VND',
    now
  );

  return res.status(201).json({
    success: true,
    message: 'Tạo ví tiền thành công.',
    data: {
      id,
      name,
      type: type || 'cash',
      initial_balance: initBal,
      balance: initBal,
      currency: currency || 'VND',
      owner_user_id: household_id ? null : req.user.id,
      household_id: household_id || null,
      created_at: now,
    },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.put('/accounts/:id', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const access = checkSqliteAccountAccess(db, req.user.id, req.params.id, true);
  if (!access.account) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy ví tiền cần sửa.' });
  }
  if (!access.allowed) {
    return res.status(403).json({ success: false, message: access.message });
  }

  const { name, type, initial_balance, currency, is_archived } = req.body;
  const nextName = name !== undefined ? name : access.account.name;
  const nextType = type !== undefined ? type : access.account.type;
  const nextInitial = initial_balance !== undefined ? Number(initial_balance) : access.account.initial_balance;
  if (!Number.isFinite(nextInitial) || nextInitial < 0) {
    throw new WalletError('Số dư ban đầu không hợp lệ.');
  }
  const nextCurrency = currency !== undefined ? currency : access.account.currency;
  const nextArchived = is_archived !== undefined ? (is_archived ? 1 : 0) : access.account.is_archived;

  writeWallets(db, [access.account.id], () => {
    db.prepare(`
      UPDATE accounts SET name = ?, type = ?, initial_balance = ?, currency = ?, is_archived = ? WHERE id = ?
    `).run(nextName, nextType, nextInitial, nextCurrency, nextArchived, access.account.id);
  });

  const balance = getSqliteAccountBalance(db, access.account.id, nextInitial);
  return res.json({
    success: true,
    message: 'Cập nhật ví tiền thành công.',
    data: {
      ...access.account,
      name: nextName,
      type: nextType,
      initial_balance: nextInitial,
      currency: nextCurrency,
      is_archived: Boolean(nextArchived),
      balance,
    },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.delete('/accounts/:id', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const access = checkSqliteAccountAccess(db, req.user.id, req.params.id, true);
  if (!access.account) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy ví tiền.' });
  }
  if (!access.allowed) {
    return res.status(403).json({ success: false, message: access.message });
  }

  const hasTx = db.prepare(`SELECT id FROM transactions WHERE account_id = ? LIMIT 1`).get(access.account.id);
  if (hasTx) {
    db.prepare(`UPDATE accounts SET is_archived = 1 WHERE id = ?`).run(access.account.id);
    return res.json({
      success: true,
      message: 'Ví này đã có lịch sử giao dịch nên đã được chuyển sang trạng thái Lưu trữ (Archived).',
      data: { ...access.account, is_archived: true },
      mode: 'sqlite_offline',
    });
  }

  db.prepare(`DELETE FROM accounts WHERE id = ?`).run(access.account.id);
  return res.json({ success: true, message: 'Đã xóa ví tiền thành công.', mode: 'sqlite_offline' });
});

// ==========================================
// 3. TRANSACTIONS / GIAO DỊCH (SQLITE)
// ==========================================
sqliteFallbackRouter.get('/transactions', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const userId = req.user.id;
  const { account_id, category_id, household_id, type, start_date, end_date, limit = 50, page = 1 } = req.query;

  const memberHh = db.prepare(`
    SELECT household_id FROM household_members WHERE user_id = ? AND status = 'active'
  `).all(userId).map((m) => m.household_id);

  const conditions = [];
  const params = [];

  if (account_id) {
    const access = checkSqliteAccountAccess(db, userId, account_id, false);
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào ví tiền này.' });
    }
    conditions.push('t.account_id = ?');
    params.push(account_id);
  } else if (household_id) {
    if (!memberHh.includes(household_id)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào gia đình này.' });
    }
    conditions.push('a.household_id = ?');
    params.push(household_id);
  } else if (memberHh.length > 0) {
    const placeholders = memberHh.map(() => '?').join(',');
    conditions.push(`(a.owner_user_id = ? OR a.household_id IN (${placeholders}) OR (a.id IS NULL AND t.user_id = ?))`);
    params.push(userId, ...memberHh, userId);
  } else {
    conditions.push('(a.owner_user_id = ? OR (a.id IS NULL AND t.user_id = ?))');
    params.push(userId, userId);
  }

  if (category_id) {
    conditions.push('t.category_id = ?');
    params.push(category_id);
  }

  if (type) {
    if (!['income', 'expense'].includes(type)) {
      return res.status(400).json({ success: false, message: "Loại giao dịch phải là 'income' hoặc 'expense'." });
    }
    conditions.push('t.type = ?');
    params.push(type);
  }

  if (start_date) {
    const start = new Date(start_date);
    if (isNaN(start.getTime())) {
      return res.status(400).json({ success: false, message: 'start_date không hợp lệ.' });
    }
    conditions.push('t.transaction_date >= ?');
    params.push(start.toISOString());
  }

  if (end_date) {
    const end = new Date(end_date);
    if (isNaN(end.getTime())) {
      return res.status(400).json({ success: false, message: 'end_date không hợp lệ.' });
    }
    if (!String(end_date).includes('T')) {
      end.setHours(23, 59, 59, 999);
    }
    conditions.push('t.transaction_date <= ?');
    params.push(end.toISOString());
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const offset = (pageNum - 1) * limitNum;

  const totalRow = db.prepare(`
    SELECT COUNT(*) as total
    FROM transactions t
    LEFT JOIN accounts a ON t.account_id = a.id
    ${whereSql}
  `).get(...params);
  const total = totalRow?.total || 0;

  const transactions = db.prepare(`
    SELECT t.*, a.name as account_name, a.household_id as account_household_id,
           c.name as category_name, c.icon as category_icon, c.color as category_color,
           p.display_name as user_name
    FROM transactions t
    LEFT JOIN accounts a ON t.account_id = a.id
    LEFT JOIN categories c ON t.category_id = c.id
    LEFT JOIN profiles p ON t.user_id = p.id
    ${whereSql}
    ORDER BY t.transaction_date DESC, t.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, limitNum, offset).map((t) => ({
    ...t,
    is_transfer: Boolean(t.is_transfer),
  }));

  return res.json({
    success: true,
    total,
    page: pageNum,
    totalPages: Math.ceil(total / limitNum),
    data: transactions,
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.get('/transactions/statistics', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const userId = req.user.id;
  const { account_id, household_id, start_date, end_date, group_by = 'month' } = req.query;

  const memberHh = db.prepare(`
    SELECT household_id FROM household_members WHERE user_id = ? AND status = 'active'
  `).all(userId).map((m) => m.household_id);

  const conditions = ['COALESCE(t.is_transfer, 0) = 0'];
  const params = [];

  if (account_id) {
    const access = checkSqliteAccountAccess(db, userId, account_id, false);
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào ví này.' });
    }
    conditions.push('t.account_id = ?');
    params.push(account_id);
  } else if (household_id) {
    if (!memberHh.includes(household_id)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào gia đình này.' });
    }
    conditions.push('a.household_id = ?');
    params.push(household_id);
  } else if (memberHh.length > 0) {
    const placeholders = memberHh.map(() => '?').join(',');
    conditions.push(`(a.owner_user_id = ? OR a.household_id IN (${placeholders}))`);
    params.push(userId, ...memberHh);
  } else {
    conditions.push('a.owner_user_id = ?');
    params.push(userId);
  }

  if (start_date) {
    const start = new Date(start_date);
    if (isNaN(start.getTime())) {
      return res.status(400).json({ success: false, message: 'start_date không hợp lệ.' });
    }
    conditions.push('t.transaction_date >= ?');
    params.push(start.toISOString());
  }

  if (end_date) {
    const end = new Date(end_date);
    if (isNaN(end.getTime())) {
      return res.status(400).json({ success: false, message: 'end_date không hợp lệ.' });
    }
    if (!String(end_date).includes('T')) {
      end.setHours(23, 59, 59, 999);
    }
    conditions.push('t.transaction_date <= ?');
    params.push(end.toISOString());
  }

  const rows = db.prepare(`
    SELECT t.*, c.name as category_name, c.icon as category_icon, c.color as category_color
    FROM transactions t
    LEFT JOIN accounts a ON t.account_id = a.id
    LEFT JOIN categories c ON t.category_id = c.id
    WHERE ${conditions.join(' AND ')}
    ORDER BY t.transaction_date ASC
  `).all(...params);

  let total_income = 0;
  let total_expense = 0;
  const breakdownMap = new Map();
  const expenseCatMap = new Map();
  const incomeCatMap = new Map();

  for (const row of rows) {
    const amt = Number(row.amount) || 0;
    if (row.type === 'income') total_income += amt;
    else if (row.type === 'expense') total_expense += amt;

    const dt = new Date(row.transaction_date);
    let period = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    if (group_by === 'day') {
      period = dt.toISOString().slice(0, 10);
    } else if (group_by === 'week') {
      const startOfYear = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
      const weekNo = Math.ceil(((dt - startOfYear) / 86400000 + startOfYear.getUTCDay() + 1) / 7);
      period = `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
    }

    if (!breakdownMap.has(period)) {
      breakdownMap.set(period, { period, income: 0, expense: 0, net: 0, count: 0 });
    }
    const b = breakdownMap.get(period);
    if (row.type === 'income') b.income += amt;
    else b.expense += amt;
    b.net = b.income - b.expense;
    b.count += 1;

    const catKey = row.category_id || '__uncat__';
    const targetCatMap = row.type === 'income' ? incomeCatMap : expenseCatMap;
    if (!targetCatMap.has(catKey)) {
      targetCatMap.set(catKey, {
        category_id: row.category_id || null,
        category_name: row.category_name || 'Chưa phân loại',
        category_icon: row.category_icon || 'tag',
        category_color: row.category_color || '#64748b',
        total: 0,
        count: 0,
      });
    }
    const cItem = targetCatMap.get(catKey);
    cItem.total += amt;
    cItem.count += 1;
  }

  const by_category = Array.from(expenseCatMap.values())
    .sort((a, b) => b.total - a.total)
    .map((c) => ({
      ...c,
      percentage: total_expense > 0 ? Math.round((c.total / total_expense) * 1000) / 10 : 0,
    }));

  const by_income_category = Array.from(incomeCatMap.values())
    .sort((a, b) => b.total - a.total)
    .map((c) => ({
      ...c,
      percentage: total_income > 0 ? Math.round((c.total / total_income) * 1000) / 10 : 0,
    }));

  return res.json({
    success: true,
    data: {
      filter: {
        account_id: account_id || null,
        household_id: household_id || null,
        start_date: start_date || null,
        end_date: end_date || null,
        group_by,
      },
      summary: {
        total_income,
        total_expense,
        net_income: total_income - total_expense,
        transaction_count: rows.length,
      },
      breakdown: Array.from(breakdownMap.values()),
      by_category,
      by_income_category,
    },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.get('/transactions/:id', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const tx = db.prepare(`SELECT * FROM transactions WHERE id = ?`).get(req.params.id);
  if (!tx) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy giao dịch.' });
  }
  const access = checkSqliteAccountAccess(db, req.user.id, tx.account_id, false);
  if (!access.allowed) {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền xem giao dịch này.' });
  }
  const cat = tx.category_id ? db.prepare(`SELECT * FROM categories WHERE id = ?`).get(tx.category_id) : null;
  const prof = db.prepare(`SELECT display_name FROM profiles WHERE id = ?`).get(tx.user_id);

  return res.json({
    success: true,
    data: {
      ...tx,
      is_transfer: Boolean(tx.is_transfer),
      account_name: access.account?.name || null,
      account_household_id: access.account?.household_id || null,
      category_name: cat?.name || null,
      user_name: prof?.display_name || null,
      account: access.account,
      category: cat,
    },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.post('/transactions', requireSqliteAuth, (req, res) => {
  const { account_id, category_id, category: category_name_field, category_name, amount, type, note, transaction_date } = req.body;
  if (!account_id || amount === undefined || amount === null || !type) {
    return res.status(400).json({ success: false, message: 'Thiếu thông tin giao dịch' });
  }

  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ success: false, message: 'Số tiền giao dịch (amount) phải là số dương lớn hơn 0.' });
  }
  if (!['income', 'expense'].includes(type)) {
    return res.status(400).json({ success: false, message: "Loại giao dịch phải là 'income' hoặc 'expense'." });
  }

  const db = getSqliteDb();
  const access = checkSqliteAccountAccess(db, req.user.id, account_id, true);
  if (!access.allowed || !access.account) {
    return res.status(403).json({ success: false, message: access.message || 'Không có quyền ghi giao dịch vào ví này.' });
  }

  const id = uuidv4();
  const now = transaction_date ? new Date(transaction_date).toISOString() : new Date().toISOString();

  // Resolve category_id: ưu tiên category_id trực tiếp, sau đó tra cứu theo tên
  let finalCategoryId = category_id || null;
  let finalCategoryName = null;
  if (finalCategoryId) {
    const cat = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(finalCategoryId);
    finalCategoryName = cat?.name || null;
  } else {
    const nameInput = category_name || category_name_field;
    if (nameInput) {
      let cat = db.prepare('SELECT id, name FROM categories WHERE LOWER(name) = LOWER(?)').get(nameInput.trim());
      if (!cat) {
        const newCatId = uuidv4();
        db.prepare('INSERT OR IGNORE INTO categories (id, name, type, owner_user_id, household_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(newCatId, nameInput.trim(), type, req.user.id, access.account.household_id || null, now);
        cat = { id: newCatId, name: nameInput.trim() };
      }
      finalCategoryId = cat ? cat.id : null;
      finalCategoryName = cat ? cat.name : null;
    }
  }

  const prof = db.prepare(`SELECT display_name FROM profiles WHERE id = ?`).get(req.user.id);

  writeWallets(db, [account_id], () => {
    db.prepare(`
      INSERT INTO transactions (id, account_id, category_id, user_id, household_id, amount, type, note, transaction_date, is_transfer, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      id,
      account_id,
      finalCategoryId,
      req.user.id,
      access.account.household_id || null,
      parsedAmount,
      type,
      typeof note === 'string' ? note.trim() : '',
      now,
      now
    );
  });

  const currentBalance = getSqliteAccountBalance(db, account_id, access.account.initial_balance);

  return res.status(201).json({
    success: true,
    message: 'Tạo giao dịch thành công.',
    data: {
      id,
      account_id,
      household_id: access.account.household_id || null,
      account_household_id: access.account.household_id || null,
      account_name: access.account.name,
      category_id: finalCategoryId,
      category_name: finalCategoryName,
      user_id: req.user.id,
      user_name: prof?.display_name || req.user.display_name || null,
      amount: parsedAmount,
      type,
      note: typeof note === 'string' ? note.trim() : '',
      transaction_date: now,
      is_transfer: false,
    },
    balance: currentBalance,
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.delete('/transactions/:id', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const tx = db.prepare(`SELECT * FROM transactions WHERE id = ?`).get(req.params.id);
  if (!tx) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy giao dịch.' });
  }
  const access = checkSqliteAccountAccess(db, req.user.id, tx.account_id, true);
  if (!access.allowed) {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa giao dịch này.' });
  }

  const affectedIds = tx.transfer_id
    ? db.prepare('SELECT account_id FROM transactions WHERE transfer_id = ?').all(tx.transfer_id).map(row => row.account_id)
    : [tx.account_id];
  writeWallets(db, affectedIds, () => {
    if (tx.transfer_id) {
      db.prepare(`DELETE FROM transactions WHERE transfer_id = ?`).run(tx.transfer_id);
      db.prepare(`DELETE FROM transaction_transfers WHERE id = ?`).run(tx.transfer_id);
    } else {
      db.prepare(`DELETE FROM transactions WHERE id = ?`).run(tx.id);
    }
  });

  const updatedBalance = getSqliteAccountBalance(db, tx.account_id, access.account?.initial_balance);
  return res.json({
    success: true,
    message: 'Xóa giao dịch thành công.',
    balance: updatedBalance,
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.post('/transactions/transfer', requireSqliteAuth, (req, res) => {
  const { from_account_id, to_account_id, amount, fee = 0, note, transfer_date } = req.body;
  if (!from_account_id || !to_account_id || amount === undefined || amount === null) {
    return res.status(400).json({ success: false, message: 'Thiếu thông tin chuyển tiền' });
  }
  const parsedAmount = Number(amount);
  const parsedFee = Number(fee);
  if (!Number.isFinite(parsedAmount + parsedFee) || parsedFee < 0) {
    return res.status(400).json({ success: false, message: 'Số tiền hoặc phí chuyển không hợp lệ.' });
  }
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ success: false, message: 'Số tiền chuyển phải là số dương lớn hơn 0.' });
  }
  if (from_account_id === to_account_id) {
    return res.status(400).json({ success: false, message: 'Ví nguồn và ví đích không thể giống nhau.' });
  }

  const db = getSqliteDb();
  const fromAccess = checkSqliteAccountAccess(db, req.user.id, from_account_id, true);
  const toAccess = checkSqliteAccountAccess(db, req.user.id, to_account_id, true);
  if (!fromAccess.allowed || !toAccess.allowed) {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền chuyển tiền trên một trong hai ví tiền này.' });
  }

  const now = transfer_date ? new Date(transfer_date).toISOString() : new Date().toISOString();
  const transferId = uuidv4();
  const txOutId = uuidv4();
  const txInId = uuidv4();

  writeWallets(db, [from_account_id, to_account_id], () => {
    // 1. Giao dịch trừ tiền ví gửi
    db.prepare(`
      INSERT INTO transactions (id, account_id, user_id, household_id, amount, type, note, transaction_date, is_transfer, transfer_id, created_at)
      VALUES (?, ?, ?, ?, ?, 'expense', ?, ?, 1, ?, ?)
    `).run(
      txOutId,
      from_account_id,
      req.user.id,
      fromAccess.account.household_id || null,
      parsedAmount + parsedFee,
      `Chuyển đến ví ${toAccess.account.name}: ${note || ''}`.trim(),
      now,
      transferId,
      now
    );

    // 2. Giao dịch cộng tiền ví nhận
    db.prepare(`
      INSERT INTO transactions (id, account_id, user_id, household_id, amount, type, note, transaction_date, is_transfer, transfer_id, created_at)
      VALUES (?, ?, ?, ?, ?, 'income', ?, ?, 1, ?, ?)
    `).run(
      txInId,
      to_account_id,
      req.user.id,
      toAccess.account.household_id || null,
      parsedAmount,
      `Nhận từ ví ${fromAccess.account.name}: ${note || ''}`.trim(),
      now,
      transferId,
      now
    );

    // 3. Ghi nhận bảng transfer
    db.prepare(`
      INSERT INTO transaction_transfers (id, from_account_id, to_account_id, amount, fee, user_id, note, transfer_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(transferId, from_account_id, to_account_id, parsedAmount, parsedFee, req.user.id, note || '', now, now);
  });

  const from_balance = getSqliteAccountBalance(db, from_account_id, fromAccess.account.initial_balance);
  const to_balance = getSqliteAccountBalance(db, to_account_id, toAccess.account.initial_balance);

  return res.status(201).json({
    success: true,
    message: 'Chuyển tiền thành công (Đã ghi vào CSDL SQLite Cục bộ)',
    mode: 'sqlite_offline',
    balances: {
      from_account_id,
      from_balance,
      to_account_id,
      to_balance,
    },
  });
});

// ==========================================
// 4. CATEGORIES (SQLITE)
// ==========================================
sqliteFallbackRouter.get('/categories', (req, res) => {
  const db = getSqliteDb();
  const categories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
  return res.json({ success: true, data: categories, mode: 'sqlite_offline' });
});

// ==========================================
// 5. TASKS / VIỆC NHÀ (SQLITE)
// ==========================================
sqliteFallbackRouter.get('/tasks', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const tasks = db.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all();
  const mapped = tasks.map((t) => ({
    ...t,
    completed: Boolean(t.completed),
    priority: Boolean(t.priority),
  }));
  return res.json({ success: true, data: mapped, mode: 'sqlite_offline' });
});

sqliteFallbackRouter.post('/tasks', requireSqliteAuth, (req, res) => {
  const { title, time, amount, assigned_to, tag, priority } = req.body;
  const db = getSqliteDb();
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO tasks (id, user_id, title, time, amount, assigned_to, tag, priority, completed, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(id, req.user.id, title, time || null, Number(amount || 0), assigned_to || 'Tôi', tag || 'Gia đình', priority ? 1 : 0, now);

  return res.status(201).json({
    success: true,
    data: { id, title, completed: false },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.patch('/tasks/:id/toggle', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
  if (!task) return res.status(404).json({ success: false, message: 'Không tìm thấy việc' });

  const newCompleted = task.completed ? 0 : 1;
  db.prepare('UPDATE tasks SET completed = ?, updated_at = ? WHERE id = ?').run(newCompleted, new Date().toISOString(), req.params.id);

  return res.json({ success: true, completed: Boolean(newCompleted), mode: 'sqlite_offline' });
});

// ==========================================
// 6. DEBTS / CÔNG NỢ (SQLITE)
// ==========================================
sqliteFallbackRouter.get('/debts', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const debts = db.prepare('SELECT * FROM debts WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  const mapped = debts.map((d) => ({
    ...d,
    payments: JSON.parse(d.payments_json || '[]'),
  }));
  return res.json({ success: true, data: mapped, mode: 'sqlite_offline' });
});

sqliteFallbackRouter.post('/debts', requireSqliteAuth, (req, res) => {
  const { type, person_name, phone_number, amount, due_date, note, wallet_id } = req.body;
  const db = getSqliteDb();
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO debts (id, user_id, type, person_name, phone_number, amount, paid_amount, start_date, due_date, note, status, wallet_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'pending', ?, ?)
  `).run(id, req.user.id, type, person_name, phone_number || null, Number(amount), now, due_date || null, note || null, wallet_id || null, now);

  return res.status(201).json({
    success: true,
    data: { id, type, person_name, amount },
    mode: 'sqlite_offline',
  });
});

// ==========================================
// 7. HOUSEHOLDS / GIA ĐÌNH (SQLITE)
// ==========================================
const sqliteInvitationFailure = (inv, db) => {
  if (!inv) return { status: 404, message: 'Lời mời không hợp lệ hoặc đã hết hiệu lực.' };
  if (inv.status === 'cancelled') return { status: 410, message: 'Lời mời đã bị thu hồi.' };
  if (inv.status === 'rejected') return { status: 410, message: 'Lời mời đã bị từ chối.' };
  if (inv.status === 'accepted') return { status: 409, message: 'Lời mời này đã được chấp nhận trước đó.' };
  const expired = inv.expires_at && new Date(inv.expires_at).getTime() < Date.now();
  if (inv.status === 'expired' || expired) {
    if (inv.status !== 'expired' && db) {
      db.prepare(`UPDATE household_invitations SET status = 'expired', updated_at = ? WHERE id = ?`).run(new Date().toISOString(), inv.id);
    }
    return { status: 410, message: 'Lời mời đã hết hạn.' };
  }
  if (inv.status !== 'pending') return { status: 404, message: 'Lời mời không hợp lệ hoặc đã hết hiệu lực.' };
  return null;
};

const sqliteRoleLabel = (role) =>
  role === 'admin'
    ? 'Quản trị viên'
    : role === 'viewer'
    ? 'Trẻ Em (Chỉ xem)'
    : 'Thành Viên Gia Đình';

const sqliteInviteeMismatch = (inv, user) => {
  const invitedEmail = (inv.email || '').toLowerCase().trim();
  if (!invitedEmail) return null;
  if ((user?.email || '').toLowerCase().trim() !== invitedEmail) {
    return {
      status: 403,
      message: `Lời mời này được gửi cho email ${invitedEmail}. Vui lòng đăng nhập đúng tài khoản đó để tham gia.`,
    };
  }
  return null;
};

sqliteFallbackRouter.get('/households', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const households = db.prepare(`
    SELECT h.*, m.role as my_role, m.status, m.joined_at
    FROM households h
    JOIN household_members m ON h.id = m.household_id
    WHERE m.user_id = ? AND m.status = 'active'
    ORDER BY m.joined_at DESC
  `).all(req.user.id);

  return res.json({ success: true, data: households, mode: 'sqlite_offline' });
});

sqliteFallbackRouter.get('/households/:id/members', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  let householdId = req.params.id;

  const isMember = db.prepare(`
    SELECT id FROM household_members WHERE household_id = ? AND user_id = ? AND status = 'active'
  `).get(householdId, req.user.id);

  if (!isMember) {
    return res.status(403).json({
      success: false,
      message: 'Bạn không phải là thành viên của gia đình này.',
    });
  }

  // Lấy các thành viên trong household
  const members = db.prepare(`
    SELECT m.*, p.display_name, p.avatar_url, p.email
    FROM household_members m
    LEFT JOIN profiles p ON m.user_id = p.id
    WHERE m.household_id = ? AND m.status = 'active'
  `).all(householdId);

  return res.json({ success: true, data: members, mode: 'sqlite_offline' });
});

sqliteFallbackRouter.delete('/households/:id/members/:userId', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const { id: householdId, userId } = req.params;

  const myMembership = db.prepare(`
    SELECT * FROM household_members WHERE household_id = ? AND user_id = ? AND status = 'active'
  `).get(householdId, req.user.id);

  if (!myMembership) {
    return res.status(403).json({ success: false, message: 'Bạn không thuộc gia đình này.' });
  }

  const targetMembership = db.prepare(`
    SELECT * FROM household_members WHERE household_id = ? AND user_id = ? AND status = 'active'
  `).get(householdId, userId);

  if (!targetMembership) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy thành viên trong gia đình.' });
  }

  const isSelf = userId === req.user.id;
  if (!isSelf && !['owner', 'admin'].includes(myMembership.role)) {
    return res.status(403).json({ success: false, message: 'Chỉ chủ hộ mới có quyền xóa thành viên.' });
  }
  if (!isSelf && targetMembership.role === 'owner') {
    return res.status(403).json({ success: false, message: 'Không thể xóa chủ hộ khỏi gia đình.' });
  }

  db.prepare(`UPDATE household_members SET status = 'removed' WHERE household_id = ? AND user_id = ?`).run(
    householdId,
    userId
  );

  return res.json({ success: true, message: 'Đã xóa thành viên khỏi gia đình.', mode: 'sqlite_offline' });
});

sqliteFallbackRouter.post('/households/:id/invitations', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  let householdId = req.params.id;
  const { invited_email, role = 'member' } = req.body;

  let targetEmail = '';
  if (invited_email && typeof invited_email === 'string') {
    targetEmail = invited_email.toLowerCase().trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(targetEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng cung cấp email hợp lệ.',
      });
    }
  }

  let myMembership = db.prepare(`
    SELECT * FROM household_members WHERE household_id = ? AND user_id = ? AND status = 'active'
  `).get(householdId, req.user.id);

  if (!myMembership) {
    myMembership = db.prepare(`
      SELECT * FROM household_members WHERE user_id = ? AND role IN ('owner', 'admin') AND status = 'active'
    `).get(req.user.id);
    if (myMembership) {
      householdId = myMembership.household_id;
    }
  }

  if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
    return res.status(403).json({
      success: false,
      message: 'Chỉ có chủ hộ (owner) hoặc quản trị viên (admin) mới có quyền gửi lời mời.',
    });
  }

  if (targetEmail) {
    if (targetEmail === (req.user.email || '').toLowerCase().trim()) {
      return res.status(400).json({
        success: false,
        message: 'Bạn không thể tự gửi lời mời cho chính mình.',
      });
    }

    const targetProfile = db.prepare(`SELECT id FROM profiles WHERE lower(email) = ?`).get(targetEmail);
    if (targetProfile) {
      const alreadyMember = db.prepare(`
        SELECT id FROM household_members WHERE household_id = ? AND user_id = ? AND status = 'active'
      `).get(householdId, targetProfile.id);
      if (alreadyMember) {
        return res.status(409).json({
          success: false,
          message: 'Email này đã là thành viên trong gia đình hiện tại.',
        });
      }
    }

    const duplicate = db.prepare(`
      SELECT * FROM household_invitations WHERE household_id = ? AND lower(email) = ? AND status = 'pending'
    `).get(householdId, targetEmail);
    if (duplicate) {
      if (duplicate.expires_at && new Date(duplicate.expires_at).getTime() < Date.now()) {
        db.prepare(`UPDATE household_invitations SET status = 'expired', updated_at = ? WHERE id = ?`)
          .run(new Date().toISOString(), duplicate.id);
      } else {
        return res.status(409).json({
          success: false,
          message: 'Đã có lời mời đang chờ phản hồi cho email này.',
        });
      }
    }
  }

  const assignedRole = ['admin', 'viewer'].includes(role) ? role : 'member';
  const nowIso = new Date().toISOString();

  // Nếu là mã mời trực tiếp (không có email): giữ nguyên mã còn hiệu lực (60s kiểu Steam Guard)
  if (!targetEmail) {
    const maxExpIso = new Date(Date.now() + 65 * 1000).toISOString();
    const activeInv = db.prepare(`
      SELECT * FROM household_invitations
      WHERE household_id = ? AND (email IS NULL OR email = '') AND status = 'pending' AND expires_at > ? AND expires_at <= ?
      ORDER BY created_at DESC LIMIT 1
    `).get(householdId, nowIso, maxExpIso);

    if (activeInv && activeInv.invite_code) {
      return res.status(200).json({
        success: true,
        message: 'Mã mời gia đình đang còn hiệu lực.',
        invite_token: activeInv.invite_code,
        invite_code: activeInv.invite_code,
        expires_at: activeInv.expires_at,
        ttl_seconds: 60,
        data: activeInv,
        mode: 'sqlite_offline',
      });
    }

    db.prepare(`
      UPDATE household_invitations SET status = 'expired'
      WHERE household_id = ? AND (email IS NULL OR email = '') AND status = 'pending'
    `).run(householdId);
  }

  const token = uuidv4().replace(/-/g, '');
  const shortCode = `HF${token.slice(0, 6).toUpperCase()}`;
  const id = uuidv4();
  const now = nowIso;
  const expiresAt = targetEmail
    ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    : new Date(Date.now() + 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO household_invitations (id, household_id, invited_by_user_id, email, role, invite_code, status, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(id, householdId, req.user.id, targetEmail, assignedRole, shortCode, expiresAt, now);

  return res.status(201).json({
    success: true,
    message: targetEmail ? 'Đã gửi lời mời thành công.' : 'Đã tạo mã mời gia đình mới (hiệu lực 60 giây).',
    invite_token: shortCode,
    invite_code: shortCode,
    expires_at: expiresAt,
    ttl_seconds: targetEmail ? 7 * 24 * 3600 : 60,
    data: {
      id,
      household_id: householdId,
      invited_email: targetEmail,
      invited_by: req.user.id,
      role: assignedRole,
      invite_code: shortCode,
      status: 'pending',
      expires_at: expiresAt,
      created_at: now,
    },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.get('/households/invitations/mine', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const userEmail = (req.user.email || '').toLowerCase().trim();
  const memberships = db.prepare(`
    SELECT household_id FROM household_members WHERE user_id = ? AND status = 'active'
  `).all(req.user.id);
  const joinedHouseholdIds = new Set(memberships.map((m) => m.household_id));

  const rows = db.prepare(`
    SELECT i.*, h.name as household_name, h.currency, p.display_name as inviter_name
    FROM household_invitations i
    LEFT JOIN households h ON i.household_id = h.id
    LEFT JOIN profiles p ON i.invited_by_user_id = p.id
    WHERE lower(i.email) = ? AND i.status = 'pending'
    ORDER BY i.created_at DESC
  `).all(userEmail);

  const visible = [];
  for (const inv of rows) {
    if (joinedHouseholdIds.has(inv.household_id)) continue;
    if (inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) {
      db.prepare(`UPDATE household_invitations SET status = 'expired', updated_at = ? WHERE id = ?`)
        .run(new Date().toISOString(), inv.id);
      continue;
    }
    const membersCount = db.prepare(`
      SELECT COUNT(*) as count FROM household_members WHERE household_id = ? AND status = 'active'
    `).get(inv.household_id)?.count || 1;
    visible.push({
      invitation_id: inv.id,
      household_id: inv.household_id,
      household_name: inv.household_name || 'Gia đình',
      currency: inv.currency || 'VND',
      members_count: membersCount,
      invited_by_name: inv.inviter_name || 'Chủ hộ',
      invited_email: inv.email || '',
      role: inv.role,
      role_label: sqliteRoleLabel(inv.role),
      expires_at: inv.expires_at,
      created_at: inv.created_at,
    });
  }

  return res.json({ success: true, data: visible, mode: 'sqlite_offline' });
});

sqliteFallbackRouter.get('/households/invitations/:token/info', (req, res) => {
  const db = getSqliteDb();
  const token = req.params.token;

  const inv = db.prepare(`
    SELECT i.*, h.name as household_name, h.currency, p.display_name as inviter_name
    FROM household_invitations i
    LEFT JOIN households h ON i.household_id = h.id
    LEFT JOIN profiles p ON i.invited_by_user_id = p.id
    WHERE i.invite_code = ?
  `).get(token);

  const failure = sqliteInvitationFailure(inv, db);
  if (failure) {
    return res.status(failure.status).json({ success: false, message: failure.message });
  }

  const membersCount = db.prepare(`
    SELECT COUNT(*) as count FROM household_members WHERE household_id = ? AND status = 'active'
  `).get(inv.household_id)?.count || 1;

  return res.json({
    success: true,
    data: {
      invitation_id: inv.id,
      household_id: inv.household_id,
      household_name: inv.household_name || 'Gia đình',
      currency: inv.currency || 'VND',
      members_count: membersCount,
      invited_by_name: inv.inviter_name || 'Chủ hộ',
      invited_email: inv.email || '',
      role: inv.role,
      role_label: sqliteRoleLabel(inv.role),
      expires_at: inv.expires_at,
      created_at: inv.created_at,
    },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.post('/households/invitations/accept', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const { token, code, invitation_id } = req.body;
  let rawInput = String(token || code || '').trim();

  if (!invitation_id && !rawInput) {
    return res.status(400).json({ success: false, message: 'Vui lòng nhập mã mời hoặc link mời gia đình.' });
  }

  let inv = null;
  if (invitation_id) {
    inv = db.prepare(`SELECT * FROM household_invitations WHERE id = ?`).get(invitation_id);
  } else {
    const inviteMatch = rawInput.match(/[?&](?:invite|token)=([^&#]+)/i);
    if (inviteMatch && inviteMatch[1]) {
      rawInput = decodeURIComponent(inviteMatch[1]).trim();
    }
    inv = db.prepare(`
      SELECT * FROM household_invitations WHERE invite_code = ? OR invite_code = ?
    `).get(rawInput, rawInput.toUpperCase());
  }

  const failure = sqliteInvitationFailure(inv, db);
  if (failure) {
    return res.status(failure.status).json({ success: false, message: failure.message });
  }

  const mismatch = sqliteInviteeMismatch(inv, req.user);
  if (mismatch) {
    return res.status(mismatch.status).json({ success: false, message: mismatch.message });
  }

  const existing = db.prepare(`
    SELECT * FROM household_members WHERE household_id = ? AND user_id = ?
  `).get(inv.household_id, req.user.id);

  if (existing && existing.status === 'active') {
    return res.status(409).json({ success: false, message: 'Bạn đã là thành viên của gia đình này.' });
  }

  const now = new Date().toISOString();
  if (existing) {
    db.prepare(`
      UPDATE household_members SET status = 'active', role = ?, joined_at = ?, updated_at = ?
      WHERE id = ?
    `).run(inv.role, now, now, existing.id);
  } else {
    db.prepare(`
      INSERT INTO household_members (id, household_id, user_id, role, status, joined_at, created_at)
      VALUES (?, ?, ?, ?, 'active', ?, ?)
    `).run(uuidv4(), inv.household_id, req.user.id, inv.role, now, now);
  }

  db.prepare(`UPDATE household_invitations SET status = 'accepted', updated_at = ? WHERE id = ?`).run(now, inv.id);

  return res.json({
    success: true,
    message: 'Đã tham gia gia đình thành công.',
    household_id: inv.household_id,
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.post('/households/invitations/reject', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const { token, invitation_id } = req.body;
  if (!token && !invitation_id) {
    return res.status(400).json({ success: false, message: 'Vui lòng cung cấp lời mời cần từ chối.' });
  }

  const inv = invitation_id
    ? db.prepare(`SELECT * FROM household_invitations WHERE id = ?`).get(invitation_id)
    : db.prepare(`SELECT * FROM household_invitations WHERE invite_code = ?`).get(token);

  const failure = sqliteInvitationFailure(inv, db);
  if (failure) {
    return res.status(failure.status).json({ success: false, message: failure.message });
  }

  const invitedEmail = (inv.email || '').toLowerCase().trim();
  if (!invitedEmail) {
    return res.status(400).json({
      success: false,
      message: 'Lời mời qua liên kết chỉ cần đóng hộp thoại.',
    });
  }
  if (invitedEmail !== (req.user.email || '').toLowerCase().trim()) {
    return res.status(403).json({
      success: false,
      message: 'Bạn không phải người nhận lời mời này.',
    });
  }

  db.prepare(`UPDATE household_invitations SET status = 'rejected', updated_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), inv.id);

  return res.json({ success: true, message: 'Đã từ chối lời mời.', mode: 'sqlite_offline' });
});

sqliteFallbackRouter.get('/households/:id/invitations', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const householdId = req.params.id;
  const myMembership = db.prepare(`
    SELECT * FROM household_members WHERE household_id = ? AND user_id = ? AND status = 'active'
  `).get(householdId, req.user.id);

  if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền xem danh sách lời mời.' });
  }

  const rows = db.prepare(`
    SELECT i.*, p.display_name as invited_by_name
    FROM household_invitations i
    LEFT JOIN profiles p ON i.invited_by_user_id = p.id
    WHERE i.household_id = ? AND i.status IN ('pending', 'accepted', 'rejected', 'cancelled', 'expired')
    ORDER BY i.created_at DESC
  `).all(householdId);

  const visible = [];
  for (const inv of rows) {
    let status = inv.status;
    if (status === 'pending' && inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) {
      status = 'expired';
      db.prepare(`UPDATE household_invitations SET status = 'expired', updated_at = ? WHERE id = ?`)
        .run(new Date().toISOString(), inv.id);
    }
    visible.push({
      ...inv,
      status,
      invited_email: inv.email || '',
    });
  }

  return res.json({ success: true, data: visible, mode: 'sqlite_offline' });
});

sqliteFallbackRouter.delete('/households/:id/invitations/:invitationId', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const { id: householdId, invitationId } = req.params;
  const myMembership = db.prepare(`
    SELECT * FROM household_members WHERE household_id = ? AND user_id = ? AND status = 'active'
  `).get(householdId, req.user.id);

  if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền hủy lời mời.' });
  }

  const inv = db.prepare(`
    SELECT * FROM household_invitations WHERE id = ? AND household_id = ?
  `).get(invitationId, householdId);

  if (!inv) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy lời mời.' });
  }
  if (inv.status === 'accepted') {
    return res.status(409).json({ success: false, message: 'Không thể thu hồi lời mời đã được chấp nhận.' });
  }

  db.prepare(`UPDATE household_invitations SET status = 'cancelled', updated_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), invitationId);

  return res.json({ success: true, message: 'Đã hủy lời mời.', mode: 'sqlite_offline' });
});

