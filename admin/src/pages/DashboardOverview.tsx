import React from 'react';
import {
  Users,
  MessageSquareMore,
  Activity,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { StatCard } from '../components/common/StatCard';
import { Link } from 'react-router-dom';
import { adminApi, type AdminOverview } from '../services/api';
import { AdminDataMessage, useAdminData } from '../services/useAdminData';

export const DashboardOverview: React.FC = () => {
  const { data: dashboard, loading, error } = useAdminData<AdminOverview>(
    () => adminApi.overview(),
    {
      stats: {
        users: 0,
        totalRegisteredUsers: 0,
        households: 0,
        accounts: 0,
        transactions: 0,
        monthlyIncome: 0,
        monthlyExpense: 0,
        debts: 0,
        overdueDebts: 0,
        tasks: 0,
        completedTasks: 0,
        pendingRequests: 0,
      },
      monthlyCashFlow: [],
      userGrowth: [],
      trafficLast7Days: [],
    }
  );

  const stats = dashboard.stats;
  const trafficData = dashboard.trafficLast7Days || [];

  return (
    <div className="space-y-6 animate-fadeIn">
      <AdminDataMessage loading={loading} error={error} />

      {/* Minimal Header Banner */}
      <div className="rounded-2xl bg-slate-900 p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">
            Lưu lượng sử dụng hệ thống
          </h2>
        </div>

        <Link
          to="/requests"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300 transition-colors self-start sm:self-auto"
        >
          <MessageSquareMore className="w-4 h-4" />
          <span>Yêu cầu chờ xử lý ({stats.pendingRequests || 0})</span>
        </Link>
      </div>

      {/* 3 Clean Stat Cards (no cramped taglines) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Tổng người dùng trong app"
          value={(stats.totalRegisteredUsers || 0).toLocaleString('vi-VN')}
          icon={Users}
          iconBgColor="bg-slate-100"
          iconColor="text-slate-700"
        />
        <StatCard
          title="Người dùng dịch vụ"
          value={stats.users.toLocaleString('vi-VN')}
          icon={Activity}
          iconBgColor="bg-blue-50"
          iconColor="text-blue-600"
        />
        <StatCard
          title="Yêu cầu chờ xử lý"
          value={(stats.pendingRequests || 0).toLocaleString('vi-VN')}
          icon={MessageSquareMore}
          iconBgColor="bg-amber-50"
          iconColor="text-amber-600"
        />
      </div>

      {/* Charts Section: Daily Active User Traffic & Monthly Service User Growth */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left (2 cols): 7-Day Active User Traffic */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600" />
              Lưu lượng người dùng hoạt động (7 ngày qua)
            </h3>
          </div>

          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trafficData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <defs>
                  <linearGradient id="activeUsersGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '10px',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="activeUsers"
                  name="Người dùng hoạt động"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#activeUsersGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right (1 col): Service User Growth by Month */}
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="pb-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Tăng trưởng người dùng theo tháng</h3>
          </div>

          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dashboard.userGrowth} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderRadius: '10px', color: '#fff', fontSize: '12px' }}
                />
                <Bar dataKey="users" name="Người dùng dịch vụ" fill="#3b82f6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
