import { WalletError } from '../utils/walletWrite.js';
export const errorHandler = (err, req, res, next) => {
  if (err instanceof WalletError) {
    return res.status(400).json({ success: false, message: err.message });
  }
  console.error('API Error:', err);

  const statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  res.status(statusCode).json({
    success: false,
    message: err.message || 'Lỗi hệ thống máy chủ',
    stack: process.env.NODE_ENV === 'production' ? null : err.stack,
  });
};
