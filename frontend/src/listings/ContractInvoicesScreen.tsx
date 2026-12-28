import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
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
  PAID: 'Đã thanh toán',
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
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const startMonth = contractStartsOn && /^\d{4}-\d{2}/.test(contractStartsOn)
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
        if (mounted.current) {
          setItems(list);
          setLoaded(true);
        }
      }),
    [contractId, run, token],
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
      setNotice(`Đã tạo hóa đơn kỳ ${created.billingMonth}.`);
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
                  item.status === 'PAID' && styles.badgePaid,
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
    backgroundColor: '#FFF4E5',
    color: '#9A5B13',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
  },
  badgePaid: {
    backgroundColor: colors.greenSoft,
    color: colors.greenDark,
  },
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
