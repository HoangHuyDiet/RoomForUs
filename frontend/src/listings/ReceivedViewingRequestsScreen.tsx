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
import type { Listing, ListingStatus } from './api';
import { viewingApi } from './viewingApi';
import type { ViewingRequest } from './viewingApi';
import {
  formatViewingTime,
  viewingStatusBadgeColors,
  viewingStatusLabels,
} from './viewingFormat';
import ViewingChatScreen from './ViewingChatScreen';

type Props = {
  token: string;
  listing: Listing;
  onBack: () => void;
  onExpired: () => void;
  topInset?: number;
  bottomInset?: number;
};

const listingStatusLabels: Record<ListingStatus, string> = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đang công khai',
  CLOSED: 'Đã đóng',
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
      <Text
        style={
          danger
            ? styles.dangerText
            : plain
              ? styles.link
              : styles.buttonText
        }
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function ReceivedViewingRequestsScreen({
  token,
  listing,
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
  const activeKey = useRef(`${token}:${listing.id}`);
  const requestSeq = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    activeKey.current = `${token}:${listing.id}`;
    requestSeq.current += 1;
    pending.current = false;
    setItems([]);
    setNextPage(null);
    setError('');
  }, [token, listing.id]);

  const showError = useCallback(
    async (failure: unknown, keyAtCall: string, tokenAtCall: string) => {
      if (!mounted.current || activeKey.current !== keyAtCall) return;
      if (failure instanceof ApiError && failure.status === 401) {
        try {
          await authApi.me(tokenAtCall);
          if (mounted.current && activeKey.current === keyAtCall) {
            setError(
              'Máy chủ chưa cho phép thao tác này. Vui lòng thử lại sau.',
            );
          }
        } catch (profileError) {
          if (!mounted.current || activeKey.current !== keyAtCall) return;
          if (profileError instanceof ApiError && profileError.status === 401) {
            onExpired();
          } else {
            setError('Chưa kiểm tra được phiên đăng nhập. Vui lòng thử lại.');
          }
        }
      } else {
        setError(
          failure instanceof Error ? failure.message : 'Vui lòng thử lại.',
        );
      }
    },
    [onExpired],
  );

  const fetchPage = useCallback(
    async (
      page: number,
      tokenAtCall: string,
      listingIdAtCall: string,
      keyAtCall: string,
      seq: number,
    ) => {
      const view = await viewingApi.forListing(
        tokenAtCall,
        listingIdAtCall,
        page,
      );
      if (
        !mounted.current ||
        activeKey.current !== keyAtCall ||
        requestSeq.current !== seq
      ) {
        return;
      }
      setItems(previous =>
        page === 0
          ? view.items
          : [
              ...previous,
              ...view.items.filter(
                next => !previous.some(existing => existing.id === next.id),
              ),
            ],
      );
      setNextPage(view.page + 1 < view.totalPages ? view.page + 1 : null);
    },
    [],
  );

  const run = useCallback(
    async (
      action: (
        tokenAtCall: string,
        listingIdAtCall: string,
        keyAtCall: string,
        seq: number,
      ) => Promise<void>,
      isRefresh = false,
    ) => {
      if (
        !mounted.current ||
        pending.current ||
        activeKey.current !== `${token}:${listing.id}`
      ) {
        return;
      }
      const tokenAtCall = token;
      const listingIdAtCall = listing.id;
      const keyAtCall = `${tokenAtCall}:${listingIdAtCall}`;
      const seq = ++requestSeq.current;
      pending.current = true;
      setBusy(true);
      if (isRefresh) setRefreshing(true);
      setError('');
      try {
        await action(tokenAtCall, listingIdAtCall, keyAtCall, seq);
      } catch (failure) {
        await showError(failure, keyAtCall, tokenAtCall);
      } finally {
        if (
          mounted.current &&
          activeKey.current === keyAtCall &&
          requestSeq.current === seq
        ) {
          pending.current = false;
          setBusy(false);
          setRefreshing(false);
        }
      }
    },
    [listing.id, showError, token],
  );

  useEffect(() => {
    run((tokenAtCall, listingIdAtCall, keyAtCall, seq) =>
      fetchPage(0, tokenAtCall, listingIdAtCall, keyAtCall, seq),
    );
  }, [fetchPage, run]);

  useEffect(() => {
    if (chatRequestId) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (!pending.current) {
          onBack();
        }
        return true;
      },
    );
    return () => subscription.remove();
  }, [chatRequestId, onBack]);

  function handleDecision(item: ViewingRequest, status: 'ACCEPTED' | 'REJECTED') {
    const perform = () =>
      run(async (tokenAtCall, listingIdAtCall, keyAtCall, seq) => {
        try {
          const updated = await viewingApi.updateStatus(
            tokenAtCall,
            item.id,
            status,
          );
          if (
            !mounted.current ||
            activeKey.current !== keyAtCall ||
            requestSeq.current !== seq
          ) {
            return;
          }
          setItems(previous =>
            previous.map(current =>
              current.id === updated.id ? updated : current,
            ),
          );
        } catch (failure) {
          if (failure instanceof ApiError && failure.status === 409) {
            if (mounted.current && activeKey.current === keyAtCall) {
              setError(failure.message);
            }
            try {
              await fetchPage(0, tokenAtCall, listingIdAtCall, keyAtCall, seq);
            } catch {
              // Keep the conflict message visible.
            }
            return;
          }
          throw failure;
        }
      });

    if (status === 'REJECTED') {
      Alert.alert(
        'Từ chối yêu cầu này?',
        'Sau khi từ chối, bạn không thể thay đổi lại trạng thái yêu cầu.',
        [
          { text: 'Quay lại', style: 'cancel' },
          { text: 'Từ chối', style: 'destructive', onPress: perform },
        ],
      );
    } else {
      perform();
    }
  }

  const currentListingStatus = items[0]?.listingStatus ?? listing.status;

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
            paddingTop: Math.max(topInset, 4) + 12,
            paddingBottom: Math.max(bottomInset, 16) + 16,
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() =>
              run(
                (tokenAtCall, listingIdAtCall, keyAtCall, seq) =>
                  fetchPage(0, tokenAtCall, listingIdAtCall, keyAtCall, seq),
                true,
              )
            }
            colors={['#106C54']}
          />
        }
      >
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
        <Text accessibilityRole="header" style={styles.title}>
          Yêu cầu nhận được
        </Text>
        <View style={styles.summary}>
          <Text style={styles.summaryBadge}>
            {listingStatusLabels[currentListingStatus]}
          </Text>
          <Text style={styles.name}>{listing.title}</Text>
          <Text style={styles.muted}>
            {listing.wardCommune}, {listing.provinceCity}
          </Text>
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        {busy && !refreshing ? <ActivityIndicator color="#106C54" /> : null}
        {!busy && !error && items.length === 0 ? (
          <EmptyPanel icon="date" message="Tin này chưa có yêu cầu xem phòng nào." hint="Yêu cầu mới sẽ hiện ở đây để bạn xác nhận hoặc từ chối." />
        ) : null}
        {items.map(item => {
          const badgeColors = viewingStatusBadgeColors[item.status];
          const isListingOpen =
            (item.listingStatus ?? listing.status) === 'PUBLISHED';
          return (
            <View key={item.id} style={styles.card}>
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
              <Text style={styles.name}>
                {item.requesterName ||
                  `Người tìm phòng #${item.requesterId.slice(0, 8)}`}
              </Text>
              <Text style={styles.detail}>
                Thời gian hẹn: {formatViewingTime(item.preferredAt)}
              </Text>
              <Text style={styles.muted}>
                {item.occupantCount} người ở ·{' '}
                {item.hasPets ? 'Có thú cưng' : 'Không có thú cưng'}
              </Text>
              {item.note ? (
                <Text style={styles.note}>Ghi chú: {item.note}</Text>
              ) : null}
              {item.status === 'PENDING' ? (
                <>
                  {!isListingOpen ? (
                    <Text style={styles.muted}>
                      Tin đã đóng, chỉ có thể từ chối yêu cầu đang chờ.
                    </Text>
                  ) : null}
                  <View style={styles.actions}>
                    {isListingOpen ? (
                      <Action
                        label="Chấp nhận"
                        disabled={busy}
                        onPress={() => handleDecision(item, 'ACCEPTED')}
                      />
                    ) : null}
                    <Action
                      label="Từ chối"
                      danger
                      disabled={busy}
                      onPress={() => handleDecision(item, 'REJECTED')}
                    />
                  </View>
                </>
              ) : null}
              {item.status === 'ACCEPTED' ? (
                <View style={styles.actions}>
                  <Action
                    label="Nhắn tin & Liên hệ"
                    disabled={busy}
                    onPress={() => setChatRequestId(item.id)}
                  />
                </View>
              ) : null}
            </View>
          );
        })}
        {nextPage !== null ? (
          <Action
            label="Xem thêm"
            plain
            disabled={busy}
            onPress={() =>
              run((tokenAtCall, listingIdAtCall, keyAtCall, seq) =>
                fetchPage(nextPage, tokenAtCall, listingIdAtCall, keyAtCall, seq),
              )
            }
          />
        ) : null}
        <Action
          label="Làm mới"
          plain
          disabled={busy}
          onPress={() =>
            run((tokenAtCall, listingIdAtCall, keyAtCall, seq) =>
              fetchPage(0, tokenAtCall, listingIdAtCall, keyAtCall, seq),
            )
          }
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F5' },
  content: { paddingHorizontal: 22, gap: 16 },
  back: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  title: { fontSize: 30, fontWeight: '800', color: '#15372F' },
  summary: {
    padding: 16,
    gap: 6,
    borderRadius: 16,
    backgroundColor: '#E2F3E9',
  },
  summaryBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    color: '#15372F',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    fontWeight: '700',
    fontSize: 12,
    overflow: 'hidden',
  },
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
  card: {
    padding: 16,
    gap: 8,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE8E1',
  },
  badge: {
    alignSelf: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    fontWeight: '700',
    fontSize: 13,
    overflow: 'hidden',
  },
  name: { fontSize: 18, fontWeight: '700', color: '#15372F' },
  detail: { color: '#15372F', fontWeight: '600' },
  note: { color: '#536D63', fontStyle: 'italic' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 6 },
  error: { color: '#A92827', fontWeight: '600' },
});
