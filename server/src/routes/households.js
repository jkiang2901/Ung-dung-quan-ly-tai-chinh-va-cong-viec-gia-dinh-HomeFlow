import express from 'express';
import crypto from 'crypto';
import { Household } from '../models/Household.js';
import { HouseholdMember } from '../models/HouseholdMember.js';
import { HouseholdInvitation } from '../models/HouseholdInvitation.js';
import { Profile } from '../models/Profile.js';
import { Account } from '../models/Account.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

const invitationFailure = async (invitation) => {
  if (!invitation) {
    return { status: 404, message: 'Lời mời không hợp lệ hoặc đã hết hiệu lực.' };
  }
  if (invitation.status === 'cancelled') {
    return { status: 410, message: 'Lời mời đã bị thu hồi.' };
  }
  if (invitation.status === 'rejected') {
    return { status: 410, message: 'Lời mời đã bị từ chối.' };
  }
  if (invitation.status === 'accepted') {
    return { status: 409, message: 'Lời mời này đã được chấp nhận trước đó.' };
  }
  if (invitation.status === 'expired' || invitation.expires_at < new Date()) {
    if (invitation.status !== 'expired') {
      invitation.status = 'expired';
      await invitation.save();
    }
    return { status: 410, message: 'Lời mời đã hết hạn.' };
  }
  if (invitation.status !== 'pending') {
    return { status: 404, message: 'Lời mời không hợp lệ hoặc đã hết hiệu lực.' };
  }
  return null;
};

const inviteeMismatch = (invitation, user) => {
  const invitedEmail = (invitation.invited_email || '').toLowerCase().trim();
  if (!invitedEmail) return null;
  if (invitedEmail !== user.email.toLowerCase()) {
    return { status: 403, message: 'Lời mời này được gửi cho một email khác.' };
  }
  return null;
};

const presentInvitation = async (invitation) => {
  const household = await Household.findOne({ id: invitation.household_id });
  const inviter = await Profile.findOne({ id: invitation.invited_by });
  const membersCount = await HouseholdMember.countDocuments({
    household_id: invitation.household_id,
    status: 'active',
  });
  return {
    invitation_id: invitation.id,
    household_id: invitation.household_id,
    household_name: household?.name || 'Gia đình',
    currency: household?.currency || 'VND',
    members_count: membersCount,
    invited_by_name: inviter?.display_name || 'Chủ hộ',
    invited_email: invitation.invited_email || '',
    role: invitation.role,
    role_label:
      invitation.role === 'admin'
        ? 'Quản trị viên'
        : invitation.role === 'viewer'
        ? 'Trẻ Em (Chỉ xem)'
        : 'Thành Viên Gia Đình',
    expires_at: invitation.expires_at,
    created_at: invitation.created_at,
  };
};

// @route   GET /api/households
// @desc    Lấy danh sách các gia đình user đang tham gia
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const memberships = await HouseholdMember.find({
      user_id: req.user.id,
      status: 'active',
    }).sort({ joined_at: -1 });

    const householdIds = memberships.map((m) => m.household_id);
    const households = await Household.find({ id: { $in: householdIds } });
    const householdById = new Map(households.map((hh) => [hh.id, hh]));

    const result = memberships
      .map((mem) => {
        const hh = householdById.get(mem.household_id);
        if (!hh) return null;
        return {
          ...hh.toJSON(),
          my_role: mem.role || 'member',
          joined_at: mem.joined_at,
        };
      })
      .filter(Boolean);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

// @route   POST /api/households
// @desc    Tạo gia đình mới (Người tạo tự động là 'owner' trong household_members)
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { name, currency } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Tên gia đình là bắt buộc.',
      });
    }

    const newHousehold = await Household.create({
      name: name.trim(),
      created_by: req.user.id,
      currency: currency || 'VND',
    });

    // Thêm người tạo vào household_members với role 'owner'
    await HouseholdMember.create({
      household_id: newHousehold.id,
      user_id: req.user.id,
      role: 'owner',
      status: 'active',
    });

    // Tạo sẵn ví Quỹ gia đình chung trong collection accounts
    await Account.create({
      name: 'Quỹ gia đình chung',
      type: 'bank',
      initial_balance: 0,
      currency: currency || 'VND',
      household_id: newHousehold.id,
      owner_user_id: null,
    });

    res.status(201).json({
      success: true,
      message: 'Tạo gia đình thành công.',
      data: newHousehold,
    });
  } catch (error) {
    next(error);
  }
});

