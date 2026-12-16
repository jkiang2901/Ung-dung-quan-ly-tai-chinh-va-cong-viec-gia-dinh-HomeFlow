import express from 'express';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { Profile } from '../models/Profile.js';
import { Household } from '../models/Household.js';
import { HouseholdMember } from '../models/HouseholdMember.js';
import { HouseholdInvitation } from '../models/HouseholdInvitation.js';
import { Account } from '../models/Account.js';
import { Category } from '../models/Category.js';
import { Transaction } from '../models/Transaction.js';
import { TransactionTransfer } from '../models/TransactionTransfer.js';
import { Task } from '../models/Task.js';
import { Debt } from '../models/Debt.js';
import { AdminSetting } from '../models/AdminSetting.js';
import { SupportRequest } from '../models/SupportRequest.js';

const router = express.Router();
router.use(requireAuth, requireAdmin);

const dateLabel = (value) => (value ? new Date(value).toISOString() : '');
const profileLabel = (profile) => profile?.display_name || profile?.email || 'KhÃƒÂ´ng rÃƒÂµ';
const boundedLimit = (value, fallback = 5000) => {
  const limit = Number.parseInt(value, 10);
  return Number.isInteger(limit) && limit > 0 ? Math.min(limit, 20000) : fallback;
};

router.get('/me', (req, res) => {
  res.json({ success: true, user: { id: req.user.id, email: req.user.email, display_name: req.user.display_name } });
});

