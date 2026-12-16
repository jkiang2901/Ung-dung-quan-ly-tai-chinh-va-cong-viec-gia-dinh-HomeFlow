import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TouchableWithoutFeedback,
  ActivityIndicator,
} from 'react-native';
import { Home, ShieldCheck, UserCheck, X, Check, Users } from 'lucide-react-native';

export interface InvitationInfo {
  token?: string;
  invitation_id?: string;
  household_id: string;
  household_name: string;
  currency?: string;
  members_count?: number;
  invited_by_name: string;
  invited_email?: string;
  role: string;
  role_label: string;
  expires_at?: string;
}

interface ConfirmInviteModalProps {
  visible: boolean;
  loading?: boolean;
  invitationInfo: InvitationInfo | null;
  pendingCount?: number;
  currentIndex?: number;
  errorMsg?: string | null;
  onClose: () => void;
  onConfirm: () => void;
  onReject: () => void;
  onNextInvite?: () => void;
}

export const ConfirmInviteModal: React.FC<ConfirmInviteModalProps> = ({
  visible,
  loading = false,
  invitationInfo,
  pendingCount = 1,
  currentIndex = 0,
  errorMsg = null,
  onClose,
  onConfirm,
  onReject,
  onNextInvite,
}) => {
  if (!visible || !invitationInfo) return null;

  const handleSafeClose = () => {
    if (!loading) {
      onClose();
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleSafeClose}>
      <TouchableWithoutFeedback onPress={handleSafeClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
            <View style={styles.card}>
              {/* Close button (chỉ đóng modal, giữ nguyên lời mời) */}
              <TouchableOpacity
                onPress={handleSafeClose}
                disabled={loading}
                style={styles.closeBtn}
                accessibilityLabel="Đóng hộp thoại lời mời"
              >
                <X size={20} color="#64748B" />
              </TouchableOpacity>

              {pendingCount > 1 && (
                <View style={styles.multiInviteBar}>
                  <Text style={styles.multiInviteText}>
                    Lời mời {currentIndex + 1} / {pendingCount}
                  </Text>
                  {onNextInvite && (
                    <TouchableOpacity onPress={onNextInvite} disabled={loading}>
                      <Text style={styles.nextInviteLink}>Xem lời mời khác ›</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {/* Header Icon */}
              <View style={styles.topIconBox}>
                <View style={styles.iconCircle}>
                  <Users size={32} color="#056839" strokeWidth={2.2} />
                </View>
              </View>

              <Text style={styles.title}>Lời mời gia nhập gia đình</Text>

              {Boolean(errorMsg) && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>⚠️ {errorMsg}</Text>
                </View>
              )}

              {/* Household Detail Box */}
              <View style={styles.infoBox}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Gia đình:</Text>
                  <Text style={styles.householdName}>{invitationInfo.household_name}</Text>
                </View>

                <View style={styles.divider} />

                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Người mời:</Text>
                  <Text style={styles.infoValue}>{invitationInfo.invited_by_name}</Text>
                </View>

                <View style={styles.divider} />

                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Vai trò được cấp:</Text>
                  <View style={styles.roleBadge}>
                    <ShieldCheck size={14} color="#056839" />
                    <Text style={styles.roleBadgeText}>{invitationInfo.role_label}</Text>
                  </View>
                </View>
              </View>

              {/* Confirmation Prompt */}
              <View style={styles.promptBox}>
                <Text style={styles.promptQuestion}>
                  Bạn có đồng ý tham gia vào gia đình này không?
                </Text>
              </View>

              {/* Action Buttons */}
              <View style={styles.buttonRow}>
                <TouchableOpacity
                  onPress={onReject}
                  style={styles.rejectBtn}
                  disabled={loading}
                  activeOpacity={0.7}
                >
                  <Text style={styles.rejectBtnText}>Từ chối</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={onConfirm}
                  style={styles.confirmBtn}
                  disabled={loading}
                  activeOpacity={0.8}
                >
                  {loading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Check size={18} color="#FFFFFF" strokeWidth={2.6} />
                      <Text style={styles.confirmBtnText}>Đồng ý tham gia</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    position: 'relative',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 8,
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    padding: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    zIndex: 2,
  },
  multiInviteBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 12,
    paddingRight: 12,
  },
  multiInviteText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  nextInviteLink: {
    fontSize: 12,
    fontWeight: '700',
    color: '#056839',
  },
  errorBanner: {
    width: '100%',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  errorBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
    textAlign: 'center',
  },
  topIconBox: {
    marginBottom: 12,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#ECFDF5',
    borderWidth: 2,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 16,
  },
  infoBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  infoLabel: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  householdName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#056839',
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#056839',
  },
  promptBox: {
    marginBottom: 20,
    width: '100%',
  },
  promptQuestion: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  rejectBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  rejectBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  confirmBtn: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#056839',
    paddingVertical: 14,
    borderRadius: 16,
    shadowColor: '#056839',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  confirmBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
