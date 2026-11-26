import type { Transaction, HouseholdTask, ExpenseCategory, FamilyMember, Wallet, CategoryBudget, FamilyInvitation } from './types';

// Dữ liệu ứng dụng hiện tại lấy trực tiếp từ MongoDB Atlas, không sử dụng dữ liệu ảo
export const INITIAL_MEMBERS: FamilyMember[] = [];
export const INITIAL_WALLETS: Wallet[] = [];
export const INITIAL_TRANSACTIONS: Transaction[] = [];
export const INITIAL_BUDGET_LIMITS: CategoryBudget[] = [
  { id: 'b-dining', category: 'Ăn uống', limit: 3000000 },
  { id: 'b-shopping', category: 'Mua sắm', limit: 2000000 },
  { id: 'b-bills', category: 'Hóa đơn & Tiện ích', limit: 1500000 },
  { id: 'b-transport', category: 'Di chuyển & Xe cộ', limit: 1000000 },
  { id: 'b-health', category: 'Y tế & Sức khỏe', limit: 500000 },
  { id: 'b-education', category: 'Giáo dục', limit: 1000000 },
  { id: 'b-entertainment', category: 'Giải trí & Du lịch', limit: 1500000 },
  { id: 'b-other', category: 'Chi tiêu khác', limit: 1000000 },
];
export const INITIAL_INVITATIONS: FamilyInvitation[] = [];
export const INITIAL_TASKS: HouseholdTask[] = [];
export const MONTHLY_EXPENSES: ExpenseCategory[] = [];
export const WEEKLY_EXPENSES: ExpenseCategory[] = [];
