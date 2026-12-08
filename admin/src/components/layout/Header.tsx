import React, { useEffect, useState } from 'react';
import {
  Menu,
  Search,
  Bell,
  CheckCircle2,
  AlertCircle,
  Clock,
  LogOut,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { adminApi, type AdminNotification, type AdminSearchResult, type AdminUser } from '../../services/api';

interface HeaderProps {
  onToggleSidebar: () => void;
  currentUser: AdminUser;
  onLogout: () => void;
  title?: string;
  subtitle?: string;
}

export const Header: React.FC<HeaderProps> = ({
  onToggleSidebar,
  currentUser,
  onLogout,
  title = 'Tổng quan hệ thống',
  subtitle = 'Dữ liệu thời gian thực từ MongoDB Atlas',
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [notificationError, setNotificationError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (showNotifications) {
      setNotificationError('');
      adminApi.notifications()
        .then((result) => setNotifications(result.notifications))
        .catch((reason) => {
          setNotifications([]);
          setNotificationError(reason instanceof Error ? reason.message : 'Không tải được thông báo.');
        });
    }
  }, [showNotifications]);

  return (
    <header className="sticky top-0 z-30 h-18 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-6 flex items-center justify-between transition-all">
      {/* Left: Hamburger & Page Title */}
      <div className="flex items-center gap-4">
        <button
          onClick={onToggleSidebar}
          className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors"
          aria-label="Toggle Menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div>
          <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">{title}</h1>
          <p className="text-xs text-slate-500 hidden sm:block">{subtitle}</p>
        </div>
      </div>

      {/* Center: Privacy notice */}
      <div className="hidden md:flex items-center flex-1 max-w-md mx-8">
        <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
          Chế độ bảo mật: Không truy cập thông tin cá nhân người dùng
        </span>
      </div>

      {/* Right: Actions & User Info */}
      <div className="flex items-center gap-3">
        {/* Environment Badge */}
        <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>Live API v1.0</span>
        </div>

        {/* Notifications Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <Bell className="w-5 h-5" />
            <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-rose-500 rounded-full ring-2 ring-white"></span>
          </button>

          {showNotifications && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowNotifications(false)}
              />
              <div className="absolute right-0 mt-3 w-84 bg-white rounded-2xl shadow-xl border border-slate-100 z-50 p-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-slate-900">Thông báo hệ thống</h4>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-600">
                      {notifications.length}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">Từ dữ liệu hệ thống</span>
                </div>

                <div className="mt-3 space-y-3">
                  {notificationError && <p role="alert" className="text-xs text-rose-700">{notificationError}</p>}
                  {!notificationError && notifications.length === 0 && <p className="py-5 text-center text-xs text-slate-400">Không có thông báo hiện tại.</p>}
                  {notifications.map((n) => {
                    const NIcon = n.type === 'debt' ? AlertCircle : n.type === 'task' ? Clock : CheckCircle2;
                    const color = n.type === 'debt'
                      ? 'text-rose-500 bg-rose-50'
                      : n.type === 'task'
                        ? 'text-blue-500 bg-blue-50'
                        : 'text-emerald-500 bg-emerald-50';
                    return (
                      <div
                        key={n.id}
                        className="flex items-start gap-3 p-2 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <div className={`p-2 rounded-lg ${color}`}>
                          <NIcon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{n.title}</p>
                          <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{n.description}</p>
                          <span className="text-[10px] text-slate-400 mt-1 block">
                            {n.createdAt ? new Date(n.createdAt).toLocaleString('vi-VN') : ''}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* User Avatar */}
        <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
          <img
            src={`https://ui-avatars.com/api/?name=${encodeURIComponent(currentUser.display_name)}&background=dbeafe&color=1d4ed8`}
            alt="Admin"
            className="w-9 h-9 rounded-xl object-cover ring-2 ring-blue-600/20"
          />
          <div className="hidden xl:block text-left">
            <p className="text-xs font-bold text-slate-900 leading-none">{currentUser.display_name}</p>
            <p className="text-[10px] text-blue-600 font-semibold mt-1">Super Admin</p>
          </div>
          <button onClick={onLogout} className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600" aria-label="Đăng xuất">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
