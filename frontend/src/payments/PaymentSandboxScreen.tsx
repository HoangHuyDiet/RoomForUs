import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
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
  onBack: () => void;
  onExpired: () => void;
};

const statusLabels: Record<PaymentStatus, string> = {
  PENDING: 'Đang chờ thanh toán',
  SUCCEEDED: 'Thành công',
  FAILED: 'Thất bại',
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
  const [idempotencyKey, setIdempotencyKey] = useState(
    () => initialTransaction?.idempotencyKey ?? createKey('pay'),
  );
  const [currentTx, setCurrentTx] = useState<PaymentTransaction | null>(
    initialTransaction,
  );
  const [history, setHistory] = useState<PaymentTransaction[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const mounted = useRef(false);
  const pending = useRef(false);

  const unpaidInvoices = useMemo(
    () => invoices.filter(item => item.status === 'UNPAID'),
    [invoices],
  );

  const selectedInvoice = useMemo(
    () => unpaidInvoices.find(item => item.id === selectedInvoiceId) ?? null,
    [selectedInvoiceId, unpaidInvoices],
  );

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
    if (!mounted.current) return;
    setHistory(rows);
    setInvoices(contractInvoices);
    const unpaid = contractInvoices.filter(item => item.status === 'UNPAID');
    setSelectedInvoiceId(current => {
      if (current && unpaid.some(item => item.id === current)) return current;
      return unpaid[0]?.id ?? '';
    });
    setCurrentTx(previous => {
      if (!previous) return null;
      return rows.find(item => item.id === previous.id) ?? previous;
    });
  }, [contractId, token]);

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

  function createPayment() {
    if (type === 'INVOICE') {
      if (!selectedInvoice) {
        setError('Vui lòng chọn một hóa đơn chưa thanh toán.');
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
        setNotice(
          `Giao dịch ${tx.providerRef} đang ở trạng thái ${statusLabels[tx.status]}.`,
        );
      });
      return;
    }

    const trimmed = amount.trim();
    if (!/^[1-9]\d{3,13}$/.test(trimmed)) {
      setError('Số tiền thanh toán phải là số nguyên từ 1.000 đ trở lên.');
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
      setNotice(
        `Giao dịch ${tx.providerRef} đang ở trạng thái ${statusLabels[tx.status]}.`,
      );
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

  function openVnpayPage(tx: PaymentTransaction) {
    Linking.openURL(tx.paymentUrl).catch(() => {
      if (mounted.current) {
        setError('Không thể mở trình duyệt cho trang VNPay Sandbox.');
      }
    });
  }

  function simulateResult(tx: PaymentTransaction, responseCode: string) {
    if (tx.simulationEnabled !== true) return;
    run(async () => {
      const updated = await paymentApi.simulateVnpayCallback(
        token,
        tx.id,
        responseCode,
      );
      if (!mounted.current) return;
      setCurrentTx(updated);
      setHistory(previous =>
        previous.map(item => (item.id === updated.id ? updated : item)),
      );
      if (updated.status === 'SUCCEEDED' && updated.type === 'INVOICE') {
        const refreshedInvoices = await invoiceApi.forContract(token, contractId);
        if (mounted.current) {
          setInvoices(refreshedInvoices);
          const unpaid = refreshedInvoices.filter(item => item.status === 'UNPAID');
          setSelectedInvoiceId(current => {
            if (current && unpaid.some(item => item.id === current)) return current;
            return unpaid[0]?.id ?? '';
          });
        }
      }
      if (!mounted.current) return;
      setNotice(
        `Trạng thái giao dịch ${updated.providerRef}: ${statusLabels[updated.status]}.`,
      );
    });
  }

  function startNewAttempt() {
    setCurrentTx(null);
    setIdempotencyKey(createKey('pay'));
    setError('');
    setNotice('');
  }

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
          Thanh toán & Đặt cọc
        </Text>
        <Text style={styles.subtitle}>{title}</Text>
        <Text style={styles.sandbox}>Môi trường thử nghiệm VNPay. Không chuyển tiền thật.</Text>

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
                  currentTx.status === 'FAILED' && styles.badgeFailed,
                ]}
              >
                {statusLabels[currentTx.status]}
              </Text>
            </View>
            <Text style={styles.amount}>{vnd(currentTx.amount)}</Text>
            <Text style={styles.muted}>{`Mã giao dịch: ${currentTx.providerRef}`}</Text>
            <Text style={styles.muted}>{`Cổng: ${currentTx.provider}`}</Text>
            {currentTx.description ? (
              <Text style={styles.muted}>{`Nội dung: ${currentTx.description}`}</Text>
            ) : null}
            {currentTx.vnpTransactionNo ? (
              <Text style={styles.muted}>{`Mã VNPay: ${currentTx.vnpTransactionNo}`}</Text>
            ) : null}
            {currentTx.failureReason ? (
              <Text style={styles.error}>{currentTx.failureReason}</Text>
            ) : null}

            {currentTx.status === 'PENDING' ? (
              <>
                <ActionButton
                  label="Mở trang VNPay Sandbox"
                  onPress={() => openVnpayPage(currentTx)}
                  disabled={busy}
                />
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
                {currentTx.simulationEnabled === true && (
                  <>
                    <View style={styles.divider} />
                    <Text style={styles.muted}>
                      Mô phỏng phản hồi VNPay Sandbox (khi test nội bộ):
                    </Text>
                    <ActionButton
                      label="Xác nhận VNPay thành công"
                      onPress={() => simulateResult(currentTx, '00')}
                      disabled={busy}
                    />
                    <ActionButton
                      label="Xác nhận VNPay thất bại"
                      onPress={() => simulateResult(currentTx, '24')}
                      disabled={busy}
                      secondary
                    />
                  </>
                )}
              </>
            ) : (
              <>
                {currentTx.simulationEnabled === true && (
                  <ActionButton
                    label="Gửi lại phản hồi trùng (kiểm tra idempotent)"
                    onPress={() =>
                      simulateResult(
                        currentTx,
                        currentTx.status === 'SUCCEEDED' ? '00' : '24',
                      )
                    }
                    disabled={busy}
                    secondary
                  />
                )}
                <ActionButton
                  label="Tạo giao dịch mới"
                  onPress={startNewAttempt}
                  disabled={busy}
                />
              </>
            )}
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.section}>Khởi tạo giao dịch VNPay Sandbox</Text>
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
                <Text style={styles.label}>Chọn hóa đơn chưa thanh toán</Text>
                {unpaidInvoices.length === 0 ? (
                  <Text style={styles.muted}>
                    Chưa có hóa đơn chưa thanh toán cho hợp đồng này.
                  </Text>
                ) : (
                  unpaidInvoices.map(inv => {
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
                          {`Kỳ ${inv.billingMonth} · ${vnd(inv.totalAmount)}`}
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
                    {`Tổng thanh toán: ${vnd(selectedInvoice.totalAmount)}`}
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

            <View style={styles.field}>
              <Text style={styles.label}>Nội dung (tùy chọn)</Text>
              <TextInput
                accessibilityLabel="Nội dung thanh toán"
                placeholder="Ví dụ: Đặt cọc phòng tháng 12"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={description}
                onChangeText={setDescription}
                editable={!busy}
              />
            </View>
            <ActionButton
              label="Tạo giao dịch VNPay Sandbox"
              onPress={createPayment}
              disabled={busy || (type === 'INVOICE' && !selectedInvoice)}
            />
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
                    item.status === 'FAILED' && styles.badgeFailed,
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
  sandbox:{backgroundColor:'#FFF0D5',padding:14,borderRadius:12,color:'#864408',lineHeight:20,fontWeight:'600'},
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
    fontSize: 15,
  },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 4 },
  muted: { color: colors.muted, fontSize: 13 },
  error: { color: '#A92827', fontSize: 13, fontWeight: '600' },
  notice: { color: colors.green, fontSize: 14, fontWeight: '700' },
});
