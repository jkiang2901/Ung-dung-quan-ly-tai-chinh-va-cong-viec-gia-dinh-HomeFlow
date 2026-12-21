import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  TouchableWithoutFeedback,
  Clipboard,
} from 'react-native';
import {
  X,
  UserPlus,
  ShieldAlert,
  Copy,
  Check,
} from 'lucide-react-native';
import Svg, { Circle } from 'react-native-svg';
import type { FamilyMember, FamilyInvitation, RoleType } from '../../types';
import { api } from '../../services/api';

interface InviteMemberModalProps {
  visible: boolean;
  householdId?: string;
  currentUserEmail: string;
  userRole: RoleType;
  members: FamilyMember[];
  invitations: FamilyInvitation[];
  onClose: () => void;
  onSendInvitation: (
    email: string,
    role: RoleType
  ) => Promise<{ success: boolean; message?: string } | void> | void;
  onCancelInvitation?: (id: string) => Promise<{ success: boolean; message?: string } | void> | void;
  onInviteLinkGenerated?: (token: string, role: RoleType) => void;
}

const TOTAL_TTL_SECONDS = 60;
const RING_SIZE = 74;
const STROKE_WIDTH = 6;
const RADIUS = (RING_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export const InviteMemberModal: React.FC<InviteMemberModalProps> = ({
  visible,
  householdId = 'default-household',
  userRole,
  onClose,
}) => {
  const [inviteCode, setInviteCode] = useState<string>('');
  const [expiresAtMs, setExpiresAtMs] = useState<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(TOTAL_TTL_SECONDS);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const isFetchingRef = useRef<boolean>(false);

  const fetchOrRotateCode = useCallback(async () => {
    if (userRole !== 'OWNER' || isFetchingRef.current) return;
    isFetchingRef.current = true;
    setIsLoading(true);
    setError(null);
    try {
      const res: any = await api.households.inviteMember(householdId || 'default-household', {
        role: 'member',
      });
      if (res.success && (res.invite_code || res.invite_token)) {
        const code = res.invite_code || res.invite_token;
        const maxExpMs = Date.now() + TOTAL_TTL_SECONDS * 1000;
        const rawExpMs = res.expires_at ? new Date(res.expires_at).getTime() : maxExpMs;
        const expMs = Math.min(rawExpMs, maxExpMs);
        setInviteCode(code);
        setExpiresAtMs(expMs);
        setRemainingSeconds(Math.max(1, Math.min(TOTAL_TTL_SECONDS, Math.ceil((expMs - Date.now()) / 1000))));
      } else {
        setError(res.message || 'Không thể lấy mã mời gia đình.');
      }
    } catch (err: any) {
      setError(err?.message || 'Lỗi kết nối khi lấy mã mời.');
    } finally {
      isFetchingRef.current = false;
      setIsLoading(false);
    }
  }, [householdId, userRole]);

  // Khi mở modal: chỉ lấy mã mới nếu chưa có mã hoặc mã cũ đã hết hạn (không đổi mã mỗi lần mở lại)
  useEffect(() => {
    if (!visible || userRole !== 'OWNER') return;
    if (!inviteCode || expiresAtMs <= Date.now() + 1000) {
      void fetchOrRotateCode();
    } else {
      setRemainingSeconds(Math.max(1, Math.ceil((expiresAtMs - Date.now()) / 1000)));
    }
  }, [visible, userRole, inviteCode, expiresAtMs, fetchOrRotateCode]);

  // Bộ đếm ngược kiểu Steam Guard (mỗi 1 giây), hết 60s tự đổi mã mới
  useEffect(() => {
    if (!visible || userRole !== 'OWNER' || !expiresAtMs) return;

    const timer = setInterval(() => {
      const diffSec = Math.ceil((expiresAtMs - Date.now()) / 1000);
      if (diffSec <= 0) {
        setRemainingSeconds(0);
        void fetchOrRotateCode();
      } else {
        setRemainingSeconds(diffSec);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [visible, userRole, expiresAtMs, fetchOrRotateCode]);

  const handleCopyCode = () => {
    if (!inviteCode) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(inviteCode);
      } else if (Clipboard && Clipboard.setString) {
        Clipboard.setString(inviteCode);
      }
    } catch {}
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  if (!visible) return null;

  const progress = Math.min(1, Math.max(0, remainingSeconds / TOTAL_TTL_SECONDS));
  const strokeDashoffset = CIRCUMFERENCE * (1 - progress);
  const ringColor =
    remainingSeconds <= 5 ? '#DC2626' : remainingSeconds <= 15 ? '#D97706' : '#056839';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalCard}>
              {/* Header */}
              <View style={styles.header}>
                <View style={styles.headerTitleRow}>
                  <View style={styles.iconBox}>
                    <UserPlus size={20} color="#056839" strokeWidth={2.2} />
                  </View>
                  <Text style={styles.headerText}>Mời thành viên gia đình</Text>
                </View>
                <TouchableOpacity onPress={onClose} style={styles.closeButton}>
                  <X size={20} color="#94A3B8" />
                </TouchableOpacity>
              </View>

              {/* Body */}
              <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
                {Boolean(error) && (
                  <View style={styles.errorBox}>
                    <ShieldAlert size={16} color="#DC2626" />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                )}

                {userRole !== 'OWNER' ? (
                  <View style={styles.noticeBox}>
                    <ShieldAlert size={16} color="#D97706" />
                    <Text style={styles.noticeText}>
                      Chỉ Chủ Hộ Gia Đình mới có quyền tạo mã mời thành viên.
                    </Text>
                  </View>
                ) : (
                  /* Steam Guard Style Rotating Code */
                  <View style={styles.guardCard}>
                    <View style={styles.ringWrapper}>
                      <Svg width={RING_SIZE} height={RING_SIZE}>
                        <Circle
                          cx={RING_SIZE / 2}
                          cy={RING_SIZE / 2}
                          r={RADIUS}
                          stroke="#E2E8F0"
                          strokeWidth={STROKE_WIDTH}
                          fill="none"
                        />
                        <Circle
                          cx={RING_SIZE / 2}
                          cy={RING_SIZE / 2}
                          r={RADIUS}
                          stroke={ringColor}
                          strokeWidth={STROKE_WIDTH}
                          fill="none"
                          strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
                          strokeDashoffset={strokeDashoffset}
                          strokeLinecap="round"
                          transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
                        />
                      </Svg>
                      <View style={styles.ringCenter}>
                        <Text style={[styles.ringSecText, { color: ringColor }]}>
                          {remainingSeconds}s
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.guardLabel}>MÃ MỜI GIA ĐÌNH HIỆN TẠI</Text>
                    <Text style={styles.guardCode}>
                      {inviteCode || (isLoading ? '...' : '------')}
                    </Text>
                    <Text style={styles.guardHint}>
                      Người thân vào mục <Text style={{ fontWeight: '700', color: '#0F172A' }}>Gia đình → Tham gia bằng mã mời</Text> và nhập mã trên. Mã sẽ tự động thay mới khi hết {TOTAL_TTL_SECONDS} giây.
                    </Text>

                    <TouchableOpacity
                      onPress={handleCopyCode}
                      style={[styles.copyBtn, copiedCode && styles.copyBtnSuccess]}
                      activeOpacity={0.8}
                    >
                      {copiedCode ? (
                        <>
                          <Check size={18} color="#FFFFFF" strokeWidth={2.8} />
                          <Text style={styles.copyBtnText}>Đã sao chép mã mời!</Text>
                        </>
                      ) : (
                        <>
                          <Copy size={18} color="#FFFFFF" strokeWidth={2.2} />
                          <Text style={styles.copyBtnText}>Sao chép mã mời</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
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
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeButton: {
    padding: 6,
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabBtnActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#056839',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  tabTextActive: {
    color: '#056839',
  },
  body: {
    maxHeight: 500,
  },
  bodyContent: {
    padding: 20,
    paddingBottom: 32,
    gap: 14,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#DC2626',
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 14,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#B45309',
  },
  guardCard: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 22,
    gap: 12,
  },
  ringWrapper: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringSecText: {
    fontSize: 16,
    fontWeight: '900',
  },
  guardLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 1,
    marginTop: 4,
  },
  guardCode: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 4,
    color: '#056839',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
  },
  guardCodeSmall: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 3,
    color: '#056839',
  },
  guardHint: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    backgroundColor: '#056839',
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 4,
  },
  copyBtnSuccess: {
    backgroundColor: '#10B981',
  },
  copyBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  qrContainer: {
    gap: 12,
    alignItems: 'center',
  },
  qrBox: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 222,
    minWidth: 222,
  },
  qrPlaceholder: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  qrHint: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
});
