import type { DebtItem, HouseholdItem, TaskItem, TransactionItem, UserItem } from '../types';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const TOKEN_KEY = 'homeflow_admin_token';

export interface AdminUser {
  id: string;
  email: string;
  display_name: string;
}

export interface AdminOverview {
  stats: {
    users: number;
    totalRegisteredUsers?: number;
    households: number;
    accounts: number;
    transactions: number;
    monthlyIncome: number;
    monthlyExpense: number;
    debts: number;
    overdueDebts: number;
    tasks: number;
    completedTasks: number;
    pendingRequests?: number;
  };
  monthlyCashFlow: Array<{ month: string; income: number; expense: number }>;
  userGrowth: Array<{ month: string; users: number }>;
  trafficLast7Days?: Array<{ date: string; activeUsers: number; transactions: number }>;
}

export interface AdminReport {
  monthlyCashFlow: Array<{ month: string; income: number; expense: number; net: number }>;
  userGrowth: Array<{ month: string; users: number }>;
  categoryExpenses: Array<{ name: string; value: number; color: string }>;
  taskCompletion: Array<{ name: string; value: number; color: string }>;
  summary: { income: number; expense: number; netSavings: number; completedTasks: number; totalTasks: number; rewards: number };
}

export interface AdminSettingsData {
  general?: { systemName?: string; supportEmail?: string; currency?: string; timezone?: string; language?: string };
  security?: { twoFactorAuth?: boolean; sessionTimeout?: string; maxLoginAttempts?: string; ipWhitelist?: string };
  notifications?: { emailAlerts?: boolean; pushNotification?: boolean; unusualTxAlert?: boolean };
}

export interface AdminNotification {
  id: string;
  type: 'user' | 'debt' | 'task';
  title: string;
  description: string;
  createdAt: string;
}

export interface AdminSearchResult {
  id: string;
  label: string;
  detail: string;
  path: string;
}

export const getAdminToken = () => window.localStorage.getItem(TOKEN_KEY);
export const setAdminToken = (token: string) => window.localStorage.setItem(TOKEN_KEY, token);
export const clearAdminToken = () => window.localStorage.removeItem(TOKEN_KEY);

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getAdminToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new Error(`Không kết nối được API tại ${API_URL}. Hãy kiểm tra server và VITE_API_URL.`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    const body = contentType.includes('application/json') ? await response.json() : null;
    if (response.status === 401) {
      clearAdminToken();
      window.dispatchEvent(new Event('homeflow-admin-unauthorized'));
    }
    throw new Error(body?.message || `Yêu cầu thất bại (${response.status}).`);
  }
  if (contentType.includes('application/json')) return response.json() as Promise<T>;
  return response as T;
}

export const adminApi = {
  login: async (email: string, password: string) => {
    const result = await request<{ token: string; user: AdminUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAdminToken(result.token);
    try {
      const admin = await request<{ user: AdminUser }>('/admin/me');
      return admin.user;
    } catch (error) {
      clearAdminToken();
      throw error;
    }
  },
  me: () => request<{ success: boolean; user: AdminUser }>('/admin/me'),
  health: () => request<{ status: string }>('/health'),
  overview: () => request<AdminOverview>('/admin/overview'),
  requests: () => request<{ requests: any[] }>('/admin/requests'),
  updateRequest: (id: string, body: { status: string; adminNote?: string }) =>
    request<{ success: boolean; request: any }>(`/admin/requests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  settings: () => request<{ settings: AdminSettingsData }>('/admin/settings'),
  saveSettings: (settings: AdminSettingsData) => request<{ settings: AdminSettingsData }>('/admin/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  notifications: () => request<{ notifications: AdminNotification[] }>('/admin/notifications'),
};

export const formatAdminDate = (value?: string) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN');
};
