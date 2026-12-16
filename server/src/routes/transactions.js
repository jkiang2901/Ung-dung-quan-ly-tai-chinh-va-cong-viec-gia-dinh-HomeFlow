import express from 'express';
import { Transaction } from '../models/Transaction.js';
import { Account } from '../models/Account.js';
import { Category } from '../models/Category.js';
import { TransactionTransfer } from '../models/TransactionTransfer.js';
import { HouseholdMember } from '../models/HouseholdMember.js';
import { Profile } from '../models/Profile.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// Helper: Kiểm tra quyền truy cập vào ví (account)
const userHasAccessToAccount = async (userId, accountId, requireWrite = false) => {
  const account = await Account.findOne({ id: accountId });
  if (!account) return { hasAccess: false, account: null, canWrite: false };

  if (account.owner_user_id === userId) {
    return { hasAccess: true, account, canWrite: true };
  }

  if (account.household_id) {
    const member = await HouseholdMember.findOne({
      household_id: account.household_id,
      user_id: userId,
      status: 'active',
    });
    if (member) {
      const canWrite = member.role !== 'viewer';
      if (requireWrite && !canWrite) {
        return { hasAccess: true, account, canWrite: false };
      }
      return { hasAccess: true, account, canWrite };
    }
  }

  return { hasAccess: false, account, canWrite: false };
};

// Helper: Lấy danh sách ID các ví mà user có quyền truy cập
const getAccessibleAccountIds = async (userId) => {
  const userAccounts = await Account.find({ owner_user_id: userId }).select('id');
  const userAccountIds = userAccounts.map((a) => a.id);

  const memberships = await HouseholdMember.find({ user_id: userId, status: 'active' }).select('household_id');
  const householdIds = memberships.map((m) => m.household_id);

  const householdAccounts = await Account.find({ household_id: { $in: householdIds } }).select('id');
  return [...new Set([...userAccountIds, ...householdAccounts.map((a) => a.id)])];
};

// Helper: Tính số dư động của ví dựa trên giao dịch
const getAccountBalance = async (accountId, session = null) => {
  const account = await Account.findOne({ id: accountId }).session(session);
  if (!account) return 0;

  const transactions = await Transaction.aggregate([
    { $match: { account_id: accountId } },
    {
      $group: {
        _id: '$type',
        total: { $sum: '$amount' },
      },
    },
  ]).session(session);

  let incomeTotal = 0;
  let expenseTotal = 0;

  for (const item of transactions) {
    if (item._id === 'income') incomeTotal = item.total;
    if (item._id === 'expense') expenseTotal = item.total;
  }

  return (account.initial_balance || 0) + incomeTotal - expenseTotal;
};