// @route   GET /api/households/:id/members
// @desc    Lấy danh sách thành viên trong gia đình
router.get('/:id/members', requireAuth, async (req, res, next) => {
  try {
    const householdId = req.params.id;

    // Kiểm tra quyền truy cập
    const isMember = await HouseholdMember.exists({
      household_id: householdId,
      user_id: req.user.id,
      status: 'active',
    });

    if (!isMember) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không phải là thành viên của gia đình này.',
      });
    }

    const members = await HouseholdMember.find({
      household_id: householdId,
      status: 'active',
    });

    const userIds = members.map((m) => m.user_id);
    const profiles = await Profile.find({ id: { $in: userIds } });

    const result = members.map((m) => {
      const prof = profiles.find((p) => p.id === m.user_id);
      return {
        ...m.toJSON(),
        display_name: prof?.display_name || 'Thành viên',
        avatar_url: prof?.avatar_url || null,
        email: prof?.email || null,
      };
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

// @route   POST /api/households/:id/invitations
// @desc    Mời thành viên qua email hoặc tạo link mời (Chỉ owner hoặc admin mới được mời)
router.post('/:id/invitations', requireAuth, async (req, res, next) => {
  try {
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

    // Kiểm tra quyền mời: Phải là owner hoặc admin
    let myMembership = await HouseholdMember.findOne({
      household_id: householdId,
      user_id: req.user.id,
      status: 'active',
    });

    // Nếu không tìm thấy membership theo householdId truyền vào (ví dụ 'default-household' hoặc id rỗng),
    // tự động tìm household mà user này đang là owner hoặc admin
    if (!myMembership) {
      myMembership = await HouseholdMember.findOne({
        user_id: req.user.id,
        role: { $in: ['owner', 'admin'] },
        status: 'active',
      });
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

    const assignedRole = ['admin', 'viewer'].includes(role) ? role : 'member';

    // Nếu là mã mời trực tiếp trên app (không có email): giữ nguyên mã còn hiệu lực (60s kiểu Steam Guard)
    if (!targetEmail) {
      const now = new Date();
      const maxSteamGuardExpiry = new Date(now.getTime() + 65 * 1000);
      const activeCodeInvite = await HouseholdInvitation.findOne({
        household_id: householdId,
        invited_email: '',
        status: 'pending',
        expires_at: { $gt: now, $lte: maxSteamGuardExpiry },
      }).sort({ created_at: -1 });

      if (activeCodeInvite && activeCodeInvite.invite_code) {
        return res.status(200).json({
          success: true,
          message: 'Mã mời gia đình đang còn hiệu lực.',
          invite_token: activeCodeInvite.invite_code,
          invite_code: activeCodeInvite.invite_code,
          expires_at: activeCodeInvite.expires_at,
          ttl_seconds: 60,
          data: activeCodeInvite,
        });
      }

      // Đánh dấu các mã cũ đã hết hạn trước khi tạo mã mới
      await HouseholdInvitation.updateMany(
        { household_id: householdId, invited_email: '', status: 'pending' },
        { $set: { status: 'expired' } }
      );
    }

    const token = crypto.randomBytes(32).toString('hex');
    const token_hash = crypto.createHash('sha256').update(token).digest('hex');
    const invite_code = `HF${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const expiresAt = targetEmail
      ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      : new Date(Date.now() + 60 * 1000); // 60 giây kiểu Steam Guard cho mã mời trực tiếp

    if (targetEmail) {
      if (targetEmail === req.user.email.toLowerCase()) {
        return res.status(400).json({
          success: false,
          message: 'Bạn không thể tự gửi lời mời cho chính mình.',
        });
      }

      const targetProfile = await Profile.findOne({ email: targetEmail });
      if (targetProfile) {
        const alreadyMember = await HouseholdMember.findOne({
          household_id: householdId,
          user_id: targetProfile.id,
          status: 'active',
        });
        if (alreadyMember) {
          return res.status(409).json({
            success: false,
            message: 'Email này đã là thành viên trong gia đình hiện tại.',
          });
        }
      }

      const duplicate = await HouseholdInvitation.findOne({
        household_id: householdId,
        invited_email: targetEmail,
        status: 'pending',
      });
      if (duplicate) {
        if (duplicate.expires_at < new Date()) {
          duplicate.status = 'expired';
          await duplicate.save();
        } else {
          return res.status(409).json({
            success: false,
            message: 'Đã có lời mời đang chờ phản hồi cho email này.',
          });
        }
      }
    }

    const invitation = await HouseholdInvitation.create({
      household_id: householdId,
      invited_email: targetEmail,
      invited_by: req.user.id,
      role: assignedRole,
      token_hash,
      invite_code,
      expires_at: expiresAt,
    });

    res.status(201).json({
      success: true,
      message: targetEmail ? 'Đã gửi lời mời thành công.' : 'Đã tạo mã mời gia đình mới (hiệu lực 60 giây).',
      invite_token: targetEmail ? token : invite_code,
      invite_code,
      expires_at: expiresAt,
      ttl_seconds: targetEmail ? 7 * 24 * 3600 : 60,
      data: invitation,
    });
  } catch (error) {
    next(error);
  }
});

// @route   PATCH /api/households/:id
// @desc    Cập nhật tên/đơn vị tiền tệ gia đình (chỉ owner/admin)
router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const householdId = req.params.id;
    const { name, currency } = req.body;

    const myMembership = await HouseholdMember.findOne({
      household_id: householdId,
      user_id: req.user.id,
      status: 'active',
    });

    if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
      return res.status(403).json({
        success: false,
        message: 'Chỉ chủ hộ hoặc quản trị viên mới có thể chỉnh sửa thông tin gia đình.',
      });
    }

    const household = await Household.findOne({ id: householdId });
    if (!household) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy gia đình.' });
    }

    if (name) household.name = name.trim();
    if (currency) household.currency = currency;
    await household.save();

    res.json({ success: true, message: 'Cập nhật gia đình thành công.', data: household });
  } catch (error) {
    next(error);
  }
});

// @route   DELETE /api/households/:id
// @desc    Xóa gia đình (chỉ owner)
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const householdId = req.params.id;

    const myMembership = await HouseholdMember.findOne({
      household_id: householdId,
      user_id: req.user.id,
      status: 'active',
    });

    if (!myMembership || myMembership.role !== 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Chỉ chủ hộ (owner) mới có thể xóa gia đình.',
      });
    }

    await Household.deleteOne({ id: householdId });
    await HouseholdMember.deleteMany({ household_id: householdId });
    await HouseholdInvitation.deleteMany({ household_id: householdId });

    res.json({ success: true, message: 'Đã xóa gia đình thành công.' });
  } catch (error) {
    next(error);
  }
});

// @route   PATCH /api/households/:id/members/:userId/role
// @desc    Thay đổi quyền thành viên (owner -> admin/member, admin -> member)
router.patch('/:id/members/:userId/role', requireAuth, async (req, res, next) => {
  try {
    const { id: householdId, userId } = req.params;
    const { role } = req.body;

    if (!['admin', 'member'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Quyền không hợp lệ. Chỉ chấp nhận 'admin' hoặc 'member'.",
      });
    }

    // Kiểm tra người thực hiện phải là owner hoặc admin
    const myMembership = await HouseholdMember.findOne({
      household_id: householdId,
      user_id: req.user.id,
      status: 'active',
    });

    if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có quyền thay đổi quyền thành viên.',
      });
    }

    // Admin chỉ có thể set role='member', không thể set role='admin'
    if (myMembership.role === 'admin' && role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Quản trị viên (admin) không thể cấp quyền admin cho người khác.',
      });
    }

    const targetMember = await HouseholdMember.findOne({
      household_id: householdId,
      user_id: userId,
      status: 'active',
    });

    if (!targetMember) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thành viên.' });
    }

    if (targetMember.role === 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Không thể thay đổi quyền của chủ hộ (owner).',
      });
    }

    targetMember.role = role;
    await targetMember.save();

    res.json({
      success: true,
      message: `Đã cập nhật quyền thành viên thành '${role}'.`,
      data: targetMember,
    });
  } catch (error) {
    next(error);
  }
});

// @route   DELETE /api/households/:id/members/:userId
// @desc    Xóa thành viên khỏi gia đình (owner/admin kick, hoặc tự rời)
router.delete('/:id/members/:userId', requireAuth, async (req, res, next) => {
  try {
    const { id: householdId, userId } = req.params;

    const myMembership = await HouseholdMember.findOne({
      household_id: householdId,
      user_id: req.user.id,
      status: 'active',
    });

    if (!myMembership) {
      return res.status(403).json({ success: false, message: 'Bạn không phải thành viên gia đình này.' });
    }

    const isSelf = req.user.id === userId;
    const isOwnerOrAdmin = ['owner', 'admin'].includes(myMembership.role);

    // Chỉ cho phép: tự rời hoặc owner/admin kick người khác
    if (!isSelf && !isOwnerOrAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có quyền xóa thành viên này.',
      });
    }

    const targetMember = await HouseholdMember.findOne({
      household_id: householdId,
      user_id: userId,
      status: 'active',
    });

    if (!targetMember) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thành viên.' });
    }

    // Không cho phép xóa owner (trừ khi tự rời với tư cách owner)
    if (targetMember.role === 'owner' && !isSelf) {
      return res.status(403).json({
        success: false,
        message: 'Không thể xóa chủ hộ (owner) khỏi gia đình.',
      });
    }

    targetMember.status = isSelf ? 'left' : 'removed';
    await targetMember.save();

    res.json({
      success: true,
      message: isSelf ? 'Bạn đã rời gia đình.' : 'Đã xóa thành viên khỏi gia đình.',
    });
  } catch (error) {
    next(error);
  }
});

// @route   GET /api/households/invitations/:token/info
// @desc    Lấy thông tin lời mời để người nhận xem trước khi xác nhận đồng ý tham gia
router.get('/invitations/:token/info', async (req, res, next) => {
  try {
    const rawParam = String(req.params.token || '').trim();
    if (!rawParam) {
      return res.status(400).json({ success: false, message: 'Vui lòng cung cấp mã hoặc token lời mời.' });
    }

    const token_hash = crypto.createHash('sha256').update(rawParam).digest('hex');
    const invitation = await HouseholdInvitation.findOne({
      $or: [{ token_hash }, { invite_code: rawParam.toUpperCase() }],
    });

    const failure = await invitationFailure(invitation);
    if (failure) {
      return res.status(failure.status).json({ success: false, message: failure.message });
    }

    const household = await Household.findOne({ id: invitation.household_id });
    if (!household) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông tin gia đình tương ứng.' });
    }

    res.json({
      success: true,
      data: await presentInvitation(invitation),
    });
  } catch (error) {
    next(error);
  }
});

// @route   POST /api/households/invitations/accept
// @desc    Chấp nhận lời mời vào gia đình qua token
router.post('/invitations/accept', requireAuth, async (req, res, next) => {
  try {
    const { token, code, invitation_id } = req.body;
    let rawInput = String(token || code || '').trim();

    if (!invitation_id && !rawInput) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập mã mời hoặc link mời gia đình.' });
    }

    let invitation = null;
    if (invitation_id) {
      invitation = await HouseholdInvitation.findOne({ id: invitation_id });
    } else {
      // Hỗ trợ nếu người dùng dán nguyên URL mời (?invite=...)
      const inviteMatch = rawInput.match(/[?&](?:invite|token)=([^&#]+)/i);
      if (inviteMatch && inviteMatch[1]) {
        rawInput = decodeURIComponent(inviteMatch[1]).trim();
      }
      const token_hash = crypto.createHash('sha256').update(rawInput).digest('hex');
      invitation = await HouseholdInvitation.findOne({
        $or: [{ token_hash }, { invite_code: rawInput.toUpperCase() }],
      });
    }

    const failure = await invitationFailure(invitation);
    if (failure) {
      return res.status(failure.status).json({ success: false, message: failure.message });
    }

    const mismatch = inviteeMismatch(invitation, req.user);
    if (mismatch) {
      return res.status(mismatch.status).json({ success: false, message: mismatch.message });
    }

    // Kiểm tra user đã là thành viên chưa
    const existing = await HouseholdMember.findOne({
      household_id: invitation.household_id,
      user_id: req.user.id,
    });

    if (existing && existing.status === 'active') {
      return res.status(409).json({ success: false, message: 'Bạn đã là thành viên của gia đình này.' });
    }

    if (existing) {
      existing.status = 'active';
      existing.role = invitation.role;
      existing.joined_at = new Date();
      await existing.save();
    } else {
      await HouseholdMember.create({
        household_id: invitation.household_id,
        user_id: req.user.id,
        role: invitation.role,
        status: 'active',
      });
    }

    invitation.status = 'accepted';
    invitation.accepted_at = new Date();
    await invitation.save();

    res.json({
      success: true,
      message: 'Đã tham gia gia đình thành công.',
      household_id: invitation.household_id,
    });
  } catch (error) {
    next(error);
  }
});

// @route   GET /api/households/:id/invitations
// @desc    Lấy danh sách lời mời đang chờ (owner/admin xem)
router.get('/:id/invitations', requireAuth, async (req, res, next) => {
  try {
    const householdId = req.params.id;

    const myMembership = await HouseholdMember.findOne({
      household_id: householdId,
      user_id: req.user.id,
      status: 'active',
    });

    if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xem danh sách lời mời.' });
    }

    const invitations = await HouseholdInvitation.find({
      household_id: householdId,
      status: { $in: ['pending', 'accepted', 'rejected', 'cancelled', 'expired'] },
    }).sort({ created_at: -1 });

    const now = new Date();
    const visible = [];
    for (const inv of invitations) {
      if (inv.status === 'pending' && inv.expires_at < now) {
        inv.status = 'expired';
        await inv.save();
      }
      visible.push(inv);
    }

    res.json({ success: true, data: visible });
  } catch (error) {
    next(error);
  }
});

// @route   DELETE /api/households/:id/invitations/:invitationId
// @desc    Hủy lời mời (owner/admin)
router.delete('/:id/invitations/:invitationId', requireAuth, async (req, res, next) => {
  try {
    const { id: householdId, invitationId } = req.params;

    const myMembership = await HouseholdMember.findOne({
      household_id: householdId,
      user_id: req.user.id,
      status: 'active',
    });

    if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền hủy lời mời.' });
    }

    const invitation = await HouseholdInvitation.findOne({ id: invitationId, household_id: householdId });
    if (!invitation) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy lời mời.' });
    }

    if (invitation.status === 'accepted') {
      return res.status(409).json({
        success: false,
        message: 'Không thể thu hồi lời mời đã được chấp nhận.',
      });
    }

    invitation.status = 'cancelled';
    await invitation.save();

    res.json({ success: true, message: 'Đã hủy lời mời.' });
  } catch (error) {
    next(error);
  }
});

// @route   GET /api/households/invitations/mine
// @desc    Lời mời email đang chờ của tài khoản đang đăng nhập
router.get('/invitations/mine', requireAuth, async (req, res, next) => {
  try {
    const email = req.user.email.toLowerCase();
    const memberships = await HouseholdMember.find({
      user_id: req.user.id,
      status: 'active',
    });
    const joinedHouseholdIds = new Set(memberships.map((m) => m.household_id));

    const invitations = await HouseholdInvitation.find({
      invited_email: email,
      status: 'pending',
    }).sort({ created_at: -1 });

    const visible = [];
    for (const invitation of invitations) {
      if (joinedHouseholdIds.has(invitation.household_id)) continue;
      if (invitation.expires_at < new Date()) {
        invitation.status = 'expired';
        await invitation.save();
        continue;
      }
      visible.push(await presentInvitation(invitation));
    }

    res.json({ success: true, data: visible });
  } catch (error) {
    next(error);
  }
});

// @route   POST /api/households/invitations/reject
// @desc    Người được mời qua email từ chối lời mời
router.post('/invitations/reject', requireAuth, async (req, res, next) => {
  try {
    const { token, invitation_id } = req.body;
    if (!token && !invitation_id) {
      return res.status(400).json({ success: false, message: 'Vui lòng cung cấp lời mời cần từ chối.' });
    }

    const invitation = invitation_id
      ? await HouseholdInvitation.findOne({ id: invitation_id })
      : await HouseholdInvitation.findOne({
          token_hash: crypto.createHash('sha256').update(token).digest('hex'),
        });

    const failure = await invitationFailure(invitation);
    if (failure) {
      return res.status(failure.status).json({ success: false, message: failure.message });
    }

    const invitedEmail = (invitation.invited_email || '').toLowerCase().trim();
    if (!invitedEmail) {
      return res.status(400).json({
        success: false,
        message: 'Lời mời qua liên kết chỉ cần đóng hộp thoại. Liên kết vẫn dùng được cho đến khi có người tham gia hoặc chủ hộ thu hồi.',
      });
    }
    if (invitedEmail !== req.user.email.toLowerCase()) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không phải người nhận lời mời này.',
      });
    }

    invitation.status = 'rejected';
    await invitation.save();

    res.json({ success: true, message: 'Đã từ chối lời mời.' });
  } catch (error) {
    next(error);
  }
});

export default router;

