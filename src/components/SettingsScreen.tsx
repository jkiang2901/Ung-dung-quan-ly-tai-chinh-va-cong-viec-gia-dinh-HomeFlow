import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Image,
  ActivityIndicator,
  Switch,
  Platform,
  SafeAreaView,
} from 'react-native';
import {
  ArrowLeft,
  ChevronRight,
  User,
  Lock,
  Sliders,
  MessageSquarePlus,
  LogOut,
  Image as ImageIcon,
  Phone,
  Globe,
  Send,
  Trash2,
  Eye,
  EyeOff,
} from 'lucide-react-native';
import type { AuthUser, Wallet, UserPreferences, ThemeColor } from '../types';
import { DEFAULT_USER_PREFERENCES } from '../types';
import { api } from '../services/api';
import { useTheme, THEMES } from '../context/ThemeContext';
import { CUTE_PRESET_AVATARS } from '../utils/avatars';

type SettingsSection = 'menu' | 'profile' | 'password' | 'preferences' | 'requests';

interface SettingsScreenProps {
  currentUser: AuthUser | null;
  wallets?: Wallet[];
  preferences?: UserPreferences;
  onBack: () => void;
  onProfileUpdated: (updatedUser: AuthUser) => void;
  onPreferencesUpdated?: (prefs: UserPreferences) => void;
  onLogout: () => void;
}

