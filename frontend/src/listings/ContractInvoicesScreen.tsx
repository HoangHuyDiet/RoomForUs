import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError } from '../api/client';
import { ActionButton, colors } from './ListingControls';
import { invoiceApi } from './invoiceApi';
import type { Invoice, InvoiceStatus } from './invoiceApi';
import { paymentApi } from '../payments/paymentApi';
import type { ContractPaymentQrInfo } from '../payments/paymentApi';

type Props = {
  token: string;
  contractId: string;
  title: string;
  defaultRoomRent?: number;
  contractStartsOn?: string;
  owner: boolean;
  active: boolean;
  onPayInvoice?: (invoice: Invoice) => void;
  onBack: () => void;
  onExpired: () => void;
};

const statusLabels: Record<InvoiceStatus, string> = {
  UNPAID: 'Chưa thanh toán',
  PENDING_CONFIRMATION: 'Chờ xác nhận',
  PAID: 'Đã xác nhận',
  NOT_RECEIVED: 'Chưa nhận được tiền',
};

function currentBillingMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function vnd(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`;
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,14}$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export default function ContractInvoicesScreen({
  token,
  contractId,
  title,
  defaultRoomRent,
  contractStartsOn,
  owner,
  active,
  onPayInvoice,
  onBack,
  onExpired,
}: Props) {
  const [items, setItems] = useState<Invoice[]>([]);
  const [qrInfo, setQrInfo] = useState<ContractPaymentQrInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

  const startMonth =
    contractStartsOn && /^\d{4}-\d{2}/.test(contractStartsOn)
      ? contractStartsOn.slice(0, 7)
      : null;

  const [billingMonth, setBillingMonth] = useState(() => {
    const nowMonth = currentBillingMonth();
    return startMonth && nowMonth < startMonth ? startMonth : nowMonth;
  });
  const [roomRent, setRoomRent] = useState(
    defaultRoomRent !== undefined ? String(defaultRoomRent) : '',
  );
  const [electricStart, setElectricStart] = useState('');
  const [electricEnd, setElectricEnd] = useState('');
  const [electricUnitPrice, setElectricUnitPrice] = useState('3500');
  const [waterStart, setWaterStart] = useState('');
  const [waterEnd, setWaterEnd] = useState('');
  const [waterUnitPrice, setWaterUnitPrice] = useState('15000');
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');

  const pending = useRef(false);
  const mounted = useRef(false);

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

  const load = useCallback(
    () =>
      run(async () => {
        const list = await invoiceApi.forContract(token, contractId);
        let contractQr: ContractPaymentQrInfo | null = null;
        if (owner && active) {
          try {
            contractQr = await paymentApi.contractQrInfo(token, contractId);
          } catch (qrError) {
            if (qrError instanceof ApiError && qrError.status === 401) {
              throw qrError;
            }
          }
        }
        if (mounted.current) {
          setItems(list);
          setQrInfo(contractQr);
          setLoaded(true);
        }
      }),
    [active, contractId, owner, run, token],
  );

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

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

  const preview = useMemo(() => {
    const rent = parseNonNegativeInt(roomRent);
    const eStart = parseNonNegativeInt(electricStart);
    const eEnd = parseNonNegativeInt(electricEnd);
    const ePrice = parseNonNegativeInt(electricUnitPrice);
    const wStart = parseNonNegativeInt(waterStart);
    const wEnd = parseNonNegativeInt(waterEnd);
    const wPrice = parseNonNegativeInt(waterUnitPrice);
    if (
      rent === null ||
      eStart === null ||
      eEnd === null ||
      ePrice === null ||
      wStart === null ||
      wEnd === null ||
      wPrice === null ||
      eEnd < eStart ||
      wEnd < wStart
    ) {
      return null;
    }
    const electricUsage = eEnd - eStart;
    const electricAmount = electricUsage * ePrice;
    const waterUsage = wEnd - wStart;
    const waterAmount = waterUsage * wPrice;
    return {
      electricUsage,
      electricAmount,
      waterUsage,
      waterAmount,
      totalAmount: rent + electricAmount + waterAmount,
    };
  }, [
    electricEnd,
    electricStart,
    electricUnitPrice,
    roomRent,
    waterEnd,
    waterStart,
    waterUnitPrice,
  ]);

  function submit() {
    setError('');
    setNotice('');
    if (qrInfo && !qrInfo.ownerPaymentQrUrl) {
      setError('Vui lòng tải lên mã QR nhận tiền trong mục Tài khoản trước khi tạo hóa đơn.');
      return;
    }
    const month = billingMonth.trim();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      setError('Nhập kỳ hóa đơn theo định dạng YYYY-MM (ví dụ: 2026-12).');
      return;
    }
    if (startMonth && month < startMonth) {
      setError('Kỳ hóa đơn không được trước tháng bắt đầu của hợp đồng.');
      return;
    }
    const rent = parseNonNegativeInt(roomRent);
    const eStart = parseNonNegativeInt(electricStart);
    const eEnd = parseNonNegativeInt(electricEnd);
    const ePrice = parseNonNegativeInt(electricUnitPrice);
    const wStart = parseNonNegativeInt(waterStart);
    const wEnd = parseNonNegativeInt(waterEnd);
    const wPrice = parseNonNegativeInt(waterUnitPrice);
    if (
      rent === null ||
      eStart === null ||
      eEnd === null ||
      ePrice === null ||
      wStart === null ||
      wEnd === null ||
      wPrice === null
    ) {
      setError('Nhập đầy đủ tiền phòng, chỉ số đầu/cuối và đơn giá là số nguyên không âm.');
      return;
    }
    if (eEnd < eStart || wEnd < wStart) {
      setError('Chỉ số cuối kỳ phải lớn hơn hoặc bằng chỉ số đầu kỳ.');
      return;
    }
    const trimmedDue = dueDate.trim();
    if (trimmedDue && !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDue)) {
      setError('Hạn thanh toán phải theo định dạng YYYY-MM-DD.');
      return;
    }

    run(async () => {
      const created = await invoiceApi.create(token, contractId, {
        billingMonth: month,
        roomRent: rent,
        electricStart: eStart,
        electricEnd: eEnd,
        electricUnitPrice: ePrice,
        waterStart: wStart,
        waterEnd: wEnd,
        waterUnitPrice: wPrice,
        dueDate: trimmedDue || undefined,
        note: note.trim() || undefined,
      });
      if (!mounted.current) return;
      setItems(previous => [
        created,
        ...previous.filter(item => item.id !== created.id),
      ]);
      setElectricStart(String(eEnd));
      setElectricEnd('');
      setWaterStart(String(wEnd));
      setWaterEnd('');
      setNote('');
      setNotice(`Đã tạo hóa đơn kỳ ${created.billingMonth} (đã gắn sẵn mã QR của bạn).`);
    });
  }

  function confirmInvoicePayment(invoice: Invoice) {
    run(async () => {
      const updated = await invoiceApi.confirmPayment(token, invoice.id);
      if (!mounted.current) return;
      setItems(previous =>
        previous.map(item => (item.id === updated.id ? updated : item)),
      );
      setNotice(`Đã xác nhận hoàn tất hóa đơn kỳ ${updated.billingMonth}.`);
    });
  }

  function rejectInvoicePayment(invoice: Invoice) {
    run(async () => {
      const feedback = (rejectNotes[invoice.id] || '').trim();
      const updated = await invoiceApi.rejectPayment(
        token,
        invoice.id,
        feedback || undefined,
      );
      if (!mounted.current) return;
      setItems(previous =>
        previous.map(item => (item.id === updated.id ? updated : item)),
      );
      setNotice(`Đã đánh dấu chưa nhận được tiền cho kỳ ${updated.billingMonth}.`);
    });
  }

  function callOwner(phone: string) {
    Linking.openURL(`tel:${phone}`).catch(() => {
      if (mounted.current) {
        setError('Không thể mở ứng dụng gọi điện.');
      }
    });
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
          label="Quay lại hợp đồng"
          onPress={onBack}
          disabled={busy}
          secondary
        />
        <Text accessibilityRole="header" style={styles.title}>
          Hóa đơn & điện nước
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
        {!loaded && !busy ? (
          <ActionButton label="Thử lại" onPress={load} />
        ) : null}

        {owner && active ? (
          <View style={styles.card}>
            <Text style={styles.section}>Tạo hóa đơn theo kỳ</Text>
            {qrInfo && !qrInfo.ownerPaymentQrUrl ? (
              <View style={styles.warnBox}>
                <Text style={styles.warnText}>
                  Bạn chưa tải lên mã QR nhận tiền. Vui lòng vào mục Tài khoản để tải mã QR trước khi tạo hóa đơn.
                </Text>
              </View>
            ) : qrInfo?.ownerPaymentQrUrl ? (
              <View style={styles.qrAttachedBox}>
                <Image
                  accessibilityLabel="Mã QR đính kèm hóa đơn"
                  source={{ uri: qrInfo.ownerPaymentQrUrl }}
                  style={styles.qrThumb}
                  resizeMode="contain"
                />
                <Text style={styles.qrAttachedText}>
                  Mã QR nhận tiền của bạn sẽ tự động đính kèm vào hóa đơn này.
                </Text>
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>Kỳ hóa đơn (YYYY-MM)</Text>
              <TextInput
                accessibilityLabel="Kỳ hóa đơn"
                placeholder="2026-12"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={billingMonth}
                onChangeText={setBillingMonth}
                editable={!busy}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Tiền phòng (VND)</Text>
              <TextInput
                accessibilityLabel="Tiền phòng"
                placeholder="3000000"
                placeholderTextColor={colors.muted}
                style={styles.input}
                keyboardType="number-pad"
                value={roomRent}
                onChangeText={setRoomRent}
                editable={!busy}
              />
            </View>
            <Text style={styles.groupTitle}>Chỉ số điện (kWh)</Text>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.label}>Đầu kỳ</Text>
                <TextInput
                  accessibilityLabel="Chỉ số điện đầu kỳ"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  keyboardType="number-pad"
                  value={electricStart}
                  onChangeText={setElectricStart}
                  editable={!busy}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.label}>Cuối kỳ</Text>
                <TextInput
                  accessibilityLabel="Chỉ số điện cuối kỳ"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  keyboardType="number-pad"
                  value={electricEnd}
                  onChangeText={setElectricEnd}
                  editable={!busy}
                />
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Đơn giá điện (VND/kWh)</Text>
              <TextInput
                accessibilityLabel="Đơn giá điện"
                placeholder="3500"
                placeholderTextColor={colors.muted}
                style={styles.input}
                keyboardType="number-pad"
                value={electricUnitPrice}
                onChangeText={setElectricUnitPrice}
                editable={!busy}
              />
            </View>

            <Text style={styles.groupTitle}>Chỉ số nước (m³)</Text>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.label}>Đầu kỳ</Text>
                <TextInput
                  accessibilityLabel="Chỉ số nước đầu kỳ"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  keyboardType="number-pad"
                  value={waterStart}
                  onChangeText={setWaterStart}
                  editable={!busy}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.label}>Cuối kỳ</Text>
                <TextInput
                  accessibilityLabel="Chỉ số nước cuối kỳ"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  keyboardType="number-pad"
                  value={waterEnd}
                  onChangeText={setWaterEnd}
                  editable={!busy}
                />
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Đơn giá nước (VND/m³)</Text>
              <TextInput
                accessibilityLabel="Đơn giá nước"
                placeholder="15000"
                placeholderTextColor={colors.muted}
                style={styles.input}
                keyboardType="number-pad"
                value={waterUnitPrice}
                onChangeText={setWaterUnitPrice}
                editable={!busy}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Hạn thanh toán (tùy chọn, YYYY-MM-DD)</Text>
              <TextInput
                accessibilityLabel="Hạn thanh toán"
                placeholder="2027-01-05"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={dueDate}
                onChangeText={setDueDate}
                editable={!busy}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Ghi chú (tùy chọn)</Text>
              <TextInput
                accessibilityLabel="Ghi chú hóa đơn"
                placeholder="Ví dụ: Đóng trước ngày 5 hàng tháng"
                placeholderTextColor={colors.muted}
                style={[styles.input, styles.noteInput]}
                multiline
                maxLength={1000}
                value={note}
                onChangeText={setNote}
                editable={!busy}
              />
            </View>

            {preview ? (
              <View style={styles.previewBox}>
                <Text style={styles.previewLine}>
                  {`Điện: ${preview.electricUsage} kWh · ${vnd(preview.electricAmount)}`}
                </Text>
                <Text style={styles.previewLine}>
                  {`Nước: ${preview.waterUsage} m³ · ${vnd(preview.waterAmount)}`}
                </Text>
                <Text style={styles.previewTotal}>
                  {`Tạm tính tổng: ${vnd(preview.totalAmount)}`}
                </Text>
              </View>
            ) : null}

            <ActionButton
              label="Tạo hóa đơn"
              onPress={submit}
              disabled={busy}
            />
          </View>
        ) : null}

        {loaded && items.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>Chưa có hóa đơn nào cho hợp đồng này.</Text>
          </View>
        ) : null}

        {items.map(item => (
          <View key={item.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.section}>{`Kỳ ${item.billingMonth}`}</Text>
              <Text
                style={[
                  styles.badge,
                  item.status === 'PENDING_CONFIRMATION' && styles.badgePending,
                  item.status === 'PAID' && styles.badgePaid,
                  item.status === 'NOT_RECEIVED' && styles.badgeRejected,
                ]}
              >
                {statusLabels[item.status]}
              </Text>
            </View>
            <Text style={styles.line}>{`Tiền phòng: ${vnd(item.roomRent)}`}</Text>
            <Text style={styles.line}>
              {`Điện: ${item.electricStart} → ${item.electricEnd} (${item.electricUsage} kWh × ${vnd(item.electricUnitPrice)}) = ${vnd(item.electricAmount)}`}
            </Text>
            <Text style={styles.line}>
              {`Nước: ${item.waterStart} → ${item.waterEnd} (${item.waterUsage} m³ × ${vnd(item.waterUnitPrice)}) = ${vnd(item.waterAmount)}`}
            </Text>
            <Text style={styles.total}>{`Tổng cộng: ${vnd(item.totalAmount)}`}</Text>
            {item.dueDate ? (
              <Text style={styles.muted}>{`Hạn thanh toán: ${item.dueDate}`}</Text>
            ) : null}
            {item.note ? (
              <Text style={styles.muted}>{`Ghi chú: ${item.note}`}</Text>
            ) : null}

            {item.status === 'PENDING_CONFIRMATION' ? (
              <View style={styles.pendingBox}>
                <Text style={styles.pendingText}>
                  {owner
                    ? 'Người thuê báo đã chuyển khoản. Vui lòng kiểm tra tài khoản ngân hàng và xác nhận.'
                    : 'Bạn đã báo thanh toán. Đang chờ chủ phòng xác nhận.'}
                </Text>
                {owner ? (
                  <>
                    <TextInput
                      accessibilityLabel={`Ghi chú chưa nhận tiền kỳ ${item.billingMonth}`}
                      placeholder="Ghi chú nếu chưa nhận được tiền (tùy chọn)"
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                      value={rejectNotes[item.id] ?? ''}
                      onChangeText={val =>
                        setRejectNotes(prev => ({ ...prev, [item.id]: val }))
                      }
                      editable={!busy}
                    />
                    <ActionButton
                      label={`Hoàn tất kỳ ${item.billingMonth}`}
                      onPress={() => confirmInvoicePayment(item)}
                      disabled={busy}
                    />
                    <ActionButton
                      label={`Chưa nhận được tiền kỳ ${item.billingMonth}`}
                      onPress={() => rejectInvoicePayment(item)}
                      disabled={busy}
                      secondary
                    />
                  </>
                ) : null}
              </View>
            ) : null}

            {item.status === 'NOT_RECEIVED' ? (
              <View style={styles.rejectBox}>
                <Text style={styles.rejectTitle}>Chủ phòng chưa nhận được tiền</Text>
                <Text style={styles.rejectText}>
                  {item.paymentFeedback ||
                    'Vui lòng liên hệ chủ phòng để kiểm tra lại giao dịch chuyển khoản.'}
                </Text>
                {!owner && item.ownerPhone ? (
                  <ActionButton
                    label={`Gọi chủ phòng (${item.ownerPhone})`}
                    onPress={() => callOwner(item.ownerPhone!)}
                    disabled={busy}
                    secondary
                  />
                ) : null}
                {!owner && active && onPayInvoice ? (
                  <ActionButton
                    label={`Mở mã QR & gửi lại kỳ ${item.billingMonth}`}
                    onPress={() => onPayInvoice(item)}
                    disabled={busy}
                  />
                ) : null}
                {owner ? (
                  <ActionButton
                    label={`Hoàn tất kỳ ${item.billingMonth}`}
                    onPress={() => confirmInvoicePayment(item)}
                    disabled={busy}
                  />
                ) : null}
              </View>
            ) : null}

            {!owner && active && item.status === 'UNPAID' && onPayInvoice ? (
              <ActionButton
                label={`Thanh toán hóa đơn kỳ ${item.billingMonth}`}
                onPress={() => onPayInvoice(item)}
                disabled={busy}
              />
            ) : null}
          </View>
        ))}

        {loaded ? (
          <ActionButton
            label="Làm mới"
            onPress={load}
            disabled={busy}
            secondary
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 14, marginTop: -6 },
  section: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  groupTitle: {
    color: colors.greenDark,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  card: {
    padding: 16,
    gap: 10,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badge: {
    backgroundColor: '#F1F3F5',
    color: '#495057',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
  },
  badgePending: {
    backgroundColor: '#FFF4E5',
    color: '#9A5B13',
  },
  badgePaid: {
    backgroundColor: colors.greenSoft,
    color: colors.greenDark,
  },
  badgeRejected: {
    backgroundColor: '#FDECEC',
    color: '#A92827',
  },
  warnBox: {
    backgroundColor: '#FFF4E5',
    borderRadius: 12,
    padding: 12,
  },
  warnText: { color: '#9A5B13', fontSize: 13, fontWeight: '600', lineHeight: 19 },
  qrAttachedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.greenSoft,
    borderRadius: 12,
    padding: 10,
  },
  qrThumb: { width: 52, height: 52, borderRadius: 8, backgroundColor: colors.white },
  qrAttachedText: { flex: 1, color: colors.greenDark, fontSize: 13, fontWeight: '600' },
  pendingBox: {
    backgroundColor: '#FFF8EB',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  pendingText: { color: '#9A5B13', fontSize: 13, fontWeight: '600', lineHeight: 19 },
  rejectBox: {
    backgroundColor: '#FDECEC',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  rejectTitle: { color: '#A92827', fontSize: 14, fontWeight: '800' },
  rejectText: { color: '#7D1E1D', fontSize: 13, lineHeight: 19 },
  field: { gap: 6 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1, gap: 6 },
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
  noteInput: { minHeight: 72, textAlignVertical: 'top', paddingTop: 10 },
  previewBox: {
    backgroundColor: colors.greenSoft,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  previewLine: { color: colors.greenDark, fontSize: 13 },
  previewTotal: {
    color: colors.greenDark,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  line: { color: colors.ink, fontSize: 14, lineHeight: 20 },
  total: {
    color: colors.green,
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
  },
  muted: { color: colors.muted, fontSize: 13 },
  error: { color: '#A92827', fontSize: 14, fontWeight: '600' },
  notice: { color: colors.green, fontSize: 14, fontWeight: '700' },
});