// =============================================================================
// 1. GET /api/transactions - Xem danh sách giao dịch
// =============================================================================
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { account_id, category_id, household_id, type, start_date, end_date, limit = 50, page = 1 } = req.query;

    const filter = {};

    if (account_id) {
      const { hasAccess } = await userHasAccessToAccount(req.user.id, account_id);
      if (!hasAccess) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền truy cập vào ví tiền này.',
        });
      }
      filter.account_id = account_id;
    } else if (household_id) {
      const isMember = await HouseholdMember.exists({
        household_id,
        user_id: req.user.id,
        status: 'active',
      });
      if (!isMember) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền truy cập vào gia đình này.',
        });
      }
      const householdAccounts = await Account.find({ household_id }).select('id');
      filter.account_id = { $in: householdAccounts.map((a) => a.id) };
    } else {
      const accessibleAccountIds = await getAccessibleAccountIds(req.user.id);
      filter.account_id = { $in: accessibleAccountIds };
    }

    if (category_id) {
      filter.category_id = category_id;
    }

    if (type) {
      if (!['income', 'expense'].includes(type)) {
        return res.status(400).json({
          success: false,
          message: "Loại giao dịch phải là 'income' hoặc 'expense'.",
        });
      }
      filter.type = type;
    }

    if (start_date || end_date) {
      filter.transaction_date = {};
      if (start_date) {
        const start = new Date(start_date);
        if (isNaN(start.getTime())) {
          return res.status(400).json({ success: false, message: 'start_date không hợp lệ.' });
        }
        filter.transaction_date.$gte = start;
      }
      if (end_date) {
        const end = new Date(end_date);
        if (isNaN(end.getTime())) {
          return res.status(400).json({ success: false, message: 'end_date không hợp lệ.' });
        }
        if (!end_date.includes('T')) {
          end.setHours(23, 59, 59, 999);
        }
        filter.transaction_date.$lte = end;
      }
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const total = await Transaction.countDocuments(filter);
    const transactions = await Transaction.find(filter)
      .sort({ transaction_date: -1, created_at: -1 })
      .skip(skip)
      .limit(limitNum);

    // Gắn thêm thông tin chi tiết ví, danh mục và người thực hiện
    const accIds = [...new Set(transactions.map((t) => t.account_id).filter(Boolean))];
    const catIds = [...new Set(transactions.map((t) => t.category_id).filter(Boolean))];
    const userIds = [...new Set(transactions.map((t) => t.user_id).filter(Boolean))];

    const [accs, cats, profs] = await Promise.all([
      accIds.length ? Account.find({ id: { $in: accIds } }).select('id name type currency household_id') : [],
      catIds.length ? Category.find({ id: { $in: catIds } }).select('id name icon color') : [],
      userIds.length ? Profile.find({ id: { $in: userIds } }).select('id display_name avatar_url') : [],
    ]);

    const accById = new Map(accs.map((a) => [a.id, a]));
    const catById = new Map(cats.map((c) => [c.id, c]));
    const profById = new Map(profs.map((p) => [p.id, p]));

    const enriched = transactions.map((t) => {
      const acc = accById.get(t.account_id);
      const cat = t.category_id ? catById.get(t.category_id) : null;
      const prof = t.user_id ? profById.get(t.user_id) : null;
      return {
        ...t.toJSON(),
        account_name: acc?.name || null,
        account_household_id: acc?.household_id || null,
        category_name: cat?.name || null,
        category_icon: cat?.icon || null,
        category_color: cat?.color || null,
        user_name: prof?.display_name || null,
      };
    });

    res.json({
      success: true,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
});

// =============================================================================
// 2. GET /api/transactions/statistics - Thống kê thu chi
// Lưu ý: Đặt route này TRƯỚC /:id để Express không nhầm "statistics" là tham số ID
// =============================================================================
router.get('/statistics', requireAuth, async (req, res, next) => {
  try {
    const { account_id, household_id, start_date, end_date, group_by = 'month' } = req.query;

    let targetAccountIds = [];

    if (account_id) {
      const { hasAccess } = await userHasAccessToAccount(req.user.id, account_id);
      if (!hasAccess) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền truy cập vào ví này.',
        });
      }
      targetAccountIds = [account_id];
    } else if (household_id) {
      const isMember = await HouseholdMember.exists({
        household_id,
        user_id: req.user.id,
        status: 'active',
      });
      if (!isMember) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền truy cập vào gia đình này.',
        });
      }
      const accs = await Account.find({ household_id }).select('id');
      targetAccountIds = accs.map((a) => a.id);
    } else {
      targetAccountIds = await getAccessibleAccountIds(req.user.id);
    }

    // Tiêu chí lọc MongoDB: Chỉ bao gồm ví người dùng có quyền và KHÔNG tính chuyển tiền nội bộ
    const matchFilter = {
      account_id: { $in: targetAccountIds },
      is_transfer: { $ne: true },
    };

    if (start_date || end_date) {
      matchFilter.transaction_date = {};
      if (start_date) {
        const start = new Date(start_date);
        if (isNaN(start.getTime())) {
          return res.status(400).json({ success: false, message: 'start_date không hợp lệ.' });
        }
        matchFilter.transaction_date.$gte = start;
      }
      if (end_date) {
        const end = new Date(end_date);
        if (isNaN(end.getTime())) {
          return res.status(400).json({ success: false, message: 'end_date không hợp lệ.' });
        }
        if (!end_date.includes('T')) {
          end.setHours(23, 59, 59, 999);
        }
        matchFilter.transaction_date.$lte = end;
      }
    }

    // 1. Thống kê tổng thu, tổng chi và số dư ròng
    const summaryAgg = await Transaction.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: '$type',
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]);

    let total_income = 0;
    let total_expense = 0;
    let total_count = 0;

    for (const item of summaryAgg) {
      if (item._id === 'income') total_income = item.total;
      if (item._id === 'expense') total_expense = item.total;
      total_count += item.count;
    }

    const net_income = total_income - total_expense;

    // 2. Thống kê theo ngày / tuần / tháng
    let dateFormat = '%Y-%m';
    if (group_by === 'day') dateFormat = '%Y-%m-%d';
    else if (group_by === 'week') dateFormat = '%Y-W%U';
    else if (group_by === 'month') dateFormat = '%Y-%m';

    const periodAgg = await Transaction.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: {
            period: { $dateToString: { format: dateFormat, date: '$transaction_date' } },
            type: '$type',
          },
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.period': 1 } },
    ]);

    const periodMap = {};
    for (const item of periodAgg) {
      const periodKey = item._id.period;
      if (!periodMap[periodKey]) {
        periodMap[periodKey] = { period: periodKey, income: 0, expense: 0, net: 0, count: 0 };
      }
      if (item._id.type === 'income') {
        periodMap[periodKey].income += item.total;
      } else if (item._id.type === 'expense') {
        periodMap[periodKey].expense += item.total;
      }
      periodMap[periodKey].count += item.count;
      periodMap[periodKey].net = periodMap[periodKey].income - periodMap[periodKey].expense;
    }
    const breakdown = Object.values(periodMap).sort((a, b) => a.period.localeCompare(b.period));

    // 3. Thống kê chi tiêu theo danh mục (expense)
    const categoryAgg = await Transaction.aggregate([
      { $match: { ...matchFilter, type: 'expense' } },
      {
        $group: {
          _id: '$category_id',
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
    ]);

    const by_category = await Promise.all(
      categoryAgg.map(async (catItem) => {
        let catName = 'Chưa phân loại';
        let catIcon = 'tag';
        let catColor = '#94a3b8';

        if (catItem._id) {
          const category = await Category.findOne({ id: catItem._id });
          if (category) {
            catName = category.name;
            catIcon = category.icon;
            catColor = category.color;
          }
        }

        const percentage = total_expense > 0 ? Number(((catItem.total / total_expense) * 100).toFixed(2)) : 0;

        return {
          category_id: catItem._id || null,
          category_name: catName,
          category_icon: catIcon,
          category_color: catColor,
          total: catItem.total,
          count: catItem.count,
          percentage,
        };
      })
    );

    // 4. Thống kê thu nhập theo danh mục (income)
    const incomeCategoryAgg = await Transaction.aggregate([
      { $match: { ...matchFilter, type: 'income' } },
      {
        $group: {
          _id: '$category_id',
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
    ]);

    const by_income_category = await Promise.all(
      incomeCategoryAgg.map(async (catItem) => {
        let catName = 'Thu nhập khác';
        let catIcon = 'trending-up';
        let catColor = '#10b981';

        if (catItem._id) {
          const category = await Category.findOne({ id: catItem._id });
          if (category) {
            catName = category.name;
            catIcon = category.icon;
            catColor = category.color;
          }
        }

        const percentage = total_income > 0 ? Number(((catItem.total / total_income) * 100).toFixed(2)) : 0;

        return {
          category_id: catItem._id || null,
          category_name: catName,
          category_icon: catIcon,
          category_color: catColor,
          total: catItem.total,
          count: catItem.count,
          percentage,
        };
      })
    );

    res.json({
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
          net_income,
          transaction_count: total_count,
        },
        breakdown,
        by_category,
        by_income_category,
      },
    });
  } catch (error) {
    next(error);
  }
});