const THEME_OPTIONS: { id: ThemeColor; name: string; color: string; desc: string }[] = [
  { id: 'green', name: 'Xanh Emerald', color: '#056839', desc: 'Thịnh vượng & Gắn kết' },
  { id: 'blue', name: 'Xanh Sapphire', color: '#2563EB', desc: 'Hiện đại & Thanh lịch' },
  { id: 'orange', name: 'Cam Hoàng Hôn', color: '#EA580C', desc: 'Ấm áp & Tươi sáng' },
  { id: 'purple', name: 'Tím Thạch Anh', color: '#7C3AED', desc: 'Sang trọng & Tinh tế' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  currentUser,
  wallets = [],
  preferences = DEFAULT_USER_PREFERENCES,
  onBack,
  onProfileUpdated,
  onPreferencesUpdated,
  onLogout,
}) => {
  const { colors: ctxColors } = useTheme();
  const [section, setSection] = useState<SettingsSection>('menu');

  // Messages
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // 1. Profile state
  const [displayName, setDisplayName] = useState(currentUser?.name || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(currentUser?.avatar || CUTE_PRESET_AVATARS[0]);
  const [timezone, setTimezone] = useState('Asia/Ho_Chi_Minh');
  const [profileLoading, setProfileLoading] = useState(false);

  // 2. Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);

  // 3. Preferences state
  const [hideBalanceDefault, setHideBalanceDefault] = useState(preferences.hideBalanceDefault);
  const [selectedWalletId, setSelectedWalletId] = useState(preferences.defaultWalletId || '');
  const [themeColor, setThemeColor] = useState<ThemeColor>(preferences.themeColor || 'green');
  const [budgetAlerts, setBudgetAlerts] = useState(preferences.budgetAlerts);
  const [notifyDailyTasks, setNotifyDailyTasks] = useState(preferences.notifyDailyTasks);
  const [taskFilterMyOnly, setTaskFilterMyOnly] = useState(preferences.taskFilterMyOnly);

  // 4. Requests state
  const [reqType, setReqType] = useState<'delete_account' | 'support' | 'feature' | 'other'>('support');
  const [reqEmail, setReqEmail] = useState(currentUser?.email || '');
  const [reqTitle, setReqTitle] = useState('');
  const [reqMessage, setReqMessage] = useState('');
  const [myRequests, setMyRequests] = useState<any[]>([]);
  const [reqLoading, setReqLoading] = useState(false);

  const previewColors = THEMES[themeColor] || ctxColors;
  const activeWallets = wallets.filter((w) => w.active);

  useEffect(() => {
    if (currentUser) {
      setDisplayName(currentUser.name || '');
      setPhone(currentUser.phone || '');
      setAvatarUrl(currentUser.avatar || CUTE_PRESET_AVATARS[0]);
      setReqEmail((prev) => prev || currentUser.email || '');
    }
  }, [currentUser]);

  const clearFeedback = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const openSection = (next: SettingsSection) => {
    clearFeedback();
    setSection(next);
    if (next === 'requests') {
      void loadMyRequests();
    }
  };

  const loadMyRequests = async () => {
    try {
      const res = await api.requests.listMy();
      if (res.success && Array.isArray(res.data)) {
        setMyRequests(res.data);
      }
    } catch {
      // ignore offline
    }
  };

  const handlePickAvatarFromGallery = async () => {
    clearFeedback();
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = (e: any) => {
        const file = e?.target?.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new window.Image();
          img.onload = () => {
            const size = 240;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            setAvatarUrl(canvas.toDataURL('image/jpeg', 0.78));
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      };
      input.click();
      return;
    }

    try {
      const ImagePicker = require('expo-image-picker');
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Vui lòng cấp quyền truy cập thư viện ảnh để đổi avatar.');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
      });
      if (!picked.canceled && picked.assets?.[0]) {
        const asset = picked.assets[0];
        setAvatarUrl(asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri);
      }
    } catch {
      setErrorMsg('Thiết bị chưa cài đặt thư viện chọn ảnh, vui lòng chọn avatar hoạt hình bên dưới.');
    }
  };

  const handleSaveProfile = async () => {
    clearFeedback();
    if (!displayName.trim()) {
      setErrorMsg('Tên hiển thị không được để trống.');
      return;
    }
    setProfileLoading(true);
    try {
      const res = await api.auth.updateProfile({
        display_name: displayName.trim(),
        phone: phone.trim() || null,
        avatar_url: avatarUrl.trim() || null,
        timezone,
      });
      if (res.success && res.user && currentUser) {
        onProfileUpdated({
          ...currentUser,
          name: res.user.display_name,
          phone: res.user.phone || undefined,
          avatar: res.user.avatar_url || avatarUrl || currentUser.avatar,
        });
        setSuccessMsg('Đã cập nhật thông tin tài khoản!');
      } else {
        setErrorMsg(res.message || 'Cập nhật thất bại.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Lỗi kết nối tới máy chủ.');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleChangePassword = async () => {
    clearFeedback();
    if (!currentPassword || !newPassword) {
      setErrorMsg('Vui lòng nhập mật khẩu hiện tại và mật khẩu mới.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMsg('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Mật khẩu xác nhận không khớp.');
      return;
    }
    setPasswordLoading(true);
    try {
      const res = await api.auth.changePassword({
        currentPassword,
        newPassword,
      });
      if (res.success) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setSuccessMsg(res.message || 'Đổi mật khẩu thành công!');
      } else {
        setErrorMsg(res.message || 'Không thể đổi mật khẩu.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Mật khẩu hiện tại không đúng hoặc lỗi kết nối.');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleSavePreferences = () => {
    clearFeedback();
    onPreferencesUpdated?.({
      hideBalanceDefault,
      defaultWalletId: selectedWalletId || undefined,
      themeColor,
      currency: preferences.currency || 'VND',
      budgetAlerts,
      notifyDailyTasks,
      taskFilterMyOnly,
    });
    setSuccessMsg('Đã lưu cài đặt cá nhân hóa!');
  };

  const handleSendRequest = async () => {
    clearFeedback();
    if (!reqEmail.trim() || !reqEmail.includes('@')) {
      setErrorMsg('Vui lòng nhập email hợp lệ để Admin phản hồi cho bạn.');
      return;
    }
    if (!reqTitle.trim() || !reqMessage.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ tiêu đề và nội dung yêu cầu.');
      return;
    }
    setReqLoading(true);
    try {
      const res = await api.requests.create({
        type: reqType,
        title: reqTitle.trim(),
        message: reqMessage.trim(),
        contact_email: reqEmail.trim(),
      });
      if (res.success) {
        setSuccessMsg(res.message || 'Đã gửi yêu cầu thành công!');
        setReqTitle('');
        setReqMessage('');
        await loadMyRequests();
      } else {
        setErrorMsg(res.message || 'Không thể gửi yêu cầu.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Lỗi kết nối tới máy chủ.');
    } finally {
      setReqLoading(false);
    }
  };

  const sectionTitle =
    section === 'menu'
      ? 'Cài đặt tài khoản'
      : section === 'profile'
      ? 'Thông tin tài khoản'
      : section === 'password'
      ? 'Đổi mật khẩu'
      : section === 'preferences'
      ? 'Cá nhân hóa & Giao diện'
      : 'Yêu cầu & Hỗ trợ';

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => (section === 'menu' ? onBack() : openSection('menu'))}
          style={styles.backBtn}
          activeOpacity={0.7}
        >
          <ArrowLeft size={20} color="#0F172A" />
          <Text style={styles.backText} numberOfLines={1}>
            {section === 'menu' ? 'Quay lại' : 'Cài đặt'}
          </Text>
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>{sectionTitle}</Text>
        <View style={{ width: 88 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {Boolean(errorMsg) && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠️ {errorMsg}</Text>
          </View>
        )}
        {Boolean(successMsg) && (
          <View style={styles.successBox}>
            <Text style={styles.successText}>✅ {successMsg}</Text>
          </View>
        )}

        {/* LISTBOX MENU */}
        {section === 'menu' && (
          <View style={styles.menuWrapper}>
            {/* Profile Header Card */}
            <View style={styles.userCard}>
              <Image
                source={{ uri: currentUser?.avatar || CUTE_PRESET_AVATARS[0] }}
                style={[styles.userAvatar, { borderColor: previewColors.primary }]}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.userName}>{currentUser?.name || 'Người dùng'}</Text>
                <Text style={styles.userEmail}>{currentUser?.email || ''}</Text>
                <View style={[styles.rolePill, { backgroundColor: '#ECFDF5' }]}>
                  <Text style={[styles.roleText, { color: previewColors.primary }]}>
                    {currentUser?.roleLabel || 'Thành Viên Gia Đình'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Listbox Group 1: Tài khoản & Bảo mật */}
            <Text style={styles.groupLabel}>TÀI KHOẢN & BẢO MẬT</Text>
            <View style={styles.listbox}>
              <TouchableOpacity
                onPress={() => openSection('profile')}
                style={styles.listItem}
                activeOpacity={0.7}
              >
                <View style={[styles.listIconBox, { backgroundColor: '#ECFDF5' }]}>
                  <User size={18} color="#056839" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.listTitle}>Thông tin tài khoản</Text>
                  <Text style={styles.listSub}>Đổi tên, số điện thoại, tải ảnh hoặc chọn avatar</Text>
                </View>
                <ChevronRight size={18} color="#94A3B8" />
              </TouchableOpacity>

              <View style={styles.listDivider} />

              <TouchableOpacity
                onPress={() => openSection('password')}
                style={styles.listItem}
                activeOpacity={0.7}
              >
                <View style={[styles.listIconBox, { backgroundColor: '#EFF6FF' }]}>
                  <Lock size={18} color="#2563EB" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.listTitle}>Đổi mật khẩu</Text>
                  <Text style={styles.listSub}>Cập nhật mật khẩu đăng nhập bảo mật</Text>
                </View>
                <ChevronRight size={18} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            {/* Listbox Group 2: Ứng dụng & Hỗ trợ */}
            <Text style={styles.groupLabel}>ỨNG DỤNG & HỖ TRỢ</Text>
            <View style={styles.listbox}>
              <TouchableOpacity
                onPress={() => openSection('preferences')}
                style={styles.listItem}
                activeOpacity={0.7}
              >
                <View style={[styles.listIconBox, { backgroundColor: '#F5F3FF' }]}>
                  <Sliders size={18} color="#7C3AED" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.listTitle}>Cá nhân hóa & Giao diện</Text>
                  <Text style={styles.listSub}>Màu chủ đề, ẩn số dư mặc định, ví mặc định</Text>
                </View>
                <ChevronRight size={18} color="#94A3B8" />
              </TouchableOpacity>

              <View style={styles.listDivider} />

              <TouchableOpacity
                onPress={() => openSection('requests')}
                style={styles.listItem}
                activeOpacity={0.7}
              >
                <View style={[styles.listIconBox, { backgroundColor: '#FFF7ED' }]}>
                  <MessageSquarePlus size={18} color="#EA580C" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.listTitle}>Yêu cầu hỗ trợ & Xóa tài khoản</Text>
                  <Text style={styles.listSub}>Gửi góp ý, báo lỗi hoặc yêu cầu xóa tài khoản</Text>
                </View>
                <ChevronRight size={18} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            {/* Logout Item */}
            <TouchableOpacity
              onPress={onLogout}
              style={styles.logoutListItem}
              activeOpacity={0.8}
            >
              <LogOut size={18} color="#DC2626" />
              <Text style={styles.logoutText}>Đăng xuất khỏi tài khoản</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* SECTION 1: PROFILE */}
        {section === 'profile' && (
          <View style={styles.sectionCard}>
            <View style={styles.avatarCenter}>
              <Image
                source={{ uri: avatarUrl || CUTE_PRESET_AVATARS[0] }}
                style={[styles.avatarLarge, { borderColor: previewColors.primary }]}
              />
              <TouchableOpacity
                onPress={handlePickAvatarFromGallery}
                style={[styles.uploadBtn, { borderColor: previewColors.primary }]}
                activeOpacity={0.8}
              >
                <ImageIcon size={15} color={previewColors.primary} />
                <Text style={[styles.uploadBtnText, { color: previewColors.primary }]}>
                  Tải ảnh từ thư viện
                </Text>
              </TouchableOpacity>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetRow}>
                {CUTE_PRESET_AVATARS.map((uri, idx) => (
                  <TouchableOpacity
                    key={idx}
                    onPress={() => setAvatarUrl(uri)}
                    style={[
                      styles.presetItem,
                      avatarUrl === uri && { borderColor: previewColors.primary, borderWidth: 2.5 },
                    ]}
                  >
                    <Image source={{ uri }} style={styles.presetImg} />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            <Text style={styles.fieldLabel}>Tên hiển thị (*)</Text>
            <View style={styles.inputRow}>
              <User size={17} color="#056839" />
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Nhập tên của bạn"
                placeholderTextColor="#94A3B8"
                style={styles.input}
              />
            </View>

            <Text style={styles.fieldLabel}>Số điện thoại</Text>
            <View style={styles.inputRow}>
              <Phone size={17} color="#056839" />
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="VD: 0901234567"
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
                style={styles.input}
              />
            </View>

            <Text style={styles.fieldLabel}>Múi giờ</Text>
            <View style={styles.inputRow}>
              <Globe size={17} color="#056839" />
              <TextInput
                value={timezone}
                onChangeText={setTimezone}
                placeholder="Asia/Ho_Chi_Minh"
                placeholderTextColor="#94A3B8"
                style={styles.input}
              />
            </View>

            <TouchableOpacity
              onPress={handleSaveProfile}
              disabled={profileLoading}
              style={[styles.primaryBtn, { backgroundColor: previewColors.primary }]}
              activeOpacity={0.8}
            >
              {profileLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Lưu thông tin tài khoản</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* SECTION 2: CHANGE PASSWORD */}
        {section === 'password' && (
          <View style={styles.sectionCard}>
            <Text style={styles.fieldLabel}>Mật khẩu hiện tại (*)</Text>
            <View style={styles.inputRow}>
              <Lock size={17} color="#2563EB" />
              <TextInput
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="Nhập mật khẩu đang dùng"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showPasswords}
                style={styles.input}
              />
              <TouchableOpacity onPress={() => setShowPasswords(!showPasswords)}>
                {showPasswords ? <EyeOff size={17} color="#64748B" /> : <Eye size={17} color="#64748B" />}
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>Mật khẩu mới (*)</Text>
            <View style={styles.inputRow}>
              <Lock size={17} color="#2563EB" />
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Ít nhất 6 ký tự"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showPasswords}
                style={styles.input}
              />
            </View>

            <Text style={styles.fieldLabel}>Xác nhận mật khẩu mới (*)</Text>
            <View style={styles.inputRow}>
              <Lock size={17} color="#2563EB" />
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Nhập lại mật khẩu mới"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showPasswords}
                style={styles.input}
              />
            </View>

            <TouchableOpacity
              onPress={handleChangePassword}
              disabled={passwordLoading}
              style={[styles.primaryBtn, { backgroundColor: '#2563EB' }]}
              activeOpacity={0.8}
            >
              {passwordLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Cập nhật mật khẩu</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* SECTION 3: PREFERENCES */}
        {section === 'preferences' && (
          <View style={styles.sectionCard}>
            <Text style={styles.fieldLabel}>Màu chủ đề ứng dụng</Text>
            <View style={styles.themeGrid}>
              {THEME_OPTIONS.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => setThemeColor(t.id)}
                  style={[
                    styles.themeItem,
                    themeColor === t.id && { borderColor: t.color, backgroundColor: '#F8FAFC' },
                  ]}
                >
                  <View style={[styles.themeDot, { backgroundColor: t.color }]} />
                  <Text style={styles.themeName}>{t.name}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Ví mặc định khi chi tiêu</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetRow}>
              <TouchableOpacity
                onPress={() => setSelectedWalletId('')}
                style={[styles.chip, !selectedWalletId && { borderColor: previewColors.primary, backgroundColor: '#ECFDF5' }]}
              >
                <Text style={styles.chipText}>Tự động</Text>
              </TouchableOpacity>
              {activeWallets.map((w) => (
                <TouchableOpacity
                  key={w.id}
                  onPress={() => setSelectedWalletId(w.id)}
                  style={[
                    styles.chip,
                    selectedWalletId === w.id && { borderColor: previewColors.primary, backgroundColor: '#ECFDF5' },
                  ]}
                >
                  <Text style={styles.chipText}>{w.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Ẩn số dư mặc định khi mở app</Text>
              <Switch value={hideBalanceDefault} onValueChange={setHideBalanceDefault} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Cảnh báo vượt hạn mức ngân sách</Text>
              <Switch value={budgetAlerts} onValueChange={setBudgetAlerts} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Nhắc việc nhà hàng ngày</Text>
              <Switch value={notifyDailyTasks} onValueChange={setNotifyDailyTasks} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Chỉ hiện việc nhà của tôi</Text>
              <Switch value={taskFilterMyOnly} onValueChange={setTaskFilterMyOnly} />
            </View>

            <TouchableOpacity
              onPress={handleSavePreferences}
              style={[styles.primaryBtn, { backgroundColor: previewColors.primary }]}
              activeOpacity={0.8}
            >
              <Text style={styles.primaryBtnText}>Lưu tùy chỉnh</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* SECTION 4: REQUESTS */}
        {section === 'requests' && (
          <View style={styles.sectionCard}>
            <Text style={styles.fieldLabel}>Loại yêu cầu</Text>
            <View style={styles.themeGrid}>
              {[
                { id: 'support' as const, label: 'Hỗ trợ kỹ thuật' },
                { id: 'feature' as const, label: 'Góp ý tính năng' },
                { id: 'delete_account' as const, label: 'Yêu cầu xóa tài khoản' },
                { id: 'other' as const, label: 'Khác' },
              ].map((opt) => {
                const isSelected = reqType === opt.id;
                const isDel = opt.id === 'delete_account';
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => {
                      setReqType(opt.id);
                      if (isDel && !reqTitle.trim()) setReqTitle('Yêu cầu xóa tài khoản HomeFlow');
                    }}
                    style={[
                      styles.chip,
                      isSelected && {
                        borderColor: isDel ? '#DC2626' : previewColors.primary,
                        backgroundColor: isDel ? '#FEF2F2' : '#ECFDF5',
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      {isDel && <Trash2 size={12} color={isSelected ? '#DC2626' : '#64748B'} />}
                      <Text style={[styles.chipText, isSelected && { color: isDel ? '#DC2626' : previewColors.primary }]}>
                        {opt.label}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>Email của bạn (để Admin phản hồi) (*)</Text>
            <TextInput
              value={reqEmail}
              onChangeText={setReqEmail}
              placeholder="nhap.email@gmail.com"
              placeholderTextColor="#94A3B8"
              keyboardType="email-address"
              autoCapitalize="none"
              style={styles.textArea}
            />

            <Text style={styles.fieldLabel}>Tiêu đề</Text>
            <TextInput
              value={reqTitle}
              onChangeText={setReqTitle}
              placeholder="Nhập tiêu đề yêu cầu..."
              placeholderTextColor="#94A3B8"
              style={styles.textArea}
            />

            <Text style={styles.fieldLabel}>Nội dung chi tiết</Text>
            <TextInput
              value={reqMessage}
              onChangeText={setReqMessage}
              placeholder="Mô tả chi tiết vấn đề hoặc lý do..."
              placeholderTextColor="#94A3B8"
              multiline
              numberOfLines={4}
              style={[styles.textArea, { minHeight: 90, textAlignVertical: 'top' }]}
            />

            <TouchableOpacity
              onPress={handleSendRequest}
              disabled={reqLoading}
              style={[
                styles.primaryBtn,
                { backgroundColor: reqType === 'delete_account' ? '#DC2626' : previewColors.primary },
              ]}
              activeOpacity={0.8}
            >
              {reqLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Send size={15} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Gửi yêu cầu tới Admin</Text>
                </View>
              )}
            </TouchableOpacity>

            {myRequests.length > 0 && (
              <View style={{ marginTop: 12, gap: 8 }}>
                <Text style={styles.fieldLabel}>Yêu cầu đã gửi ({myRequests.length})</Text>
                {myRequests.map((item) => (
                  <View key={item.id} style={styles.reqItemCard}>
                    <Text style={styles.reqItemTitle}>{item.title}</Text>
                    <Text style={styles.reqItemMsg}>{item.message}</Text>
                    {Boolean(item.admin_note) && (
                      <Text style={styles.reqAdminNote}>Admin: {item.admin_note}</Text>
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 88,
    flexShrink: 0,
  },
  backText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    flexShrink: 0,
  },
  topTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 14,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#DC2626',
  },
  successBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    padding: 12,
  },
  successText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#056839',
  },
  menuWrapper: {
    gap: 14,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  userAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
  },
  userName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  userEmail: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  rolePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 6,
  },
  roleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  groupLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.6,
    marginTop: 4,
    marginLeft: 4,
  },
  listbox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  listIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  listSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  listDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginLeft: 64,
  },
  logoutListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 16,
    paddingVertical: 14,
    marginTop: 6,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#DC2626',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  avatarCenter: {
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  avatarLarge: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2.5,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: '#F8FAFC',
  },
  uploadBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
  },
  presetItem: {
    borderRadius: 24,
    padding: 2,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  presetImg: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginTop: 4,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
  },
  primaryBtn: {
    marginTop: 8,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  themeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  themeDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  themeName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  textArea: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  reqItemCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 10,
    gap: 3,
  },
  reqItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  reqItemMsg: {
    fontSize: 12,
    color: '#475569',
  },
  reqAdminNote: {
    fontSize: 12,
    fontWeight: '600',
    color: '#056839',
  },
});

