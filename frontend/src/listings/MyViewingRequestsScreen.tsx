import { RoomImage } from './ListingControls';
import { EmptyPanel } from '../ui/Controls';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ApiError } from '../api/client';
import { authApi } from '../auth/api';
import { viewingApi } from './viewingApi';
import type { ViewingRequest } from './viewingApi';
import { formatViewingTime, viewingStatusBadgeColors, viewingStatusLabels } from './viewingFormat';
import ViewingChatScreen from './ViewingChatScreen';

type Props = {
  header?: React.ReactNode;
  covers?: ReadonlyMap<string, string>;
  onListing?: (id: string, title: string) => void;
  token: string;
  onBack?: () => void;
  onExpired: () => void;
  topInset?: number;
  bottomInset?: number;
};

function Action({
  label,
  onPress,
  disabled,
  plain = false,
  danger = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  plain?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        plain && styles.outline,
        danger && styles.danger,
        disabled && styles.disabled,
      ]}
    >
      <Text style={danger ? styles.dangerText : plain ? styles.link : styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export default function MyViewingRequestsScreen({
  header,
  covers,
  onListing,
  token,
  onBack,
  onExpired,
  topInset = 0,
  bottomInset = 0,
}: Props) {
  const [items, setItems] = useState<ViewingRequest[]>([]);
  const [chatRequestId, setChatRequestId] = useState<string | null>(null);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const mounted = useRef(true);
  const activeToken = useRef(token);
  const requestSeq = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    activeToken.current = token;
    requestSeq.current += 1;
    pending.current = false;
    setItems([]);
    setNextPage(null);
    setError('');
  }, [token]);

  const showError = useCallback(
    async (failure: unknown, tokenAtCall: string) => {
      if (!mounted.current || activeToken.current !== tokenAtCall) return;
      if (failure instanceof ApiError && failure.status === 401) {
        try {
          await authApi.me(tokenAtCall);
          if (mounted.current && activeToken.current === tokenAtCall) {
            setError('Máy chủ chưa cho phép thao tác này. Vui lòng thử lại sau.');
          }
        } catch (profileError) {
          if (!mounted.current || activeToken.current !== tokenAtCall) return;
          if (profileError instanceof ApiError && profileError.status === 401) {
            onExpired();
          } else {
            setError('Chưa kiểm tra được phiên đăng nhập. Vui lòng thử lại.');
          }
        }
      } else {
        setError(failure instanceof Error ? failure.message : 'Vui lòng thử lại.');
      }
    },
    [onExpired],
  );

  const fetchPage = useCallback(async (page: number, tokenAtCall: string, seq: number) => {
    const view = await viewingApi.mine(tokenAtCall, page);
    if (!mounted.current || activeToken.current !== tokenAtCall || requestSeq.current !== seq) {
      return;
    }
    setItems(previous =>
      page === 0
        ? view.items
        : [
            ...previous,
            ...view.items.filter(next => !previous.some(existing => existing.id === next.id)),
          ],
    );
    setNextPage(view.page + 1 < view.totalPages ? view.page + 1 : null);
  }, []);

  const run = useCallback(
    async (action: (tokenAtCall: string, seq: number) => Promise<void>, isRefresh = false) => {
      if (!mounted.current || pending.current || activeToken.current !== token) {
        return;
      }
      const tokenAtCall = token;
      const seq = ++requestSeq.current;
      pending.current = true;
      setBusy(true);
      if (isRefresh) setRefreshing(true);
      setError('');
      try {
        await action(tokenAtCall, seq);
      } catch (failure) {
        await showError(failure, tokenAtCall);
      } finally {
        if (mounted.current && activeToken.current === tokenAtCall && requestSeq.current === seq) {
          pending.current = false;
          setBusy(false);
          setRefreshing(false);
        }
      }
    },
    [showError, token],
  );

  useEffect(() => {
    run((tokenAtCall, seq) => fetchPage(0, tokenAtCall, seq));
  }, [fetchPage, run]);

  useEffect(() => {
    if (!onBack || chatRequestId) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!pending.current) {
        onBack();
      }
      return true;
    });
    return () => subscription.remove();
  }, [chatRequestId, onBack]);

  function cancelRequest(item: ViewingRequest) {
    const perform = () =>
      run(async (tokenAtCall, seq) => {
        try {
          const updated = await viewingApi.updateStatus(tokenAtCall, item.id, 'CANCELLED');
          if (!mounted.current || activeToken.current !== tokenAtCall || requestSeq.current !== seq) {
            return;
          }
          setItems(previous => previous.map(current => (current.id === updated.id ? updated : current)));
        } catch (failure) {
          if (failure instanceof ApiError && failure.status === 409) {
            if (mounted.current && activeToken.current === tokenAtCall) {
              setError(failure.message);
            }
            try {
              await fetchPage(0, tokenAtCall, seq);
            } catch {
              // Keep the conflict message visible.
            }
            return;
          }
          throw failure;
        }
      });

    Alert.alert('Hủy yêu cầu xem phòng?', 'Sau khi hủy, yêu cầu này sẽ không thể khôi phục.', [
      { text: 'Quay lại', style: 'cancel' },
      { text: 'Hủy yêu cầu', style: 'destructive', onPress: perform },
    ]);
  }

  if (chatRequestId) {
    return (
      <ViewingChatScreen
        key={chatRequestId}
        token={token}
        viewingRequestId={chatRequestId}
        onBack={() => setChatRequestId(null)}
        onExpired={onExpired}
        topInset={topInset}
        bottomInset={bottomInset}
      />
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(topInset, 10) + 8,
            paddingBottom: Math.max(bottomInset, 16) + 16,
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => run((tokenAtCall, seq) => fetchPage(0, tokenAtCall, seq), true)}
            colors={['#106C54']}
          />
        }
      >
        {header ?? (
          <>
            {onBack ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Quay lại"
                hitSlop={8}
                onPress={() => {
                  if (!pending.current) onBack();
                }}
                style={styles.back}
              >
                <Text style={styles.link}>‹ Quay lại</Text>
              </Pressable>
            ) : (
              <Text style={styles.eyebrow}>THEO DÕI HẸN XEM</Text>
            )}
            <Text accessibilityRole="header" style={styles.title}>
              Yêu cầu của tôi
            </Text>
            {!onBack ? (
              <Text style={styles.subtitle}>Theo dõi trạng thái hẹn xem và hủy yêu cầu đang chờ.</Text>
            ) : null}
          </>
        )}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        {busy && !refreshing ? <ActivityIndicator color="#106C54" /> : null}
        {!busy && !error && items.length === 0 ? (
          <EmptyPanel
            icon="date"
            message="Bạn chưa gửi yêu cầu xem phòng nào."
            hint="Mở chi tiết phòng và chọn Yêu cầu xem phòng để đặt lịch."
          />
        ) : null}
        {items.map(item => {
          const badgeColors = viewingStatusBadgeColors[item.status];
          const title = item.listingTitle || 'Tin phòng #' + item.listingId.slice(0, 8);
          const photo = covers?.get(item.listingId);
          return (
            <View key={item.id} style={styles.card}>
              <View style={styles.badges}>
                <Text
                  style={[
                    styles.badge,
                    {
                      backgroundColor: badgeColors.backgroundColor,
                      color: badgeColors.color,
                    },
                  ]}
                >
                  {viewingStatusLabels[item.status]}
                </Text>
                {item.listingStatus === 'CLOSED' ? (
                  <Text style={styles.closedBadge}>Tin đã đóng</Text>
                ) : null}
              </View>
              <View style={styles.room}>
                {photo && <RoomImage uri={photo} style={styles.cover} />}
                <View style={styles.info}>
                  <Text style={styles.name}>{title}</Text>
                  <Text style={styles.detail}>Thời gian hẹn: {formatViewingTime(item.preferredAt)}</Text>
                  <Text style={styles.muted}>
                    {item.occupantCount} người ở · {item.hasPets ? 'Có thú cưng' : 'Không có thú cưng'}
                  </Text>
                </View>
              </View>
              {item.note ? <Text style={styles.note}>Ghi chú: {item.note}</Text> : null}
              <View style={styles.actions}>
                {item.status === 'PENDING' && (
                  <Action
                    label="Hủy yêu cầu"
                    danger
                    disabled={busy}
                    onPress={() => cancelRequest(item)}
                  />
                )}
                {item.status === 'ACCEPTED' && (
                  <Action
                    label="Nhắn tin & Liên hệ"
                    disabled={busy}
                    onPress={() => setChatRequestId(item.id)}
                  />
                )}
                {onListing && item.listingStatus !== 'CLOSED' && item.listingStatus !== 'DRAFT' && (
                  <Action
                    label="Xem chi tiết"
                    plain
                    disabled={busy}
                    onPress={() => onListing(item.listingId, title)}
                  />
                )}
              </View>
            </View>
          );
        })}
        {nextPage !== null ? (
          <Action
            label="Xem thêm"
            plain
            disabled={busy}
            onPress={() => run((tokenAtCall, seq) => fetchPage(nextPage, tokenAtCall, seq))}
          />
        ) : null}
        <Action
          label="Làm mới"
          plain
          disabled={busy}
          onPress={() => run((tokenAtCall, seq) => fetchPage(0, tokenAtCall, seq))}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F5' },
  content: { paddingHorizontal: 18, gap: 14 },
  eyebrow: {
    color: '#75867F',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  back: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  title: { fontSize: 27, lineHeight: 34, fontWeight: '800', color: '#15372F' },
  subtitle: { color: '#536D63', fontSize: 13, marginTop: -6 },
  button: {
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#106C54',
    alignItems: 'center',
  },
  outline: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE8E1',
  },
  danger: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8C5C5',
  },
  buttonText: { color: '#FFFFFF', fontWeight: '700' },
  dangerText: { color: '#A92827', fontWeight: '700' },
  link: { color: '#106C54', fontWeight: '700' },
  muted: { color: '#536D63' },
  disabled: { opacity: 0.6 },
  room: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cover: { height: 76, width: 76, borderRadius: 12 },
  info: { flex: 1, gap: 5 },
  card: {
    padding: 16,
    gap: 8,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE8E1',
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  badge: {
    alignSelf: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    fontWeight: '700',
    fontSize: 13,
    overflow: 'hidden',
  },
  closedBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#EEF1EF',
    color: '#536D63',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    fontWeight: '600',
    fontSize: 13,
    overflow: 'hidden',
  },
  name: { fontSize: 18, fontWeight: '700', color: '#15372F' },
  detail: { color: '#15372F', fontWeight: '600' },
  note: { color: '#536D63', fontStyle: 'italic' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 6 },
  error: { color: '#A92827', fontWeight: '600' },
});
