import mongoose from 'mongoose';
import crypto from 'crypto';

const spendingPlanSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      default: () => crypto.randomUUID(),
      unique: true,
      index: true,
    },
    user_id: {
      type: String,
      required: true,
      ref: 'Profile',
      index: true,
    },
    household_id: {
      type: String,
      default: null,
      ref: 'Household',
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Tên kế hoạch chi tiêu là bắt buộc'],
      trim: true,
    },
    amount: {
      type: Number,
      required: [true, 'Số tiền dự kiến là bắt buộc'],
      min: [1, 'Số tiền phải lớn hơn 0'],
    },
    category: {
      type: String,
      default: 'Hóa đơn & Tiện ích',
      trim: true,
    },
    wallet_id: {
      type: String,
      default: null,
      ref: 'Account',
    },
    wallet_name: {
      type: String,
      default: '',
      trim: true,
    },
    frequency: {
      type: String,
      enum: ['monthly', 'weekly', 'yearly', 'once'],
      default: 'monthly',
    },
    next_due_date: {
      type: Date,
      required: true,
    },
    note: {
      type: String,
      default: '',
      trim: true,
    },
    is_active: {
      type: Boolean,
      default: true,
    },
    last_paid_at: {
      type: Date,
      default: null,
    },
    created_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
    toJSON: {
      transform: (doc, ret) => {
        delete ret._id;
        return ret;
      },
    },
  }
);

export const SpendingPlan = mongoose.model('SpendingPlan', spendingPlanSchema, 'spending_plans');

