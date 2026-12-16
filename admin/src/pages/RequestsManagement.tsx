import React, { useState } from 'react';
import { MessageSquare, CheckCircle2, XCircle, Clock, Trash2, RefreshCw } from 'lucide-react';
import { adminApi, formatAdminDate } from '../services/api';
import { useAdminData } from '../services/useAdminData';

export interface CustomerRequestItem {
  id: string;
  userId: string;
  userEmail: string;
  contactEmail?: string;
  userName: string;
  type: 'delete_account' | 'support' | 'feature' | 'other';
  title: string;
  message: string;
  status: 'pending' | 'in_progress' | 'approved' | 'rejected' | 'resolved';
  adminNote: string;
  resolvedBy: string | null;
  resolvedAt: string;
  createdAt: string;
}

const TYPE_LABELS: Record<CustomerRequestItem['type'], string> = {
  delete_account: 'Yêu cầu xóa tài khoản',
  support: 'Hỗ trợ kỹ thuật',
  feature: 'Góp ý tính năng',
  other: 'Khác',
};

const STATUS_BADGE: Record<CustomerRequestItem['status'], { label: string; cls: string }> = {
  pending: { label: 'Chờ xử lý', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  in_progress: { label: 'Đang xử lý', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  approved: { label: 'Đã duyệt', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Từ chối', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  resolved: { label: 'Đã giải quyết', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export const RequestsManagement: React.FC = () => {
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [actionError, setActionError] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const { data: requests, setData: setRequests, loading, error, refresh } = useAdminData<CustomerRequestItem[]>(async () => {
    const res = await adminApi.requests();
    return res.requests as CustomerRequestItem[];
  }, []);

  const filtered = requests.filter((r) => {
    if (typeFilter !== 'all' && r.type !== typeFilter) return false;
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    return true;
  });

  const handleUpdateStatus = async (
    item: CustomerRequestItem,
    status: CustomerRequestItem['status']
  ) => {
    setActionError(null);
    if (item.type === 'delete_account' && status === 'approved') {
      const ok = window.confirm(
        `Duyệt yêu cầu xóa tài khoản của ${item.userName} (${item.userEmail})? Tài khoản sẽ bị vô hiệu hóa để bảo vệ dữ liệu gia đình.`
      );
      if (!ok) return;
    }

    try {
      const adminNote = noteDrafts[item.id] ?? item.adminNote;
      const res = await adminApi.updateRequest(item.id, { status, adminNote });
      setRequests((prev) =>
        prev.map((r) =>
          r.id === item.id
            ? {
                ...r,
                status: res.request.status,
                adminNote: res.request.adminNote,
                resolvedBy: res.request.resolvedBy,
                resolvedAt: res.request.resolvedAt,
              }
            : r
        )
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không cập nhật được yêu cầu.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Yêu cầu từ khách hàng</h1>
          <p className="text-sm text-slate-500 mt-1">
            Tiếp nhận và xử lý yêu cầu hỗ trợ, góp ý và yêu cầu xóa tài khoản từ người dùng app.
          </p>
        </div>
        <button
          onClick={() => void refresh()}
          className="inline-flex items-center gap-2 rounded-xl bg-white border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="w-4 h-4" />
          Làm mới
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center">
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 bg-slate-50"
        >
          <option value="all">Tất cả loại yêu cầu</option>
          <option value="delete_account">Yêu cầu xóa tài khoản</option>
          <option value="support">Hỗ trợ kỹ thuật</option>
          <option value="feature">Góp ý tính năng</option>
          <option value="other">Khác</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 bg-slate-50"
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="pending">Chờ xử lý</option>
          <option value="in_progress">Đang xử lý</option>
          <option value="approved">Đã duyệt</option>
          <option value="resolved">Đã giải quyết</option>
          <option value="rejected">Từ chối</option>
        </select>

        <span className="ml-auto text-xs font-semibold text-slate-500">
          Hiển thị {filtered.length} / {requests.length} yêu cầu
        </span>
      </div>

      {(error || actionError) && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700 font-medium">
          {actionError || error}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Đang tải danh sách yêu cầu...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Chưa có yêu cầu nào phù hợp bộ lọc.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const badge = STATUS_BADGE[item.status] || STATUS_BADGE.pending;
            const isDelete = item.type === 'delete_account';
            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                          isDelete
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {isDelete ? <Trash2 className="w-3.5 h-3.5" /> : <MessageSquare className="w-3.5 h-3.5" />}
                        {TYPE_LABELS[item.type]}
                      </span>
                      <span className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                    <p className="text-xs text-slate-500">
                      Người gửi: <strong className="text-slate-700">{item.userName}</strong> ({item.userEmail}) • Email phản hồi:{' '}
                      <strong className="text-blue-700">{item.contactEmail || item.userEmail}</strong> •{' '}
                      {formatAdminDate(item.createdAt)}
                    </p>
                  </div>
                </div>

                <p className="text-sm text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-100">
                  {item.message}
                </p>

                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center pt-1">
                  <input
                    type="text"
                    value={noteDrafts[item.id] ?? item.adminNote}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder="Ghi chú phản hồi cho khách hàng..."
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-700"
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => void handleUpdateStatus(item, 'in_progress')}
                      className="inline-flex items-center gap-1 rounded-xl bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100"
                    >
                      <Clock className="w-3.5 h-3.5" /> Đang xử lý
                    </button>
                    <button
                      onClick={() => void handleUpdateStatus(item, isDelete ? 'approved' : 'resolved')}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> {isDelete ? 'Duyệt xóa TK' : 'Đã giải quyết'}
                    </button>
                    <button
                      onClick={() => void handleUpdateStatus(item, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Từ chối
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
