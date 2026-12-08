import React from 'react';
import {
  Users,
  Home,
  Wallet,
  ArrowLeftRight,
  CheckSquare,
  MessageSquareMore,
  Calendar,
  Sparkles,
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
  Legend,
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
    <div className="space-y-8 animate-fadeIn">
      <AdminDataMessage loading={loading} error={error} />

      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-900 p-8 text-white shadow-xl">
        <div className="absolute right-0 top-0 -mt-10 -mr-10 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-300 text-xs font-semibold mb-4">
              <Sparkles className="w-3.5 h-3.5 text-blue-300" />
              <span>Thống kê lưu lượng sử dụng HomeFlow</span>
            </div>
            <h2 className="text-3xl font-extrabold tracking-tight">
              Tổng quan lưu lượng hệ thống
            </h2>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Chỉ thống kê người dùng thực sự sử dụng dịch vụ (không tính tài khoản quản trị):{' '}
              <strong className="text-white">{stats.users.toLocaleString('vi-VN')} người dùng dịch vụ</strong> trên{' '}
              <strong className="text-white">{stats.households.toLocaleString('vi-VN')} hộ gia đình</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/requests"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300 transition-colors shadow-sm"
            >
              <MessageSquareMore className="w-4 h-4" />
              <span>Yêu cầu chờ xử lý ({stats.pendingRequests || 0})</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 6 Usage Stat Cards (Aggregate only, no personal user info) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          title="Người dùng dịch vụ"
          value={stats.users.toLocaleString('vi-VN')}
          change="Đang sử dụng thực tế"
          isPositive={true}
          icon={Users}
          iconBgColor="bg-blue-50"
          iconColor="text-blue-600"
        />
        <StatCard
          title="Hộ gia đình"
          value={stats.households.toLocaleString('vi-VN')}
          change="Đang hoạt động"
          isPositive={true}
          icon={Home}
          iconBgColor="bg-teal-50"
          iconColor="text-teal-600"
        />
        <StatCard
          title="Tổng số ví"
          value={stats.accounts.toLocaleString('vi-VN')}
          change="Ví đang kích hoạt"
          isPositive={true}
          icon={Wallet}
          iconBgColor="bg-emerald-50"
          iconColor="text-emerald-600"
        />
        <StatCard
          title="Lưu lượng giao dịch"
          value={stats.transactions.toLocaleString('vi-VN')}
          change="Tổng lượt ghi nhận"
          isPositive={true}
          icon={ArrowLeftRight}
          iconBgColor="bg-purple-50"
          iconColor="text-purple-600"
        />
        <StatCard
          title="Việc nhà hệ thống"
          value={`${stats.completedTasks}/${stats.tasks}`}
          change="Đã hoàn thành"
          isPositive={true}
          icon={CheckSquare}
          iconBgColor="bg-indigo-50"
          iconColor="text-indigo-600"
        />
        <StatCard
          title="Yêu cầu khách hàng"
          value={(stats.pendingRequests || 0).toLocaleString('vi-VN')}
          change="Đang chờ xử lý"
          isPositive={(stats.pendingRequests || 0) === 0}
          icon={MessageSquareMore}
          iconBgColor="bg-amber-50"
          iconColor="text-amber-600"
        />
      </div>

      {/* Charts Section: Daily Traffic & Active Service User Growth */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left (2 cols): 7-Day Usage Traffic */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-100 gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600" />
                Lưu Lượng Sử Dụng Dịch Vụ (7 ngày gần nhất)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Thống kê số người dùng hoạt động và lượt giao dịch theo ngày (ẩn thông tin cá nhân)
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
              <Calendar className="w-3.5 h-3.5" /> 7 ngày qua
            </span>
          </div>

          <div className="mt-6 h-76 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trafficData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="activeUsersGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="txTrafficGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '12px',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Legend iconType="circle" wrapperStyle={{ paddingTop: '15px' }} />
                <Area
                  type="monotone"
                  dataKey="activeUsers"
                  name="Người dùng hoạt động"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#activeUsersGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="transactions"
                  name="Lượt giao dịch"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#txTrafficGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right (1 col): Service User Growth by Month */}
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Tăng Trưởng Người Dùng Dịch Vụ</h3>
                <p className="text-xs text-slate-500 mt-0.5">Chỉ tính tài khoản có sử dụng dịch vụ</p>
              </div>
            </div>

            <div className="mt-6 h-64 w-full">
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

          <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Tổng sổ công nợ: <strong className="text-slate-900">{stats.debts}</strong></span>
            <span className="text-amber-600 font-bold">{stats.overdueDebts} khoản quá hạn</span>
          </div>
        </div>
      </div>
    </div>
  );
};
