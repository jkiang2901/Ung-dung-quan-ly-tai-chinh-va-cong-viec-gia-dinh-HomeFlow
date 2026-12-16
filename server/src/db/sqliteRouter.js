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
sqliteFallbackRouter.get('/accounts', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const userId = req.user.id;

  // Lấy các hộ gia đình mà user tham gia
  const memberHh = db.prepare(`
    SELECT household_id FROM household_members WHERE user_id = ? AND status = 'active'
  `).all(userId).map((m) => m.household_id);

  // Hợp nhất nếu có nhiều tài khoản Quỹ gia đình chung trùng lặp trong cùng 1 hộ gia đình
  for (const hhId of memberHh) {
    const fundRows = db.prepare(`
      SELECT a.*, COALESCE(v.current_balance, a.initial_balance) as current_balance
      FROM accounts a
      LEFT JOIN v_account_balances v ON a.id = v.account_id
      WHERE a.household_id = ?
      ORDER BY current_balance DESC, a.created_at ASC
    `).all(hhId);

    if (fundRows.length > 1) {
      const mainFund = fundRows[0];
      const mergeTx = db.transaction(() => {
        for (let i = 1; i < fundRows.length; i++) {
          const dup = fundRows[i];
          db.prepare(`UPDATE transactions SET account_id = ? WHERE account_id = ?`).run(mainFund.id, dup.id);
          db.prepare(`DELETE FROM accounts WHERE id = ?`).run(dup.id);
        }
      });
      mergeTx();
    } else if (fundRows.length === 0) {
      const newFundId = uuidv4();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO accounts (id, owner_user_id, household_id, name, type, initial_balance, currency, is_archived, created_at)
        VALUES (?, NULL, ?, 'Quỹ gia đình chung', 'bank', 0, 'VND', 0, ?)
      `).run(newFundId, hhId, now);
    }
  }

  let accounts;
  if (memberHh.length > 0) {
    const placeholders = memberHh.map(() => '?').join(',');
    accounts = db.prepare(`
      SELECT a.*, v.current_balance as dynamic_balance
      FROM accounts a
      LEFT JOIN v_account_balances v ON a.id = v.account_id
      WHERE a.owner_user_id = ? OR a.household_id IN (${placeholders})
      ORDER BY a.created_at ASC
    `).all(userId, ...memberHh);
  } else {
    accounts = db.prepare(`
      SELECT a.*, v.current_balance as dynamic_balance
      FROM accounts a
      LEFT JOIN v_account_balances v ON a.id = v.account_id
      WHERE a.owner_user_id = ?
      ORDER BY a.created_at ASC
    `).all(userId);
  }

  const mapped = accounts.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type,
    balance: a.dynamic_balance !== null ? a.dynamic_balance : a.initial_balance,
    initial_balance: a.initial_balance,
    currency: a.currency,
    owner_user_id: a.owner_user_id,
    household_id: a.household_id,
  }));

  return res.json({ success: true, data: mapped, mode: 'sqlite_offline' });
});

sqliteFallbackRouter.post('/accounts', requireSqliteAuth, (req, res) => {
  const { name, type, initial_balance, household_id } = req.body;
  const db = getSqliteDb();
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO accounts (id, owner_user_id, household_id, name, type, initial_balance, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    household_id ? null : req.user.id,
    household_id || null,
    name,
    type || 'cash',
    Number(initial_balance || 0),
    now
  );

  return res.status(201).json({
    success: true,
    data: { id, name, type, balance: Number(initial_balance || 0) },
    mode: 'sqlite_offline',
  });
});

// ==========================================
// 3. TRANSACTIONS / GIAO DỊCH (SQLITE)
// ==========================================
sqliteFallbackRouter.get('/transactions', requireSqliteAuth, (req, res) => {
  const db = getSqliteDb();
  const userId = req.user.id;
  const limit = Math.min(Number(req.query.limit || 50), 100);

  const transactions = db.prepare(`
    SELECT t.*, a.name as account_name, c.name as category_name, c.icon as category_icon, c.color as category_color
    FROM transactions t
    LEFT JOIN accounts a ON t.account_id = a.id
    LEFT JOIN categories c ON t.category_id = c.id
    WHERE t.user_id = ? OR a.owner_user_id = ?
    ORDER BY t.transaction_date DESC
    LIMIT ?
  `).all(userId, userId, limit);

  return res.json({ success: true, data: transactions, mode: 'sqlite_offline' });
});

sqliteFallbackRouter.post('/transactions', requireSqliteAuth, (req, res) => {
  const { account_id, category_id, category: category_name_field, category_name, amount, type, note, transaction_date } = req.body;
  if (!account_id || !amount || !type) {
    return res.status(400).json({ success: false, message: 'Thiếu thông tin giao dịch' });
  }

  const db = getSqliteDb();
  const id = uuidv4();
  const now = transaction_date ? new Date(transaction_date).toISOString() : new Date().toISOString();

  // Resolve category_id: ưu tiên category_id trực tiếp, sau đó tra cứu theo tên
  let finalCategoryId = category_id || null;
  if (!finalCategoryId) {
    const nameInput = category_name || category_name_field;
    if (nameInput) {
      let cat = db.prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)').get(nameInput.trim());
      if (!cat) {
        // Tạo mới danh mục nếu chưa có
        const newCatId = uuidv4();
        db.prepare('INSERT OR IGNORE INTO categories (id, name, created_at) VALUES (?, ?, ?)').run(newCatId, nameInput.trim(), now);
        cat = { id: newCatId };
      }
      finalCategoryId = cat ? cat.id : null;
    }
  }

  db.prepare(`
    INSERT INTO transactions (id, account_id, category_id, user_id, amount, type, note, transaction_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, account_id, finalCategoryId, req.user.id, Number(amount), type, note || null, now, now);

  return res.status(201).json({
    success: true,
    data: { id, account_id, amount, type, note, category_id: finalCategoryId, transaction_date: now },
    mode: 'sqlite_offline',
  });
});

sqliteFallbackRouter.post('/transactions/transfer', requireSqliteAuth, (req, res) => {
  const { from_account_id, to_account_id, amount, note } = req.body;
  if (!from_account_id || !to_account_id || !amount) {
    return res.status(400).json({ success: false, message: 'Thiếu thông tin chuyển tiền' });
  }

  const db = getSqliteDb();
  const now = new Date().toISOString();
  const transferId = uuidv4();
  const txOutId = uuidv4();
  const txInId = uuidv4();

  const tx = db.transaction(() => {
    // 1. Giao dịch trừ tiền ví gửi
    db.prepare(`
      INSERT INTO transactions (id, account_id, user_id, amount, type, note, transaction_date, is_transfer, transfer_id, created_at)
      VALUES (?, ?, ?, ?, 'expense', ?, ?, 1, ?, ?)
    `).run(txOutId, from_account_id, req.user.id, Number(amount), note || 'Chuyển tiền', now, transferId, now);

    // 2. Giao dịch cộng tiền ví nhận
    db.prepare(`
      INSERT INTO transactions (id, account_id, user_id, amount, type, note, transaction_date, is_transfer, transfer_id, created_at)
      VALUES (?, ?, ?, ?, 'income', ?, ?, 1, ?, ?)
    `).run(txInId, to_account_id, req.user.id, Number(amount), note || 'Nhận tiền', now, transferId, now);

    // 3. Ghi nhận bảng transfer
    db.prepare(`
      INSERT INTO transaction_transfers (id, from_account_id, to_account_id, amount, user_id, note, transfer_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(transferId, from_account_id, to_account_id, Number(amount), req.user.id, note || '', now, now);
  });

  tx();

  const fromBalRow = db.prepare(`SELECT current_balance FROM v_account_balances WHERE account_id = ?`).get(from_account_id);
  const toBalRow = db.prepare(`SELECT current_balance FROM v_account_balances WHERE account_id = ?`).get(to_account_id);

  return res.status(201).json({
    success: true,
    message: 'Chuyển tiền thành công (Đã ghi vào CSDL SQLite Cục bộ)',
    mode: 'sqlite_offline',
    balances: {
      from_account_id,
      from_balance: fromBalRow ? fromBalRow.current_balance : undefined,
      to_account_id,
      to_balance: toBalRow ? toBalRow.current_balance : undefined,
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
  const token = uuidv4().replace(/-/g, '');
  const shortCode = `HF${token.slice(0, 6).toUpperCase()}`;
  const id = uuidv4();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO household_invitations (id, household_id, invited_by_user_id, email, role, invite_code, status, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(id, householdId, req.user.id, targetEmail, assignedRole, shortCode, expiresAt, now);

  return res.status(201).json({
    success: true,
    message: targetEmail ? 'Đã gửi lời mời thành công.' : 'Đã tạo đường link & mã mời thành công.',
    invite_token: shortCode,
    invite_code: shortCode,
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
    WHERE i.household_id = ? AND i.status IN ('pending', 'rejected')
    ORDER BY i.created_at DESC
  `).all(householdId);

  const visible = [];
  for (const inv of rows) {
    if (inv.status === 'pending' && inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) {
      db.prepare(`UPDATE household_invitations SET status = 'expired', updated_at = ? WHERE id = ?`)
        .run(new Date().toISOString(), inv.id);
      continue;
    }
    visible.push({
      ...inv,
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

