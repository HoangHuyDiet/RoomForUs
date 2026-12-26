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
import {
  formatViewingTime,
  viewingStatusBadgeColors,
  viewingStatusLabels,
} from './viewingFormat';
import ViewingChatScreen from './ViewingChatScreen';

type Props = {
  token: string;
  onBack: () => void;
  onExpired: () => void;
};

function mergeUnique(
  previous: ViewingRequest[],
  incoming: ViewingRequest[],
): ViewingRequest[] {
  return [
    ...previous,
    ...incoming.filter(
      next => !previous.some(existing => existing.id === next.id),
    ),
  ];
}

function Action({
  label,
  onPress,
  disabled,
  loading = false,
  plain = false,
  danger = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  plain?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        plain && styles.outline,
        danger && styles.danger,
        disabled && styles.disabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={danger ? '#A92827' : '#FFFFFF'} />
      ) : (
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
      )}
    </Pressable>
  );
}

export default function SentViewingRequestsScreen({
  token,
  onBack,
  onExpired,
}: Props) {
  const [items, setItems] = useState<ViewingRequest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chatRequestId, setChatRequestId] = useState<string | null>(null);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState('');
  const [failedPage, setFailedPage] = useState(0);
  const [actionError, setActionError] = useState('');
  const pending = useRef(false);
  const mounted = useRef(true);
  const activeToken = useRef(token);
  const requestSeq = useRef(0);
  const lastLoadedPage = useRef(0);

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
    lastLoadedPage.current = 0;
    setItems([]);
    setSelectedId(null);
    setNextPage(null);
    setListError('');
    setFailedPage(0);
    setActionError('');
  }, [token]);

  const showError = useCallback(
    async (
      failure: unknown,
      tokenAtCall: string,
      report: (message: string) => void,
    ) => {
      if (!mounted.current || activeToken.current !== tokenAtCall) return;
      if (failure instanceof ApiError && failure.status === 401) {
        try {
          await authApi.me(tokenAtCall);
          if (mounted.current && activeToken.current === tokenAtCall) {
            report(
              'Máy chủ chưa cho phép thao tác này. Vui lòng thử lại sau.',
            );
          }
        } catch (profileError) {
          if (!mounted.current || activeToken.current !== tokenAtCall) return;
          if (profileError instanceof ApiError && profileError.status === 401) {
            onExpired();
          } else {
            report('Chưa kiểm tra được phiên đăng nhập. Vui lòng thử lại.');
          }
        }
      } else {
        report(
          failure instanceof Error ? failure.message : 'Vui lòng thử lại.',
        );
      }
    },
    [onExpired],
  );

  const fetchPage = useCallback(
    async (page: number, tokenAtCall: string, seq: number) => {
      const view = await viewingApi.mine(tokenAtCall, page);
      if (
        !mounted.current ||
        activeToken.current !== tokenAtCall ||
        requestSeq.current !== seq
      ) {
        return;
      }
      lastLoadedPage.current = page;
      setItems(previous =>
        page === 0 ? view.items : mergeUnique(previous, view.items),
      );
      setNextPage(view.page + 1 < view.totalPages ? view.page + 1 : null);
    },
    [],
  );

  const reloadLoadedPages = useCallback(
    async (tokenAtCall: string, seq: number) => {
      const targetPage = lastLoadedPage.current;
      let combined: ViewingRequest[] = [];
      let next: number | null = null;
      let loadedUpTo = 0;
      for (let page = 0; page <= targetPage; page += 1) {
        const view = await viewingApi.mine(tokenAtCall, page);
        if (
          !mounted.current ||
          activeToken.current !== tokenAtCall ||
          requestSeq.current !== seq
        ) {
          return;
        }
        combined = page === 0 ? view.items : mergeUnique(combined, view.items);
        loadedUpTo = page;
        next = view.page + 1 < view.totalPages ? view.page + 1 : null;
        if (next === null) break;
      }
      lastLoadedPage.current = loadedUpTo;
      setItems(combined);
      setNextPage(next);
    },
    [],
  );

  const run = useCallback(
    async (
      action: (tokenAtCall: string, seq: number) => Promise<void>,
      options: {
        isRefresh?: boolean;
        isCancel?: boolean;
        pageOnFailure?: number;
      } = {},
    ) => {
      if (
        !mounted.current ||
        pending.current ||
        activeToken.current !== token
      ) {
        return;
      }
      const tokenAtCall = token;
      const seq = ++requestSeq.current;
      pending.current = true;
      setBusy(true);
      if (options.isRefresh) setRefreshing(true);
      if (options.isCancel) {
        setCancelling(true);
        setActionError('');
      } else {
        setListError('');
      }
      try {
        await action(tokenAtCall, seq);
      } catch (failure) {
        if (options.isCancel) {
          await showError(failure, tokenAtCall, setActionError);
        } else {
          if (mounted.current && activeToken.current === tokenAtCall) {
            setFailedPage(options.pageOnFailure ?? 0);
          }
          await showError(failure, tokenAtCall, setListError);
        }
      } finally {
        if (
          mounted.current &&
          activeToken.current === tokenAtCall &&
          requestSeq.current === seq
        ) {
          pending.current = false;
          setBusy(false);
          setCancelling(false);
          setRefreshing(false);
        }
      }
    },
    [showError, token],
  );

  useEffect(() => {
    run((tokenAtCall, seq) => fetchPage(0, tokenAtCall, seq), {
      pageOnFailure: 0,
    });
  }, [fetchPage, run]);

  const handleBack = useCallback(() => {
    if (pending.current) return;
    if (selectedId) {
      setSelectedId(null);
      setActionError('');
    } else {
      onBack();
    }
  }, [onBack, selectedId]);

  useEffect(() => {
    if (chatRequestId) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        handleBack();
        return true;
      },
    );
    return () => subscription.remove();
  }, [chatRequestId, handleBack]);

  function cancelRequest(item: ViewingRequest) {
    const perform = () =>
      run(
        async (tokenAtCall, seq) => {
          try {
            const updated = await viewingApi.cancel(tokenAtCall, item.id);
            if (
              !mounted.current ||
              activeToken.current !== tokenAtCall ||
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
              if (mounted.current && activeToken.current === tokenAtCall) {
                setActionError(failure.message);
              }
              try {
                await reloadLoadedPages(tokenAtCall, seq);
              } catch {
                // Keep the backend conflict message visible.
              }
              return;
            }
            throw failure;
          }
        },
        { isCancel: true },
      );

    Alert.alert(
      'Hủy yêu cầu xem phòng?',
      'Sau khi hủy, yêu cầu này sẽ không thể khôi phục.',
      [
        { text: 'Quay lại', style: 'cancel' },
        { text: 'Hủy yêu cầu', style: 'destructive', onPress: perform },
      ],
    );
  }

  if (chatRequestId) {
    return (
      <ViewingChatScreen
        key={chatRequestId}
        token={token}
        viewingRequestId={chatRequestId}
        onBack={() => setChatRequestId(null)}
        onExpired={onExpired}
      />
    );
  }

  const selected = selectedId
    ? items.find(item => item.id === selectedId) ?? null
    : null;

  if (selected) {
    const badgeColors = viewingStatusBadgeColors[selected.status];
    const title =
      selected.listingTitle || `Tin phòng #${selected.listingId.slice(0, 8)}`;
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại danh sách yêu cầu"
            hitSlop={8}
            onPress={handleBack}
            style={styles.back}
          >
            <Text style={styles.link}>‹ Quay lại danh sách</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>
            Chi tiết yêu cầu
          </Text>
          <View style={styles.card}>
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
                {viewingStatusLabels[selected.status]}
              </Text>
              {selected.listingStatus === 'CLOSED' ? (
                <Text style={styles.closedBadge}>Tin đã đóng</Text>
              ) : null}
            </View>
            <Text style={styles.name}>{title}</Text>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Lịch muốn xem</Text>
              <Text style={styles.detailValue}>
                {formatViewingTime(selected.preferredAt)}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Thời điểm gửi</Text>
              <Text style={styles.detailValue}>
                {formatViewingTime(selected.createdAt)}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Số người ở</Text>
              <Text style={styles.detailValue}>
                {`${selected.occupantCount} người`}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Thú cưng</Text>
              <Text style={styles.detailValue}>
                {selected.hasPets ? 'Có' : 'Không'}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Ghi chú</Text>
              <Text style={styles.note}>
                {selected.note ? selected.note : 'Không có ghi chú.'}
              </Text>
            </View>
            {actionError ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {actionError}
              </Text>
            ) : null}
            {selected.status === 'PENDING' ? (
              <View style={styles.actions}>
                <Action
                  label="Hủy yêu cầu"
                  danger
                  disabled={busy}
                  loading={cancelling}
                  onPress={() => cancelRequest(selected)}
                />
              </View>
            ) : null}
            {selected.status === 'ACCEPTED' ? (
              <View style={styles.actions}>
                <Action
                  label="Nhắn tin & Liên hệ"
                  disabled={busy}
                  onPress={() => setChatRequestId(selected.id)}
                />
              </View>
            ) : null}
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() =>
              run((tokenAtCall, seq) => fetchPage(0, tokenAtCall, seq), {
                isRefresh: true,
                pageOnFailure: 0,
              })
            }
            colors={['#146B52']}
          />
        }
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại tài khoản"
          hitSlop={8}
          onPress={handleBack}
          style={styles.back}
        >
          <Text style={styles.link}>‹ Quay lại</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          Yêu cầu đã gửi
        </Text>
        <Text style={styles.subtitle}>
          Chạm vào một yêu cầu để xem chi tiết hoặc hủy lịch hẹn đang chờ.
        </Text>
        {busy && !refreshing && items.length === 0 ? (
          <View style={styles.stateBox}>
            <ActivityIndicator
              accessibilityLabel="Đang tải yêu cầu đã gửi"
              color="#146B52"
            />
            <Text style={styles.muted}>Đang tải danh sách yêu cầu...</Text>
          </View>
        ) : null}
        {listError && items.length === 0 ? (
          <View style={styles.errorBox}>
            <Text accessibilityRole="alert" style={styles.error}>
              {listError}
            </Text>
            <Action
              label="Thử lại"
              plain
              disabled={busy}
              onPress={() =>
                run((tokenAtCall, seq) => fetchPage(0, tokenAtCall, seq), {
                  pageOnFailure: 0,
                })
              }
            />
          </View>
        ) : null}
        {!busy && !listError && items.length === 0 ? (
          <View style={styles.stateBox}>
            <Text style={styles.emptyTitle}>
              Bạn chưa gửi yêu cầu xem phòng nào.
            </Text>
            <Text style={styles.muted}>
              Khi bạn gửi yêu cầu xem phòng từ trang chi tiết, lịch hẹn sẽ xuất
              hiện tại đây.
            </Text>
          </View>
        ) : null}
        {items.map(item => {
          const badgeColors = viewingStatusBadgeColors[item.status];
          const title =
            item.listingTitle || `Tin phòng #${item.listingId.slice(0, 8)}`;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Xem chi tiết yêu cầu ${title}`}
              onPress={() => {
                setActionError('');
                setSelectedId(item.id);
              }}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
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
              <Text style={styles.name}>{title}</Text>
              <Text style={styles.detailValue}>
                Lịch xem: {formatViewingTime(item.preferredAt)}
              </Text>
              <Text style={styles.hint}>Xem chi tiết ›</Text>
            </Pressable>
          );
        })}
        {listError && items.length > 0 ? (
          <View style={styles.errorBox}>
            <Text accessibilityRole="alert" style={styles.error}>
              {listError}
            </Text>
            <Action
              label="Thử lại"
              plain
              disabled={busy}
              onPress={() =>
                run(
                  (tokenAtCall, seq) =>
                    fetchPage(failedPage, tokenAtCall, seq),
                  { pageOnFailure: failedPage },
                )
              }
            />
          </View>
        ) : null}
        {nextPage !== null ? (
          <Action
            label="Xem thêm"
            plain
            disabled={busy}
            onPress={() =>
              run((tokenAtCall, seq) => fetchPage(nextPage, tokenAtCall, seq), {
                pageOnFailure: nextPage,
              })
            }
          />
        ) : null}
        {items.length > 0 ? (
          <Action
            label="Làm mới"
            plain
            disabled={busy}
            onPress={() =>
              run((tokenAtCall, seq) => fetchPage(0, tokenAtCall, seq), {
                pageOnFailure: 0,
              })
            }
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F7F9F6' },
  content: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 28, gap: 14 },
  back: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '800', color: '#17352D' },
  subtitle: { color: '#546961', fontSize: 13, marginTop: -6 },
  stateBox: {
    padding: 24,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE7E1',
    alignItems: 'center',
    gap: 10,
  },
  errorBox: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8C5C5',
    gap: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#17352D',
    textAlign: 'center',
  },
  button: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#146B52',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outline: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE7E1',
  },
  danger: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8C5C5',
  },
  buttonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  dangerText: { color: '#A92827', fontWeight: '700', fontSize: 15 },
  link: { color: '#146B52', fontWeight: '700', fontSize: 14 },
  muted: { color: '#546961', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  disabled: { opacity: 0.6 },
  pressed: { opacity: 0.82 },
  card: {
    padding: 16,
    gap: 8,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE7E1',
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
    color: '#546961',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    fontWeight: '600',
    fontSize: 13,
    overflow: 'hidden',
  },
  name: { fontSize: 18, fontWeight: '700', color: '#17352D' },
  detailRow: { gap: 3, marginTop: 4 },
  detailLabel: { color: '#546961', fontSize: 12, fontWeight: '700' },
  detailValue: { color: '#17352D', fontSize: 14, fontWeight: '600' },
  note: { color: '#17352D', fontSize: 14, lineHeight: 20 },
  hint: { color: '#146B52', fontSize: 13, fontWeight: '700', marginTop: 2 },
  actions: { paddingTop: 10 },
  error: { color: '#A92827', fontWeight: '600', fontSize: 14 },
});
