import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectDB } from './config/db.js';
import { seedDefaultCategories } from './utils/seedDefaultCategories.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/auth.js';
import accountRoutes from './routes/accounts.js';
import categoryRoutes from './routes/categories.js';
import transactionRoutes from './routes/transactions.js';
import householdRoutes from './routes/households.js';
import taskRoutes from './routes/tasks.js';
import adminRoutes from './routes/admin.js';
import debtRoutes from './routes/debts.js';
import requestRoutes from './routes/requests.js';
import planRoutes from './routes/plans.js';
import mongoose from 'mongoose';
import { syncMongoToSqlite } from './scripts/syncMongoToSqlite.js';
import { sqliteFallbackRouter } from './db/sqliteRouter.js';
import { SQLITE_DB_PATH } from './db/sqlite.js';

import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server/.env regardless of where the command is executed
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.get('/', (req, res) => {
  res.json({
    app: 'HomeFlow Backend API',
    status: 'running',
    version: '1.0.0',
    collections: [
      'profiles',
      'households',
      'household_members',
      'household_invitations',
      'accounts',
      'categories',
      'transactions',
      'transaction_transfers',
      'tasks',
    ],
  });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Helper: Kiểm tra xem server đang dùng MongoDB hay SQLite
const shouldUseSqlite = () => {
  return process.env.USE_LOCAL_SQLITE === 'true' || mongoose.connection.readyState !== 1;
};

// API kiểm tra trạng thái CSDL hiện tại (Online MongoDB hay Offline SQLite)
app.get('/api/db/status', (req, res) => {
  const isSqlite = shouldUseSqlite();
  res.json({
    mode: isSqlite ? 'sqlite_offline' : 'mongodb_online',
    current_database: isSqlite ? 'SQLite (CSDL Cục bộ dự phòng)' : 'MongoDB Atlas (Online Cloud)',
    sqlite_file: SQLITE_DB_PATH,
    mongodb_connected: mongoose.connection.readyState === 1,
    force_sqlite: process.env.USE_LOCAL_SQLITE === 'true',
  });
});

// API kích hoạt đồng bộ dữ liệu thật từ MongoDB sang SQLite theo yêu cầu
app.post('/api/db/sync', async (req, res) => {
  try {
    const stats = await syncMongoToSqlite();
    res.json({ success: true, message: 'Đồng bộ từ MongoDB Atlas sang SQLite thành công!', stats });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ROUTING DUAL-MODE: Nếu mất mạng / không kết nối được MongoDB -> Tự động chuyển sang SQLite Fallback Router
app.use('/api', (req, res, next) => {
  if (shouldUseSqlite()) {
    return sqliteFallbackRouter(req, res, next);
  }
  next();
});

// Feature APIs
app.use('/api/auth', authRoutes);
app.use('/api/accounts', accountRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/households', householdRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/debts', debtRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/plans', planRoutes);

// Error handling middleware
app.use(errorHandler);

// Start server
const startServer = async () => {
  const mongoConn = await connectDB();
  if (mongoConn) {
    await seedDefaultCategories();
    // Tự động đồng bộ bản sao lưu SQLite từ MongoDB khi server khởi động
    syncMongoToSqlite({ silent: true })
      .then(() => console.log(`💾 CSDL SQLite cục bộ dự phòng đã được cập nhật tự động từ MongoDB Atlas!`))
      .catch((err) => console.warn(`⚠️ Không thể tự động đồng bộ SQLite: ${err.message}`));
  } else {
    console.warn(`⚠️ Mất kết nối MongoDB Atlas -> Đã chuyển sang chế độ OFFLINE (SQLite Cục bộ: ${SQLITE_DB_PATH})`);
  }

  app.listen(PORT, () => {
    console.log(`🚀 Homeflow API Server is running on port ${PORT}`);
    console.log(`📡 URL: http://localhost:${PORT}`);
  });
};

startServer();
