import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { SupportRequest } from '../models/SupportRequest.js';

const router = express.Router();

// @route   GET /api/requests/my
// @desc    Lấy danh sách yêu cầu đã gửi của người dùng hiện tại
router.get('/my', requireAuth, async (req, res, next) => {
  try {
    const requests = await SupportRequest.find({ user_id: req.user.id })
      .sort({ created_at: -1 })
      .limit(50);

    res.json({
      success: true,
      data: requests,
    });
  } catch (error) {
    next(error);
  }
});

// @route   POST /api/requests
// @desc    Người dùng gửi yêu cầu hỗ trợ hoặc yêu cầu xóa tài khoản
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { type = 'support', title, message, contact_email } = req.body;
    const allowedTypes = ['delete_account', 'support', 'feature', 'other'];
    const normalizedType = allowedTypes.includes(type) ? type : 'support';

    if (!title?.trim() || !message?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập đầy đủ tiêu đề và nội dung yêu cầu.',
      });
    }

    const contactEmail = String(contact_email || req.user.email || '').trim();
    if (!contactEmail) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập email để quản trị viên phản hồi cho bạn.',
      });
    }

    if (normalizedType === 'delete_account') {
      const existingPending = await SupportRequest.findOne({
        user_id: req.user.id,
        type: 'delete_account',
        status: { $in: ['pending', 'in_progress'] },
      });
      if (existingPending) {
        return res.status(409).json({
          success: false,
          message: 'Bạn đã gửi yêu cầu xóa tài khoản đang chờ xử lý.',
        });
      }
    }

    const created = await SupportRequest.create({
      user_id: req.user.id,
      user_email: req.user.email,
      contact_email: contactEmail,
      user_name: req.user.display_name || req.user.email,
      type: normalizedType,
      title: title.trim(),
      message: message.trim(),
    });

    res.status(201).json({
      success: true,
      message:
        normalizedType === 'delete_account'
          ? 'Đã gửi yêu cầu xóa tài khoản tới quản trị viên.'
          : 'Đã gửi yêu cầu thành công.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
});

export default router;