router.get('/overview', async (req, res, next) => {
  try {
    const adminEmails = (process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);

    const [allProfiles, households, accounts, transactions, tasks, debts, pendingRequests] = await Promise.all([
      Profile.find({ email: { $nin: adminEmails } }).select('id email is_banned created_at').lean(),
      Household.countDocuments(),
      Account.countDocuments({ is_archived: false }),
      Transaction.find().sort({ transaction_date: -1 }).select('user_id amount type transaction_date').lean(),
      Task.find().select('user_id completed').lean(),
      Debt.find().select('user_id amount paid_amount due_date status').lean(),
      SupportRequest.countDocuments({ status: { $in: ['pending', 'in_progress'] } }),
    ]);

    // ChÃ¡Â»â€° thÃ¡Â»â€˜ng kÃƒÂª nhÃ¡Â»Â¯ng ngÃ†Â°Ã¡Â»Âi dÃƒÂ¹ng thÃ¡Â»Â±c sÃ¡Â»Â± sÃ¡Â»Â­ dÃ¡Â»Â¥ng dÃ¡Â»â€¹ch vÃ¡Â»Â¥ (khÃƒÂ´ng tÃƒÂ­nh admin, cÃƒÂ³ giao dÃ¡Â»â€¹ch / viÃ¡Â»â€¡c nhÃƒÂ  / cÃƒÂ´ng nÃ¡Â»Â£)
    const activeServiceUserIds = new Set([
      ...transactions.map((t) => t.user_id).filter(Boolean),
      ...tasks.map((t) => t.user_id).filter(Boolean),
      ...debts.map((d) => d.user_id).filter(Boolean),
    ]);
    const serviceProfiles = allProfiles.filter((p) => !p.is_banned && activeServiceUserIds.has(p.id));
    const users = serviceProfiles.length;
    const now = new Date();
    const months = Array.from({ length: 12 }, (_, index) => {
      const month = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
      return {
        key: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`,
        month: month.toLocaleDateString('vi-VN', { month: 'short' }),
        income: 0,
        expense: 0,
      };
    });
    const monthIndex = new Map(months.map((month, index) => [month.key, index]));
    transactions.forEach((tx) => {
      const date = new Date(tx.transaction_date || 0);
      const index = monthIndex.get(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
      if (index !== undefined) months[index][tx.type] += tx.amount || 0;
    });
    const serviceUserIdList = serviceProfiles.map((p) => p.id);
    const userGrowth = await Profile.aggregate([
      {
        $match: {
          id: { $in: serviceUserIdList },
          created_at: { $gte: months[0] ? new Date(`${months[0].key}-01`) : new Date(0) },
        },
      },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$created_at' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);
    const overdueDebts = debts.filter((debt) => debt.status !== 'completed' && debt.due_date && new Date(debt.due_date) < now).length;

    // LÃ†Â°u lÃ†Â°Ã¡Â»Â£ng sÃ¡Â»Â­ dÃ¡Â»Â¥ng dÃ¡Â»â€¹ch vÃ¡Â»Â¥ 7 ngÃƒÂ y gÃ¡ÂºÂ§n nhÃ¡ÂºÂ¥t (khÃƒÂ´ng xuÃ¡ÂºÂ¥t thÃƒÂ´ng tin cÃƒÂ¡ nhÃƒÂ¢n)
    const trafficDays = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        key,
        date: d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }),
        activeUserIds: new Set(),
        transactions: 0,
      };
    });
    const dayMap = new Map(trafficDays.map((d) => [d.key, d]));
    transactions.forEach((tx) => {
      const d = new Date(tx.transaction_date || 0);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const bucket = dayMap.get(key);
      if (bucket) {
        bucket.transactions += 1;
        if (tx.user_id) bucket.activeUserIds.add(tx.user_id);
      }
    });

    res.json({
      success: true,
      stats: {
        users,
        totalRegisteredUsers: allProfiles.length,
        households,
        accounts,
        transactions: transactions.length,
        monthlyIncome: months.at(-1)?.income || 0,
        monthlyExpense: months.at(-1)?.expense || 0,
        debts: debts.length,
        overdueDebts,
        tasks: tasks.length,
        completedTasks: tasks.filter((task) => task.completed).length,
        pendingRequests,
      },
      monthlyCashFlow: months,
      userGrowth: userGrowth.map((row) => ({ month: row._id, users: row.count })),
      trafficLast7Days: trafficDays.map((d) => ({
        date: d.date,
        activeUsers: d.activeUserIds.size,
        transactions: d.transactions,
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/settings', async (req, res, next) => {
  try {
    const settings = await AdminSetting.findOne({ key: 'system' }).lean();
    res.json({ success: true, settings: settings?.value || {} });
  } catch (error) {
    next(error);
  }
});

router.put('/settings', async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length > 50) {
      return res.status(400).json({ success: false, message: 'CÃ¡ÂºÂ¥u hÃƒÂ¬nh khÃƒÂ´ng hÃ¡Â»Â£p lÃ¡Â»â€¡.' });
    }
    const allowedSections = new Set(['general', 'security', 'notifications']);
    if (Object.keys(req.body).some((key) => !allowedSections.has(key))) {
      return res.status(400).json({ success: false, message: 'CÃƒÂ³ nhÃƒÂ³m cÃ¡ÂºÂ¥u hÃƒÂ¬nh khÃƒÂ´ng Ã„â€˜Ã†Â°Ã¡Â»Â£c hÃ¡Â»â€” trÃ¡Â»Â£.' });
    }
    const allowedFields = {
      general: new Set(['systemName', 'supportEmail', 'currency', 'timezone', 'language']),
      security: new Set(['twoFactorAuth', 'sessionTimeout', 'maxLoginAttempts', 'ipWhitelist']),
      notifications: new Set(['emailAlerts', 'pushNotification', 'unusualTxAlert']),
    };
    for (const [section, values] of Object.entries(req.body)) {
      if (!values || typeof values !== 'object' || Array.isArray(values)
        || Object.keys(values).some((key) => !allowedFields[section].has(key))) {
        return res.status(400).json({ success: false, message: `NhÃƒÂ³m cÃ¡ÂºÂ¥u hÃƒÂ¬nh ${section} khÃƒÂ´ng hÃ¡Â»Â£p lÃ¡Â»â€¡.` });
      }
    }
    if (req.body.general) {
      const { systemName, supportEmail, currency, timezone, language } = req.body.general;
      if (systemName !== undefined && (typeof systemName !== 'string' || !systemName.trim() || systemName.length > 100)) {
        return res.status(400).json({ success: false, message: 'TÃƒÂªn hÃ¡Â»â€¡ thÃ¡Â»â€˜ng phÃ¡ÂºÂ£i dÃƒÂ i 1-100 kÃƒÂ½ tÃ¡Â»Â±.' });
      }
      if (supportEmail !== undefined && (typeof supportEmail !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail))) {
        return res.status(400).json({ success: false, message: 'Email hÃ¡Â»â€” trÃ¡Â»Â£ khÃƒÂ´ng hÃ¡Â»Â£p lÃ¡Â»â€¡.' });
      }
      if (currency !== undefined && (typeof currency !== 'string' || !/^[A-Za-z]{3}$/.test(currency))) {
        return res.status(400).json({ success: false, message: 'MÃƒÂ£ tiÃ¡Â»Ân tÃ¡Â»â€¡ phÃ¡ÂºÂ£i gÃ¡Â»â€œm 3 kÃƒÂ½ tÃ¡Â»Â±.' });
      }
      if ([timezone, language].some((value) => value !== undefined && (typeof value !== 'string' || value.length > 100))) {
        return res.status(400).json({ success: false, message: 'MÃƒÂºi giÃ¡Â»Â hoÃ¡ÂºÂ·c ngÃƒÂ´n ngÃ¡Â»Â¯ khÃƒÂ´ng hÃ¡Â»Â£p lÃ¡Â»â€¡.' });
      }
    }
    const security = req.body.security;
    if (security) {
      if (security.twoFactorAuth !== undefined && typeof security.twoFactorAuth !== 'boolean') {
        return res.status(400).json({ success: false, message: 'twoFactorAuth phÃ¡ÂºÂ£i lÃƒÂ  true hoÃ¡ÂºÂ·c false.' });
      }
      if (security.twoFactorAuth === true) {
        return res.status(501).json({ success: false, message: 'ChÃ†Â°a thÃ¡Â»Æ’ bÃ¡ÂºÂ­t 2FA: hÃ¡Â»â€¡ thÃ¡Â»â€˜ng chÃ†Â°a tÃƒÂ­ch hÃ¡Â»Â£p nhÃƒÂ  cung cÃ¡ÂºÂ¥p TOTP.' });
      }
      const limit = Number(security.maxLoginAttempts);
      if (security.maxLoginAttempts !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 20)) {
        return res.status(400).json({ success: false, message: 'SÃ¡Â»â€˜ lÃ¡ÂºÂ§n Ã„â€˜Ã„Æ’ng nhÃ¡ÂºÂ­p sai phÃ¡ÂºÂ£i tÃ¡Â»Â« 1 Ã„â€˜Ã¡ÂºÂ¿n 20.' });
      }
      const timeout = Number(security.sessionTimeout);
      if (security.sessionTimeout !== undefined && (!Number.isInteger(timeout) || timeout < 1 || timeout > 1440)) {
        return res.status(400).json({ success: false, message: 'ThÃ¡Â»Âi hÃ¡ÂºÂ¡n phiÃƒÂªn phÃ¡ÂºÂ£i tÃ¡Â»Â« 1 Ã„â€˜Ã¡ÂºÂ¿n 1440 phÃƒÂºt.' });
      }
      if (security.ipWhitelist !== undefined) {
        const addresses = String(security.ipWhitelist).split(',').map((item) => item.trim()).filter(Boolean);
        const valid = addresses.every((entry) => {
          const [ip, prefix] = entry.split('/');
          const chunks = ip.split('.');
          const validIp = chunks.length === 4 && chunks.every((chunk) => /^\d{1,3}$/.test(chunk) && Number(chunk) <= 255);
          return validIp && (prefix === undefined || (/^\d{1,2}$/.test(prefix) && Number(prefix) <= 32));
        });
        if (!valid) return res.status(400).json({ success: false, message: 'Danh sÃƒÂ¡ch IP chÃ¡Â»â€° nhÃ¡ÂºÂ­n IPv4 vÃƒÂ  CIDR hÃ¡Â»Â£p lÃ¡Â»â€¡, phÃƒÂ¢n cÃƒÂ¡ch bÃ¡ÂºÂ±ng dÃ¡ÂºÂ¥u phÃ¡ÂºÂ©y.' });
      }
    }
    const notifications = req.body.notifications;
    if (notifications && Object.values(notifications).some((enabled) => typeof enabled !== 'boolean')) {
      return res.status(400).json({ success: false, message: 'CÃ¡ÂºÂ¥u hÃƒÂ¬nh thÃƒÂ´ng bÃƒÂ¡o phÃ¡ÂºÂ£i lÃƒÂ  true hoÃ¡ÂºÂ·c false.' });
    }
    if (notifications && Object.values(notifications).some((enabled) => enabled === true)) {
      return res.status(501).json({ success: false, message: 'ChÃ†Â°a thÃ¡Â»Æ’ bÃ¡ÂºÂ­t email/push/webhook: hÃ¡Â»â€¡ thÃ¡Â»â€˜ng chÃ†Â°a cÃ¡ÂºÂ¥u hÃƒÂ¬nh nhÃƒÂ  cung cÃ¡ÂºÂ¥p thÃƒÂ´ng bÃƒÂ¡o.' });
    }
    const setting = await AdminSetting.findOneAndUpdate(
      { key: 'system' },
      { $set: { value: req.body, updated_by: req.user.id } },
      { new: true, upsert: true, runValidators: true }
    );
    res.json({ success: true, settings: setting.value });
  } catch (error) {
    next(error);
  }
});

router.get('/notifications', async (req, res, next) => {
  try {
    const pendingRequests = await SupportRequest.find({ status: { $in: ['pending', 'in_progress'] } })
      .sort({ created_at: -1 })
      .limit(10)
      .lean();
    res.json({
      success: true,
      notifications: pendingRequests.map((reqDoc) => ({
        id: `req-${reqDoc.id}`,
        type: 'user',
        title: reqDoc.type === 'delete_account' ? 'YÃƒÂªu cÃ¡ÂºÂ§u xÃƒÂ³a tÃƒÂ i khoÃ¡ÂºÂ£n' : 'YÃƒÂªu cÃ¡ÂºÂ§u hÃ¡Â»â€” trÃ¡Â»Â£',
        description: `${reqDoc.title} Ã¢â‚¬â€ ${reqDoc.user_name}`,
        createdAt: dateLabel(reqDoc.created_at),
      })),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// QUÃ¡ÂºÂ¢N LÃƒÂ YÃƒÅ U CÃ¡ÂºÂ¦U TÃ¡Â»Âª KHÃƒÂCH HÃƒâ‚¬NG (GÃ¡Â»â€™M YÃƒÅ U CÃ¡ÂºÂ¦U XÃƒâ€œA TÃƒâ‚¬I KHOÃ¡ÂºÂ¢N)
// ==========================================
router.get('/requests', async (req, res, next) => {
  try {
    const { type, status } = req.query;
    const filter = {};
    if (type && type !== 'all') filter.type = type;
    if (status && status !== 'all') filter.status = status;

    const requests = await SupportRequest.find(filter)
      .sort({ created_at: -1 })
      .limit(boundedLimit(req.query.limit, 200))
      .lean();

    res.json({
      success: true,
      requests: requests.map((r) => ({
        id: r.id,
        userId: r.user_id,
        userEmail: r.user_email,
        contactEmail: r.contact_email || r.user_email,
        userName: r.user_name,
        type: r.type,
        title: r.title,
        message: r.message,
        status: r.status,
        adminNote: r.admin_note || '',
        resolvedBy: r.resolved_by || null,
        resolvedAt: dateLabel(r.resolved_at),
        createdAt: dateLabel(r.created_at),
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/requests/:id', async (req, res, next) => {
  try {
    const { status, adminNote } = req.body;
    const allowedStatuses = ['pending', 'in_progress', 'approved', 'rejected', 'resolved'];
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'TrÃ¡ÂºÂ¡ng thÃƒÂ¡i khÃƒÂ´ng hÃ¡Â»Â£p lÃ¡Â»â€¡.' });
    }

    const requestDoc = await SupportRequest.findOne({ id: req.params.id });
    if (!requestDoc) {
      return res.status(404).json({ success: false, message: 'KhÃƒÂ´ng tÃƒÂ¬m thÃ¡ÂºÂ¥y yÃƒÂªu cÃ¡ÂºÂ§u.' });
    }

    requestDoc.status = status;
    if (adminNote !== undefined) requestDoc.admin_note = String(adminNote).trim();
    if (['approved', 'rejected', 'resolved'].includes(status)) {
      requestDoc.resolved_by = req.user.email;
      requestDoc.resolved_at = new Date();
    }
    await requestDoc.save();

    // NÃ¡ÂºÂ¿u duyÃ¡Â»â€¡t yÃƒÂªu cÃ¡ÂºÂ§u xÃƒÂ³a tÃƒÂ i khoÃ¡ÂºÂ£n -> VÃƒÂ´ hiÃ¡Â»â€¡u hÃƒÂ³a (khÃƒÂ³a) tÃƒÂ i khoÃ¡ÂºÂ£n thay vÃƒÂ¬ xÃƒÂ³a vÃ„Â©nh viÃ¡Â»â€¦n dÃ¡Â»Â¯ liÃ¡Â»â€¡u lÃ¡Â»â€¹ch sÃ¡Â»Â­
    if (requestDoc.type === 'delete_account' && status === 'approved') {
      await Profile.updateOne({ id: requestDoc.user_id }, { $set: { is_banned: true } });
    }

    res.json({
      success: true,
      message: 'Ã„ÂÃƒÂ£ cÃ¡ÂºÂ­p nhÃ¡ÂºÂ­t trÃ¡ÂºÂ¡ng thÃƒÂ¡i yÃƒÂªu cÃ¡ÂºÂ§u.',
      request: {
        id: requestDoc.id,
        status: requestDoc.status,
        adminNote: requestDoc.admin_note || '',
        resolvedBy: requestDoc.resolved_by,
        resolvedAt: dateLabel(requestDoc.resolved_at),
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
