import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ApiError } from '../api/client';
import { ActionButton, colors } from '../listings/ListingControls';
import { paymentApi } from './paymentApi';
import type {
  PaymentStatus,
  PaymentTransaction,
  PaymentType,
} from './paymentApi';
import PaymentSandboxScreen from './PaymentSandboxScreen';

type Props = {
  token: string;
  currentUserId?: string;
  onBack: () => void;
  onExpired: () => void;
};

const statusLabels: Record<PaymentStatus, string> = {
  PENDING_CONFIRMATION: 'Chờ xác nhận',
  SUCCEEDED: 'Đã xác nhận',
  NOT_RECEIVED: 'Chưa nhận được tiền',
};

const typeLabels: Record<PaymentType, string> = {
  DEPOSIT: 'Đặt cọc',
  INVOICE: 'Hóa đơn',
};

export default function PaymentHistoryScreen({
  token,
  currentUserId,
  onBack,
  onExpired,
}: Props) {
  const [items, setItems] = useState<PaymentTransaction[]>([]);
  const [selected, setSelected] = useState<PaymentTransaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const list = await paymentApi.mine(token);
      if (mounted.current) setItems(list);
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof ApiError && failure.status === 401) {
        onExpired();
      } else {
        setError(
          failure instanceof Error ? failure.message : 'Không tải được lịch sử giao dịch.',
        );
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [onExpired, token]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  useEffect(() => {
    if (selected) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onBack();
        return true;
      },
    );
    return () => subscription.remove();
  }, [onBack, selected]);

  if (selected) {
    const isOwner = Boolean(currentUserId && selected.recipientId === currentUserId);
    return (
      <PaymentSandboxScreen
        key={selected.id}
        token={token}
        contractId={selected.contractId}
        title={selected.listingTitle || 'Chi tiết giao dịch'}
        initialTransaction={selected}
        ownerMode={isOwner}
        onBack={() => {
          setSelected(null);
          load();
        }}
        onExpired={onExpired}
      />
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ActionButton
        label="Quay lại tài khoản"
        onPress={onBack}
        disabled={busy}
        secondary
      />
      <Text accessibilityRole="header" style={styles.title}>
        Lịch sử thanh toán
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {busy ? <ActivityIndicator color={colors.green} /> : null}
      {!busy && !error && items.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.muted}>Bạn chưa có giao dịch thanh toán hoặc đặt cọc nào.</Text>
        </View>
      ) : null}
      {items.map(item => {
        const isOwner = Boolean(currentUserId && item.recipientId === currentUserId);
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`Xem giao dịch ${item.providerRef}`}
            onPress={() => setSelected(item)}
            style={styles.card}
          >
            <View style={styles.rowBetween}>
              <Text style={styles.name}>
                {item.listingTitle || typeLabels[item.type]}
              </Text>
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
            <Text style={styles.amount}>
              {`${item.amount.toLocaleString('vi-VN')} đ · ${typeLabels[item.type]}`}
            </Text>
            <Text style={styles.muted}>
              {isOwner
                ? `Nhận từ ${item.payerName || 'người thuê'} · ${item.providerRef}`
                : `Chuyển cho ${item.recipientName || 'chủ phòng'} · ${item.providerRef}`}
            </Text>
            {item.failureReason ? (
              <Text style={styles.error}>{item.failureReason}</Text>
            ) : null}
          </Pressable>
        );
      })}
      <ActionButton label="Làm mới" onPress={load} disabled={busy} secondary />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '800' },
  card: {
    padding: 16,
    gap: 8,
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
  name: { color: colors.ink, fontSize: 16, fontWeight: '700', flex: 1 },
  amount: { color: colors.green, fontSize: 16, fontWeight: '800' },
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
  muted: { color: colors.muted, fontSize: 13 },
  error: { color: '#A92827', fontSize: 13, fontWeight: '600' },
});
