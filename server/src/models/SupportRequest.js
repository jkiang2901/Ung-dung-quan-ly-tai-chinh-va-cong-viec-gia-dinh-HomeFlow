import mongoose from 'mongoose';
import crypto from 'crypto';

const supportRequestSchema = new mongoose.Schema(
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
    user_email: {
      type: String,
      required: true,
      trim: true,
    },
    contact_email: {
      type: String,
      default: '',
      trim: true,
    },
    user_name: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ['delete_account', 'support', 'feature', 'other'],
      default: 'support',
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Tiêu đề yêu cầu là bắt buộc'],
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: [true, 'Nội dung yêu cầu là bắt buộc'],
      trim: true,
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'approved', 'rejected', 'resolved'],
      default: 'pending',
      index: true,
    },
    admin_note: {
      type: String,
      default: '',
      trim: true,
    },
    resolved_by: {
      type: String,
      default: null,
    },
    resolved_at: {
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

export const SupportRequest = mongoose.model('SupportRequest', supportRequestSchema, 'support_requests');