// =============================================================================
// 3. GET /api/transactions/:id - Xem chi tiết 1 giao dịch
// =============================================================================
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const transaction = await Transaction.findOne({ id: req.params.id });
    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy giao dịch.',
      });
    }

    const { hasAccess } = await userHasAccessToAccount(req.user.id, transaction.account_id);
    if (!hasAccess) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có quyền xem giao dịch này.',
      });
    }

    const [acc, cat, prof] = await Promise.all([
      Account.findOne({ id: transaction.account_id }),
      transaction.category_id ? Category.findOne({ id: transaction.category_id }) : null,
      transaction.user_id ? Profile.findOne({ id: transaction.user_id }).select('id display_name') : null,
    ]);

    res.json({
      success: true,
      data: {
        ...transaction.toJSON(),
        account_name: acc?.name || null,
        account_household_id: acc?.household_id || null,
        category_name: cat?.name || null,
        user_name: prof?.display_name || null,
        account: acc,
        category: cat,
      },
    });
  } catch (error) {
    next(error);
  }
});

// =============================================================================
// 4. POST /api/transactions - Thêm giao dịch thu chi mới
// =============================================================================
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const {
      account_id,
      category_id,
      category: category_name_field,
      category_name,
      amount,
      type,
      note,
      transaction_date,
      client_request_id,
    } = req.body;

    if (!account_id || amount === undefined || amount === null || !type) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng cung cấp đầy đủ: account_id, amount và type (income hoặc expense).',
      });
    }

    const parsedAmount = Number(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Số tiền giao dịch (amount) phải là số dương lớn hơn 0.',
      });
    }

    if (!['income', 'expense'].includes(type)) {
      return res.status(400).json({
        success: false,
        message: "Loại giao dịch phải là 'income' hoặc 'expense'.",
      });
    }

    const normalizedClientReqId =
      typeof client_request_id === 'string' && client_request_id.trim()
        ? client_request_id.trim()
        : null;

    if (normalizedClientReqId) {
      const existingTx = await Transaction.findOne({
        user_id: req.user.id,
        client_request_id: normalizedClientReqId,
      });
      if (existingTx) {
        const [bal, accDoc, profDoc, catDoc] = await Promise.all([
          getAccountBalance(existingTx.account_id),
          Account.findOne({ id: existingTx.account_id }).select('name household_id'),
          Profile.findOne({ id: existingTx.user_id }).select('display_name'),
          existingTx.category_id ? Category.findOne({ id: existingTx.category_id }).select('name') : null,
        ]);
        return res.status(200).json({
          success: true,
          deduplicated: true,
          message: 'Giao dịch đã được ghi nhận trước đó.',
          data: {
            ...existingTx.toJSON(),
            account_name: accDoc?.name || null,
            account_household_id: accDoc?.household_id || null,
            category_name: catDoc?.name || null,
            user_name: profDoc?.display_name || null,
          },
          balance: bal,
        });
      }
    }

    const { hasAccess, account, canWrite } = await userHasAccessToAccount(req.user.id, account_id, true);
    if (!hasAccess || !account) {
      return res.status(403).json({
        success: false,
        message: 'Ví không tồn tại hoặc bạn không có quyền ghi giao dịch vào ví này.',
      });
    }
    if (!canWrite) {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản chỉ xem không có quyền thêm giao dịch vào quỹ gia đình.',
      });
    }

    if (type === 'expense') {
      const currentBal = await getAccountBalance(account.id);
      if (currentBal < parsedAmount) {
        return res.status(400).json({
          success: false,
          message: `Số dư ví "${account.name}" không đủ (${currentBal.toLocaleString('vi-VN')} đ).`,
        });
      }
    }

    let finalCategoryId = null;
    if (category_id) {
      const category = await Category.findOne({ id: category_id });
      if (!category) {
        return res.status(400).json({
          success: false,
          message: 'Danh mục không tồn tại.',
        });
      }
      finalCategoryId = category.id;
    } else {
      const nameInput = category_name || category_name_field;
      if (nameInput) {
        let category = await Category.findOne({ name: nameInput });
        if (!category) {
          category = await Category.create({
            name: nameInput,
            type: type,
            owner_user_id: req.user.id,
            household_id: account.household_id || null,
            icon: type === 'income' ? 'trending-up' : 'shopping-bag',
            color: type === 'income' ? '#10b981' : '#f59e0b',
          });
        }
        finalCategoryId = category ? category.id : null;
      }
    }

    let parsedDate = new Date();
    if (transaction_date) {
      parsedDate = new Date(transaction_date);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'Ngày giao dịch (transaction_date) không hợp lệ.',
        });
      }
    }

    const newTransaction = await Transaction.create({
      account_id,
      category_id: finalCategoryId,
      user_id: req.user.id,
      household_id: account.household_id || null,
      amount: parsedAmount,
      type,
      note: typeof note === 'string' ? note.trim() : '',
      transaction_date: parsedDate,
      is_transfer: false,
      client_request_id: normalizedClientReqId,
    });

    const [currentBalance, creatorProfile, catDoc] = await Promise.all([
      getAccountBalance(account.id),
      Profile.findOne({ id: req.user.id }).select('display_name'),
      finalCategoryId ? Category.findOne({ id: finalCategoryId }).select('name icon color') : null,
    ]);

    res.status(201).json({
      success: true,
      message: 'Tạo giao dịch thành công.',
      data: {
        ...newTransaction.toJSON(),
        account_name: account.name,
        account_household_id: account.household_id || null,
        category_name: catDoc?.name || null,
        user_name: creatorProfile?.display_name || null,
      },
      balance: currentBalance,
    });
  } catch (error) {
    next(error);
  }
});

