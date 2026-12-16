import { useState, useEffect, useCallback, useRef } from 'react';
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
  const shownIncomingIdsRef = useRef<Set<string>>(new Set());
  const [isAcceptingInvite, setIsAcceptingInvite] = useState<boolean>(false);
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
  const fundBalance =
    familyFundBalance > 0 || totalFundOutflows > 0
      ? familyFundBalance
      : Math.max(0, totalContributions - totalFundOutflows);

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

  const clearPendingInviteFromStorage = () => {
    if (typeof window !== 'undefined') {
      if (window.history && window.location) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      if (window.localStorage) {
        window.localStorage.removeItem('homeflow_pending_invite_token');
      }
    }
  };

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

      // Khôi phục từ localStorage nếu trước đó chưa đăng nhập
      if (!inviteToken && window.localStorage) {
        inviteToken = window.localStorage.getItem('homeflow_pending_invite_token');
      }

      if (inviteToken) {
        if (window.localStorage) {
          window.localStorage.setItem('homeflow_pending_invite_token', inviteToken);
        }
        api.households
          .getInvitationInfo(inviteToken)
          .then((res) => {
            if (res.success && res.data) {
              setPendingInvitation({
                token: inviteToken!,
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
              });
            } else {
              clearPendingInviteFromStorage();
            }
          })
          .catch((err: any) => {
            console.warn('Lỗi đọc thông tin lời mời:', err);
            clearPendingInviteFromStorage();
            if (err?.message) {
              showToastMessage(`⚠️ ${err.message}`);
            }
          });
      }
    }
  }, [currentUser?.id]);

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
      // 1. Tải danh sách giao dịch trước để nhận diện chính xác các khoản đóng góp quỹ
      const transactionsRes = await api.transactions.list({ limit: 50 });
      let currentTransactions = transactions;
      if (transactionsRes.success && Array.isArray(transactionsRes.data)) {
        const mappedTx = transactionsRes.data.map((transaction) =>
          mapBackendTransactionToUi(transaction)
        );
        currentTransactions = mappedTx;
        setTransactions(mappedTx);
      }

      // Tính tổng tiền đã đóng góp vào Quỹ chung từ transactions
      const contribTotal = currentTransactions
        .filter((t) => t.type === 'contribution')
        .reduce((sum, t) => sum + Math.abs(t.amount || 0), 0);

      // 2. Tải thông tin gia đình & danh sách ví tiền từ MongoDB
      const [hhRes, accountsRes] = await Promise.all([
        api.households.list(),
        api.accounts.list(),
      ]);

      let activeHhId = currentHouseholdId;
      if (!activeHhId && typeof window !== 'undefined' && window.localStorage) {
        try {
          activeHhId = window.localStorage.getItem('homeflow_active_household_id') || '';
        } catch {}
      }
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
            return {
              id: m.user_id || m.id,
              name: m.display_name || m.name || 'Thành viên',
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
              const mappedInvs: FamilyInvitation[] = invRes.data
                .filter((inv: any) => inv.invited_email && String(inv.invited_email).trim() !== '')
                .map((inv: any) => ({
                  id: inv.id,
                  email: inv.invited_email,
                  role: (inv.role?.toUpperCase() === 'OWNER' ? 'OWNER' : 'MEMBER') as RoleType,
                  status: inv.status === 'rejected' ? 'rejected' : inv.status === 'accepted' ? 'accepted' : 'pending',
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
        // Lọc bỏ Quỹ chung khỏi danh sách ví tiền, chỉ giữ ví cá nhân
        const personalMappedWallets = accountsRes.data
          .filter(
            (acc: any) =>
              !acc.household_id &&
              !acc.name?.toLowerCase().includes('quỹ') &&
              !acc.name?.toLowerCase().includes('quy')
          )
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

  // 1. CHỨC NĂNG THÊM VÍ (Lưu vào MongoDB Atlas: collection accounts)
  const handleAddWallet = async (data: {
    name: string;
    type: WalletType;
    initialBalance: number;
    ownerName: string;
  }) => {
    // Thêm ví mới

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
        showToastMessage(`Đã thêm ví "${data.name}" lên MongoDB Atlas thành công!`);
        return;
      }
    } catch {
      // Fallback local nếu server chưa bật
    }

    const newW: Wallet = {
      id: `w-${Date.now()}`,
      name: data.name,
      type: data.type,
      balance: data.initialBalance,
      initialBalance: data.initialBalance,
      ownerName: data.ownerName,
      active: true,
      createdAt: new Date().toLocaleDateString('vi-VN'),
    };

    setWallets((prev) => [...prev, newW]);
    showToastMessage(`Đã thêm ví mới "${data.name}" thành công!`);
  };

  // 2. CHỨC NĂNG SỬA VÍ (Cập nhật MongoDB Atlas)
  const handleEditWallet = async (
    id: string,
    data: { name: string; type: WalletType; ownerName: string }
  ) => {
    // Sửa ví

    try {
      await api.accounts.update(id, {
        name: data.name,
        type: mapUiWalletTypeToBackend(data.type),
      });
    } catch {
      // ignore
    }

    setWallets((prev) =>
      prev.map((w) => (w.id === id ? { ...w, ...data, updatedAt: new Date().toLocaleDateString('vi-VN') } : w))
    );
    showToastMessage(`Đã cập nhật thông tin ví "${data.name}"`);
  };

  // 3. VÔ HIỆU HÓA VÍ (Lưu trữ is_archived: true trong MongoDB)
  const handleDisableWallet = async (id: string) => {

    try {
      await api.accounts.update(id, { is_archived: true });
    } catch {
      // ignore
    }

    setWallets((prev) =>
      prev.map((w) => (w.id === id ? { ...w, active: false } : w))
    );
    const target = wallets.find((w) => w.id === id);
    showToastMessage(`Đã vô hiệu hóa ví "${target?.name || ''}"`);
  };

  // 4. XÓA VÍ
  const handleDeleteWallet = async (id: string) => {

    try {
      await api.accounts.delete(id);
    } catch {
      // ignore
    }

    const target = wallets.find((w) => w.id === id);
    setWallets((prev) => prev.filter((w) => w.id !== id));
    showToastMessage(`Đã xóa hoàn toàn ví "${target?.name || ''}"`);
  };

  // 5. CHUYỂN TIỀN NỘI BỘ (Lưu vào MongoDB Atlas)
  const handleTransfer = async (data: {
    fromWalletId: string;
    toWalletId: string;
    amount: number;
    note?: string;
    dateTime?: string;
  }) => {
    const virtualFundWallet: Wallet = {
      id: fundAccountId || 'w-fund',
      name: 'Quỹ gia đình chung',
      type: 'Quỹ chung',
      balance: fundBalance,
      active: true,
      owner: 'Gia đình',
    };
    const transferPool = [...wallets, virtualFundWallet];

    const sourceW = transferPool.find((w) => w.id === data.fromWalletId);
    const destW = transferPool.find((w) => w.id === data.toWalletId);

    if (!sourceW || !destW) {
      showToastMessage('Ví không hợp lệ.');
      return;
    }

    if (sourceW.balance < data.amount) {
      showToastMessage(`Số dư ví "${sourceW.name}" không đủ.`);
      return;
    }

    const isSourceFund =
      sourceW.id === 'w-fund' || sourceW.id === fundAccountId || sourceW.type === 'Quỹ chung';
    const isDestFund =
      destW.id === 'w-fund' || destW.id === fundAccountId || destW.type === 'Quỹ chung';

    // Nếu ví Quỹ chung đang dùng ID tạm 'w-fund', thử lấy ID thật từ backend trước khi transfer
    let resolvedFromId = sourceW.id;
    let resolvedToId = destW.id;
    if (resolvedFromId === 'w-fund' || resolvedToId === 'w-fund') {
      try {
        const accRes = await api.accounts.list();
        const backendFundAcc = accRes.data?.find(
          (a: any) =>
            a.household_id ||
            a.name?.toLowerCase().includes('quỹ') ||
            a.name?.toLowerCase().includes('quy')
        );
        if (backendFundAcc?.id) {
          setFundAccountId(backendFundAcc.id);
          if (isSourceFund) resolvedFromId = backendFundAcc.id;
          if (isDestFund) resolvedToId = backendFundAcc.id;
        }
      } catch {
        // Bỏ qua nếu offline
      }
    }

    // Nếu cả 2 ví đều có ID thật trên backend -> gọi API transfer
    if (resolvedFromId !== 'w-fund' && resolvedToId !== 'w-fund') {
      try {
        const res = await api.transactions.transfer({
          from_account_id: resolvedFromId,
          to_account_id: resolvedToId,
          amount: data.amount,
          note: data.note,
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
          await fetchBackendData();
          showToastMessage(`✅ Đã chuyển ${data.amount.toLocaleString('vi-VN')} đ từ ${sourceW.name} đến ${destW.name}`);
          return;
        }
      } catch (err: any) {
        console.warn('Lỗi chuyển tiền backend, chuyển local:', err);
      }
    } else if (isSourceFund && !isDestFund) {
      // Quỹ ảo -> ví cá nhân thật: ghi nhận giao dịch income vào ví đích trên backend
      try {
        await api.transactions.create({
          account_id: destW.id,
          amount: data.amount,
          type: 'income',
          category: 'Chuyển từ quỹ',
          note: data.note || `Nhận chuyển từ Quỹ gia đình chung`,
        });
      } catch (err) {
        console.warn('Lỗi đồng bộ chuyển từ quỹ lên backend:', err);
      }
    } else if (!isSourceFund && isDestFund) {
      // Ví cá nhân thật -> quỹ ảo: ghi nhận giao dịch expense từ ví nguồn trên backend
      try {
        await api.transactions.create({
          account_id: sourceW.id,
          amount: data.amount,
          type: 'expense',
          category: 'Đóng góp quỹ',
          note: data.note || `Chuyển vào Quỹ gia đình chung`,
        });
      } catch (err) {
        console.warn('Lỗi đồng bộ chuyển vào quỹ lên backend:', err);
      }
    }

    // Cập nhật số dư local cho cả Quỹ chung và Ví cá nhân
    if (isSourceFund) {
      setFamilyFundBalance(Math.max(0, fundBalance - data.amount));
    }
    if (isDestFund) {
      setFamilyFundBalance(fundBalance + data.amount);
    }

    setWallets((prev) =>
      prev.map((w) => {
        if (!isSourceFund && w.id === sourceW.id) return { ...w, balance: w.balance - data.amount };
        if (!isDestFund && w.id === destW.id) return { ...w, balance: w.balance + data.amount };
        return w;
      })
    );

    const localTx: Transaction = {
      id: `tx-${Date.now()}`,
      title: data.note || (isDestFund ? `Góp quỹ gia đình` : `Chuyển ví: ${sourceW.name} ➔ ${destW.name}`),
      user: currentUser?.name || 'Tôi',
      time: 'Vừa xong',
      amount: data.amount,
      type: isDestFund ? 'contribution' : 'transfer',
      category: isDestFund ? 'Đóng góp quỹ' : 'Chuyển ví',
      iconType: 'transfer',
      sourceWalletId: sourceW.id,
      sourceWalletName: sourceW.name,
      destinationWalletId: destW.id,
      destinationWalletName: destW.name,
    };
    setTransactions((prev) => [localTx, ...prev]);

    showToastMessage(`✅ Đã chuyển ${data.amount.toLocaleString('vi-VN')} đ từ ${sourceW.name} đến ${destW.name}`);
  };

  // 6. NẠP QUỸ CHUNG (Lưu vào MongoDB Atlas - Quỹ chung ĐỘC LẬP)
  const handleDeposit = async (data: {
    amount: number;
    user: string;
    note: string;
    sourceWalletId?: string;
    dateTime?: string;
  }) => {
    // 1. Xác định chính xác ví nguồn cá nhân trích nộp
    const sourceW =
      wallets.find((w) => w.id === data.sourceWalletId) ||
      wallets[0];

    if (!sourceW) {
      showToastMessage('Vui lòng chọn nguồn tiền nạp quỹ.');
      return;
    }

    if (sourceW.balance < data.amount) {
      showToastMessage(`Số dư ví "${sourceW.name}" không đủ để nạp quỹ.`);
      return;
    }

    // 2. Cập nhật số dư: Trừ tiền ví cá nhân, Quỹ gia đình tăng độc lập
    const newSourceBal = sourceW.balance - data.amount;
    const newFundBalance = familyFundBalance + data.amount;
    setWallets((prev) =>
      prev.map((w) => (w.id === sourceW.id ? { ...w, balance: newSourceBal } : w))
    );
    setFamilyFundBalance(newFundBalance);

    const depositTx: Transaction = {
      id: `tx-${Date.now()}`,
      title: data.note || 'Nộp quỹ gia đình',
      user: data.user || currentUser?.name || 'Tôi',
      time: 'Vừa xong',
      amount: data.amount,
      type: 'contribution',
      category: 'Đóng góp quỹ',
      iconType: 'transfer',
      sourceWalletId: sourceW.id,
      sourceWalletName: sourceW.name,
    };
    setTransactions((prev) => [depositTx, ...prev]);

    try {
      // Tìm tài khoản Quỹ chung trên backend (ưu tiên đúng gia đình đang hoạt động & ví có số dư)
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

      if (backendFundAcc && backendFundAcc.id !== sourceW.id) {
        setFundAccountId(backendFundAcc.id);
        const transferRes = await api.transactions.transfer({
          from_account_id: sourceW.id,
          to_account_id: backendFundAcc.id,
          amount: data.amount,
          note: data.note || 'Nạp quỹ chung gia đình',
        });
        if (transferRes.balances?.to_balance !== undefined) {
          setFamilyFundBalance(transferRes.balances.to_balance);
        }
        await fetchBackendData(true);
        showToastMessage(`✅ Đã nộp +${data.amount.toLocaleString('vi-VN')} đ từ ${sourceW.name} vào Quỹ chung`);
        return;
      }

      throw new Error('Không tìm thấy tài khoản Quỹ gia đình chung trên server');
    } catch (err: any) {
      // Hoàn tác số dư local nếu lưu backend thất bại để không hiển thị số dư ảo
      setWallets((prev) =>
        prev.map((w) => (w.id === sourceW.id ? { ...w, balance: sourceW.balance } : w))
      );
      setFamilyFundBalance(familyFundBalance);
      setTransactions((prev) => prev.filter((t) => t.id !== depositTx.id));
      showToastMessage(`⚠️ Lỗi nạp quỹ: ${err?.message || 'Không thể kết nối server'}`);
    }
  };

  // 7. THÊM KHOẢN CHI TIÊU (Lưu vào MongoDB Atlas)
  const handleAddExpense = async (data: {
    title: string;
    amount: number;
    category: string;
    user: string;
    sourceWalletId?: string;
    dateTime?: string;
  }) => {
    const targetWallet = wallets.find((w) => w.id === data.sourceWalletId) || wallets[0];
    if (!targetWallet) {
      showToastMessage('Vui lòng tạo hoặc chọn ví tiền trước khi chi tiêu.');
      return;
    }

    if (targetWallet.balance < data.amount) {
      showToastMessage(`⚠️ Không đủ tiền thực hiện yêu cầu! Số dư ví "${targetWallet.name}" chỉ còn ${targetWallet.balance.toLocaleString('vi-VN')} đ.`);
      return;
    }

    try {
      const res = await api.transactions.create({
        account_id: targetWallet.id,
        amount: data.amount,
        type: 'expense',
        category: data.category,
        note: data.title,
      });

      if (res.success && res.data) {
        const newTx = mapBackendTransactionToUi(res.data);
        newTx.category = data.category;
        newTx.user = data.user;
        newTx.sourceWalletName = targetWallet.name;
        setTransactions((prev) => [newTx, ...prev]);

        const newBalance = res.balance !== undefined ? res.balance : targetWallet.balance - data.amount;
        setWallets((prev) =>
          prev.map((w) => (w.id === targetWallet.id ? { ...w, balance: newBalance } : w))
        );

        showToastMessage(`✅ Đã lưu chi tiêu -${data.amount.toLocaleString('vi-VN')} đ lên MongoDB Atlas!`);
      } else {
        showToastMessage(`⚠️ Lỗi: ${res.message || 'Không thể tạo chi tiêu'}`);
      }
    } catch (err: any) {
      console.warn('Lỗi lưu giao dịch MongoDB:', err);
      showToastMessage(`⚠️ Lỗi lưu MongoDB: ${err.message || 'Không thể tạo giao dịch'}`);
    }
  };

  // 8. THÊM KHOẢN THU NHẬP (Lưu vào MongoDB Atlas)
  const handleAddIncome = async (data: {
    title: string;
    amount: number;
    category: string;
    user: string;
    destinationWalletId?: string;
    dateTime?: string;
  }) => {
    const targetWallet =
      wallets.find((w) => w.id === data.destinationWalletId) ||
      wallets[0];

    if (!targetWallet) {
      showToastMessage('Vui lòng tạo hoặc chọn ví tiền để nhận thu nhập.');
      return;
    }

    try {
      const res = await api.transactions.create({
        account_id: targetWallet.id,
        amount: data.amount,
        type: 'income',
        category: data.category,
        note: data.title,
      });

      if (res.success && res.data) {
        const newTx = mapBackendTransactionToUi(res.data);
        newTx.category = data.category || 'Thu nhập';
        newTx.user = data.user || currentUser?.name || 'Tôi';
        newTx.sourceWalletName = targetWallet.name;
        setTransactions((prev) => [newTx, ...prev]);

        const newBalance = res.balance !== undefined ? res.balance : targetWallet.balance + data.amount;
        setWallets((prev) =>
          prev.map((w) => (w.id === targetWallet.id ? { ...w, balance: newBalance } : w))
        );

        showToastMessage(`✅ Đã lưu khoản thu +${data.amount.toLocaleString('vi-VN')} đ lên MongoDB Atlas!`);
        return;
      } else {
        showToastMessage(`⚠️ Lỗi: ${res.message || 'Không thể tạo thu nhập'}`);
      }
    } catch (err: any) {
      console.warn('Lỗi lưu thu nhập MongoDB, lưu local:', err);
    }

    // Local fallback
    const newTx: Transaction = {
      id: `tx-${Date.now()}`,
      title: data.title || 'Khoản thu nhập',
      user: data.user || currentUser?.name || 'Tôi',
      time: 'Vừa xong',
      amount: data.amount,
      type: 'income',
      category: data.category || 'Thu nhập',
      iconType: 'salary',
      sourceWalletId: targetWallet.id,
      sourceWalletName: targetWallet.name,
    };
    setTransactions((prev) => [newTx, ...prev]);
    setWallets((prev) =>
      prev.map((w) => (w.id === targetWallet.id ? { ...w, balance: w.balance + data.amount } : w))
    );
    showToastMessage(`✅ Đã thêm khoản thu +${data.amount.toLocaleString('vi-VN')} đ vào ví "${targetWallet.name}"!`);
  };

  // 9. XÓA GIAO DỊCH (Xóa khỏi MongoDB Atlas và cập nhật lại số dư ví)
  const handleDeleteTransaction = async (id: string) => {

    try {
      const res = await api.transactions.delete(id);
      if (res.success) {
        setTransactions((prev) => prev.filter((t) => t.id !== id));
        await fetchBackendData();
        showToastMessage('✅ Đã xóa giao dịch khỏi MongoDB Atlas thành công!');
      } else {
        showToastMessage(`⚠️ Không thể xóa: ${res.message || 'Lỗi server'}`);
      }
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi xóa giao dịch: ${err.message || 'Không thể xóa'}`);
    }
  };

  // 8. CẬP NHẬT HẠN MỨC
  const handleUpdateLimit = (category: string, newLimit: number) => {

    setBudgetLimits((prev) => {
      const updated = prev.some((b) => b.category === category)
        ? prev.map((b) => (b.category === category ? { ...b, limit: newLimit } : b))
        : [...prev, { id: `b-${Date.now()}`, category, limit: newLimit }];
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem('homeflow_budget_limits', JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });
    showToastMessage(`Đã cập nhật hạn mức danh mục "${category}" thành ${newLimit.toLocaleString('vi-VN')} đ`);
  };

  // 9. MỜI NGƯỜI THÂN
  const handleSendInvitation = async (
    email: string,
    role: RoleType
  ): Promise<{ success: boolean; message?: string }> => {
    if (userRole !== 'OWNER') {
      const msg = 'Chỉ Chủ hộ gia đình mới có quyền gửi lời mời.';
      showToastMessage(`⚠️ ${msg}`);
      return { success: false, message: msg };
    }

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
        showToastMessage(`Đã gửi lời mời tới ${email.trim().toLowerCase()}`);
        return { success: true };
      }

      const msg = res.message || 'Không thể gửi lời mời.';
      showToastMessage(`⚠️ ${msg}`);
      return { success: false, message: msg };
    } catch (err: any) {
      const msg = err?.message || 'Không thể gửi lời mời.';
      showToastMessage(`⚠️ ${msg}`);
      return { success: false, message: msg };
    }
  };

  const handleCancelInvitation = async (id: string) => {
    if (userRole !== 'OWNER') return;
    try {
      await api.households.cancelInvitation(currentHouseholdId || 'default-household', id);
      setInvitations((prev) => prev.filter((inv) => inv.id !== id));
      showToastMessage('Đã hủy lời mời.');
    } catch (err: any) {
      showToastMessage(`⚠️ ${err?.message || 'Không thể hủy lời mời.'}`);
    }
  };

  // 10. XÁC NHẬN HOẶC TỪ CHỐI LỜI MỜI GIA NHẬP GIA ĐÌNH QUA LINK / EMAIL
  const handleConfirmJoinHousehold = async () => {
    if (!pendingInvitation) return;

    if (!currentUser) {
      showToastMessage('Vui lòng đăng nhập để hoàn tất việc tham gia gia đình.');
      return;
    }

    setIsAcceptingInvite(true);
    try {
      const acceptPayload = pendingInvitation.token
        ? { token: pendingInvitation.token }
        : { invitation_id: pendingInvitation.invitation_id };
      const res = await api.households.acceptInvitation(acceptPayload);
      if (res.success) {
        showToastMessage(`🎉 Bạn đã tham gia gia đình "${pendingInvitation.household_name}" thành công!`);
        clearPendingInviteFromStorage();
        setIncomingInvitations((prev) =>
          prev.filter(
            (inv) =>
              inv.invitation_id !== pendingInvitation.invitation_id &&
              inv.household_id !== pendingInvitation.household_id
          )
        );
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
        showToastMessage(`⚠️ ${res.message || 'Không thể chấp nhận lời mời'}`);
      }
    } catch (err: any) {
      showToastMessage(`⚠️ Lỗi: ${err.message || 'Không thể chấp nhận lời mời'}`);
      clearPendingInviteFromStorage();
      setPendingInvitation(null);
    } finally {
      setIsAcceptingInvite(false);
    }
  };

  const handleJoinByCode = async (codeOrLink: string): Promise<boolean> => {
    try {
      const res = await api.households.acceptInvitation(codeOrLink);
      if (res.success) {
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
    }
  };

  const handleRejectInvitation = async () => {
    const targetInvite = pendingInvitation;
    if (
      targetInvite &&
      currentUser &&
      targetInvite.invited_email &&
      (targetInvite.invitation_id || targetInvite.token)
    ) {
      try {
        await api.households.rejectInvitation(
          targetInvite.invitation_id
            ? { invitation_id: targetInvite.invitation_id }
            : { token: targetInvite.token }
        );
        setIncomingInvitations((prev) =>
          prev.filter((inv) => inv.invitation_id !== targetInvite.invitation_id)
        );
      } catch (err: any) {
        console.warn('Lỗi từ chối lời mời:', err);
      }
    }
    clearPendingInviteFromStorage();
    setPendingInvitation(null);
    showToastMessage('Đã từ chối lời mời gia nhập gia đình.');
  };

  const handleToggleTask = async (id: string) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)));
    try {
      await api.tasks.toggle(id);
    } catch (err: any) {
      console.warn('Lỗi cập nhật việc nhà trên MongoDB:', err);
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
        showToastMessage(`✅ Đã lưu việc nhà "${newTask.title}" lên MongoDB Atlas!`);
        return;
      }
    } catch (err: any) {
      console.warn('Lỗi lưu việc nhà lên MongoDB Atlas:', err);
      showToastMessage(`⚠️ Lỗi lưu việc nhà: ${err.message || 'Không thể tạo việc nhà'}`);
    }

    setTasks((prev) => [newTask, ...prev]);
  };

  // 11. CHỨC NĂNG CÔNG NỢ (Lưu vào MongoDB Atlas hoặc Local)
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
  }) => {
    try {
      const res = await api.debts.create({
        type: data.type,
        person_name: data.personName,
        phone_number: data.phoneNumber,
        amount: data.amount,
        start_date: data.startDate,
        due_date: data.dueDate,
        note: data.note,
        wallet_id: data.walletId,
        affect_wallet: data.affectWallet,
      });

      if (res.success && res.data) {
        const saved = mapBackendDebtToUi(res.data);
        setDebts((prev) => [saved, ...prev]);
        if (data.affectWallet && data.walletId) {
          await fetchBackendData();
        }
        showToastMessage(
          `✅ Đã lưu khoản ${data.type === 'lend' ? 'cho vay' : 'đi vay'} ${data.amount.toLocaleString('vi-VN')} đ!`
        );
        return;
      }
    } catch (err: any) {
      console.warn('Lỗi lưu công nợ backend, lưu local:', err);
    }

    // Local fallback
    const targetWallet = wallets.find((w) => w.id === data.walletId);
    const newDebt: DebtItem = {
      id: `debt-${Date.now()}`,
      type: data.type,
      personName: data.personName,
      phoneNumber: data.phoneNumber,
      amount: data.amount,
      paidAmount: 0,
      remainingAmount: data.amount,
      startDate: new Date().toLocaleDateString('vi-VN'),
      dueDate: data.dueDate,
      note: data.note,
      status: 'pending',
      walletId: data.walletId,
      walletName: targetWallet?.name,
      payments: [],
      createdAt: new Date().toLocaleDateString('vi-VN'),
    };

    setDebts((prev) => [newDebt, ...prev]);

    if (data.affectWallet && targetWallet) {
      const balanceChange = data.type === 'lend' ? -data.amount : data.amount;
      setWallets((prev) =>
        prev.map((w) => (w.id === targetWallet.id ? { ...w, balance: w.balance + balanceChange } : w))
      );
    }

    showToastMessage(
      `✅ Đã tạo khoản nợ: ${data.personName} (${data.amount.toLocaleString('vi-VN')} đ)`
    );
  };

  const handlePayDebt = async (data: {
    debtId: string;
    amount: number;
    note?: string;
    walletId?: string;
    affectWallet?: boolean;
  }) => {
    const isFundPayment = data.walletId === 'w-fund' || (fundAccountId && data.walletId === fundAccountId);
    const isVirtualFund = data.walletId === 'w-fund';
    const targetDebt = debts.find((d) => d.id === data.debtId);

    try {
      const res = await api.debts.pay(data.debtId, {
        amount: data.amount,
        note: data.note,
        wallet_id: isVirtualFund ? undefined : data.walletId,
        affect_wallet: isVirtualFund ? false : data.affectWallet,
      });

      if (res.success && res.data) {
        const updated = mapBackendDebtToUi(res.data);
        setDebts((prev) => prev.map((d) => (d.id === data.debtId ? updated : d)));
        if (data.affectWallet && isVirtualFund && targetDebt) {
          const delta = targetDebt.type === 'lend' ? data.amount : -data.amount;
          setFamilyFundBalance((prev) => Math.max(0, prev + delta));
        } else if (data.affectWallet && data.walletId) {
          await fetchBackendData();
        }
        showToastMessage(`✅ Đã ghi nhận thanh toán ${data.amount.toLocaleString('vi-VN')} đ!`);
        return;
      }
    } catch (err: any) {
      console.warn('Lỗi thanh toán công nợ backend, lưu local:', err);
    }

    // Local fallback
    const targetWallet = wallets.find((w) => w.id === data.walletId);

    setDebts((prev) =>
      prev.map((d) => {
        if (d.id !== data.debtId) return d;
        const newPaid = d.paidAmount + data.amount;
        const newRemaining = Math.max(0, d.amount - newPaid);
        const newStatus = newRemaining === 0 ? 'completed' : 'partial';
        return {
          ...d,
          paidAmount: newPaid,
          remainingAmount: newRemaining,
          status: newStatus,
        };
      })
    );

    if (data.affectWallet && targetDebt) {
      const balanceChange = targetDebt.type === 'lend' ? data.amount : -data.amount;
      if (isFundPayment) {
        setFamilyFundBalance((prev) => Math.max(0, prev + balanceChange));
      } else if (targetWallet) {
        setWallets((prev) =>
          prev.map((w) => (w.id === targetWallet.id ? { ...w, balance: w.balance + balanceChange } : w))
        );
      }
    }

    showToastMessage(`✅ Đã thanh toán ${data.amount.toLocaleString('vi-VN')} đ`);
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

  const handleDeleteDebt = async (id: string) => {
    try {
      const res = await api.debts.delete(id);
      if (res.success) {
        setDebts((prev) => prev.filter((d) => d.id !== id));
        showToastMessage('✅ Đã xóa khoản công nợ thành công!');
        return;
      }
    } catch (err: any) {
      console.warn('Lỗi xóa công nợ backend, xóa local:', err);
    }

    setDebts((prev) => prev.filter((d) => d.id !== id));
    showToastMessage('✅ Đã xóa khoản công nợ');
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
            unreadCount={incomingInvitations.length}
            onLogoClick={() => setShowSplash(true)}
            onOpenNotifications={() => {
              if (incomingInvitations.length > 0) {
                setPendingInvitation(incomingInvitations[0]);
              } else {
                showToastMessage('Bạn không có thông báo mới!');
              }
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
        onConfirm={handleConfirmJoinHousehold}
        onReject={handleRejectInvitation}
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
