export type RoleType = 'OWNER' | 'MEMBER';

export const ROLE_LABELS: Record<RoleType, string> = {
  OWNER: 'Chủ Hộ Gia Đình',
  MEMBER: 'Thành Viên Gia Đình',
};

export const getRoleLabel = (role: RoleType): string => {
  return ROLE_LABELS[role] || 'Thành Viên Gia Đình';
};


export type WalletType = 'Tiền mặt' | 'Ngân hàng' | 'Ví điện tử' | 'Tiết kiệm' | 'Khác' | 'Quỹ chung';

export interface Wallet {
  id: string;
  name: string;
  type: WalletType;
  balance: number;
  initialBalance: number;
  ownerId?: string;
  ownerName: string;
  icon?: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type TransactionType = 'expense' | 'income' | 'transfer' | 'contribution';

export interface Transaction {
  id: string;
  title: string;
  user: string;
  userId?: string;
  time: string;
  date?: string;
  amount: number;
  type: TransactionType;
  category: string;
  iconType?: 'shopping' | 'salary' | 'baby' | 'bills' | 'general' | 'transfer' | 'deposit';
  sourceWalletId?: string;
  sourceWalletName?: string;
  destinationWalletId?: string;
  destinationWalletName?: string;
  note?: string;
}

export interface HouseholdTask {
  id: string;
  title: string;
  time?: string;
  dueDate?: string;
  amount?: number;
  assignedTo: string;
  assignedToUserId?: string;
  avatarUrl?: string;
  tag: string;
  priority?: boolean;
  completed: boolean;
}

export type DebtType = 'lend' | 'borrow'; // 'lend': Cho vay (Cần thu), 'borrow': Đi vay (Phải trả)
export type DebtStatus = 'pending' | 'partial' | 'completed'; // 'pending': Chưa trả, 'partial': Trả một phần, 'completed': Đã hoàn thành

export interface DebtPayment {
  id: string;
  amount: number;
  date: string;
  note?: string;
  walletId?: string;
}

export interface DebtItem {
  id: string;
  type: DebtType;
  personName: string;
  phoneNumber?: string;
  amount: number;
  paidAmount: number;
  remainingAmount: number;
  startDate: string;
  dueDate?: string;
  note?: string;
  status: DebtStatus;
  walletId?: string;
  walletName?: string;
  payments?: DebtPayment[];
  createdAt?: string;
  updatedAt?: string;
}

export interface ExpenseCategory {
  name: string;
  percentage: number;
  amount: number;
  color: string;
}

export interface FamilyMember {
  id: string;
  name: string;
  email?: string;
  role: RoleType;
  roleLabel: string;
  avatar: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: RoleType;
  roleLabel?: string;
  avatar: string;
  personalBalance: number;
  timezone?: string;
}

export interface FamilyInvitation {
  id: string;
  email: string;
  role: RoleType;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'expired';
  createdAt: string;
  invitedBy: string;
}

export interface CategoryBudget {
  id: string;
  category: string;
  limit: number;
}

export type ThemeColor = 'green' | 'blue' | 'orange' | 'purple';

export interface UserPreferences {
  hideBalanceDefault: boolean;
  defaultWalletId?: string;
  themeColor: ThemeColor;
  currency: 'VND' | 'USD';
  notifyDailyTasks: boolean;
  taskFilterMyOnly: boolean;
  budgetAlerts: boolean;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  hideBalanceDefault: false,
  themeColor: 'green',
  currency: 'VND',
  notifyDailyTasks: true,
  taskFilterMyOnly: false,
  budgetAlerts: true,
};