// =============================================================================
// 5. PUT /api/transactions/:id - Cập nhật giao dịch
// =============================================================================
router.put('/:id', requireAuth, async (req, res, next) => {
  try {
    const transaction = await Transaction.findOne({ id: req.params.id });
    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy giao dịch cần sửa.',
      });
    }

    const { hasAccess, canWrite } = await userHasAccessToAccount(req.user.id, transaction.account_id, true);
    if (!hasAccess || !canWrite) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có quyền sửa giao dịch này.',
      });
    }

    const { account_id, category_id, amount, type, note, transaction_date } = req.body;

    if (account_id && account_id !== transaction.account_id) {
      const accessNewAcc = await userHasAccessToAccount(req.user.id, account_id);
      if (!accessNewAcc.hasAccess) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền chuyển sang ví đích này.',
        });
      }
      transaction.account_id = account_id;
      transaction.household_id = accessNewAcc.account.household_id || null;
    }

    if (category_id !== undefined) {
      if (category_id) {
        const category = await Category.findOne({ id: category_id });
        if (!category) {
          return res.status(400).json({
            success: false,
            message: 'Danh mục (category_id) không tồn tại.',
          });
        }
      }
      transaction.category_id = category_id || null;
    }

    if (amount !== undefined) {
      const parsedAmount = Number(amount);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Số tiền giao dịch phải lớn hơn 0.',
        });
      }
      transaction.amount = parsedAmount;
    }

    if (type !== undefined) {
      if (!['income', 'expense'].includes(type)) {
        return res.status(400).json({
          success: false,
          message: "Loại giao dịch phải là 'income' hoặc 'expense'.",
        });
      }
      transaction.type = type;
    }

    if (note !== undefined) {
      transaction.note = typeof note === 'string' ? note.trim() : '';
    }

    if (transaction_date !== undefined) {
      const parsedDate = new Date(transaction_date);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'Ngày giao dịch không hợp lệ.',
        });
      }
      transaction.transaction_date = parsedDate;
    }

    await transaction.save();

    const currentBalance = await getAccountBalance(transaction.account_id);

    res.json({
      success: true,
      message: 'Cập nhật giao dịch thành công.',
      data: transaction,
      balance: currentBalance,
    });
  } catch (error) {
    next(error);
  }
});

