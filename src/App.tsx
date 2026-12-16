import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, Text, ScrollView, StyleSheet, SafeAreaView, AppState, RefreshControl } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Header } from './components/Header';
import { Greeting } from './components/Greeting';
import { PersonalWalletCard } from './components/PersonalWalletCard';
import { MonthlySummary } from './components/MonthlySummary';
import { BudgetProgress } from './components/BudgetProgress';
import { QuickActions } from './components/QuickActions';
import { TodayTasks } from './components/TodayTasks';
import { RecentTransactions } from './components/RecentTransactions';
import { BottomNav } from './components/BottomNav';
import type { TabType } from './components/BottomNav';
import { ActionModal } from './components/modals/ActionModal';
import type { ModalType } from './components/modals/ActionModal';
import { WalletModal } from './components/modals/WalletModal';
import { StatementModal } from './components/modals/StatementModal';
import { BudgetLimitModal } from './components/modals/BudgetLimitModal';
import { InviteMemberModal } from './components/modals/InviteMemberModal';
import { SettingsScreen } from './components/SettingsScreen';
import { WalletTab, type SpendingPlanItem } from './components/tabs/WalletTab';
import { StatisticsTab } from './components/tabs/StatisticsTab';
import { TasksTab } from './components/tabs/TasksTab';
import { FamilyTab } from './components/tabs/FamilyTab';
import { DebtsTab } from './components/tabs/DebtsTab';
import { ConfirmInviteModal, type InvitationInfo } from './components/modals/ConfirmInviteModal';
import { SplashScreen } from './components/SplashScreen';
import { AuthScreen } from './components/auth/AuthScreen';
import { ThemeProvider } from './context/ThemeContext';
import {
  api,
  ApiError,
  mapBackendAccountToWallet,
  mapBackendTransactionToUi,
  mapBackendTaskToUi,
  mapBackendDebtToUi,
  mapUiWalletTypeToBackend,
} from './services/api';
import type {
  Transaction,
  HouseholdTask,
  DebtItem,
  DebtType,
  AuthUser,
  Wallet,
  WalletType,
  FamilyMember,
  CategoryBudget,
  FamilyInvitation,
  RoleType,
  UserPreferences,
} from './types';
import { DEFAULT_USER_PREFERENCES, getRoleLabel } from './types';
import { DEFAULT_CUTE_AVATAR } from './utils/avatars';
import { INITIAL_BUDGET_LIMITS } from './mockData';

const isReconcilableServerError = (err: unknown): boolean =>
  err instanceof ApiError && (err.isNetworkError || err.status === 408 || err.status >= 500);

const getInviteKey = (inv: InvitationInfo): string =>
  inv.invitation_id || (inv.token ? `tok:${inv.token}` : '') || inv.household_id;

