import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  TouchableWithoutFeedback,
} from 'react-native';
import { X, CalendarClock, Check } from 'lucide-react-native';
import type { Wallet } from '../../types';

interface SpendingPlanModalProps {
  visible: boolean;
  wallets: Wallet[];
  fundBalance?: number;
  fundWalletId?: string | null;
  onClose: () => void;
  onSubmit: (data: {
    title: string;
    amount: number;
    category: string;
    walletId: string;
    walletName: string;
    frequency: 'monthly' | 'weekly' | 'yearly' | 'once';
    nextDueDate: string;
    note: string;
  }) => void;
}

const PRESET_PLANS = [
  { title: 'Tiền phòng trọ', category: 'Hóa đơn & Tiện ích' },
  { title: 'Tiền điện & nước', category: 'Hóa đơn & Tiện ích' },
  { title: 'Internet / Wifi', category: 'Hóa đơn & Tiện ích' },
  { title: 'Học phí', category: 'Giáo dục' },
];

export const SpendingPlanModal: React.FC<SpendingPlanModalProps> = ({
  visible,
  wallets,
  fundBalance = 0,
  fundWalletId,
  onClose,
  onSubmit,
}) => {
  const walletPool: Wallet[] = React.useMemo(() => {
    const active = wallets.filter((w) => w.active);
    if (fundWalletId) {
      return [
        ...active,
        {
          id: fundWalletId,
          name: 'Quỹ gia đình chung',
          type: 'Quỹ chung',
          balance: fundBalance,
          initialBalance: fundBalance,
          ownerName: 'Gia đình',
          active: true,
        },
      ];
    }
    return active;
  }, [wallets, fundBalance, fundWalletId]);

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Hóa đơn & Tiện ích');
  const [frequency, setFrequency] = useState<'monthly' | 'weekly' | 'yearly' | 'once'>('monthly');
  const [dueDateStr, setDueDateStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [walletId, setWalletId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible && walletPool.length > 0 && !walletPool.some((w) => w.id === walletId)) {
      setWalletId(walletPool[0].id);
    }
  }, [visible, walletPool, walletId]);

  if (!visible) return null;

  const handleSave = () => {
    setError(null);
    const numAmount = parseFloat(amount.replace(/\D/g, '')) || 0;
    if (!title.trim()) {
      setError('Vui lòng nhập tên khoản chi định kỳ.');
      return;
    }
    if (numAmount <= 0) {
      setError('Vui lòng nhập số tiền dự kiến (> 0 đ).');
      return;
    }
    const parsedDate = new Date(dueDateStr);
    if (isNaN(parsedDate.getTime())) {
      setError('Ngày đến hạn không hợp lệ (định dạng YYYY-MM-DD).');
      return;
    }
    const chosenW = walletPool.find((w) => w.id === walletId) || walletPool[0];
    onSubmit({
      title: title.trim(),
      amount: numAmount,
      category,
      walletId: chosenW?.id || '',
      walletName: chosenW?.name || '',
      frequency,
      nextDueDate: dueDateStr,
      note: note.trim(),
    });
    setTitle('');
    setAmount('');
    setNote('');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
            <View style={styles.card}>
              <View style={styles.header}>
                <View style={styles.headerLeft}>
                  <View style={styles.iconBox}>
                    <CalendarClock size={20} color="#056839" />
                  </View>
                  <Text style={styles.headerTitle}>Lên lịch kế hoạch chi tiêu</Text>
                </View>
                <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                  <X size={20} color="#94A3B8" />
                </TouchableOpacity>
              </View>

              <ScrollView contentContainerStyle={styles.body}>
                {Boolean(error) && (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>⚠️ {error}</Text>
                  </View>
                )}

                <Text style={styles.label}>Gợi ý nhanh</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {PRESET_PLANS.map((p) => (
                    <TouchableOpacity
                      key={p.title}
                      onPress={() => {
                        setTitle(p.title);
                        setCategory(p.category);
                      }}
                      style={[styles.chip, title === p.title && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, title === p.title && styles.chipTextActive]}>
                        {p.title}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={styles.label}>Tên khoản chi (*)</Text>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="VD: Tiền phòng trọ tháng"
                  placeholderTextColor="#94A3B8"
                  style={styles.input}
                />

                <Text style={styles.label}>Số tiền dự kiến (VNĐ) (*)</Text>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  placeholder="VD: 3500000"
                  placeholderTextColor="#94A3B8"
                  keyboardType="numeric"
                  style={styles.input}
                />

                <Text style={styles.label}>Chu kỳ lặp lại</Text>
                <View style={styles.freqRow}>
                  {[
                    { id: 'monthly' as const, label: 'Hàng tháng' },
                    { id: 'weekly' as const, label: 'Hàng tuần' },
                    { id: 'yearly' as const, label: 'Hàng năm' },
                    { id: 'once' as const, label: 'Một lần' },
                  ].map((f) => (
                    <TouchableOpacity
                      key={f.id}
                      onPress={() => setFrequency(f.id)}
                      style={[styles.chip, frequency === f.id && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, frequency === f.id && styles.chipTextActive]}>
                        {f.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Ngày đến hạn tiếp theo (YYYY-MM-DD)</Text>
                <TextInput
                  value={dueDateStr}
                  onChangeText={setDueDateStr}
                  placeholder="2026-12-15"
                  placeholderTextColor="#94A3B8"
                  style={styles.input}
                />

                <Text style={styles.label}>Ví thanh toán mặc định</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {walletPool.map((w) => (
                    <TouchableOpacity
                      key={w.id}
                      onPress={() => setWalletId(w.id)}
                      style={[styles.chip, walletId === w.id && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, walletId === w.id && styles.chipTextActive]}>
                        {w.name} ({w.balance.toLocaleString('vi-VN')} đ)
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={styles.label}>Ghi chú (tùy chọn)</Text>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="VD: Đóng trước ngày 5 hàng tháng"
                  placeholderTextColor="#94A3B8"
                  style={styles.input}
                />

                <TouchableOpacity onPress={handleSave} style={styles.submitBtn} activeOpacity={0.8}>
                  <Check size={18} color="#FFFFFF" />
                  <Text style={styles.submitBtnText}>Lưu kế hoạch chi tiêu</Text>
                </TouchableOpacity>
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
  card: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeBtn: {
    padding: 6,
  },
  body: {
    padding: 18,
    gap: 10,
    paddingBottom: 28,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 10,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#DC2626',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginTop: 4,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  freqRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  chipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#056839',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  chipTextActive: {
    color: '#056839',
    fontWeight: '700',
  },
  submitBtn: {
    marginTop: 12,
    backgroundColor: '#056839',
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});