// =============================================================================
// 6. DELETE /api/transactions/:id - Xóa giao dịch
// =============================================================================
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const transaction = await Transaction.findOne({ id: req.params.id });
    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy giao dịch.',
      });
    }

    const { hasAccess, canWrite } = await userHasAccessToAccount(req.user.id, transaction.account_id, true);
    if (!hasAccess || !canWrite) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có quyền xóa giao dịch này.',
      });
    }

    const accountId = transaction.account_id;
    let otherAccountId = null;
    let otherBalance = null;

    if (transaction.transfer_id) {
      const otherTx = await Transaction.findOne({
        transfer_id: transaction.transfer_id,
        id: { $ne: transaction.id },
      });
      if (otherTx) {
        otherAccountId = otherTx.account_id;
      }
      await Transaction.deleteMany({ transfer_id: transaction.transfer_id });
      await TransactionTransfer.deleteOne({ id: transaction.transfer_id });
      if (otherAccountId) {
        otherBalance = await getAccountBalance(otherAccountId);
      }
    } else {
      await Transaction.deleteOne({ id: transaction.id });
    }

    // Cập nhật lại số dư ví thông qua cách tính số dư từ dữ liệu giao dịch
    const updatedBalance = await getAccountBalance(accountId);

    res.json({
      success: true,
      message: 'Xóa giao dịch thành công.',
      balance: updatedBalance,
      other_account_id: otherAccountId,
      other_balance: otherBalance,
    });
  } catch (error) {
    next(error);
  }
});

