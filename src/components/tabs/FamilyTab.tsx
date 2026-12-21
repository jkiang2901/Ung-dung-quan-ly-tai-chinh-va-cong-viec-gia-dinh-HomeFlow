import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Image, ScrollView, StyleSheet, TextInput, ActivityIndicator, Modal, TouchableWithoutFeedback } from 'react-native';
import type { FamilyMember, RoleType } from '../../types';
import { UserPlus, ShieldCheck, Heart, KeyRound, Trash2, AlertTriangle } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';

interface FamilyTabProps {
  members: FamilyMember[];
  currentUserId?: string;
  userRole?: RoleType;
  onOpenInviteModal?: () => void;
  onJoinByCode?: (code: string) => Promise<boolean>;
  onRemoveMember?: (memberId: string, memberName: string) => Promise<boolean>;
}

export const FamilyTab: React.FC<FamilyTabProps> = ({
  members,
  currentUserId,
  userRole = 'OWNER',
  onOpenInviteModal,
  onJoinByCode,
  onRemoveMember,
}) => {
  const { colors } = useTheme();
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<FamilyMember | null>(null);
  const [removing, setRemoving] = useState(false);

  const handleConfirmRemove = async () => {
    if (!confirmTarget || !onRemoveMember) return;
    setRemoving(true);
    try {
      const ok = await onRemoveMember(confirmTarget.id, confirmTarget.name);
      if (ok) setConfirmTarget(null);
    } finally {
      setRemoving(false);
    }
  };

  const handleJoinPress = async () => {
    const trimmed = joinCode.trim();
    if (!trimmed || !onJoinByCode) return;
    setJoining(true);
    try {
      const ok = await onJoinByCode(trimmed);
      if (ok) setJoinCode('');
    } finally {
      setJoining(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Thành Viên Gia Đình</Text>
        </View>
        <TouchableOpacity
          onPress={onOpenInviteModal}
          style={[styles.inviteButton, { backgroundColor: colors.primary, shadowColor: colors.shadow }]}
          activeOpacity={0.8}
        >
          <UserPlus size={14} color="#FFFFFF" />
          <Text style={styles.inviteText}>Mời người thân</Text>
        </TouchableOpacity>
      </View>

      {/* Family Banner Card */}
      <View style={[styles.bannerCard, { backgroundColor: colors.primary, shadowColor: colors.shadow }]}>
        <View style={styles.bannerIconBox}>
          <Heart size={24} color="#FDA4AF" fill="#FDA4AF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerTitle}>Gia Đình Hạnh Phúc</Text>
        </View>
      </View>

      {/* Members List */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Danh sách thành viên ({members.length})</Text>
        <View style={styles.memberList}>
          {members.map((m) => (
            <View key={m.id} style={styles.memberCard}>
              <View style={styles.memberLeft}>
                <Image source={{ uri: m.avatar }} style={styles.avatar} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.memberName}>{m.name}</Text>
                  {Boolean(m.email) && <Text style={styles.memberEmail}>{m.email}</Text>}
                  <View style={styles.roleRow}>
                    <ShieldCheck size={14} color="#056839" />
                    <Text style={styles.roleText}>{m.roleLabel || (m.role === 'OWNER' ? 'Chủ Hộ Gia Đình' : 'Thành Viên Gia Đình')}</Text>
                  </View>
                </View>
              </View>

              <View style={styles.roleTagBox}>
                <View style={styles.roleActionsRow}>
                  <View
                    style={[
                      styles.roleBadge,
                      {
                        backgroundColor:
                          m.role === 'OWNER' ? '#ECFDF5' : '#EFF6FF',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.roleBadgeText,
                        {
                          color: m.role === 'OWNER' ? '#056839' : '#2563EB',
                        },
                      ]}
                    >
                      {m.role === 'OWNER' ? 'Chủ Hộ Gia Đình' : 'Thành Viên Gia Đình'}
                    </Text>
                  </View>
                  {userRole === 'OWNER' && m.role !== 'OWNER' && m.id !== currentUserId && onRemoveMember && (
                    <TouchableOpacity
                      onPress={() => setConfirmTarget(m)}
                      style={styles.removeMemberBtn}
                      activeOpacity={0.7}
                      accessibilityLabel={`Xóa ${m.name}`}
                    >
                      <Trash2 size={14} color="#DC2626" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* Join another family by invite code or link */}
      {onJoinByCode && (
        <View style={styles.joinCard}>
          <View style={styles.joinHeaderRow}>
            <KeyRound size={16} color={colors.primary} />
            <Text style={styles.joinTitle}>Tham gia gia đình bằng mã mời</Text>
          </View>
          <Text style={styles.joinSub}>
            Nếu đường link mời không mở được, hãy dán Mã mời (VD: HFA1B2C3) hoặc link mời vào đây:
          </Text>
          <View style={styles.joinInputRow}>
            <TextInput
              value={joinCode}
              onChangeText={setJoinCode}
              placeholder="Nhập mã mời (VD: HFA1B2C3)..."
              placeholderTextColor="#94A3B8"
              autoCapitalize="characters"
              style={styles.joinInput}
            />
            <TouchableOpacity
              onPress={handleJoinPress}
              disabled={joining || !joinCode.trim()}
              style={[
                styles.joinBtn,
                { backgroundColor: colors.primary },
                (joining || !joinCode.trim()) && { opacity: 0.55 },
              ]}
              activeOpacity={0.8}
            >
              {joining ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.joinBtnText}>Tham gia</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Rules & Roles Info */}
      <View style={styles.infoBox}>
        <View style={styles.infoTitleRow}>
          <ShieldCheck size={16} color="#056839" />
          <Text style={styles.infoTitle}>Phân quyền theo vai trò trong gia đình</Text>
        </View>
        <Text style={styles.infoBullet}>
          • <Text style={{ fontWeight: '800', color: '#056839' }}>Chủ Hộ Gia Đình</Text>: Toàn quyền quản lý ví, thêm/sửa/xóa ví, nạp quỹ, chuyển tiền, cài đặt hạn mức, mời người thân và xem sao kê.
        </Text>
        <Text style={styles.infoBullet}>
          • <Text style={{ fontWeight: '800', color: '#2563EB' }}>Thành Viên Gia Đình</Text>: Được xem ví, tạo thu chi, thực hiện chuyển tiền nếu được cấp quyền. Không quản lý ví hay phân quyền.
        </Text>
      </View>

      {/* Modal xác nhận xóa thành viên */}
      <Modal
        visible={Boolean(confirmTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => !removing && setConfirmTarget(null)}
      >
        <TouchableWithoutFeedback onPress={() => !removing && setConfirmTarget(null)}>
          <View style={styles.confirmOverlay}>
            <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
              <View style={styles.confirmCard}>
                <View style={styles.confirmIconBox}>
                  <AlertTriangle size={24} color="#DC2626" />
                </View>
                <Text style={styles.confirmTitle}>Xác nhận xóa thành viên</Text>
                <Text style={styles.confirmMessage}>
                  Bạn có chắc chắn muốn loại bỏ{' '}
                  <Text style={{ fontWeight: '800', color: '#0F172A' }}>
                    {confirmTarget?.name}
                  </Text>{' '}
                  khỏi gia đình không? Người này sẽ không còn truy cập được Quỹ chung và việc nhà của gia đình.
                </Text>
                <View style={styles.confirmBtnRow}>
                  <TouchableOpacity
                    onPress={() => setConfirmTarget(null)}
                    disabled={removing}
                    style={styles.confirmCancelBtn}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.confirmCancelText}>Hủy</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleConfirmRemove}
                    disabled={removing}
                    style={[styles.confirmDeleteBtn, removing && { opacity: 0.7 }]}
                    activeOpacity={0.8}
                  >
                    {removing ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.confirmDeleteText}>Xóa thành viên</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </ScrollView>
  );
};


const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
    gap: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },
  inviteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#056839',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    shadowColor: '#056839',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  inviteText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  bannerCard: {
    padding: 18,
    borderRadius: 24,
    backgroundColor: '#056839',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#056839',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  bannerIconBox: {
    padding: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 16,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  bannerSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: '#D1FAE5',
    marginTop: 2,
  },
  section: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  memberList: {
    gap: 10,
  },
  memberCard: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  memberLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#F1F5F9',
  },
  memberName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  memberEmail: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  roleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  roleText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  roleTagBox: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 0,
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  joinCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  joinHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  joinTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  joinSub: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
  },
  joinInputRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  joinInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  joinBtn: {
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  joinBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  roleActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  removeMemberBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  confirmOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  confirmIconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  confirmMessage: {
    fontSize: 13,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 19,
  },
  confirmBtnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 6,
  },
  confirmCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  confirmCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  confirmDeleteBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: '#DC2626',
  },
  confirmDeleteText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  infoBox: {
    padding: 16,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  infoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  infoTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E293B',
  },
  infoBullet: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
});
