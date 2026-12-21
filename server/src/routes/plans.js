import { withWalletWrite } from '../utils/walletWrite.js';
import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { SpendingPlan } from '../models/SpendingPlan.js';
import { HouseholdMember } from '../models/HouseholdMember.js';
import { Account } from '../models/Account.js';
import { Category } from '../models/Category.js';
import { Transaction } from '../models/Transaction.js';

const router = express.Router();

const advanceDueDate = (currentDate, frequency) => {
  const next = new Date(currentDate || Date.now());
  if (frequency === 'weekly') {
    next.setDate(next.getDate() + 7);
  } else if (frequency === 'yearly') {
    next.setFullYear(next.getFullYear() + 1);
  } else {
    next.setMonth(next.getMonth() + 1);
  }
  return next;
};

// @route   GET /api/plans
// @desc    Lấy danh sách kế hoạch / lịch chi tiêu định kỳ
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const memberships = await HouseholdMember.find({
      user_id: req.user.id,
      status: 'active',
    }).select('household_id');
    const hhIds = memberships.map((m) => m.household_id);

    const plans = await SpendingPlan.find({
      $or: [
        { user_id: req.user.id },
        ...(hhIds.length > 0 ? [{ household_id: { $in: hhIds } }] : []),
      ],
    }).sort({ is_active: -1, next_due_date: 1 });

    res.json({ success: true, data: plans });
  } catch (error) {
    next(error);
  }
});

// @route   POST /api/plans
// @desc    Tạo kế hoạch chi tiêu định kỳ mới (VD: Tiền phòng trọ, điện nước...)
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const {
      title,
      amount,
      category = 'Hóa đơn & Tiện ích',
      wallet_id,
      wallet_name,
      household_id,
      frequency = 'monthly',
      next_due_date,
      note = '',
    } = req.body;

    const numAmount = Number(amount);
    if (!title?.trim() || isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập tên khoản chi và số tiền lớn hơn 0.',
      });
    }

    const dueDate = next_due_date ? new Date(next_due_date) : new Date();
    if (isNaN(dueDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Ngày đến hạn không hợp lệ.' });
    }

    const plan = await SpendingPlan.create({
      user_id: req.user.id,
      household_id: household_id || null,
      title: title.trim(),
      amount: numAmount,
      category: category.trim(),
      wallet_id: wallet_id || null,
      wallet_name: wallet_name || '',
      frequency: ['monthly', 'weekly', 'yearly', 'once'].includes(frequency) ? frequency : 'monthly',
      next_due_date: dueDate,
      note: note.trim(),
    });

    res.status(201).json({
      success: true,
      message: 'Đã lên lịch kế hoạch chi tiêu thành công!',
      data: plan,
    });
  } catch (error) {
    next(error);
  }
});

// @route   POST /api/plans/:id/pay
// @desc    Thanh toán kế hoạch chi tiêu kỳ này -> tự động ghi giao dịch chi & đẩy kỳ tiếp theo
router.post('/:id/pay', requireAuth, async (req, res, next) => {
  try {
    const plan = await SpendingPlan.findOne({ id: req.params.id });
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy kế hoạch chi tiêu.' });
    }

    const targetAccountId = req.body.wallet_id || plan.wallet_id;
    if (!targetAccountId) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn ví thanh toán.' });
    }

    const account = await Account.findOne({ id: targetAccountId });
    if (!account) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy ví thanh toán.' });
    }

    // Tìm category_id theo tên danh mục (nếu có)
    let categoryDoc = await Category.findOne({
      name: { $regex: new RegExp(`^${plan.category}$`, 'i') },
      type: 'expense',
    });

    const nextDue = plan.frequency === 'once' ? null : advanceDueDate(plan.next_due_date, plan.frequency);
    const tx = await withWalletWrite([account.id], async () => {
      const tx = await Transaction.create({
        account_id: account.id,
        category_id: categoryDoc ? categoryDoc.id : null,
        user_id: req.user.id,
        household_id: account.household_id || plan.household_id || null,
        amount: plan.amount,
        type: 'expense',
        note: `[Kế hoạch] ${plan.title}${plan.note ? ` - ${plan.note}` : ''}`,
        transaction_date: new Date(),
      });

      plan.last_paid_at = new Date();
      if (plan.frequency === 'once') {
        plan.is_active = false;
      } else {
        plan.next_due_date = nextDue;
      }
      await plan.save();
      return tx;
    });

    res.json({
      success: true,
      message: `Đã thanh toán "${plan.title}" (${plan.amount.toLocaleString('vi-VN')} đ).`,
      data: { plan, transaction: tx },
    });
  } catch (error) {
    next(error);
  }
});

// @route   DELETE /api/plans/:id
// @desc    Xóa kế hoạch chi tiêu
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const deleted = await SpendingPlan.findOneAndDelete({ id: req.params.id });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy kế hoạch chi tiêu.' });
    }
    res.json({ success: true, message: 'Đã xóa kế hoạch chi tiêu.' });
  } catch (error) {
    next(error);
  }
});

export default router;