// =============================================================================
// 7. POST /api/transactions/transfer - Chuyển tiền giữa 2 ví
// =============================================================================
// Queue transfers per source wallet, including retries, on standalone MongoDB.
const pendingTransfers = new Map();
router.post('/transfer', requireAuth, async (req, res, next) => {
  const key = req.body?.from_account_id;
  const previous = pendingTransfers.get(key);
  let release;
  const turn = new Promise(resolve => { release = resolve; });
  pendingTransfers.set(key, turn);
  try {
    await previous;
    const { from_account_id, to_account_id, amount, fee = 0, note, transfer_date, client_request_id } = req.body;

    if (!from_account_id || !to_account_id || amount === undefined || amount === null) {
      return res.status(400).json({
        success: false,
        message: 'Thiếu thông tin chuyển tiền: from_account_id, to_account_id, amount.',
      });
    }

    const parsedAmount = Number(amount);
    const parsedFee = Number(fee);

    if (!Number.isFinite(parsedAmount + parsedFee) || parsedAmount <= 0 || parsedFee < 0) {
      return res.status(400).json({
        success: false,
        message: 'Số tiền chuyển phải là số dương lớn hơn 0.',
      });
    }

    if (from_account_id === to_account_id) {
      return res.status(400).json({
        success: false,
        message: 'Ví nguồn và ví đích không thể giống nhau.',
      });
    }

    const normalizedClientReqId =
      typeof client_request_id === 'string' && client_request_id.trim()
        ? client_request_id.trim()
        : null;

    const [fromAccess, toAccess] = await Promise.all([
      userHasAccessToAccount(req.user.id, from_account_id, true),
      userHasAccessToAccount(req.user.id, to_account_id, true),
    ]);

    if (!fromAccess.hasAccess || !toAccess.hasAccess || !fromAccess.canWrite || !toAccess.canWrite) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có quyền chuyển tiền trên một trong hai ví tiền này.',
      });
    }

    const replay = async () => {
      const existingTransfer = await TransactionTransfer.findOne({
        user_id: req.user.id,
        client_request_id: normalizedClientReqId,
      });
      if (existingTransfer) {
        if (existingTransfer.from_account_id !== from_account_id ||
            existingTransfer.to_account_id !== to_account_id ||
            existingTransfer.amount !== parsedAmount || existingTransfer.fee !== parsedFee) {
          return res.status(409).json({ success: false, message: 'Mã yêu cầu đã dùng cho giao dịch khác.' });
        }
        if (await Transaction.countDocuments({ transfer_id: existingTransfer.id }) !== 2) {
          return res.status(409).json({ success: false, message: 'Chưa xác nhận đủ hai giao dịch chuyển tiền.' });
        }
        const [fromBalance, toBalance] = await Promise.all([
          getAccountBalance(existingTransfer.from_account_id),
          getAccountBalance(existingTransfer.to_account_id),
        ]);
        return res.status(200).json({
          success: true,
          deduplicated: true,
          message: 'Giao dịch chuyển tiền đã được ghi nhận trước đó.',
          data: existingTransfer,
          balances: {
            from_account_id: existingTransfer.from_account_id,
            from_balance: fromBalance,
            to_account_id: existingTransfer.to_account_id,
            to_balance: toBalance,
          },
        });
      }
    };
    if (normalizedClientReqId && await replay()) return;

    const currentFromBalance = await getAccountBalance(from_account_id);
    if (currentFromBalance < parsedAmount + parsedFee) {
      return res.status(400).json({
        success: false,
        message: `Số dư ví nguồn "${fromAccess.account.name}" không đủ (${currentFromBalance.toLocaleString('vi-VN')} đ).`,
      });
    }

    let transferDate = new Date();
    if (transfer_date) {
      transferDate = new Date(transfer_date);
      if (isNaN(transferDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'Ngày chuyển tiền không hợp lệ.',
        });
      }
    }

    const db = Transaction.db;
    const hello = await db.db.admin().command({ hello: 1 });
    let transferRecord;
    const writeTransfer = async (session) => {
      if (session) {
        // A write conflict forces competing transfers to recheck the balance on retry.
        await Account.collection.updateOne({ id: from_account_id }, { $inc: { transfer_revision: 1 } }, { session });
        if (await getAccountBalance(from_account_id, session) < parsedAmount + parsedFee) return false;
      }
      transferRecord = new TransactionTransfer({
        from_account_id,
        to_account_id,
        amount: parsedAmount,
        fee: parsedFee,
        user_id: req.user.id,
        note: note ? note.trim() : '',
        client_request_id: normalizedClientReqId,
        transfer_date: transferDate,
      });
      await transferRecord.save({ session });
      try {
        await Transaction.create([
          {
            account_id: from_account_id,
            user_id: req.user.id,
            household_id: fromAccess.account.household_id || null,
            amount: parsedAmount + parsedFee,
            type: 'expense',
            note: `Chuyển đến ví ${toAccess.account.name}: ${note || ''}`.trim(),
            transaction_date: transferDate,
            is_transfer: true,
            transfer_id: transferRecord.id,
          },
          {
            account_id: to_account_id,
            user_id: req.user.id,
            household_id: toAccess.account.household_id || null,
            amount: parsedAmount,
            type: 'income',
            note: `Nhận từ ví ${fromAccess.account.name}: ${note || ''}`.trim(),
            transaction_date: transferDate,
            is_transfer: true,
            transfer_id: transferRecord.id,
          },
        ], { session, ordered: true });
      } catch (error) {
        if (!session) {
          await Transaction.deleteMany({ transfer_id: transferRecord.id });
          await TransactionTransfer.deleteOne({ id: transferRecord.id });
        }
        throw error;
      }
      return true;
    };
    let written;
    try {
      written = hello.setName || hello.msg === 'isdbgrid'
        ? await db.transaction(writeTransfer)
        : await writeTransfer(null);
    } catch (error) {
      if (error.code === 11000 && normalizedClientReqId && await replay()) return;
      throw error;
    }
    if (!written) {
      return res.status(400).json({ success: false, message: 'Số dư ví nguồn không đủ.' });
    }

    // Tính toán số dư mới của cả 2 ví
    const [fromBalance, toBalance] = await Promise.all([
      getAccountBalance(from_account_id),
      getAccountBalance(to_account_id),
    ]);

    res.status(201).json({
      success: true,
      message: 'Chuyển tiền giữa 2 ví thành công.',
      data: transferRecord,
      balances: {
        from_account_id,
        from_balance: fromBalance,
        to_account_id,
        to_balance: toBalance,
      },
    });
  } catch (error) {
    next(error);
  } finally {
    release();
    if (pendingTransfers.get(key) === turn) pendingTransfers.delete(key);
  }
});

export default router;