export function App() {
  const [showSplash, setShowSplash] = useState<boolean>(true);

  // Không có user mặc định - phải đăng nhập thật qua MongoDB Atlas
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [activeTab, setActiveTab] = useState<TabType>('home');
  const [actionModalType, setActionModalType] = useState<ModalType>(null);
  const [toast, setToast] = useState<string | null>(null);

  // App domain states - dữ liệu thật lấy từ MongoDB Atlas
  const [currentHouseholdId, setCurrentHouseholdId] = useState<string>('');
  const [members, setMembers] = useState<FamilyMember[]>([]);

  useEffect(() => {
    if (currentUser) {
      setMembers((prev) => {
        if (prev.length > 0 && prev.some((m) => m.id === currentUser.id)) {
          return prev;
        }
        return [
          {
            id: currentUser.id,
            name: currentUser.name,
            role: currentUser.role,
            roleLabel: currentUser.roleLabel || getRoleLabel(currentUser.role),
            avatar: currentUser.avatar,
            email: currentUser.email,
          },
        ];
      });
    } else {
      setMembers([]);
    }
  }, [currentUser?.id]);
  const [wallets, setWallets] = useState<Wallet[]>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = window.localStorage.getItem('homeflow_wallets');
        if (stored) return JSON.parse(stored);
      } catch {}
    }
    return [];
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage && wallets.length > 0) {
      try {
        window.localStorage.setItem('homeflow_wallets', JSON.stringify(wallets));
      } catch {}
    }
  }, [wallets]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgetLimits, setBudgetLimits] = useState<CategoryBudget[]>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = window.localStorage.getItem('homeflow_budget_limits');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {}
    }
    return [];
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage && budgetLimits.length > 0) {
      try {
        window.localStorage.setItem('homeflow_budget_limits', JSON.stringify(budgetLimits));
      } catch {}
    }
  }, [budgetLimits]);
  const [invitations, setInvitations] = useState<FamilyInvitation[]>([]);
  const [tasks, setTasks] = useState<HouseholdTask[]>([]);
  const [spendingPlans, setSpendingPlans] = useState<SpendingPlanItem[]>([]);
  const [debts, setDebts] = useState<DebtItem[]>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = window.localStorage.getItem('homeflow_debts');
        if (stored) return JSON.parse(stored);
      } catch {}
    }
    return [];
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('homeflow_debts', JSON.stringify(debts));
      } catch {}
    }
  }, [debts]);

  // Additional Modal States
  const [walletModal, setWalletModal] = useState<{
    visible: boolean;
    mode: 'add' | 'edit' | 'delete' | null;
    targetWallet: Wallet | null;
  }>({
    visible: false,
    mode: null,
    targetWallet: null,
  });

  const [statementVisible, setStatementVisible] = useState<boolean>(false);
  const [budgetLimitsVisible, setBudgetLimitsVisible] = useState<boolean>(false);
  const [inviteModalVisible, setInviteModalVisible] = useState<boolean>(false);
  const [editProfileVisible, setEditProfileVisible] = useState<boolean>(false);
  const [createTaskModalVisible, setCreateTaskModalVisible] = useState<boolean>(false);

  // User Personalization Preferences State
  const [userPreferences, setUserPreferences] = useState<UserPreferences>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = window.localStorage.getItem('homeflow_preferences');
        if (stored) return JSON.parse(stored);
      } catch {}
    }
    return DEFAULT_USER_PREFERENCES;
  });

  const handleUpdatePreferences = (prefs: UserPreferences) => {
    setUserPreferences(prefs);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('homeflow_preferences', JSON.stringify(prefs));
      } catch {}
    }
    showToastMessage('✅ Đã lưu cài đặt cá nhân hóa!');
  };

  // Link / Email Invite Confirmation State
  const [pendingInvitation, setPendingInvitation] = useState<InvitationInfo | null>(null);
  const pendingInvitationRef = useRef<InvitationInfo | null>(null);
  useEffect(() => {
    pendingInvitationRef.current = pendingInvitation;
  }, [pendingInvitation]);
  const [incomingInvitations, setIncomingInvitations] = useState<InvitationInfo[]>([]);
  const [urlInvitation, setUrlInvitation] = useState<InvitationInfo | null>(null);
  const [inviteModalError, setInviteModalError] = useState<string | null>(null);

  const allPendingInvites = useMemo<InvitationInfo[]>(() => {
    const merged: InvitationInfo[] = [];
    for (const inv of incomingInvitations) {
      const matchedUrl =
        urlInvitation &&
        ((inv.invitation_id && urlInvitation.invitation_id && inv.invitation_id === urlInvitation.invitation_id) ||
          (inv.household_id === urlInvitation.household_id &&
            Boolean(inv.invited_email) &&
            inv.invited_email === urlInvitation.invited_email));
      merged.push(matchedUrl && urlInvitation?.token && !inv.token ? { ...inv, token: urlInvitation.token } : inv);
    }
    if (urlInvitation) {
      const alreadyIncluded = merged.some(
        (inv) =>
          (inv.invitation_id && urlInvitation.invitation_id && inv.invitation_id === urlInvitation.invitation_id) ||
          (urlInvitation.token && inv.token === urlInvitation.token)
      );
      if (!alreadyIncluded) {
        merged.push(urlInvitation);
      }
    }
    return merged;
  }, [incomingInvitations, urlInvitation]);
  const shownIncomingIdsRef = useRef<Set<string>>(new Set());
  const [isAcceptingInvite, setIsAcceptingInvite] = useState<boolean>(false);
  const isAcceptingRef = useRef<boolean>(false);
  const isRejectingRef = useRef<boolean>(false);
  const isSendingInviteRef = useRef<boolean>(false);
  const cancellingIdsRef = useRef<Set<string>>(new Set());
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const isFetchingRef = useRef<boolean>(false);

  // Quỹ gia đình chung ĐỘC LẬP (Tách riêng khỏi danh sách ví cá nhân)
  const [fundAccountId, setFundAccountId] = useState<string | null>(null);
  const [familyFundBalance, setFamilyFundBalance] = useState<number>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = window.localStorage.getItem('homeflow_fund_balance');
        if (stored) return Number(stored) || 0;
      } catch {}
    }
    return 0;
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('homeflow_fund_balance', String(familyFundBalance));
      } catch {}
    }
  }, [familyFundBalance]);

  // Derived Values
  const userRole: RoleType = currentUser?.role || 'OWNER';

  // 1. Tổng tiền đóng góp thực tế vào Quỹ chung từ toàn bộ các giao dịch đóng góp (type = 'contribution')
  const totalContributions = transactions
    .filter((t) => t.type === 'contribution')
    .reduce((sum, t) => sum + Math.abs(t.amount || 0), 0);

  const totalFundOutflows = transactions
    .filter(
      (t) =>
        t.sourceWalletId === 'w-fund' ||
        (fundAccountId && t.sourceWalletId === fundAccountId) ||
        t.sourceWalletName?.toLowerCase().includes('quỹ gia đình')
    )
    .reduce((sum, t) => sum + Math.abs(t.amount || 0), 0);

  // Số dư hiển thị của Quỹ gia đình chung ĐỘC LẬP
  const fundBalance = fundAccountId
    ? familyFundBalance
    : (familyFundBalance > 0 || totalFundOutflows > 0
        ? familyFundBalance
        : Math.max(0, totalContributions - totalFundOutflows));

  // Số dư ví cá nhân: tính từ tổng số dư các ví cá nhân đang active
  const personalWallets = wallets.filter(
    (w) => w.active && w.type !== 'Quỹ chung' && !w.name.toLowerCase().includes('quỹ') && !w.name.toLowerCase().includes('quy')
  );
  const personalBalance = personalWallets.length > 0
    ? personalWallets.reduce((sum, w) => sum + (w.balance || 0), 0)
    : (currentUser?.personalBalance ?? 0);

  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);

  const totalExpense = transactions
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);

  const totalBudget = budgetLimits.reduce((sum, b) => sum + b.limit, 0);

  const showToastMessage = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast(null);
    }, 3200);
  };

  const clearPendingInviteFromStorage = (targetToken?: string) => {
    if (typeof window !== 'undefined') {
      if (window.location) {
        const searchParams = new URLSearchParams(window.location.search);
        const urlTok = searchParams.get('invite') || searchParams.get('token');
        if (window.history && (!targetToken || urlTok === targetToken)) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      }
      if (window.localStorage) {
        const storedTok = window.localStorage.getItem('homeflow_pending_invite_token');
        if (!targetToken || storedTok === targetToken) {
          window.localStorage.removeItem('homeflow_pending_invite_token');
        }
      }
    }
    setUrlInvitation((prev) => {
      if (!prev) return null;
      if (!targetToken || prev.token === targetToken) return null;
      return prev;
    });
  };

  const isTerminalInviteError = (err: unknown): boolean => {
    if (err instanceof ApiError) {
      return [400, 404, 409, 410].includes(err.status);
    }
    return false;
  };

  const loadInviteFromToken = useCallback(async (inviteToken: string, showErrorToast: boolean = true) => {
    try {
      const res = await api.households.getInvitationInfo(inviteToken);
      if (res.success && res.data) {
        const info: InvitationInfo = {
          token: inviteToken,
          invitation_id: res.data.invitation_id,
          household_id: res.data.household_id,
          household_name: res.data.household_name,
          currency: res.data.currency,
          members_count: res.data.members_count,
          invited_by_name: res.data.invited_by_name,
          invited_email: res.data.invited_email,
          role: res.data.role,
          role_label: res.data.role_label,
          expires_at: res.data.expires_at,
        };
        setInviteModalError(null);
        setUrlInvitation(info);
        setPendingInvitation(info);
        return info;
      } else {
        clearPendingInviteFromStorage(inviteToken);
      }
    } catch (err: any) {
      console.warn('Lỗi đọc thông tin lời mời:', err);
      if (isTerminalInviteError(err)) {
        clearPendingInviteFromStorage(inviteToken);
      }
      if (showErrorToast && err?.message) {
        showToastMessage(`⚠️ ${err.message}`);
      }
    }
    return null;
  }, []);

  // Phát hiện và xử lý link mời gia nhập (?invite=TOKEN hoặc ?token=TOKEN hoặc hash)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location) {
      const searchParams = new URLSearchParams(window.location.search);
      let inviteToken = searchParams.get('invite') || searchParams.get('token');

      // Hỗ trợ cả trường hợp hash router của Expo/React Native Web
      if (!inviteToken && window.location.hash) {
        const hashParts = window.location.hash.split('?');
        if (hashParts[1]) {
          const hashParams = new URLSearchParams(hashParts[1]);
          inviteToken = hashParams.get('invite') || hashParams.get('token');
        }
      }

      // Khôi phục từ localStorage nếu trước đó chưa đăng nhập hoặc mất mạng
      if (!inviteToken && window.localStorage) {
        inviteToken = window.localStorage.getItem('homeflow_pending_invite_token');
      }

      if (inviteToken) {
        if (window.localStorage) {
          window.localStorage.setItem('homeflow_pending_invite_token', inviteToken);
        }
        loadInviteFromToken(inviteToken, true);
      }
    }
  }, [currentUser?.id, loadInviteFromToken]);

  // Khôi phục phiên đăng nhập thật nếu đã lưu token trong localStorage
  useEffect(() => {
    const restoreSession = async () => {
      const token = api.getToken();
      if (!token) return;

      try {
        const res = await api.auth.getProfile();
        if (res.success && res.user) {
          const rawRole = res.user.role?.toUpperCase();
          const restoredRole: RoleType = rawRole === 'OWNER' ? 'OWNER' : 'MEMBER';
          setCurrentUser({
            id: res.user.id,
            name: res.user.display_name,
            email: res.user.email,
            role: restoredRole,
            roleLabel: getRoleLabel(restoredRole),
            avatar: res.user.avatar_url || DEFAULT_CUTE_AVATAR,
            personalBalance: 0,
          });
        }
      } catch {
        api.setToken(null);
      }
    };
    restoreSession();
  }, []);

  // Tải dữ liệu thật từ MongoDB Atlas khi người dùng đăng nhập
  const fetchBackendData = useCallback(async (force: boolean = false) => {
    if (!currentUser) return;
    if (isFetchingRef.current && !force) return;
    isFetchingRef.current = true;

    try {
      // 1. Tải song song gia đình, ví tiền, trang giao dịch đầu tiên và danh mục/hạn mức
      const [hhRes, accountsRes, firstTxRes, categoriesRes] = await Promise.all([
        api.households.list(),
        api.accounts.list(),
        api.transactions.list({ limit: 100, page: 1 }),
        api.categories.list().catch(() => ({ success: false, data: [] as any[] })),
      ]);

      if (categoriesRes.success && Array.isArray(categoriesRes.data)) {
        const budgetByCat = new Map<string, number>();
        for (const cat of categoriesRes.data) {
          if (cat.name && typeof cat.monthly_budget === 'number' && cat.monthly_budget > 0) {
            budgetByCat.set(String(cat.name).trim().toLowerCase(), cat.monthly_budget);
          }
        }
        const mergedBudgets: CategoryBudget[] = INITIAL_BUDGET_LIMITS.map((def) => {
          const override = budgetByCat.get(def.category.trim().toLowerCase());
          return override !== undefined ? { ...def, limit: override } : def;
        });
        for (const cat of categoriesRes.data) {
          if (
            cat.name &&
            typeof cat.monthly_budget === 'number' &&
            cat.monthly_budget > 0 &&
            !mergedBudgets.some((b) => b.category.trim().toLowerCase() === String(cat.name).trim().toLowerCase())
          ) {
            mergedBudgets.push({ id: cat.id || `cat-${cat.name}`, category: cat.name, limit: cat.monthly_budget });
          }
        }
        setBudgetLimits(mergedBudgets);
        if (typeof window !== 'undefined' && window.localStorage) {
          try {
            window.localStorage.setItem('homeflow_budget_limits', JSON.stringify(mergedBudgets));
          } catch {}
        }
      }

      let activeHhId = currentHouseholdId;
      if (!activeHhId && typeof window !== 'undefined' && window.localStorage) {
        try {
          activeHhId = window.localStorage.getItem('homeflow_active_household_id') || '';
        } catch {}
      }
      const memberNameById = new Map<string, string>();
      memberNameById.set(currentUser.id, currentUser.name);

      if (hhRes.success && Array.isArray(hhRes.data) && hhRes.data.length > 0) {
        const activeHh =
          (activeHhId && hhRes.data.find((h: any) => h.id === activeHhId)) ||
          hhRes.data.find((h: any) => h.my_role && h.my_role !== 'owner') ||
          hhRes.data[0];
        activeHhId = activeHh.id;
        setCurrentHouseholdId(activeHh.id);

        if (activeHh.my_role) {
          const rawHhRole = activeHh.my_role.toUpperCase();
          const hhRole: RoleType = rawHhRole === 'OWNER' ? 'OWNER' : 'MEMBER';
          if (hhRole !== currentUser.role) {
            setCurrentUser((prev) =>
              prev ? { ...prev, role: hhRole, roleLabel: getRoleLabel(hhRole) } : prev
            );
          }
        }

        const membersRes = await api.households.getMembers(activeHh.id);
        if (membersRes.success && Array.isArray(membersRes.data)) {
          const mappedMembers: FamilyMember[] = membersRes.data.map((m: any) => {
            const mRole: RoleType = m.role?.toUpperCase() === 'OWNER' ? 'OWNER' : 'MEMBER';
            const uid = m.user_id || m.id;
            const dName = m.display_name || m.name || 'Thành viên';
            if (uid) memberNameById.set(uid, dName);
            return {
              id: uid,
              name: dName,
              role: mRole,
              roleLabel: getRoleLabel(mRole),
              avatar: m.avatar_url || DEFAULT_CUTE_AVATAR,
              email: m.email || '',
            };
          });
          setMembers(mappedMembers);
        }

        const rawRoleUpper = (activeHh.my_role || '').toUpperCase();
        if (rawRoleUpper === 'OWNER' || rawRoleUpper === 'ADMIN') {
          try {
            const invRes = await api.households.getInvitations(activeHh.id);
            if (invRes.success && Array.isArray(invRes.data)) {
              const validStatuses: FamilyInvitation['status'][] = [
                'pending',
                'accepted',
                'rejected',
                'cancelled',
                'expired',
              ];
              const mappedInvs: FamilyInvitation[] = invRes.data
                .filter((inv: any) => inv.invited_email && String(inv.invited_email).trim() !== '')
                .map((inv: any) => ({
                  id: inv.id,
                  email: inv.invited_email,
                  role: (inv.role?.toUpperCase() === 'OWNER' ? 'OWNER' : 'MEMBER') as RoleType,
                  status: validStatuses.includes(inv.status) ? inv.status : 'pending',
                  createdAt: inv.created_at
                    ? new Date(inv.created_at).toLocaleDateString('vi-VN')
                    : new Date().toLocaleDateString('vi-VN'),
                  invitedBy: inv.invited_by_name || currentUser.name || 'Chủ hộ',
                }));
              setInvitations(mappedInvs);
            }
          } catch {
            // Bỏ qua nếu server chưa có endpoint
          }
        } else {
          setInvitations([]);
        }
      }

      // 2. Tải đủ tất cả trang giao dịch (nếu totalPages > 1) để thống kê & sao kê không bị thiếu
      if (firstTxRes.success && Array.isArray(firstTxRes.data)) {
        let allRawTx = [...firstTxRes.data];
        const totalPages = Number(firstTxRes.totalPages || 1);
        if (totalPages > 1) {
          const extraPages = await Promise.all(
            Array.from({ length: totalPages - 1 }, (_, idx) =>
              api.transactions.list({ limit: 100, page: idx + 2 })
            )
          );
          for (const pageRes of extraPages) {
            if (pageRes.success && Array.isArray(pageRes.data)) {
              allRawTx = allRawTx.concat(pageRes.data);
            }
          }
        }
        const mappedTx = allRawTx.map((transaction) =>
          mapBackendTransactionToUi(
            transaction,
            transaction.user_name ||
              (transaction.user_id ? memberNameById.get(transaction.user_id) : undefined) ||
              'Thành viên'
          )
        );
        setTransactions(mappedTx);
      }

      // Kiểm tra lời mời qua email đang chờ phản hồi dành cho user hiện tại
      try {
        const myInvRes = await api.households.getMyInvitations();
        if (myInvRes.success && Array.isArray(myInvRes.data)) {
          const mappedIncoming: InvitationInfo[] = myInvRes.data.map((inv: any) => ({
            token: '',
            invitation_id: inv.invitation_id,
            household_id: inv.household_id,
            household_name: inv.household_name || 'Gia đình',
            currency: inv.currency || 'VND',
            members_count: inv.members_count || 1,
            invited_by_name: inv.invited_by_name || 'Chủ hộ',
            invited_email: inv.invited_email || '',
            role: inv.role || 'member',
            role_label: inv.role_label || 'Thành Viên Gia Đình',
            expires_at: inv.expires_at,
          }));
          setIncomingInvitations(mappedIncoming);

          if (mappedIncoming.length > 0) {
            const firstNew = mappedIncoming.find(
              (inv) => !shownIncomingIdsRef.current.has(inv.invitation_id || inv.household_id)
            );
            if (firstNew) {
              shownIncomingIdsRef.current.add(firstNew.invitation_id || firstNew.household_id);
              showToastMessage(
                `📩 Bạn nhận được lời mời tham gia gia đình "${firstNew.household_name}"`
              );
              if (!pendingInvitationRef.current) {
                setPendingInvitation(firstNew);
              }
            }
          }
        }
      } catch {
        // Bỏ qua nếu server chưa có endpoint
      }

      if (accountsRes.success && Array.isArray(accountsRes.data)) {
        // Lọc bỏ Quỹ chung khỏi danh sách ví tiền cá nhân (giữ tất cả ví có household_id = null)
        const personalMappedWallets = accountsRes.data
          .filter((acc: any) => !acc.household_id)
          .map((acc: any) => mapBackendAccountToWallet(acc, currentUser.name));

        setWallets(personalMappedWallets);

        // Đồng bộ số dư Quỹ chung độc lập từ backend (ưu tiên đúng gia đình đang hoạt động & ví có số dư)
        const matchingFunds = accountsRes.data.filter(
          (acc: any) =>
            (activeHhId && acc.household_id === activeHhId) ||
            (!activeHhId && (acc.household_id || acc.name?.toLowerCase().includes('quỹ') || acc.name?.toLowerCase().includes('quy')))
        );
        const fundAcc =
          matchingFunds.find((acc: any) => Number(acc.balance || 0) > 0) ||
          matchingFunds[0];
        if (fundAcc) {
          setFundAccountId(fundAcc.id);
          if (fundAcc.balance !== undefined) {
            setFamilyFundBalance(Number(fundAcc.balance) || 0);
          }
        }
      }

      // 3. Tải danh sách việc nhà từ MongoDB (bảng tasks)
      const tasksRes = await api.tasks.list();
      if (tasksRes.success && Array.isArray(tasksRes.data)) {
        const mappedTasks = tasksRes.data.map(mapBackendTaskToUi);
        setTasks(mappedTasks);
      }

      // 4. Tải danh sách công nợ từ MongoDB (bảng debts)
      const debtsRes = await api.debts.list();
      if (debtsRes.success && Array.isArray(debtsRes.data)) {
        const mappedDebts = debtsRes.data.map(mapBackendDebtToUi);
        setDebts(mappedDebts);
      }

      // 5. Tải kế hoạch chi tiêu định kỳ
      try {
        const plansRes = await api.plans.list();
        if (plansRes.success && Array.isArray(plansRes.data)) {
          setSpendingPlans(
            plansRes.data.map((p: any) => ({
              id: p.id,
              title: p.title,
              amount: Number(p.amount) || 0,
              category: p.category || 'Hóa đơn & Tiện ích',
              walletId: p.wallet_id || undefined,
              walletName: p.wallet_name || '',
              frequency: p.frequency || 'monthly',
              nextDueDate: p.next_due_date,
              note: p.note || '',
              isActive: p.is_active !== false,
            }))
          );
        }
      } catch {
        // Bỏ qua nếu server chưa có endpoint
      }
    } catch (err: any) {
      console.warn('⚠️ Không thể kết nối tới MongoDB Atlas:', err.message);
    } finally {
      isFetchingRef.current = false;
    }
  }, [currentUser]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await fetchBackendData();
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchBackendData]);

  useEffect(() => {
    if (currentUser) {
      fetchBackendData();
    }
  }, [currentUser, fetchBackendData]);

  // Tự động làm mới dữ liệu mỗi khi chuyển tab
  useEffect(() => {
    if (currentUser) {
      fetchBackendData();
    }
  }, [activeTab, currentUser, fetchBackendData]);

  // Tự động đồng bộ dữ liệu khi quay lại app / focus tab / định kỳ 5s (không cần thoát app vào lại)
  useEffect(() => {
    if (!currentUser) return;

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        fetchBackendData();
      }
    });

    const handleWebFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchBackendData();
      }
    };

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('focus', handleWebFocus);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', handleWebFocus);
    }

    const pollInterval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchBackendData();
      }
    }, 5000);

    return () => {
      appStateSub.remove();
      clearInterval(pollInterval);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('focus', handleWebFocus);
      }
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', handleWebFocus);
      }
    };
  }, [currentUser, fetchBackendData]);

  const handleLoginSuccess = (user: AuthUser) => {
    setCurrentUser(user);
    showToastMessage(`Đã đăng nhập thành công: ${user.name}`);
  };

  const handleLogout = () => {
    api.setToken(null);
    setCurrentUser(null);
    setWallets([]);
    setTransactions([]);
    setTasks([]);
    setDebts([]);
    setSpendingPlans([]);
    setMembers([]);
    setCurrentHouseholdId('');
    setFundAccountId(null);
    setFamilyFundBalance(0);
    setBudgetLimits([]);
    setInvitations([]);
    setIncomingInvitations([]);
    setUrlInvitation(null);
    setInviteModalError(null);
    shownIncomingIdsRef.current.clear();
    if (
      typeof window === 'undefined' ||
      !window.localStorage?.getItem('homeflow_pending_invite_token')
    ) {
      setPendingInvitation(null);
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.removeItem('homeflow_fund_balance');
        window.localStorage.removeItem('homeflow_wallets');
        window.localStorage.removeItem('homeflow_debts');
        window.localStorage.removeItem('homeflow_budget_limits');
        window.localStorage.removeItem('homeflow_active_household_id');
      } catch {}
    }
    showToastMessage('Đã đăng xuất khỏi tài khoản');
  };

  // 1. CHỨC NĂNG THÊM VÍ (Lưu vào MongoDB / SQLite: bảng accounts)
  const handleAddWallet = async (data: {
    name: string;
    type: WalletType;
    initialBalance: number;
    ownerName: string;
  }): Promise<boolean> => {
    try {
      const res = await api.accounts.create({
        name: data.name,
        type: mapUiWalletTypeToBackend(data.type),
        initial_balance: data.initialBalance,
        currency: 'VND',
      });

      if (res.success && res.data) {
        const newW = mapBackendAccountToWallet(res.data, data.ownerName);
        setWallets((prev) => [...prev, newW]);
        await fetchBackendData(true);
        showToastMessage(`Đã thêm ví "${data.name}" thành công!`);
        return true;
      }
      showToastMessage(`⚠️ ${res.message || 'Không thể tạo ví mới.'}`);
      return false;
    } catch (err: any) {
      if (isReconcilableServerError(err)) {
        await fetchBackendData(true);
      }
      showToastMessage(`⚠️ Lỗi tạo ví: ${err?.message || 'Không thể kết nối máy chủ'}`);
      return false;
    }
  };

  // 2. CHỨC NĂNG SỬA VÍ
  const handleEditWallet = async (
    id: string,
    data: { name: string; type: WalletType; ownerName: string }
  ): Promise<boolean> => {
    try {
      const res = await api.accounts.update(id, {
        name: data.name,
        type: mapUiWalletTypeToBackend(data.type),
      });
      if (res.success) {
        setWallets((prev) =>
          prev.map((w) => (w.id === id ? { ...w, ...data, updatedAt: new Date().toLocaleDateString('vi-VN') } : w))
        );
        await fetchBackendData(true);
        showToastMessage(`Đã cập nhật thông tin ví "${data.name}"`);
        return true;
      }
      showToastMessage(`⚠️ ${res.message || 'Không thể cập nhật ví.'}`);
      return false;
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi cập nhật ví: ${err?.message || 'Không thể kết nối máy chủ'}`);
      return false;
    }
  };

  // 3. VÔ HIỆU HÓA VÍ (Lưu trữ is_archived: true)
  const handleDisableWallet = async (id: string): Promise<boolean> => {
    try {
      const res = await api.accounts.update(id, { is_archived: true });
      if (res.success) {
        setWallets((prev) =>
          prev.map((w) => (w.id === id ? { ...w, active: false } : w))
        );
        await fetchBackendData(true);
        const target = wallets.find((w) => w.id === id);
        showToastMessage(`Đã vô hiệu hóa ví "${target?.name || ''}"`);
        return true;
      }
      showToastMessage(`⚠️ ${res.message || 'Không thể vô hiệu hóa ví.'}`);
      return false;
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi vô hiệu hóa ví: ${err?.message || 'Không thể kết nối máy chủ'}`);
      return false;
    }
  };

  // 4. XÓA VÍ
  const handleDeleteWallet = async (id: string): Promise<boolean> => {
    try {
      const res = await api.accounts.delete(id);
      if (res.success) {
        const target = wallets.find((w) => w.id === id);
        setWallets((prev) => prev.filter((w) => w.id !== id));
        await fetchBackendData(true);
        showToastMessage(`Đã xóa hoàn toàn ví "${target?.name || ''}"`);
        return true;
      }
      showToastMessage(`⚠️ ${res.message || 'Không thể xóa ví.'}`);
      return false;
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi xóa ví: ${err?.message || 'Không thể kết nối máy chủ'}`);
      return false;
    }
  };

  // 5. CHUYỂN TIỀN NỘI BỘ (Nguyên tử trên backend, không fallback local)
  const handleTransfer = async (data: {
    fromWalletId: string;
    toWalletId: string;
    amount: number;
    note?: string;
    dateTime?: string;
    clientRequestId?: string;
  }): Promise<boolean> => {
    const virtualFundWallet: Wallet | null = fundAccountId
      ? {
          id: fundAccountId,
          name: 'Quỹ gia đình chung',
          type: 'Quỹ chung',
          balance: fundBalance,
          initialBalance: fundBalance,
          ownerName: 'Gia đình',
          active: true,
        }
      : {
          id: 'w-fund',
          name: 'Quỹ gia đình chung',
          type: 'Quỹ chung',
          balance: fundBalance,
          initialBalance: fundBalance,
          ownerName: 'Gia đình',
          active: true,
        };
    const transferPool = [...wallets, virtualFundWallet];

    const sourceW = transferPool.find((w) => w.id === data.fromWalletId);
    const destW = transferPool.find((w) => w.id === data.toWalletId);

    if (!sourceW || !destW) {
      showToastMessage('Ví nguồn hoặc ví đích không hợp lệ.');
      return false;
    }

    if (sourceW.id === destW.id) {
      showToastMessage('Ví nguồn và ví đích không được trùng nhau.');
      return false;
    }

    if (sourceW.balance < data.amount) {
      showToastMessage(`Số dư ví "${sourceW.name}" không đủ.`);
      return false;
    }

    const isSourceFund =
      sourceW.id === 'w-fund' || sourceW.id === fundAccountId || sourceW.type === 'Quỹ chung';
    const isDestFund =
      destW.id === 'w-fund' || destW.id === fundAccountId || destW.type === 'Quỹ chung';

    try {
      let resolvedFromId = sourceW.id;
      let resolvedToId = destW.id;

      // Nếu ví Quỹ chung đang dùng ID tạm 'w-fund', lấy (hoặc tạo) ID thật từ backend
      if (resolvedFromId === 'w-fund' || resolvedToId === 'w-fund') {
        const accRes = await api.accounts.list();
        const matchingFunds = (accRes.data || []).filter(
          (a: any) =>
            (currentHouseholdId && a.household_id === currentHouseholdId) ||
            (!currentHouseholdId && (a.household_id || a.name?.toLowerCase().includes('quỹ') || a.name?.toLowerCase().includes('quy')))
        );
        let backendFundAcc =
          matchingFunds.find((a: any) => Number(a.balance || 0) > 0) || matchingFunds[0];

        if (!backendFundAcc && isDestFund && currentHouseholdId) {
          const createdFund = await api.accounts.create({
            name: 'Quỹ gia đình chung',
            type: 'bank',
            initial_balance: 0,
            household_id: currentHouseholdId,
          });
          if (createdFund.success && createdFund.data) {
            backendFundAcc = createdFund.data;
          }
        }

        if (backendFundAcc?.id) {
          setFundAccountId(backendFundAcc.id);
          if (isSourceFund) resolvedFromId = backendFundAcc.id;
          if (isDestFund) resolvedToId = backendFundAcc.id;
        }
      }

      if (resolvedFromId === 'w-fund' || resolvedToId === 'w-fund') {
        showToastMessage('⚠️ Không tìm thấy tài khoản Quỹ gia đình chung trên máy chủ.');
        return false;
      }

      const res = await api.transactions.transfer({
        from_account_id: resolvedFromId,
        to_account_id: resolvedToId,
        amount: data.amount,
        note: data.note,
        client_request_id: data.clientRequestId,
      });

      if (res.success) {
        const fromBal = res.balances?.from_balance !== undefined ? res.balances.from_balance : sourceW.balance - data.amount;
        const toBal = res.balances?.to_balance !== undefined ? res.balances.to_balance : destW.balance + data.amount;

        if (isSourceFund) setFamilyFundBalance(fromBal);
        if (isDestFund) setFamilyFundBalance(toBal);

        setWallets((prev) =>
          prev.map((w) => {
            if (!isSourceFund && w.id === sourceW.id) return { ...w, balance: fromBal };
            if (!isDestFund && w.id === destW.id) return { ...w, balance: toBal };
            return w;
          })
        );
        await fetchBackendData(true);
        showToastMessage(`✅ Đã chuyển ${data.amount.toLocaleString('vi-VN')} đ từ ${sourceW.name} đến ${destW.name}`);
        return true;
      }

      showToastMessage(`⚠️ ${res.message || 'Không thể thực hiện chuyển tiền.'}`);
      return false;
    } catch (err: any) {
      if (isReconcilableServerError(err)) {
        await fetchBackendData(true);
        showToastMessage(
          '⚠️ Kết nối bị gián đoạn hoặc máy chủ phản hồi chậm. Chưa xác nhận được kết quả. Hãy kiểm tra lịch sử trước khi thử lại.'
        );
      } else {
        showToastMessage(`⚠️ Lỗi chuyển tiền: ${err?.message || 'Không thể thực hiện chuyển tiền'}`);
      }
      return false;
    }
  };

  // 6. NẠP QUỸ CHUNG (Lưu nguyên tử vào backend, không cập nhật lạc quan trước khi xác nhận)
  const handleDeposit = async (data: {
    amount: number;
    user: string;
    note: string;
    sourceWalletId?: string;
    dateTime?: string;
    clientRequestId?: string;
  }): Promise<boolean> => {
    const sourceW =
      wallets.find((w) => w.id === data.sourceWalletId) ||
      wallets[0];

    if (!sourceW) {
      showToastMessage('Vui lòng chọn nguồn tiền nạp quỹ.');
      return false;
    }

    if (sourceW.balance < data.amount) {
      showToastMessage(`Số dư ví "${sourceW.name}" không đủ để nạp quỹ.`);
      return false;
    }

    try {
      let resolvedFundId = fundAccountId;
      if (!resolvedFundId) {
        const accountsRes = await api.accounts.list();
        const matchingFunds = (accountsRes.data || []).filter(
          (a: any) =>
            (currentHouseholdId && a.household_id === currentHouseholdId) ||
            (!currentHouseholdId && (a.household_id || a.name?.toLowerCase().includes('quỹ') || a.name?.toLowerCase().includes('quy')))
        );
        let backendFundAcc =
          matchingFunds.find((a: any) => Number(a.balance || 0) > 0) ||
          matchingFunds[0];

        if (!backendFundAcc && currentHouseholdId) {
          const createdFund = await api.accounts.create({
            name: 'Quỹ gia đình chung',
            type: 'bank',
            initial_balance: 0,
            household_id: currentHouseholdId,
          });
          if (createdFund.success && createdFund.data) {
            backendFundAcc = createdFund.data;
          }
        }
        resolvedFundId = backendFundAcc?.id || null;
        if (resolvedFundId) setFundAccountId(resolvedFundId);
      }

      if (!resolvedFundId || resolvedFundId === sourceW.id) {
        showToastMessage('⚠️ Không tìm thấy tài khoản Quỹ gia đình chung hợp lệ trên máy chủ.');
        return false;
      }

      const transferRes = await api.transactions.transfer({
        from_account_id: sourceW.id,
        to_account_id: resolvedFundId,
        amount: data.amount,
        note: data.note || 'Nạp quỹ chung gia đình',
        client_request_id: data.clientRequestId,
      });

      if (transferRes.success) {
        if (transferRes.balances?.to_balance !== undefined) {
          setFamilyFundBalance(transferRes.balances.to_balance);
        }
        await fetchBackendData(true);
        showToastMessage(`✅ Đã nộp +${data.amount.toLocaleString('vi-VN')} đ từ ${sourceW.name} vào Quỹ chung`);
        return true;
      }

      showToastMessage(`⚠️ ${transferRes.message || 'Không thể nạp quỹ chung'}`);
      return false;
    } catch (err: any) {
      if (isReconcilableServerError(err)) {
        await fetchBackendData(true);
        showToastMessage(
          '⚠️ Kết nối bị gián đoạn khi nạp quỹ. Chưa xác nhận được kết quả. Hãy kiểm tra lịch sử trước khi thử lại.'
        );
      } else {
        showToastMessage(`⚠️ Lỗi nạp quỹ: ${err?.message || 'Không thể kết nối server'}`);
      }
      return false;
    }
  };

  // 7. THÊM KHOẢN CHI TIÊU (Hỗ trợ cả ví cá nhân và Quỹ gia đình chung)
  const handleAddExpense = async (data: {
    title: string;
    amount: number;
    category: string;
    user: string;
    sourceWalletId?: string;
    dateTime?: string;
    clientRequestId?: string;
  }): Promise<boolean> => {
    const virtualFundWallet: Wallet | null = fundAccountId
      ? {
          id: fundAccountId,
          name: 'Quỹ gia đình chung',
          type: 'Quỹ chung',
          balance: fundBalance,
          initialBalance: fundBalance,
          ownerName: 'Gia đình',
          active: true,
        }
      : null;

    const pool = virtualFundWallet ? [...wallets, virtualFundWallet] : wallets;
    const targetWallet = pool.find((w) => w.id === data.sourceWalletId) || wallets[0] || virtualFundWallet;
    if (!targetWallet) {
      showToastMessage('Vui lòng tạo hoặc chọn ví tiền trước khi chi tiêu.');
      return false;
    }

    if (targetWallet.balance < data.amount) {
      showToastMessage(`⚠️ Không đủ tiền thực hiện yêu cầu! Số dư ví "${targetWallet.name}" chỉ còn ${targetWallet.balance.toLocaleString('vi-VN')} đ.`);
      return false;
    }

    const isFundTarget = Boolean(fundAccountId && targetWallet.id === fundAccountId);

    try {
      const res = await api.transactions.create({
        account_id: targetWallet.id,
        amount: data.amount,
        type: 'expense',
        category: data.category,
        note: data.title,
        client_request_id: data.clientRequestId,
      });

      if (res.success && res.data) {
        const newBalance = res.balance !== undefined ? res.balance : targetWallet.balance - data.amount;
        if (isFundTarget) {
          setFamilyFundBalance(newBalance);
        } else {
          setWallets((prev) =>
            prev.map((w) => (w.id === targetWallet.id ? { ...w, balance: newBalance } : w))
          );
        }
        await fetchBackendData(true);
        showToastMessage(`✅ Đã lưu chi tiêu -${data.amount.toLocaleString('vi-VN')} đ!`);
        return true;
      } else {
        showToastMessage(`⚠️ Lỗi: ${res.message || 'Không thể tạo chi tiêu'}`);
        return false;
      }
    } catch (err: any) {
      if (isReconcilableServerError(err)) {
        await fetchBackendData(true);
        showToastMessage('⚠️ Mất kết nối khi lưu chi tiêu. Chưa xác nhận được kết quả. Hãy kiểm tra lịch sử trước khi thử lại.');
      } else {
        showToastMessage(`⚠️ Lỗi lưu giao dịch: ${err.message || 'Không thể tạo giao dịch'}`);
      }
      return false;
    }
  };

  // 8. THÊM KHOẢN THU NHẬP (Hỗ trợ cả ví cá nhân và Quỹ gia đình chung)
  const handleAddIncome = async (data: {
    title: string;
    amount: number;
    category: string;
    user: string;
    destinationWalletId?: string;
    dateTime?: string;
    clientRequestId?: string;
  }): Promise<boolean> => {
    const virtualFundWallet: Wallet | null = fundAccountId
      ? {
          id: fundAccountId,
          name: 'Quỹ gia đình chung',
          type: 'Quỹ chung',
          balance: fundBalance,
          initialBalance: fundBalance,
          ownerName: 'Gia đình',
          active: true,
        }
      : null;

    const pool = virtualFundWallet ? [...wallets, virtualFundWallet] : wallets;
    const targetWallet = pool.find((w) => w.id === data.destinationWalletId) || wallets[0] || virtualFundWallet;

    if (!targetWallet) {
      showToastMessage('Vui lòng tạo hoặc chọn ví tiền để nhận thu nhập.');
      return false;
    }

    const isFundTarget = Boolean(fundAccountId && targetWallet.id === fundAccountId);

    try {
      const res = await api.transactions.create({
        account_id: targetWallet.id,
        amount: data.amount,
        type: 'income',
        category: data.category,
        note: data.title,
        client_request_id: data.clientRequestId,
      });

      if (res.success && res.data) {
        const newBalance = res.balance !== undefined ? res.balance : targetWallet.balance + data.amount;
        if (isFundTarget) {
          setFamilyFundBalance(newBalance);
        } else {
          setWallets((prev) =>
            prev.map((w) => (w.id === targetWallet.id ? { ...w, balance: newBalance } : w))
          );
        }
        await fetchBackendData(true);
        showToastMessage(`✅ Đã lưu khoản thu +${data.amount.toLocaleString('vi-VN')} đ!`);
        return true;
      } else {
        showToastMessage(`⚠️ Lỗi: ${res.message || 'Không thể tạo thu nhập'}`);
        return false;
      }
    } catch (err: any) {
      if (isReconcilableServerError(err)) {
        await fetchBackendData(true);
        showToastMessage('⚠️ Mất kết nối khi lưu thu nhập. Chưa xác nhận được kết quả. Hãy kiểm tra lịch sử trước khi thử lại.');
      } else {
        showToastMessage(`⚠️ Lỗi lưu thu nhập: ${err.message || 'Không thể tạo giao dịch'}`);
      }
      return false;
    }
  };

  // 9. XÓA GIAO DỊCH (Xóa khỏi server và đồng bộ lại số dư ví)
  const handleDeleteTransaction = async (id: string) => {
    try {
      const res = await api.transactions.delete(id);
      if (res.success) {
        setTransactions((prev) => prev.filter((t) => t.id !== id));
        await fetchBackendData(true);
        showToastMessage('✅ Đã xóa giao dịch thành công!');
      } else {
        showToastMessage(`⚠️ Không thể xóa: ${res.message || 'Lỗi server'}`);
      }
    } catch (err: any) {
      if (isReconcilableServerError(err)) {
        await fetchBackendData(true);
      }
      showToastMessage(`⚠️ Lỗi xóa giao dịch: ${err.message || 'Không thể xóa'}`);
    }
  };

  // 8. CẬP NHẬT HẠN MỨC (Lưu đồng bộ lên backend categories)
  const handleUpdateLimit = async (category: string, newLimit: number): Promise<boolean> => {
    try {
      const res = await api.categories.updateBudget({
        category,
        limit: newLimit,
      });
      if (!res.success) {
        showToastMessage(`⚠️ Không thể lưu hạn mức: ${res.message || 'Lỗi máy chủ'}`);
        return false;
      }
      setBudgetLimits((prev) => {
        const base = prev.length > 0 ? prev : INITIAL_BUDGET_LIMITS;
        const updated = base.some((b) => b.category === category)
          ? base.map((b) => (b.category === category ? { ...b, limit: newLimit } : b))
          : [...base, { id: res.data?.id || `b-${Date.now()}`, category, limit: newLimit }];
        if (typeof window !== 'undefined' && window.localStorage) {
          try {
            window.localStorage.setItem('homeflow_budget_limits', JSON.stringify(updated));
          } catch {}
        }
        return updated;
      });
      showToastMessage(`✅ Đã cập nhật hạn mức "${category}" thành ${newLimit.toLocaleString('vi-VN')} đ`);
      return true;
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi lưu hạn mức: ${err?.message || 'Không thể kết nối máy chủ'}`);
      return false;
    }
  };

  // 9. MỜI NGƯỜI THÂN
  const handleSendInvitation = async (
    email: string,
    role: RoleType
  ): Promise<{ success: boolean; message?: string }> => {
    if (isSendingInviteRef.current) {
      return { success: false, message: 'Đang xử lý yêu cầu gửi lời mời trước đó.' };
    }
    if (userRole !== 'OWNER') {
      const msg = 'Chỉ Chủ hộ gia đình mới có quyền gửi lời mời.';
      showToastMessage(`⚠️ ${msg}`);
      return { success: false, message: msg };
    }

    isSendingInviteRef.current = true;
    try {
      const res = await api.households.inviteMember(currentHouseholdId || 'default-household', {
        invited_email: email.trim().toLowerCase(),
        role: 'member',
      });

      if (res.success && res.data) {
        const newInv: FamilyInvitation = {
          id: res.data.id || `inv-${Date.now()}`,
          email: res.data.invited_email || email.trim().toLowerCase(),
          role,
          status: 'pending',
          createdAt: res.data.created_at
            ? new Date(res.data.created_at).toLocaleDateString('vi-VN')
            : new Date().toLocaleDateString('vi-VN'),
          invitedBy: currentUser?.name || 'Chủ hộ',
        };
        setInvitations((prev) => [newInv, ...prev.filter((inv) => inv.id !== newInv.id)]);
        showToastMessage(`Đã gửi lời mời trong ứng dụng tới ${email.trim().toLowerCase()}`);
        return { success: true };
      }

      const msg = res.message || 'Không thể gửi lời mời.';
      showToastMessage(`⚠️ ${msg}`);
      return { success: false, message: msg };
    } catch (err: any) {
      const msg = err?.message || 'Không thể gửi lời mời.';
      showToastMessage(`⚠️ ${msg}`);
      return { success: false, message: msg };
    } finally {
      isSendingInviteRef.current = false;
    }
  };

  const handleCancelInvitation = async (
    id: string
  ): Promise<{ success: boolean; message?: string }> => {
    if (userRole !== 'OWNER') {
      return { success: false, message: 'Chỉ Chủ hộ mới có quyền thu hồi lời mời.' };
    }
    if (cancellingIdsRef.current.has(id)) {
      return { success: false, message: 'Đang thu hồi lời mời này.' };
    }
    cancellingIdsRef.current.add(id);
    try {
      const res = await api.households.cancelInvitation(currentHouseholdId || 'default-household', id);
      if (res.success) {
        setInvitations((prev) =>
          prev.map((inv) => (inv.id === id ? { ...inv, status: 'cancelled' } : inv))
        );
        showToastMessage('Đã thu hồi lời mời.');
        return { success: true };
      }
      const msg = res.message || 'Không thể thu hồi lời mời.';
      showToastMessage(`⚠️ ${msg}`);
      return { success: false, message: msg };
    } catch (err: any) {
      const msg = err?.message || 'Không thể thu hồi lời mời.';
      showToastMessage(`⚠️ ${msg}`);
      return { success: false, message: msg };
    } finally {
      cancellingIdsRef.current.delete(id);
    }
  };

  // 10. ĐÓNG, XÁC NHẬN HOẶC TỪ CHỐI LỜI MỜI GIA NHẬP GIA ĐÌNH QUA LINK / QR / MÃ MỜI / EMAIL
  const handleCloseConfirmInvite = () => {
    if (isAcceptingRef.current || isRejectingRef.current) return;
    setInviteModalError(null);
    setPendingInvitation(null);
  };

  const handleNextIncomingInvitation = () => {
    if (!pendingInvitation || allPendingInvites.length <= 1) return;
    const currentKey = getInviteKey(pendingInvitation);
    const currentIdx = allPendingInvites.findIndex((inv) => getInviteKey(inv) === currentKey);
    const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % allPendingInvites.length : 0;
    setInviteModalError(null);
    setPendingInvitation(allPendingInvites[nextIdx]);
  };

  const handleConfirmJoinHousehold = async () => {
    if (!pendingInvitation || isAcceptingRef.current || isRejectingRef.current) return;

    if (!currentUser) {
      showToastMessage('Vui lòng đăng nhập để hoàn tất việc tham gia gia đình.');
      return;
    }

    isAcceptingRef.current = true;
    setIsAcceptingInvite(true);
    setInviteModalError(null);
    const targetInvite = pendingInvitation;
    const targetKey = getInviteKey(targetInvite);
    const targetToken =
      targetInvite.token ||
      (urlInvitation &&
      urlInvitation.invitation_id &&
      targetInvite.invitation_id &&
      urlInvitation.invitation_id === targetInvite.invitation_id
        ? urlInvitation.token
        : undefined);

    try {
      const acceptPayload = targetInvite.token
        ? { token: targetInvite.token }
        : { invitation_id: targetInvite.invitation_id };
      const res = await api.households.acceptInvitation(acceptPayload);
      if (res.success) {
        showToastMessage(`🎉 Bạn đã tham gia gia đình "${targetInvite.household_name}" thành công!`);
        if (targetToken) {
          clearPendingInviteFromStorage(targetToken);
        }
        setIncomingInvitations((prev) => prev.filter((inv) => getInviteKey(inv) !== targetKey));
        if (res.household_id) {
          setCurrentHouseholdId(res.household_id);
          if (typeof window !== 'undefined' && window.localStorage) {
            try {
              window.localStorage.setItem('homeflow_active_household_id', res.household_id);
            } catch {}
          }
        }
        setPendingInvitation(null);
        await fetchBackendData(true);
      } else {
        const msg = res.message || 'Không thể chấp nhận lời mời.';
        setInviteModalError(msg);
        showToastMessage(`⚠️ ${msg}`);
      }
    } catch (err: any) {
      const msg = err?.message || 'Không thể chấp nhận lời mời.';
      setInviteModalError(msg);
      showToastMessage(`⚠️ Lỗi: ${msg}`);

      // Chỉ xóa ĐÚNG lời mời & token bị lỗi cuối (400/404/409/410); không đụng tới token link khác
      if (isTerminalInviteError(err)) {
        if (targetToken) {
          clearPendingInviteFromStorage(targetToken);
        }
        setIncomingInvitations((prev) => prev.filter((inv) => getInviteKey(inv) !== targetKey));
        setPendingInvitation(null);
      }
      // Lỗi mạng (status=0) / 5xx / 403 sai tài khoản: giữ nguyên lời mời & token để thử lại
    } finally {
      isAcceptingRef.current = false;
      setIsAcceptingInvite(false);
    }
  };

  const handleJoinByCode = async (codeOrLink: string): Promise<boolean> => {
    if (isAcceptingRef.current) return false;
    isAcceptingRef.current = true;
    try {
      const res = await api.households.acceptInvitation(codeOrLink);
      if (res.success) {
        const cleaned = codeOrLink.trim();
        if (urlInvitation?.token && cleaned.includes(urlInvitation.token)) {
          clearPendingInviteFromStorage(urlInvitation.token);
        }
        if (res.household_id) {
          setCurrentHouseholdId(res.household_id);
          if (typeof window !== 'undefined' && window.localStorage) {
            try {
              window.localStorage.setItem('homeflow_active_household_id', res.household_id);
            } catch {}
          }
        }
        await fetchBackendData(true);
        showToastMessage('🎉 Đã tham gia gia đình thành công!');
        return true;
      }
      showToastMessage(`⚠️ ${res.message || 'Mã mời không hợp lệ'}`);
      return false;
    } catch (err: any) {
      showToastMessage(`⚠️ ${err?.message || 'Mã mời không hợp lệ hoặc đã hết hạn'}`);
      return false;
    } finally {
      isAcceptingRef.current = false;
    }
  };

  const handleRejectInvitation = async () => {
    if (!pendingInvitation || isAcceptingRef.current || isRejectingRef.current) return;
    const targetInvite = pendingInvitation;
    const targetKey = getInviteKey(targetInvite);
    const targetToken =
      targetInvite.token ||
      (urlInvitation &&
      urlInvitation.invitation_id &&
      targetInvite.invitation_id &&
      urlInvitation.invitation_id === targetInvite.invitation_id
        ? urlInvitation.token
        : undefined);

    // Lời mời gửi qua email (hoặc có invitation_id + invited_email) bắt buộc phải gọi API reject
    if (targetInvite.invited_email && (targetInvite.invitation_id || targetInvite.token)) {
      if (!currentUser) {
        const msg = 'Vui lòng đăng nhập đúng tài khoản email được mời để từ chối lời mời.';
        setInviteModalError(msg);
        showToastMessage(`⚠️ ${msg}`);
        return;
      }

      isRejectingRef.current = true;
      setIsAcceptingInvite(true);
      setInviteModalError(null);
      try {
        const res = await api.households.rejectInvitation(
          targetInvite.invitation_id
            ? { invitation_id: targetInvite.invitation_id }
            : { token: targetInvite.token }
        );
        if (!res.success) {
          const msg = res.message || 'Không thể từ chối lời mời.';
          setInviteModalError(msg);
          showToastMessage(`⚠️ ${msg}`);
          return;
        }

        if (targetToken) {
          clearPendingInviteFromStorage(targetToken);
        }
        setIncomingInvitations((prev) => prev.filter((inv) => getInviteKey(inv) !== targetKey));
        setPendingInvitation(null);
        showToastMessage('Đã từ chối lời mời gia nhập gia đình.');
        await fetchBackendData(true);
      } catch (err: any) {
        const msg = err?.message || 'Không thể từ chối lời mời. Vui lòng thử lại.';
        if (isTerminalInviteError(err)) {
          if (targetToken) {
            clearPendingInviteFromStorage(targetToken);
          }
          setIncomingInvitations((prev) => prev.filter((inv) => getInviteKey(inv) !== targetKey));
          setPendingInvitation(null);
          showToastMessage(`⚠️ ${msg}`);
        } else {
          // Lỗi mạng / 5xx / 403 -> giữ nguyên lời mời trong danh sách thông báo để thử lại
          setInviteModalError(msg);
          showToastMessage(`⚠️ ${msg}`);
        }
      } finally {
        isRejectingRef.current = false;
        setIsAcceptingInvite(false);
      }
      return;
    }

    // Lời mời qua liên kết/QR không gắn email cá nhân -> chỉ xóa đúng token liên kết này
    clearPendingInviteFromStorage(targetInvite.token);
    setInviteModalError(null);
    setPendingInvitation(null);
    showToastMessage('Đã từ chối lời mời qua liên kết.');
  };

  const handleToggleTask = async (id: string) => {
    try {
      const res = await api.tasks.toggle(id);
      if (res.success) {
        setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)));
        await fetchBackendData(true);
      } else {
        showToastMessage(`⚠️ Không thể cập nhật việc nhà: ${res.message || 'Lỗi server'}`);
      }
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi cập nhật việc nhà: ${err?.message || 'Không thể kết nối máy chủ'}`);
    }
  };

  const handleAddTask = async (newTask: HouseholdTask) => {
    try {
      const res = await api.tasks.create({
        title: newTask.title,
        time: newTask.time,
        due_date: newTask.dueDate,
        amount: newTask.amount,
        assigned_to: newTask.assignedTo,
        assigned_to_user_id: newTask.assignedToUserId,
        avatar_url: newTask.avatarUrl,
        tag: newTask.tag,
        priority: newTask.priority,
        household_id: currentHouseholdId || undefined,
      });

      if (res.success && res.data) {
        const saved = mapBackendTaskToUi(res.data);
        setTasks((prev) => [saved, ...prev]);
        showToastMessage(`✅ Đã lưu việc nhà "${newTask.title}"!`);
        return;
      }
      showToastMessage(`⚠️ Lỗi lưu việc nhà: ${res.message || 'Không thể tạo việc nhà'}`);
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi lưu việc nhà: ${err.message || 'Không thể tạo việc nhà'}`);
    }
  };

  // 11. CHỨC NĂNG CÔNG NỢ (Không fallback local khi backend lỗi)
  const handleAddDebt = async (data: {
    type: DebtType;
    personName: string;
    phoneNumber?: string;
    amount: number;
    startDate?: string;
    dueDate?: string;
    note?: string;
    walletId?: string;
    affectWallet?: boolean;
  }): Promise<boolean> => {
    const resolvedWalletId = data.walletId === 'w-fund' ? (fundAccountId || undefined) : data.walletId;
    try {
      const res = await api.debts.create({
        type: data.type,
        person_name: data.personName,
        phone_number: data.phoneNumber,
        amount: data.amount,
        start_date: data.startDate,
        due_date: data.dueDate,
        note: data.note,
        wallet_id: resolvedWalletId,
        affect_wallet: data.affectWallet,
      });

      if (res.success && res.data) {
        const saved = mapBackendDebtToUi(res.data);
        setDebts((prev) => [saved, ...prev]);
        await fetchBackendData(true);
        showToastMessage(
          `✅ Đã lưu khoản ${data.type === 'lend' ? 'cho vay' : 'đi vay'} ${data.amount.toLocaleString('vi-VN')} đ!`
        );
        return true;
      }
      showToastMessage(`⚠️ ${res.message || 'Không thể lưu khoản công nợ'}`);
      return false;
    } catch (err: any) {
      if (isReconcilableServerError(err)) {
        await fetchBackendData(true);
        showToastMessage('⚠️ Mất kết nối khi lưu công nợ. Chưa xác nhận được kết quả. Hãy kiểm tra lịch sử trước khi thử lại.');
      } else {
        showToastMessage(`⚠️ Lỗi lưu công nợ: ${err?.message || 'Không thể tạo công nợ'}`);
      }
      return false;
    }
  };

  const handlePayDebt = async (data: {
    debtId: string;
    amount: number;
    note?: string;
    walletId?: string;
    affectWallet?: boolean;
    clientRequestId?: string;
  }): Promise<boolean> => {
    const targetDebt = debts.find((d) => d.id === data.debtId);
    if (targetDebt && data.amount > targetDebt.remainingAmount) {
      showToastMessage(`⚠️ Số tiền thanh toán không được vượt quá phần còn nợ (${targetDebt.remainingAmount.toLocaleString('vi-VN')} đ).`);
      return false;
    }

    const resolvedWalletId = data.walletId === 'w-fund' ? (fundAccountId || undefined) : data.walletId;
    if (data.affectWallet && data.walletId === 'w-fund' && !resolvedWalletId) {
      showToastMessage('⚠️ Không tìm thấy tài khoản Quỹ gia đình chung trên máy chủ.');
      return false;
    }

    try {
      const res = await api.debts.pay(data.debtId, {
        amount: data.amount,
        note: data.note,
        wallet_id: resolvedWalletId,
        affect_wallet: Boolean(data.affectWallet && resolvedWalletId),
        client_request_id: data.clientRequestId,
      });

      if (res.success && res.data) {
        const updated = mapBackendDebtToUi(res.data);
        setDebts((prev) => prev.map((d) => (d.id === data.debtId ? updated : d)));
        await fetchBackendData(true);
        showToastMessage(`✅ Đã ghi nhận thanh toán ${data.amount.toLocaleString('vi-VN')} đ!`);
        return true;
      }
      showToastMessage(`⚠️ ${res.message || 'Không thể thanh toán công nợ'}`);
      return false;
    } catch (err: any) {
      if (isReconcilableServerError(err)) {
        await fetchBackendData(true);
        showToastMessage('⚠️ Kết nối gián đoạn khi thanh toán công nợ. Chưa xác nhận được kết quả. Hãy kiểm tra lịch sử trước khi thử lại.');
      } else {
        showToastMessage(`⚠️ Lỗi thanh toán công nợ: ${err?.message || 'Thao tác thất bại'}`);
      }
      return false;
    }
  };

  const handleCreatePlan = async (data: {
    title: string;
    amount: number;
    category: string;
    walletId: string;
    walletName: string;
    frequency: 'monthly' | 'weekly' | 'yearly' | 'once';
    nextDueDate: string;
    note: string;
  }) => {
    try {
      const res = await api.plans.create({
        title: data.title,
        amount: data.amount,
        category: data.category,
        wallet_id: data.walletId || undefined,
        wallet_name: data.walletName,
        household_id: currentHouseholdId || undefined,
        frequency: data.frequency,
        next_due_date: data.nextDueDate,
        note: data.note,
      });
      if (res.success) {
        await fetchBackendData(true);
        showToastMessage(`✅ Đã lên lịch "${data.title}"`);
      }
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi lên lịch: ${err?.message || 'Không thể lưu kế hoạch'}`);
    }
  };

  const handlePayPlan = async (planId: string) => {
    try {
      const res = await api.plans.pay(planId);
      if (res.success) {
        await fetchBackendData(true);
        showToastMessage(`✅ ${res.message || 'Đã ghi chi kế hoạch!'}`);
      }
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi ghi chi: ${err?.message || 'Không thể thanh toán kế hoạch'}`);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      const res = await api.plans.delete(planId);
      if (res.success) {
        setSpendingPlans((prev) => prev.filter((p) => p.id !== planId));
        showToastMessage('✅ Đã xóa kế hoạch chi tiêu');
      }
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi xóa kế hoạch: ${err?.message || 'Thử lại sau'}`);
    }
  };

  const handleDeleteDebt = async (id: string): Promise<boolean> => {
    try {
      const res = await api.debts.delete(id);
      if (res.success) {
        setDebts((prev) => prev.filter((d) => d.id !== id));
        await fetchBackendData(true);
        showToastMessage('✅ Đã xóa khoản công nợ thành công!');
        return true;
      }
      showToastMessage(`⚠️ ${res.message || 'Không thể xóa công nợ'}`);
      return false;
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi xóa công nợ: ${err?.message || 'Không thể kết nối máy chủ'}`);
      return false;
    }
  };

  const renderActiveTabContent = () => {
    switch (activeTab) {
      case 'home':
        return (
          <ScrollView
            style={styles.scrollContent}
            contentContainerStyle={styles.scrollBody}
            refreshControl={
              <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} colors={['#056839']} tintColor="#056839" />
            }
          >
            <Greeting userName={currentUser?.name || 'bạn'} members={members} />
            <PersonalWalletCard
              userName={currentUser?.name || 'Cá nhân'}
              balance={personalBalance}
              familyFundBalance={fundBalance}
              initialHideBalance={userPreferences.hideBalanceDefault}
              onGoToFamilyFund={() => setActiveTab('wallet')}
              onDepositToFund={() => setActionModalType('deposit')}
              onAddIncome={() => setActionModalType('income')}
            />
            <MonthlySummary totalIncome={totalIncome} totalExpense={totalExpense} />
            <BudgetProgress
              spent={totalExpense}
              totalBudget={totalBudget}
              onOpenBudgetLimits={() => setBudgetLimitsVisible(true)}
            />
            <QuickActions
              onAddIncome={() => setActionModalType('income')}
              onDeposit={() => setActionModalType('deposit')}
              onAddExpense={() => setActionModalType('expense')}
              onTransfer={() => setActionModalType('transfer')}
              onScanQR={() => setActionModalType('qr')}
            />
            <TodayTasks
              tasks={tasks}
              onToggleTask={handleToggleTask}
              onViewAll={() => setActiveTab('tasks')}
            />
            <RecentTransactions
              transactions={transactions}
              onViewHistory={() => setStatementVisible(true)}
            />
          </ScrollView>
        );

      case 'wallet':
        return (
          <WalletTab
            fundBalance={fundBalance}
            fundWalletId={fundAccountId}
            wallets={wallets}
            transactions={transactions}
            members={members}
            spendingPlans={spendingPlans}
            userRole={userRole}
            initialHideBalance={userPreferences.hideBalanceDefault}
            onOpenDeposit={() => setActionModalType('deposit')}
            onOpenTransfer={() => setActionModalType('transfer')}
            onOpenAddWallet={() =>
              setWalletModal({ visible: true, mode: 'add', targetWallet: null })
            }
            onOpenEditWallet={(w) =>
              setWalletModal({ visible: true, mode: 'edit', targetWallet: w })
            }
            onOpenDeleteWallet={(w) =>
              setWalletModal({ visible: true, mode: 'delete', targetWallet: w })
            }
            onOpenStatement={() => setStatementVisible(true)}
            onOpenBudgetLimits={() => setBudgetLimitsVisible(true)}
            onCreatePlan={handleCreatePlan}
            onPayPlan={handlePayPlan}
            onDeletePlan={handleDeletePlan}
          />
        );

      case 'debts':
        return (
          <DebtsTab
            debts={debts}
            wallets={wallets}
            userRole={userRole}
            fundBalance={fundBalance}
            fundWalletId={fundAccountId}
            onAddDebt={handleAddDebt}
            onPayDebt={handlePayDebt}
            onDeleteDebt={handleDeleteDebt}
            onShowToast={showToastMessage}
          />
        );

      case 'statistics':
        return <StatisticsTab />;

      case 'tasks':
        const filteredTasks = userPreferences.taskFilterMyOnly
          ? tasks.filter(
              (t) =>
                (t.assignedTo || '').toLowerCase() === (currentUser?.name || '').toLowerCase()
            )
          : tasks;
        return (
          <TasksTab
            tasks={filteredTasks}
            members={members}
            onToggleTask={handleToggleTask}
            onAddTask={handleAddTask}
            showCreateModal={createTaskModalVisible}
            onCloseCreateModal={() => setCreateTaskModalVisible(false)}
          />
        );

      case 'family':
        return (
          <FamilyTab
            members={members}
            userRole={userRole}
            onOpenInviteModal={() => setInviteModalVisible(true)}
            onJoinByCode={handleJoinByCode}
          />
        );

      default:
        return <StatisticsTab />;
    }
  };

  const handleBottomNavAdd = () => {
    if (activeTab === 'tasks') {
      setCreateTaskModalVisible(true);
    } else if (activeTab === 'family') {
      setInviteModalVisible(true);
    } else {
      setActionModalType('quick_add');
    }
  };

  return (
    <ThemeProvider themeColor={userPreferences.themeColor}>
    <SafeAreaView style={styles.outerContainer}>
      <StatusBar style="dark" />
      {showSplash && (
        <SplashScreen onFinish={() => setShowSplash(false)} autoHideDuration={2200} />
      )}

      {showSplash ? null : !currentUser ? (
        <AuthScreen
          onLoginSuccess={handleLoginSuccess}
          inviteInfo={pendingInvitation ? {
            household_name: pendingInvitation.household_name,
            invited_by_name: pendingInvitation.invited_by_name,
            role_label: pendingInvitation.role_label,
          } : null}
        />
      ) : editProfileVisible ? (
        <SettingsScreen
          currentUser={currentUser}
          wallets={wallets}
          preferences={userPreferences}
          onBack={() => setEditProfileVisible(false)}
          onProfileUpdated={(updatedUser) => {
            setCurrentUser(updatedUser);
            showToastMessage('✅ Đã cập nhật thông tin tài khoản!');
          }}
          onPreferencesUpdated={handleUpdatePreferences}
          onLogout={() => {
            setEditProfileVisible(false);
            handleLogout();
          }}
        />
      ) : (
        <View style={styles.innerContainer}>
          <Header
            members={members}
            currentUser={currentUser}
            subtitle={
              activeTab === 'home'
                ? 'Trang Chủ'
                : activeTab === 'tasks'
                ? 'Công Việc'
                : activeTab === 'wallet'
                ? 'Ví Tiền & Quỹ Chung'
                : activeTab === 'debts'
                ? 'Sổ Công Nợ'
                : activeTab === 'statistics'
                ? 'Thống Kê'
                : 'Gia Đình'
            }
            unreadCount={allPendingInvites.length}
            onLogoClick={() => setShowSplash(true)}
            onOpenNotifications={async () => {
              setInviteModalError(null);
              if (allPendingInvites.length > 0) {
                setPendingInvitation(allPendingInvites[0]);
                return;
              }
              const storedToken =
                typeof window !== 'undefined' && window.localStorage
                  ? window.localStorage.getItem('homeflow_pending_invite_token')
                  : null;
              if (storedToken) {
                const reloaded = await loadInviteFromToken(storedToken, true);
                if (reloaded) return;
              }
              showToastMessage('Bạn không có thông báo mới!');
            }}
            onLogout={handleLogout}
            onOpenFamily={() => setActiveTab('family')}
            onOpenProfile={() => setEditProfileVisible(true)}
          />

          {renderActiveTabContent()}

          <BottomNav
            activeTab={activeTab}
            onChangeTab={setActiveTab}
            onOpenQuickAdd={handleBottomNavAdd}
          />

          {/* Modal Action Suite */}
          <ActionModal
            type={actionModalType}
            wallets={wallets}
            fundBalance={fundBalance}
            fundWalletId={fundAccountId}
            userRole={userRole}
            defaultWalletId={userPreferences.defaultWalletId}
            budgetLimits={budgetLimits}
            onClose={() => setActionModalType(null)}
            onSubmitExpense={handleAddExpense}
            onSubmitIncome={handleAddIncome}
            onSubmitDeposit={handleDeposit}
            onSubmitTransfer={handleTransfer}
            onNavigateTab={setActiveTab}
          />

          <WalletModal
            visible={walletModal.visible}
            mode={walletModal.mode}
            wallet={walletModal.targetWallet}
            wallets={wallets}
            userRole={userRole}
            members={members}
            hasTransactions={
              walletModal.targetWallet
                ? transactions.some(
                    (t) =>
                      t.sourceWalletId === walletModal.targetWallet?.id ||
                      t.destinationWalletId === walletModal.targetWallet?.id
                  )
                : false
            }
            onClose={() => setWalletModal({ visible: false, mode: null, targetWallet: null })}
            onAddWallet={handleAddWallet}
            onEditWallet={handleEditWallet}
            onDisableWallet={handleDisableWallet}
            onDeleteWallet={handleDeleteWallet}
          />

          <StatementModal
            visible={statementVisible}
            transactions={transactions}
            onClose={() => setStatementVisible(false)}
            onDeleteTransaction={handleDeleteTransaction}
          />

          <BudgetLimitModal
            visible={budgetLimitsVisible}
            budgets={budgetLimits}
            transactions={transactions}
            userRole={userRole}
            onClose={() => setBudgetLimitsVisible(false)}
            onUpdateLimit={handleUpdateLimit}
          />

          <InviteMemberModal
            visible={inviteModalVisible}
            householdId={currentHouseholdId}
            currentUserEmail={currentUser.email}
            userRole={userRole}
            members={members}
            invitations={invitations}
            onClose={() => setInviteModalVisible(false)}
            onSendInvitation={handleSendInvitation}
            onCancelInvitation={handleCancelInvitation}
          />
        </View>
      )}

      <ConfirmInviteModal
        visible={!!pendingInvitation}
        loading={isAcceptingInvite}
        invitationInfo={pendingInvitation}
        pendingCount={allPendingInvites.length}
        currentIndex={Math.max(
          0,
          pendingInvitation
            ? allPendingInvites.findIndex((inv) => getInviteKey(inv) === getInviteKey(pendingInvitation))
            : 0
        )}
        errorMsg={inviteModalError}
        onClose={handleCloseConfirmInvite}
        onConfirm={handleConfirmJoinHousehold}
        onReject={handleRejectInvitation}
        onNextInvite={handleNextIncomingInvitation}
      />

      {toast && (
        <View style={styles.toastContainer}>
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  innerContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    position: 'relative',
  },
  scrollContent: {
    flex: 1,
  },
  scrollBody: {
    paddingBottom: 20,
  },
  toastContainer: {
    position: 'absolute',
    bottom: 80,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 99,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
});

export default App;
