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
  Platform,
} from 'react-native';
import { X, PiggyBank, ReceiptText, ArrowLeftRight, QrCode, Check, Camera, Image as ImageIcon } from 'lucide-react-native';
import jsQR from 'jsqr';

const DateTimePicker = (() => {
  try {
    return require('@react-native-community/datetimepicker').default;
  } catch {
    return null;
  }
})();

import type { Wallet, RoleType, CategoryBudget } from '../../types';
import { ShieldAlert, Target } from 'lucide-react-native';

export type ModalType = 'deposit' | 'expense' | 'income' | 'transfer' | 'qr' | 'quick_add' | null;

interface ActionModalProps {
  type: ModalType;
  wallets?: Wallet[];
  fundBalance?: number;
  fundWalletId?: string | null;
  userRole?: RoleType;
  defaultWalletId?: string;
  budgetLimits?: CategoryBudget[];
  onClose: () => void;
  onSubmitExpense: (data: {
    title: string;
    amount: number;
    category: string;
    user: string;
    sourceWalletId?: string;
    dateTime?: string;
    clientRequestId?: string;
  }) => Promise<boolean | void> | boolean | void;
  onSubmitIncome?: (data: {
    title: string;
    amount: number;
    category: string;
    user: string;
    destinationWalletId?: string;
    dateTime?: string;
    clientRequestId?: string;
  }) => Promise<boolean | void> | boolean | void;
  onSubmitDeposit: (data: {
    amount: number;
    user: string;
    note: string;
    sourceWalletId?: string;
    dateTime?: string;
    clientRequestId?: string;
  }) => Promise<boolean | void> | boolean | void;
  onSubmitTransfer: (data: {
    fromWalletId: string;
    toWalletId: string;
    amount: number;
    note?: string;
    dateTime?: string;
    clientRequestId?: string;
  }) => Promise<boolean | void> | boolean | void;
  onNavigateTab?: (tab: any) => void;
}

const formatDateTimeValue = (date: Date) => {
  const datePart = date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  return `${datePart} - ${timePart}`;
};

