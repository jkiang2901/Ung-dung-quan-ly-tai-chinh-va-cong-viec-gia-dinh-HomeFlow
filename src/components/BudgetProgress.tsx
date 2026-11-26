import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Target, SlidersHorizontal } from 'lucide-react-native';

interface BudgetProgressProps {
  spent: number;
  totalBudget: number;
  onOpenBudgetLimits?: () => void;
}

export const BudgetProgress: React.FC<BudgetProgressProps> = ({ spent, totalBudget, onOpenBudgetLimits }) => {
  // Tránh chia cho 0 khi chưa cài hạn mức ngân sách
  const hasBudget = totalBudget > 0;
  const percentage = hasBudget ? Math.min(Math.round((spent / totalBudget) * 100), 100) : 0;
  const remaining = hasBudget ? totalBudget - spent : 0;

  const formatShort = (val: number) => {
    return (val / 1_000_000).toFixed(2) + 'M';
  };

  const formatFull = (val: number) => val.toLocaleString('vi-VN');

  // Màu thanh tiến trình: xanh < 80%, vàng 80-99%, đỏ >= 100%
  const barColor = percentage >= 100 ? '#EF4444' : percentage >= 80 ? '#F59E0B' : '#056839';
  const remainingColor = remaining < 0 ? '#EF4444' : '#334155';

  return (
    <TouchableOpacity
      activeOpacity={onOpenBudgetLimits ? 0.85 : 1}
      onPress={onOpenBudgetLimits}
      style={styles.container}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={styles.iconBox}>
            <Target size={16} color="#056839" />
          </View>
          <Text style={styles.title}>Tiến độ ngân sách chi tiêu</Text>
        </View>

        <View style={styles.headerRight}>
          <Text style={styles.amountText}>
            {formatShort(spent)} / {hasBudget ? formatShort(totalBudget) : '---'} đ
          </Text>
          {onOpenBudgetLimits && (
            <TouchableOpacity
              onPress={onOpenBudgetLimits}
              activeOpacity={0.7}
              style={styles.headerSettingBtn}
            >
              <SlidersHorizontal size={13} color="#056839" />
              <Text style={styles.headerSettingText}>
                {hasBudget ? 'Cài đặt' : '+ Cài hạn mức'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Progress Bar */}
      <View style={styles.progressBarBackground}>
        <View
          style={[
            styles.progressBarFill,
            { width: `${percentage}%`, backgroundColor: barColor },
          ]}
        />
      </View>

      {/* Footer */}
      <View style={styles.footer}>
        {hasBudget ? (
          <>
            <Text style={styles.footerText}>
              Đã dùng {percentage}% tháng này
            </Text>
            <Text style={[styles.remainingText, { color: remainingColor }]}>
              Còn {formatFull(remaining)} đ
            </Text>
          </>
        ) : (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={onOpenBudgetLimits}
            style={styles.emptyBudgetBtn}
          >
            <SlidersHorizontal size={14} color="#056839" />
            <Text style={styles.emptyBudgetText}>Chưa cài hạn mức ngân sách • Bấm để cài đặt</Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginVertical: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  headerSettingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  headerSettingText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#056839',
  },
  emptyBudgetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  emptyBudgetText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#056839',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBox: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#ECFDF5',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  amountText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  progressBarBackground: {
    width: '100%',
    backgroundColor: '#F1F5F9',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    padding: 2,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  footerText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748B',
  },
  remainingText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
});
