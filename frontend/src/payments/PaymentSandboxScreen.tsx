import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError } from '../api/client';
import { ActionButton, colors } from '../listings/ListingControls';
import { invoiceApi } from '../listings/invoiceApi';
import type { Invoice } from '../listings/invoiceApi';
import { paymentApi } from './paymentApi';
import type {
  ContractPaymentQrInfo,
  PaymentStatus,
  PaymentTransaction,
  PaymentType,
} from './paymentApi';

type Props = {
  token: string;
  contractId: string;
  title: string;
  defaultAmount?: number;
  initialInvoiceId?: string | null;
  initialTransaction?: PaymentTransaction | null;
  ownerMode?: boolean;
  onBack: () => void;
  onExpired: () => void;
};

const statusLabels: Record<PaymentStatus, string> = {
  PENDING_CONFIRMATION: 'Đang chờ chủ phòng xác nhận',
  SUCCEEDED: 'Đã xác nhận',
  NOT_RECEIVED: 'Chưa nhận được tiền',
};

const typeLabels: Record<PaymentType, string> = {
  DEPOSIT: 'Đặt cọc phòng',
  INVOICE: 'Thanh toán hóa đơn',
};

function createKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function vnd(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`;
}

export default function PaymentSandboxScreen({
  token,
  contractId,
  title,
  defaultAmount,
  initialInvoiceId = null,
  initialTransaction = null,
  ownerMode = false,
  onBack,
  onExpired,
}: Props) {
  const [type, setType] = useState<PaymentType>(
    initialTransaction?.type ?? (initialInvoiceId ? 'INVOICE' : 'DEPOSIT'),
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    initialInvoiceId ?? initialTransaction?.invoiceId ?? '',
  );
  const [amount, setAmount] = useState(
    initialTransaction
      ? String(initialTransaction.amount)
      : defaultAmount !== undefined
        ? String(defaultAmount)
        : '3000000',
  );
  const [description, setDescription] = useState(
    initialTransaction?.description ?? '',
  );
  const [rejectNote, setRejectNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(
    () => initialTransaction?.idempotencyKey ?? createKey('pay'),
  );
  const [currentTx, setCurrentTx] = useState<PaymentTransaction | null>(
    initialTransaction,
  );
  const [history, setHistory] = useState<PaymentTransaction[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [qrInfo, setQrInfo] = useState<ContractPaymentQrInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const mounted = useRef(false);
  const pending = useRef(false);

  const payableInvoices = useMemo(
    () =>
      invoices.filter(
        item => item.status === 'UNPAID' || item.status === 'NOT_RECEIVED',
      ),
    [invoices],
  );

  const selectedInvoice = useMemo(
    () => payableInvoices.find(item => item.id === selectedInvoiceId) ?? null,
    [payableInvoices, selectedInvoiceId],
  );

  const activeQrUrl =
    type === 'INVOICE'
      ? (selectedInvoice?.paymentQrUrl ?? qrInfo?.ownerPaymentQrUrl ?? null)
      : (qrInfo?.ownerPaymentQrUrl ?? null);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      setError('');
      setNotice('');
      try {
        await action();
      } catch (failure) {
        if (!mounted.current) return;
        if (failure instanceof ApiError && failure.status === 401) {
          onExpired();
        } else {
          setError(
            failure instanceof Error ? failure.message : 'Vui lòng thử lại.',
          );
        }
      } finally {
        pending.current = false;
        if (mounted.current) setBusy(false);
      }
    },
    [onExpired],
  );

  const fetchContractState = useCallback(async () => {
    const [rows, contractInvoices] = await Promise.all([
      paymentApi.forContract(token, contractId),
      invoiceApi.forContract(token, contractId),
    ]);
    let contractQr: ContractPaymentQrInfo | null = null;
    try {
      contractQr = await paymentApi.contractQrInfo(token, contractId);
    } catch (qrError) {
      if (qrError instanceof ApiError && qrError.status === 401) {
        throw qrError;
      }
    }
    if (!mounted.current) return;
    setHistory(rows);
    setInvoices(contractInvoices);
    setQrInfo(contractQr);
    if (contractQr && defaultAmount === undefined && !initialTransaction) {
      setAmount(prev => (prev === '3000000' ? String(contractQr.monthlyRent) : prev));
    }
    const payable = contractInvoices.filter(
      item => item.status === 'UNPAID' || item.status === 'NOT_RECEIVED',
    );
    setSelectedInvoiceId(current => {
      if (current && payable.some(item => item.id === current)) return current;
      return payable[0]?.id ?? '';
    });
    setCurrentTx(previous => {
      if (!previous) return ownerMode ? (rows[0] ?? null) : null;
      return rows.find(item => item.id === previous.id) ?? previous;
    });
  }, [contractId, defaultAmount, initialTransaction, ownerMode, token]);

  const loadHistory = useCallback(
    () => run(fetchContractState),
    [fetchContractState, run],
  );

  useEffect(() => {
    mounted.current = true;
    run(fetchContractState);
    return () => {
      mounted.current = false;
    };
  }, [fetchContractState, run]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (!pending.current) onBack();
        return true;
      },
    );
    return () => subscription.remove();
  }, [onBack]);

  function submitPaidNotification() {
    if (type === 'INVOICE') {
      if (!selectedInvoice) {
        setError('Vui lòng chọn một hóa đơn cần thanh toán.');
        return;
      }
      if (!activeQrUrl) {
        setError('Chủ phòng chưa tải lên mã QR nhận tiền. Vui lòng liên hệ chủ phòng.');
        return;
      }
      run(async () => {
        const tx = await paymentApi.create(token, {
          contractId,
          type: 'INVOICE',
          invoiceId: selectedInvoice.id,
          amount: selectedInvoice.totalAmount,
          description: description.trim() || undefined,
          idempotencyKey,
        });
        if (!mounted.current) return;
        setCurrentTx(tx);
        setHistory(previous => [tx, ...previous.filter(item => item.id !== tx.id)]);
        setInvoices(previous =>
          previous.map(inv =>
            inv.id === selectedInvoice.id
              ? { ...inv, status: 'PENDING_CONFIRMATION', paymentFeedback: null }
              : inv,
          ),
        );
        setNotice('Đã báo thanh toán. Đang chờ chủ phòng xác nhận.');
      });
      return;
    }

    if (!activeQrUrl) {
      setError('Chủ phòng chưa tải lên mã QR nhận tiền. Vui lòng liên hệ chủ phòng.');
      return;
    }
    const trimmed = amount.trim();
    if (!/^[1-9]\d{3,13}$/.test(trimmed)) {
      setError('Số tiền đặt cọc phải là số nguyên từ 1.000 đ trở lên.');
      return;
    }
    run(async () => {
      const tx = await paymentApi.create(token, {
        contractId,
        type: 'DEPOSIT',
        amount: Number(trimmed),
        description: description.trim() || undefined,
        idempotencyKey,
      });
      if (!mounted.current) return;
      setCurrentTx(tx);
      setHistory(previous => [tx, ...previous.filter(item => item.id !== tx.id)]);
      setNotice('Đã báo thanh toán đặt cọc. Đang chờ chủ phòng xác nhận.');
    });
  }

  function retrySelectedTransaction(tx: PaymentTransaction) {
    run(async () => {
      const result = await paymentApi.create(token, {
        contractId: tx.contractId,
        type: tx.type,
        invoiceId: tx.invoiceId ?? undefined,
        amount: tx.amount,
        description: tx.description || undefined,
        idempotencyKey: tx.idempotencyKey,
      });
      if (!mounted.current) return;
      setCurrentTx(result);
      setHistory(previous => [
        result,
        ...previous.filter(item => item.id !== result.id),
      ]);
      setNotice(
        `Giao dịch ${result.providerRef} đang ở trạng thái ${statusLabels[result.status]}.`,
      );
    });
  }

  function confirmTransaction(tx: PaymentTransaction) {
    run(async () => {
      const updated = await paymentApi.confirm(token, tx.id);
      if (!mounted.current) return;
      setCurrentTx(updated);
      setHistory(previous =>
        previous.map(item => (item.id === updated.id ? updated : item)),
      );
      if (updated.invoiceId) {
        const refreshed = await invoiceApi.forContract(token, contractId);
        if (mounted.current) setInvoices(refreshed);
      }
      setNotice('Đã xác nhận hoàn tất giao dịch.');
    });
  }

  function rejectTransaction(tx: PaymentTransaction) {
    run(async () => {
      const updated = await paymentApi.reject(
        token,
        tx.id,
        rejectNote.trim() || undefined,
      );
      if (!mounted.current) return;
      setCurrentTx(updated);
      setHistory(previous =>
        previous.map(item => (item.id === updated.id ? updated : item)),
      );
      setRejectNote('');
      if (updated.invoiceId) {
        const refreshed = await invoiceApi.forContract(token, contractId);
        if (mounted.current) setInvoices(refreshed);
      }
      setNotice('Đã ghi nhận chưa nhận được tiền.');
    });
  }

  function callOwner(phone: string) {
    Linking.openURL(`tel:${phone}`).catch(() => {
      if (mounted.current) {
        setError('Không thể mở ứng dụng gọi điện.');
      }
    });
  }

  function resubmitAfterNotReceived(tx: PaymentTransaction) {
    setType(tx.type);
    if (tx.invoiceId) {
      setSelectedInvoiceId(tx.invoiceId);
    }
    setAmount(String(tx.amount));
    setDescription(tx.description || '');
    setIdempotencyKey(createKey('pay'));
    setCurrentTx(null);
    setError('');
    setNotice('');
  }

  function startNewAttempt() {
    setCurrentTx(null);
    setIdempotencyKey(createKey('pay'));
    setError('');
    setNotice('');
  }

  const ownerPhone = currentTx?.recipientPhone ?? qrInfo?.ownerPhone ?? null;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <ActionButton
          label="Quay lại"
          onPress={onBack}
          disabled={busy}
          secondary
        />
        <Text accessibilityRole="header" style={styles.title}>
          {ownerMode ? 'Xác nhận thanh toán & đặt cọc' : 'Thanh toán & Đặt cọc (QR)'}
        </Text>
        <Text style={styles.subtitle}>{title}</Text>

        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        {notice ? (
          <Text accessibilityRole="alert" style={styles.notice}>
            {notice}
          </Text>
        ) : null}
        {busy ? <ActivityIndicator color={colors.green} /> : null}

        {currentTx ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.section}>{typeLabels[currentTx.type]}</Text>
              <Text
                style={[
                  styles.badge,
                  currentTx.status === 'SUCCEEDED' && styles.badgeSuccess,
                  currentTx.status === 'NOT_RECEIVED' && styles.badgeFailed,
                ]}
              >
                {statusLabels[currentTx.status]}
              </Text>
            </View>
            <Text style={styles.amount}>{vnd(currentTx.amount)}</Text>
            <Text style={styles.muted}>{`Mã giao dịch: ${currentTx.providerRef}`}</Text>
            {currentTx.payerName ? (
              <Text style={styles.muted}>{`Người chuyển: ${currentTx.payerName}`}</Text>
            ) : null}
            {currentTx.recipientName ? (
              <Text style={styles.muted}>{`Chủ phòng: ${currentTx.recipientName}`}</Text>
            ) : null}
            {currentTx.description ? (
              <Text style={styles.muted}>{`Nội dung: ${currentTx.description}`}</Text>
            ) : null}
            {currentTx.paymentQrUrl ? (
              <Image
                accessibilityLabel="Mã QR chuyển khoản của giao dịch"
                source={{ uri: currentTx.paymentQrUrl }}
                style={styles.qrImage}
                resizeMode="contain"
              />
            ) : null}

            {currentTx.status === 'PENDING_CONFIRMATION' ? (
              ownerMode ? (
                <>
                  <Text style={styles.pendingBanner}>
                    Người thuê báo đã chuyển khoản. Kiểm tra tài khoản ngân hàng rồi xác nhận bên dưới.
                  </Text>
                  <TextInput
                    accessibilityLabel="Ghi chú chưa nhận được tiền"
                    placeholder="Ghi chú nếu chưa nhận được tiền (tùy chọn)"
                    placeholderTextColor={colors.muted}
                    style={styles.input}
                    value={rejectNote}
                    onChangeText={setRejectNote}
                    editable={!busy}
                  />
                  <ActionButton
                    label="Hoàn tất"
                    onPress={() => confirmTransaction(currentTx)}
                    disabled={busy}
                  />
                  <ActionButton
                    label="Chưa nhận được tiền"
                    onPress={() => rejectTransaction(currentTx)}
                    disabled={busy}
                    secondary
                  />
                </>
              ) : (
                <>
                  <Text style={styles.pendingBanner}>
                    Đang chờ chủ phòng kiểm tra tài khoản và xác nhận đã nhận tiền.
                  </Text>
                  <ActionButton
                    label="Gửi lại yêu cầu (kiểm tra chống trùng)"
                    onPress={() => retrySelectedTransaction(currentTx)}
                    disabled={busy}
                    secondary
                  />
                  <ActionButton
                    label="Kiểm tra lại trạng thái"
                    onPress={loadHistory}
                    disabled={busy}
                    secondary
                  />
                </>
              )
            ) : currentTx.status === 'NOT_RECEIVED' ? (
              <>
                <View style={styles.rejectBox}>
                  <Text style={styles.rejectTitle}>Chủ phòng chưa nhận được tiền</Text>
                  <Text style={styles.rejectText}>
                    {currentTx.failureReason ||
                      'Chủ phòng chưa nhận được tiền. Vui lòng liên hệ chủ phòng để kiểm tra lại.'}
                  </Text>
                </View>
                {ownerMode ? (
                  <ActionButton
                    label="Hoàn tất"
                    onPress={() => confirmTransaction(currentTx)}
                    disabled={busy}
                  />
                ) : (
                  <>
                    {ownerPhone ? (
                      <ActionButton
                        label={`Gọi chủ phòng (${ownerPhone})`}
                        onPress={() => callOwner(ownerPhone)}
                        disabled={busy}
                        secondary
                      />
                    ) : null}
                    <ActionButton
                      label="Gửi lại xác nhận đã thanh toán"
                      onPress={() => resubmitAfterNotReceived(currentTx)}
                      disabled={busy}
                    />
                  </>
                )}
              </>
            ) : (
              <>
                <Text style={styles.successBanner}>
                  Giao dịch đã được chủ phòng xác nhận hoàn tất.
                </Text>
                {!ownerMode ? (
                  <ActionButton
                    label="Tạo giao dịch mới"
                    onPress={startNewAttempt}
                    disabled={busy}
                  />
                ) : null}
              </>
            )}
          </View>
        ) : !ownerMode ? (
          <View style={styles.card}>
            <Text style={styles.section}>Chuyển khoản qua mã QR chủ phòng</Text>
            <View style={styles.typeRow}>
              {(['DEPOSIT', 'INVOICE'] as const).map(item => {
                const selected = type === item;
                return (
                  <Pressable
                    key={item}
                    accessibilityRole="button"
                    accessibilityLabel={typeLabels[item]}
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setType(item);
                      setIdempotencyKey(createKey('pay'));
                      setError('');
                    }}
                    style={[styles.choice, selected && styles.choiceSelected]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        selected && styles.choiceTextSelected,
                      ]}
                    >
                      {typeLabels[item]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {type === 'INVOICE' ? (
              <View style={styles.field}>
                <Text style={styles.label}>Chọn hóa đơn cần thanh toán</Text>
                {payableInvoices.length === 0 ? (
                  <Text style={styles.muted}>
                    Chưa có hóa đơn cần thanh toán cho hợp đồng này.
                  </Text>
                ) : (
                  payableInvoices.map(inv => {
                    const isSelected = selectedInvoice?.id === inv.id;
                    return (
                      <Pressable
                        key={inv.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Chọn hóa đơn kỳ ${inv.billingMonth}`}
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => {
                          setSelectedInvoiceId(inv.id);
                          setIdempotencyKey(createKey('pay'));
                          setError('');
                        }}
                        style={[
                          styles.invoiceOption,
                          isSelected && styles.invoiceOptionSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.invoiceOptionTitle,
                            isSelected && styles.choiceTextSelected,
                          ]}
                        >
                          {`Kỳ ${inv.billingMonth} · ${vnd(inv.totalAmount)}${inv.status === 'NOT_RECEIVED' ? ' (Chưa nhận được tiền)' : ''}`}
                        </Text>
                        <Text
                          style={[
                            styles.invoiceOptionMeta,
                            isSelected && styles.choiceTextSelected,
                          ]}
                        >
                          {`Phòng ${vnd(inv.roomRent)} · Điện ${vnd(inv.electricAmount)} · Nước ${vnd(inv.waterAmount)}`}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
                {selectedInvoice ? (
                  <Text style={styles.amountSmall}>
                    {`Tổng cần chuyển: ${vnd(selectedInvoice.totalAmount)}`}
                  </Text>
                ) : null}
              </View>
            ) : (
              <View style={styles.field}>
                <Text style={styles.label}>Số tiền đặt cọc (VND)</Text>
                <TextInput
                  accessibilityLabel="Số tiền thanh toán"
                  placeholder="3000000"
                  placeholderTextColor={colors.muted}
                  keyboardType="number-pad"
                  style={styles.input}
                  value={amount}
                  onChangeText={value => {
                    setAmount(value);
                    setIdempotencyKey(createKey('pay'));
                  }}
                  editable={!busy}
                />
              </View>
            )}

            <View style={styles.qrBox}>
              <Text style={styles.label}>
                {`Mã QR nhận tiền${qrInfo?.ownerName ? ` · ${qrInfo.ownerName}` : ''}`}
              </Text>
              {activeQrUrl ? (
                <>
                  <Image
                    accessibilityLabel="Mã QR nhận tiền của chủ phòng"
                    source={{ uri: activeQrUrl }}
                    style={styles.qrImage}
                    resizeMode="contain"
                  />
                  <Text style={styles.muted}>
                    Quét mã QR bằng ứng dụng ngân hàng, chuyển đúng số tiền rồi bấm nút “Tôi đã thanh toán” bên dưới.
                  </Text>
                </>
              ) : (
                <Text style={styles.error}>
                  Chủ phòng chưa tải lên mã QR nhận tiền. Vui lòng liên hệ chủ phòng.
                </Text>
              )}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Nội dung chuyển khoản (tùy chọn)</Text>
              <TextInput
                accessibilityLabel="Nội dung thanh toán"
                placeholder="Ví dụ: Chuyển tiền phòng tháng 12"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={description}
                onChangeText={setDescription}
                editable={!busy}
              />
            </View>
            <ActionButton
              label="Tôi đã thanh toán"
              onPress={submitPaidNotification}
              disabled={busy || !activeQrUrl || (type === 'INVOICE' && !selectedInvoice)}
            />
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.muted}>
              Chưa có yêu cầu xác nhận thanh toán hoặc đặt cọc nào từ người thuê.
            </Text>
          </View>
        )}

        <Text style={styles.section}>{`Giao dịch của hợp đồng (${history.length})`}</Text>
        {history.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>Chưa có giao dịch nào.</Text>
          </View>
        ) : (
          history.map(item => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Mở giao dịch ${item.providerRef}`}
              onPress={() => {
                setCurrentTx(item);
                setError('');
                setNotice('');
              }}
              style={styles.card}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle}>{typeLabels[item.type]}</Text>
                <Text
                  style={[
                    styles.badge,
                    item.status === 'SUCCEEDED' && styles.badgeSuccess,
                    item.status === 'NOT_RECEIVED' && styles.badgeFailed,
                  ]}
                >
                  {statusLabels[item.status]}
                </Text>
              </View>
              <Text style={styles.amountSmall}>{vnd(item.amount)}</Text>
              <Text style={styles.muted}>{item.providerRef}</Text>
              {item.failureReason ? (
                <Text style={styles.error}>{item.failureReason}</Text>
              ) : null}
            </Pressable>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 14, marginTop: -6 },
  section: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  itemTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  card: {
    padding: 16,
    gap: 10,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  typeRow: { flexDirection: 'row', gap: 8 },
  choice: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  choiceSelected: { backgroundColor: colors.green, borderColor: colors.green },
  choiceText: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  choiceTextSelected: { color: colors.white },
  invoiceOption: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    gap: 4,
  },
  invoiceOptionSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  invoiceOptionTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  invoiceOptionMeta: { color: colors.muted, fontSize: 12 },
  qrBox: {
    backgroundColor: colors.paper,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    gap: 8,
  },
  qrImage: {
    width: '100%',
    height: 240,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  badge: {
    backgroundColor: '#FFF4E5',
    color: '#9A5B13',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
  },
  badgeSuccess: { backgroundColor: colors.greenSoft, color: colors.greenDark },
  badgeFailed: { backgroundColor: '#FDECEC', color: '#A92827' },
  pendingBanner: {
    backgroundColor: '#FFF4E5',
    color: '#9A5B13',
    padding: 12,
    borderRadius: 10,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 19,
  },
  successBanner: {
    backgroundColor: colors.greenSoft,
    color: colors.greenDark,
    padding: 12,
    borderRadius: 10,
    fontSize: 13,
    fontWeight: '700',
  },
  rejectBox: {
    backgroundColor: '#FDECEC',
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  rejectTitle: { color: '#A92827', fontSize: 14, fontWeight: '800' },
  rejectText: { color: '#7D1E1D', fontSize: 13, lineHeight: 19 },
  amount: { color: colors.green, fontSize: 22, fontWeight: '800' },
  amountSmall: { color: colors.green, fontSize: 16, fontWeight: '800' },
  field: { gap: 6 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 46,
    color: colors.ink,
    backgroundColor: colors.white,
    fontSize: 15,
  },
  muted: { color: colors.muted, fontSize: 13 },
  error: { color: '#A92827', fontSize: 13, fontWeight: '600' },
  notice: { color: colors.green, fontSize: 14, fontWeight: '700' },
});