export const ActionModal: React.FC<ActionModalProps> = ({
  type,
  wallets = [],
  fundBalance,
  fundWalletId,
  userRole = 'OWNER',
  defaultWalletId,
  budgetLimits = [],
  onClose,
  onSubmitExpense,
  onSubmitIncome,
  onSubmitDeposit,
  onSubmitTransfer,
}) => {
  const activeWallets = wallets.filter((w) => w.active);
  const transferWallets: Wallet[] = React.useMemo(() => {
    const hasFund = activeWallets.some(
      (w) => w.type === 'Quỹ chung' || w.id === 'w-fund' || (fundWalletId && w.id === fundWalletId)
    );
    if (hasFund || (fundBalance === undefined && !fundWalletId)) return activeWallets;
    return [
      ...activeWallets,
      {
        id: fundWalletId || 'w-fund',
        name: 'Quỹ gia đình chung',
        type: 'Quỹ chung',
        balance: fundBalance ?? 0,
        initialBalance: fundBalance ?? 0,
        ownerName: 'Gia đình',
        active: true,
      },
    ];
  }, [activeWallets, fundBalance, fundWalletId]);
  const [amount, setAmount] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [category, setCategory] = useState<string>('Ăn uống');
  const [user, setUser] = useState<string>('Tôi');
  const [transactionSubtype, setTransactionSubtype] = useState<'expense' | 'income'>('expense');

  useEffect(() => {
    if (type === 'income') {
      setTransactionSubtype('income');
      setCategory('Tiền lương');
    } else if (type === 'expense') {
      setTransactionSubtype('expense');
      setCategory('Ăn uống');
    }
  }, [type]);

  const defaultPersonalWallet = activeWallets.find(
    (w) => w.type !== 'Quỹ chung' && !w.name.toLowerCase().includes('quỹ') && !w.name.toLowerCase().includes('quy')
  );

  const [fromWalletId, setFromWalletId] = useState<string>(
    (defaultWalletId && activeWallets.some((w) => w.id === defaultWalletId))
      ? defaultWalletId
      : activeWallets[1]?.id || activeWallets[0]?.id || ''
  );
  const [toWalletId, setToWalletId] = useState<string>(activeWallets[2]?.id || activeWallets[0]?.id || '');
  const [depositSourceId, setDepositSourceId] = useState<string>(
    defaultPersonalWallet ? defaultPersonalWallet.id : (activeWallets[0]?.id || '')
  );

  // Khởi tạo ví mặc định khi mở modal hoặc đổi loại thao tác
  useEffect(() => {
    if (!type) return;
    const pool = transferWallets;
    if (pool.length > 0) {
      const preferredFrom =
        defaultWalletId && pool.some((w) => w.id === defaultWalletId)
          ? defaultWalletId
          : (pool.find((w) => w.type !== 'Quỹ chung' && !w.id.startsWith('w-'))?.id || pool[0].id);

      setFromWalletId((prev) => (pool.some((w) => w.id === prev) ? prev : preferredFrom));

      if (type === 'transfer') {
        setToWalletId((prev) => {
          if (pool.some((w) => w.id === prev)) return prev;
          return pool.find((w) => w.id !== preferredFrom)?.id || pool[0].id;
        });
      }
    }

    if (activeWallets.length > 0) {
      const validPersonal = activeWallets.find(
        (w) => w.type !== 'Quỹ chung' && !w.name.toLowerCase().includes('quỹ') && !w.name.toLowerCase().includes('quy')
      );
      if (validPersonal) {
        setDepositSourceId((prev) => {
          const currentDepositW = activeWallets.find((w) => w.id === prev);
          if (!currentDepositW || currentDepositW.type === 'Quỹ chung' || currentDepositW.name.toLowerCase().includes('quỹ')) {
            return validPersonal.id;
          }
          return prev;
        });
      }
    }
  }, [type, activeWallets, transferWallets, defaultWalletId]);

  const [note, setNote] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const submittingRef = React.useRef<boolean>(false);
  const clientRequestIdRef = React.useRef<string | null>(null);
  const [scanned, setScanned] = useState<boolean>(false);
  const [qrResult, setQrResult] = useState<{ raw: string; amount?: number; title?: string } | null>(null);
  const [qrMode, setQrMode] = useState<'idle' | 'camera' | 'scanned'>('idle');
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrExpenseMode, setQrExpenseMode] = useState<boolean>(false);
  const videoRef = React.useRef<any>(null);
  const streamRef = React.useRef<any>(null);

  const stopCameraStream = () => {
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((t: any) => t.stop());
      } catch {}
      streamRef.current = null;
    }
  };

  // Giải mã nội dung QR (hỗ trợ chuẩn VietQR EMVCo, URL hoặc văn bản thường)
  const parseQrPayload = (raw: string): { raw: string; amount?: number; title?: string } => {
    let extractedAmount: number | undefined;
    let extractedTitle: string | undefined;

    if (raw.startsWith('000201')) {
      let idx = 0;
      while (idx + 4 <= raw.length) {
        const tag = raw.slice(idx, idx + 2);
        const len = parseInt(raw.slice(idx + 2, idx + 4), 10);
        if (isNaN(len) || idx + 4 + len > raw.length) break;
        const val = raw.slice(idx + 4, idx + 4 + len);
        if (tag === '54') {
          const n = parseFloat(val);
          if (!isNaN(n) && n > 0) extractedAmount = n;
        } else if (tag === '62') {
          let subIdx = 0;
          while (subIdx + 4 <= val.length) {
            const subTag = val.slice(subIdx, subIdx + 2);
            const subLen = parseInt(val.slice(subIdx + 2, subIdx + 4), 10);
            if (isNaN(subLen) || subIdx + 4 + subLen > val.length) break;
            const subVal = val.slice(subIdx + 4, subIdx + 4 + subLen);
            if (subTag === '08' && subVal.trim()) {
              extractedTitle = subVal.trim();
            }
            subIdx += 4 + subLen;
          }
        }
        idx += 4 + len;
      }
    } else {
      const amtMatch = raw.match(/(?:amount|so_tien|money)=?(\d+)/i);
      if (amtMatch) {
        extractedAmount = parseInt(amtMatch[1], 10);
      }
      extractedTitle = raw.length <= 60 ? raw : 'Thanh toán qua mã QR';
    }

    return {
      raw,
      amount: extractedAmount,
      title: extractedTitle || 'Thanh toán VietQR',
    };
  };

  const handleDecodedQr = (rawText: string) => {
    stopCameraStream();
    const parsed = parseQrPayload(rawText);
    setQrResult(parsed);
    setScanned(true);
    setQrMode('scanned');
    setQrError(null);
  };

  const handleStartCameraScan = async () => {
    setQrError(null);
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setQrError('Thiết bị hiện tại chưa hỗ trợ mở camera trực tiếp. Vui lòng chọn ảnh QR từ thư viện.');
      return;
    }
    try {
      stopCameraStream();
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setQrMode('camera');
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play?.();
        }
      }, 100);
    } catch {
      setQrError('Không thể truy cập camera (vui lòng cấp quyền camera hoặc chọn ảnh từ thư viện).');
    }
  };

  useEffect(() => {
    if (qrMode !== 'camera' || Platform.OS !== 'web') return;
    let active = true;
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    const ctx = canvas?.getContext('2d');

    const timer = setInterval(() => {
      if (!active || !videoRef.current || !canvas || !ctx) return;
      const video = videoRef.current;
      if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code?.data) {
          handleDecodedQr(code.data);
        }
      }
    }, 300);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [qrMode]);

  const handlePickQrFromGallery = async () => {
    setQrError(null);
    stopCameraStream();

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
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              setQrError('Không thể đọc dữ liệu ảnh.');
              return;
            }
            ctx.drawImage(img, 0, 0);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imageData.data, imageData.width, imageData.height);
            if (code?.data) {
              handleDecodedQr(code.data);
            } else {
              setQrError('Không tìm thấy mã QR hợp lệ trong ảnh đã chọn. Hãy chọn ảnh rõ nét hơn.');
            }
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
        setQrError('Vui lòng cấp quyền truy cập thư viện ảnh để quét QR.');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
      });
      if (!picked.canceled && picked.assets?.[0]?.uri) {
        setQrError('Đã chọn ảnh từ thư viện. Trên thiết bị di động vui lòng dùng bản build có module quét ảnh native hoặc thử trên trình duyệt.');
      }
    } catch {
      setQrError('Thư viện chọn ảnh chưa được cài trên thiết bị này.');
    }
  };

  useEffect(() => {
    if (!type) {
      stopCameraStream();
      setQrMode('idle');
      setQrResult(null);
      setQrError(null);
      setQrExpenseMode(false);
      setScanned(false);
      setErrorMsg(null);
      setAmount('');
      setTitle('');
      setNote('');
      setIsSubmitting(false);
      submittingRef.current = false;
      clientRequestIdRef.current = null;
    }
  }, [type]);

  // Đặt lại clientRequestId khi người dùng thay đổi nội dung giao dịch (không reset khi retry cùng giao dịch lỗi)
  useEffect(() => {
    clientRequestIdRef.current = null;
  }, [type, amount, fromWalletId, toWalletId, depositSourceId, title, note, category, transactionSubtype]);

  const [showDatePicker, setShowDatePicker] = useState<boolean>(false);
  const [showTimePicker, setShowTimePicker] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [selectedTime, setSelectedTime] = useState<Date>(new Date());
  const [dateTimeValue, setDateTimeValue] = useState<string>(formatDateTimeValue(new Date()));
  const isWeb = Platform.OS === 'web';

  if (!type) return null;

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    setErrorMsg(null);

    const numAmount = parseFloat(amount.replace(/\D/g, '')) || 0;
    if (numAmount <= 0) {
      setErrorMsg('Vui lòng nhập số tiền hợp lệ (> 0 đ).');
      return;
    }

    if (!clientRequestIdRef.current) {
      clientRequestIdRef.current = `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }
    const reqId = clientRequestIdRef.current;

    const runAsyncSubmit = async (fn: () => Promise<boolean | void> | boolean | void) => {
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const result = await fn();
        if (result === false) {
          setErrorMsg('Giao dịch chưa được xác nhận trên máy chủ. Vui lòng kiểm tra số dư và thử lại.');
          return;
        }
        clientRequestIdRef.current = null;
        onClose();
      } catch (err: any) {
        setErrorMsg(err?.message || 'Giao dịch thất bại. Vui lòng thử lại.');
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    };

    if (type === 'income' || ((type === 'expense' || type === 'quick_add' || (type === 'qr' && qrExpenseMode)) && transactionSubtype === 'income')) {
      if (onSubmitIncome) {
        await runAsyncSubmit(() =>
          onSubmitIncome({
            title: title || 'Khoản thu nhập',
            amount: numAmount,
            category: category || 'Tiền lương',
            user,
            destinationWalletId: fromWalletId,
            dateTime: dateTimeValue,
            clientRequestId: reqId,
          })
        );
      } else {
        onClose();
      }
    } else if (type === 'expense' || type === 'quick_add' || (type === 'qr' && qrExpenseMode)) {
      if (transactionSubtype !== 'income') {
        const sourceW = transferWallets.find((w) => w.id === fromWalletId);
        if (!sourceW) {
          setErrorMsg('Không tìm thấy ví nguồn hợp lệ hoặc chưa có tiền để thực hiện yêu cầu.');
          return;
        }
        if (sourceW.balance < numAmount) {
          setErrorMsg(
            `Không đủ tiền để thực hiện yêu cầu! Số dư ví "${sourceW.name}" hiện có: ${sourceW.balance.toLocaleString('vi-VN')} đ — Cần: ${numAmount.toLocaleString('vi-VN')} đ`
          );
          return;
        }
      }
      await runAsyncSubmit(() =>
        onSubmitExpense({
          title: title || 'Chi tiêu gia đình',
          amount: numAmount,
          category,
          user,
          sourceWalletId: fromWalletId,
          dateTime: dateTimeValue,
          clientRequestId: reqId,
        })
      );
    } else if (type === 'deposit') {
      const sourceW = activeWallets.find((w) => w.id === depositSourceId);
      if (!sourceW) {
        setErrorMsg('Không có ví cá nhân có tiền để nạp quỹ. Vui lòng tạo ví hoặc thêm thu nhập trước.');
        return;
      }
      if (sourceW.balance < numAmount) {
        setErrorMsg(`Không đủ tiền để thực hiện yêu cầu! Số dư ví "${sourceW.name}" hiện có ${sourceW.balance.toLocaleString('vi-VN')} đ.`);
        return;
      }

      await runAsyncSubmit(() =>
        onSubmitDeposit({
          amount: numAmount,
          user,
          note: note || 'Nộp quỹ gia đình',
          sourceWalletId: depositSourceId,
          dateTime: dateTimeValue,
          clientRequestId: reqId,
        })
      );
    } else if (type === 'transfer') {
      if (!fromWalletId) {
        setErrorMsg('Vui lòng chọn Ví nguồn.');
        return;
      }
      if (!toWalletId) {
        setErrorMsg('Vui lòng chọn Ví đích.');
        return;
      }
      if (fromWalletId === toWalletId) {
        setErrorMsg('Ví nguồn và ví đích không được giống nhau.');
        return;
      }

      const sourceW = transferWallets.find((w) => w.id === fromWalletId);
      if (!sourceW) {
        setErrorMsg('Ví nguồn không hợp lệ.');
        return;
      }
      if (sourceW.balance < numAmount) {
        setErrorMsg(`Số dư ví nguồn "${sourceW.name}" không đủ (${sourceW.balance.toLocaleString('vi-VN')} đ).`);
        return;
      }

      await runAsyncSubmit(() =>
        onSubmitTransfer({
          fromWalletId,
          toWalletId,
          amount: numAmount,
          note: note || 'Chuyển tiền nội bộ',
          dateTime: dateTimeValue,
          clientRequestId: reqId,
        })
      );
    }
  };

  const getTitle = () => {
    switch (type) {
      case 'deposit':
        return { text: 'Nạp quỹ gia đình chung', icon: PiggyBank, color: '#056839' };
      case 'expense':
      case 'quick_add':
      case 'income':
        return transactionSubtype === 'income'
          ? { text: 'Thêm khoản thu nhập mới', icon: ReceiptText, color: '#059669' }
          : { text: 'Thêm khoản chi tiêu mới', icon: ReceiptText, color: '#EA580C' };
      case 'transfer':
        return { text: 'Chuyển tiền nội bộ', icon: ArrowLeftRight, color: '#0891B2' };
      case 'qr':
        return { text: 'Quét mã QR thanh toán', icon: QrCode, color: '#9333EA' };
      default:
        return { text: 'Thao tác', icon: Check, color: '#1E293B' };
    }
  };

  const modalInfo = getTitle();
  const IconComp = modalInfo.icon;

  const defaultExpenseCategories = [
    'Ăn uống',
    'Mua sắm',
    'Hóa đơn & Tiện ích',
    'Di chuyển & Xe cộ',
    'Y tế & Sức khỏe',
    'Giáo dục',
    'Giải trí & Du lịch',
    'Chi tiêu khác',
  ];

  // Ưu tiên và kết hợp các danh mục đã có trong bảng hạn mức ngân sách
  const budgetCatNames = budgetLimits.map((b) => b.category);
  const expenseCategories = Array.from(new Set([...budgetCatNames, ...defaultExpenseCategories]));

  const incomeCategories = [
    'Tiền lương',
    'Tiền thưởng',
    'Đầu tư sinh lời',
    'Thu kinh doanh',
    'Được tặng / biếu',
    'Thu nhập khác',
  ];

  const activeCategories =
    type === 'income' || transactionSubtype === 'income' ? incomeCategories : expenseCategories;

  const users = ['Tôi', 'Gia đình'];

  return (
    <Modal
      visible={!!type}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalCard}>
              {/* Header */}
              <View style={styles.header}>
                <View style={styles.headerTitleRow}>
                  <View style={[styles.iconBox, { backgroundColor: '#F1F5F9' }]}>
                    <IconComp size={20} color={modalInfo.color} strokeWidth={2.2} />
                  </View>
                  <Text style={styles.headerText}>{modalInfo.text}</Text>
                </View>
                <TouchableOpacity onPress={onClose} style={styles.closeButton}>
                  <X size={20} color="#94A3B8" />
                </TouchableOpacity>
              </View>

              {/* Content Body */}
              <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
                {errorMsg && (
                  <View style={styles.errorBoxAlert}>
                    <ShieldAlert size={16} color="#DC2626" />
                    <Text style={styles.errorTextAlert}>{errorMsg}</Text>
                  </View>
                )}

                {type === 'qr' && !qrExpenseMode ? (
                  <View style={styles.qrContainer}>
                    {Boolean(qrError) && (
                      <View style={[styles.errorBoxAlert, { width: '100%', marginBottom: 12 }]}>
                        <Text style={styles.errorTextAlert}>⚠️ {qrError}</Text>
                      </View>
                    )}

                    <View style={styles.qrBox}>
                      {qrMode === 'camera' && Platform.OS === 'web' ? (
                        <View style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                          <video
                            ref={videoRef}
                            style={{ width: '100%', height: 190, borderRadius: 12, objectFit: 'cover' }}
                            playsInline
                            muted
                          />
                          <Text style={[styles.qrInstructions, { marginTop: 8 }]}>
                            Đưa mã QR vào khung hình để tự động quét...
                          </Text>
                        </View>
                      ) : !scanned ? (
                        <>
                          <QrCode size={88} color="#056839" />
                          <Text style={styles.qrInstructions}>
                            Quét trực tiếp bằng Camera hoặc chọn ảnh mã QR từ Thư viện ảnh
                          </Text>
                        </>
                      ) : (
                        <View style={styles.qrSuccess}>
                          <Check size={56} color="#059669" strokeWidth={3} />
                          <Text style={styles.qrSuccessTitle}>Đã giải mã QR!</Text>
                          <Text style={styles.qrSuccessSub}>
                            {qrResult?.title || 'Mã QR hợp lệ'}
                            {qrResult?.amount ? ` • ${qrResult.amount.toLocaleString('vi-VN')} đ` : ''}
                          </Text>
                          {Boolean(qrResult?.raw) && (
                            <Text style={[styles.qrSuccessSub, { fontSize: 10, color: '#94A3B8' }]} numberOfLines={2}>
                              {qrResult?.raw}
                            </Text>
                          )}
                        </View>
                      )}
                    </View>

                    {!scanned ? (
                      <View style={styles.qrActionRow}>
                        <TouchableOpacity
                          onPress={handleStartCameraScan}
                          style={[styles.qrButton, { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}
                          activeOpacity={0.8}
                        >
                          <Camera size={16} color="#FFFFFF" />
                          <Text style={styles.qrButtonText}>Quét Camera</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={handlePickQrFromGallery}
                          style={[styles.qrGalleryBtn, { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}
                          activeOpacity={0.8}
                        >
                          <ImageIcon size={16} color="#056839" />
                          <Text style={styles.qrGalleryBtnText}>Ảnh từ Gallery</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={styles.qrActionRow}>
                        <TouchableOpacity
                          onPress={() => {
                            setScanned(false);
                            setQrResult(null);
                            setQrMode('idle');
                          }}
                          style={[styles.qrGalleryBtn, { flex: 1, alignItems: 'center' }]}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.qrGalleryBtnText}>Quét lại</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => {
                            if (qrResult?.amount) {
                              setAmount(qrResult.amount.toLocaleString('vi-VN'));
                            }
                            if (qrResult?.title) {
                              setTitle(qrResult.title);
                            }
                            setTransactionSubtype('expense');
                            setQrExpenseMode(true);
                          }}
                          style={[styles.qrButton, { flex: 1.4, alignItems: 'center' }]}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.qrButtonText}>Tạo khoản chi này</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ) : (
                  <View style={styles.form}>
                    {/* Toggle Chi tiêu / Thu nhập */}
                    {(type === 'expense' || type === 'quick_add' || type === 'income') && (
                      <View style={styles.typeToggleRow}>
                        <TouchableOpacity
                          onPress={() => {
                            setTransactionSubtype('expense');
                            setCategory(expenseCategories[0]);
                          }}
                          style={[
                            styles.typeToggleBtn,
                            transactionSubtype === 'expense' && styles.typeToggleBtnActiveExpense,
                          ]}
                          activeOpacity={0.8}
                        >
                          <Text
                            style={[
                              styles.typeToggleText,
                              transactionSubtype === 'expense' && styles.typeToggleTextActive,
                            ]}
                          >
                            💸 Khoản Chi Tiêu
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => {
                            setTransactionSubtype('income');
                            setCategory(incomeCategories[0]);
                          }}
                          style={[
                            styles.typeToggleBtn,
                            transactionSubtype === 'income' && styles.typeToggleBtnActiveIncome,
                          ]}
                          activeOpacity={0.8}
                        >
                          <Text
                            style={[
                              styles.typeToggleText,
                              transactionSubtype === 'income' && styles.typeToggleTextActive,
                            ]}
                          >
                            💰 Khoản Thu Nhập
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {/* Amount input */}
                    <View style={styles.fieldGroup}>
                      <Text style={styles.label}>Số tiền (VNĐ) (*)</Text>
                      <TextInput
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor="#A7F3D0"
                        value={amount}
                        onChangeText={(text) => {
                          const raw = text.replace(/\D/g, '');
                          setAmount(raw ? parseInt(raw, 10).toLocaleString('vi-VN') : '');
                        }}
                        style={styles.amountInput}
                      />
                      {/* Live balance indicator — hiển thị khi nhập số tiền và có ví nguồn */}
                      {(() => {
                        const numAmt = parseFloat(amount.replace(/\D/g, '')) || 0;
                        if (numAmt <= 0) return null;

                        // Xác định ví nguồn tùy loại giao dịch
                        let sourceWallet: typeof activeWallets[0] | undefined;
                        if (type === 'deposit') {
                          sourceWallet = activeWallets.find((w) => w.id === depositSourceId);
                        } else if (type === 'transfer') {
                          sourceWallet = transferWallets.find((w) => w.id === fromWalletId);
                        } else if ((type === 'expense' || type === 'quick_add') && transactionSubtype !== 'income') {
                          sourceWallet = transferWallets.find((w) => w.id === fromWalletId);
                        }

                        if (!sourceWallet) return null;

                        const isInsufficient = sourceWallet.balance < numAmt;
                        const remaining = sourceWallet.balance - numAmt;

                        return (
                          <View style={[
                            styles.balanceHint,
                            isInsufficient ? styles.balanceHintDanger : styles.balanceHintOk,
                          ]}>
                            <Text style={[
                              styles.balanceHintText,
                              isInsufficient ? { color: '#DC2626' } : { color: '#056839' },
                            ]}>
                              {isInsufficient
                                ? `🚫 Không đủ tiền! Ví "${sourceWallet.name}" chỉ còn ${sourceWallet.balance.toLocaleString('vi-VN')} đ`
                                : `✅ Ví "${sourceWallet.name}": còn lại ${remaining.toLocaleString('vi-VN')} đ sau giao dịch`}
                            </Text>
                          </View>
                        );
                      })()}
                    </View>

                    {/* Expense / Income title */}
                    {(type === 'expense' || type === 'quick_add' || type === 'income' || (type === 'qr' && qrExpenseMode)) && (
                      <View style={styles.fieldGroup}>
                        <Text style={styles.label}>
                          {transactionSubtype === 'income' ? 'Nội dung khoản thu' : 'Tên khoản chi / Nội dung'}
                        </Text>
                        <TextInput
                          placeholder={
                            transactionSubtype === 'income'
                              ? 'VD: Tiền lương tháng này, Tiền thưởng, Bán đồ...'
                              : 'VD: Đi chợ, Tiền điện nước, Mua sắm...'
                          }
                          placeholderTextColor="#94A3B8"
                          value={title}
                          onChangeText={setTitle}
                          style={styles.textInput}
                        />
                      </View>
                    )}

                    {/* Expense source / Income destination wallet */}
                    {(type === 'expense' || type === 'quick_add' || type === 'income' || (type === 'qr' && qrExpenseMode)) && (
                      <View style={styles.fieldGroup}>
                        <Text style={styles.label}>
                          {transactionSubtype === 'income'
                            ? 'Cộng tiền vào ví (Ví nhận) (*)'
                            : 'Nguồn tiền chi tiêu (Từ ví) (*)'}
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                          {transferWallets.map((w) => (
                            <TouchableOpacity
                              key={`expense-${w.id}`}
                              onPress={() => setFromWalletId(w.id)}
                              style={[styles.chip, fromWalletId === w.id && styles.chipActive]}
                            >
                              <Text style={[styles.chipText, fromWalletId === w.id && styles.chipTextActive]}>
                                {w.name} ({w.balance.toLocaleString('vi-VN')} đ)
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    )}

                    {/* Deposit source wallet */}
                    {type === 'deposit' && (
                      <View style={styles.fieldGroup}>
                        <Text style={styles.label}>Nguồn tiền nộp vào Quỹ (*)</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                          {activeWallets
                            .filter((w) => w.type !== 'Quỹ chung')
                            .map((w) => (
                              <TouchableOpacity
                                key={w.id}
                                onPress={() => setDepositSourceId(w.id)}
                                style={[styles.chip, depositSourceId === w.id && styles.chipActive]}
                              >
                                <Text style={[styles.chipText, depositSourceId === w.id && styles.chipTextActive]}>
                                  {w.name} ({w.balance.toLocaleString('vi-VN')} đ)
                                </Text>
                              </TouchableOpacity>
                            ))}
                        </ScrollView>
                      </View>
                    )}

                    {/* Transfer wallet selectors */}
                    {type === 'transfer' && (
                      <View style={styles.fieldGroup}>
                        <Text style={styles.label}>Từ ví (Ví nguồn)</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                          {transferWallets.map((w) => (
                            <TouchableOpacity
                              key={`from-${w.id}`}
                              onPress={() => setFromWalletId(w.id)}
                              style={[styles.chip, fromWalletId === w.id && styles.chipActive]}
                            >
                              <Text style={[styles.chipText, fromWalletId === w.id && styles.chipTextActive]}>
                                {w.name} ({w.balance.toLocaleString('vi-VN')}đ)
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>

                        <Text style={[styles.label, { marginTop: 10 }]}>Đến ví (Ví đích)</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                          {transferWallets.map((w) => (
                            <TouchableOpacity
                              key={`to-${w.id}`}
                              onPress={() => setToWalletId(w.id)}
                              style={[styles.chip, toWalletId === w.id && styles.chipActive]}
                            >
                              <Text style={[styles.chipText, toWalletId === w.id && styles.chipTextActive]}>
                                {w.name}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    )}

                    {/* Category Selector */}
                    {(type === 'expense' || type === 'quick_add' || type === 'income' || (type === 'qr' && qrExpenseMode)) && (
                      <View style={styles.fieldGroup}>
                        <Text style={styles.label}>Hạng mục danh mục</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                          {activeCategories.map((cat) => {
                            const hasBudget = budgetLimits.some((b) => b.category === cat && b.limit > 0);
                            return (
                              <TouchableOpacity
                                key={cat}
                                onPress={() => setCategory(cat)}
                                style={[styles.chip, category === cat && styles.chipActive]}
                              >
                                {hasBudget && (
                                  <Target size={12} color={category === cat ? '#FFFFFF' : '#056839'} style={{ marginRight: 4 }} />
                                )}
                                <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>
                                  {cat}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      </View>
                    )}

                    {/* User Selector */}
                    <View style={styles.fieldGroup}>
                      <Text style={styles.label}>Người thực hiện</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                        {users.map((u) => (
                          <TouchableOpacity
                            key={u}
                            onPress={() => setUser(u)}
                            style={[styles.chip, user === u && styles.chipActive]}
                          >
                            <Text style={[styles.chipText, user === u && styles.chipTextActive]}>{u}</Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </View>

                    {/* Note */}
                    {(type === 'deposit' || type === 'transfer') && (
                      <View style={styles.fieldGroup}>
                        <Text style={styles.label}>Ghi chú</Text>
                        <TextInput
                          placeholder={type === 'deposit' ? 'VD: Đóng góp quỹ gia đình...' : 'VD: Rút tiền mặt, chuyển tiết kiệm...'}
                          placeholderTextColor="#94A3B8"
                          value={note}
                          onChangeText={setNote}
                          style={styles.textInput}
                        />
                      </View>
                    )}

                    {/* Submit Button */}
                    <TouchableOpacity
                      onPress={handleSubmit}
                      disabled={isSubmitting}
                      style={[styles.submitButton, isSubmitting && { opacity: 0.65 }]}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.submitText}>
                        {isSubmitting
                          ? 'Đang xử lý...'
                          : type === 'transfer'
                          ? 'Xác nhận chuyển'
                          : type === 'deposit'
                          ? 'Nạp quỹ ngay'
                          : 'Xác nhận lưu'}
                      </Text>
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
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '85%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    padding: 8,
    borderRadius: 12,
  },
  headerText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeButton: {
    padding: 6,
    borderRadius: 20,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 20,
  },
  qrContainer: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  qrBox: {
    width: 240,
    height: 240,
    borderWidth: 2,
    borderColor: '#056839',
    borderStyle: 'dashed',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    padding: 16,
  },
  qrInstructions: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    textAlign: 'center',
    marginTop: 12,
  },
  qrSuccess: {
    alignItems: 'center',
  },
  qrSuccessTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#059669',
    marginTop: 8,
  },
  qrSuccessSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
    textAlign: 'center',
  },
  qrButton: {
    marginTop: 16,
    backgroundColor: '#056839',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  qrButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  qrActionRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    alignItems: 'center',
  },
  qrGalleryBtn: {
    marginTop: 16,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  qrGalleryBtnText: {
    color: '#056839',
    fontWeight: '700',
    fontSize: 13,
  },
  form: {
    gap: 16,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  subLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
    marginBottom: 4,
  },
  amountInput: {
    fontSize: 26,
    fontWeight: '900',
    color: '#056839',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  dateTimeField: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  dateTimeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  pickerWrapper: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  doneButton: {
    backgroundColor: '#056839',
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  doneButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  textInput: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowTwo: {
    flexDirection: 'row',
    gap: 10,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: {
    backgroundColor: '#056839',
    borderColor: '#056839',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  submitButton: {
    backgroundColor: '#056839',
    paddingVertical: 15,
    borderRadius: 16,
    alignItems: 'center',
    marginTop: 8,
    shadowColor: '#056839',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  submitText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  errorBoxAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorTextAlert: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
    flex: 1,
  },
  typeToggleRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
    backgroundColor: '#F1F5F9',
    padding: 4,
    borderRadius: 16,
  },
  typeToggleBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 12,
  },
  typeToggleBtnActiveExpense: {
    backgroundColor: '#EA580C',
    shadowColor: '#EA580C',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  typeToggleBtnActiveIncome: {
    backgroundColor: '#056839',
    shadowColor: '#056839',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  typeToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  typeToggleTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  balanceHint: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  balanceHintOk: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  balanceHintDanger: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  balanceHintText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
