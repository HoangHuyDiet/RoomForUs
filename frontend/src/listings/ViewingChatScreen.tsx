import { Icon } from '../ui/Controls';
import {
  type ComponentRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError } from '../api/client';
import { colors } from './ListingControls';
import { chatApi } from './chatApi';
import type {
  ViewingChat,
  ViewingChatMessage,
  ViewingChatWsEvent,
} from './chatApi';
import { formatViewingTime } from './viewingFormat';

type Props = {
  token: string;
  viewingRequestId: string;
  onBack: () => void;
  onExpired: () => void;
  topInset?: number;
  bottomInset?: number;
};

function appendUniqueMessage(
  previous: ViewingChatMessage[],
  incoming: ViewingChatMessage,
): ViewingChatMessage[] {
  if (previous.some(item => item.id === incoming.id)) {
    return previous;
  }
  return [...previous, incoming];
}

function mergeUniqueMessages(
  messages: ViewingChatMessage[],
): ViewingChatMessage[] {
  const seen = new Set<string>();
  const unique: ViewingChatMessage[] = [];
  for (const item of messages) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
  }
  return unique;
}

function applyWsEvent(
  chat: ViewingChat,
  event: ViewingChatWsEvent,
): ViewingChat {
  if (event.type === 'MESSAGE' && event.message) {
    return {
      ...chat,
      messages: appendUniqueMessage(chat.messages, event.message),
    };
  }
  if (event.type === 'CONTACT_SHARING') {
    return {
      ...chat,
      ownerPhoneShared: Boolean(event.ownerPhoneShared),
      ownerPhone: event.ownerPhoneShared ? event.ownerPhone ?? null : null,
    };
  }
  return chat;
}

export default function ViewingChatScreen({
  token,
  viewingRequestId,
  onBack,
  onExpired,
  topInset = 0,
  bottomInset = 0,
}: Props) {
  const [chat, setChat] = useState<ViewingChat | null>(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [togglingShare, setTogglingShare] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [contactStale, setContactStale] = useState(false);
  const [error, setError] = useState('');

  const mounted = useRef(false);
  const sendingRef = useRef(false);
  const togglingRef = useRef(false);
  const wsOpenRef = useRef(false);
  const needsResyncRef = useRef(false);
  const syncSeqRef = useRef(0);
  const inFlightSyncRef = useRef(false);
  const bufferedEventsRef = useRef<ViewingChatWsEvent[]>([]);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const onExpiredRef = useRef(onExpired);

  useEffect(() => {
    onExpiredRef.current = onExpired;
  }, [onExpired]);

  const loadChat = useCallback(async () => {
    const seq = ++syncSeqRef.current;
    inFlightSyncRef.current = true;
    bufferedEventsRef.current = [];
    setLoading(true);
    setError('');
    try {
      const data = await chatApi.get(token, viewingRequestId);
      if (!mounted.current || seq !== syncSeqRef.current) return;
      inFlightSyncRef.current = false;
      const buffered = bufferedEventsRef.current;
      bufferedEventsRef.current = [];

      let merged: ViewingChat = {
        ...data,
        messages: mergeUniqueMessages(data.messages),
      };
      for (const bufferedEvent of buffered) {
        merged = applyWsEvent(merged, bufferedEvent);
      }
      setChat(merged);

      // Reveal contact info only when the socket did not drop again while GET was in flight.
      if (!needsResyncRef.current || wsOpenRef.current) {
        needsResyncRef.current = false;
        setContactStale(false);
      }
    } catch (failure) {
      if (!mounted.current || seq !== syncSeqRef.current) return;
      inFlightSyncRef.current = false;
      bufferedEventsRef.current = [];
      if (failure instanceof ApiError && failure.status === 401) {
        onExpiredRef.current();
      } else {
        setError(
          failure instanceof Error ? failure.message : 'Không tải được cuộc trò chuyện.',
        );
      }
    } finally {
      if (mounted.current && seq === syncSeqRef.current) {
        setLoading(false);
      }
    }
  }, [token, viewingRequestId]);

  useEffect(() => {
    mounted.current = true;
    wsOpenRef.current = false;
    needsResyncRef.current = false;
    setContactStale(false);
    loadChat();
    return () => {
      mounted.current = false;
    };
  }, [loadChat]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onBack();
        return true;
      },
    );
    return () => subscription.remove();
  }, [onBack]);

  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    function markDisconnected() {
      wsOpenRef.current = false;
      needsResyncRef.current = true;
      setWsConnected(false);
      setContactStale(true);
    }

    function connect() {
      if (!active || typeof WebSocket === 'undefined') return;
      let currentSocket: WebSocket;
      try {
        currentSocket = new WebSocket(chatApi.wsUrl(token, viewingRequestId));
        socket = currentSocket;
      } catch {
        markDisconnected();
        return;
      }

      currentSocket.onopen = () => {
        if (!active || socket !== currentSocket) return;
        wsOpenRef.current = true;
        setWsConnected(true);
        if (needsResyncRef.current) {
          loadChat();
        }
      };

      currentSocket.onmessage = event => {
        if (!active || socket !== currentSocket || typeof event.data !== 'string') {
          return;
        }
        try {
          const parsed = JSON.parse(event.data) as ViewingChatWsEvent;
          if (inFlightSyncRef.current) {
            bufferedEventsRef.current.push(parsed);
            // Keep contact hidden until GET completes if we are resyncing after disconnect.
            if (parsed.type === 'MESSAGE' && parsed.message) {
              setChat(current =>
                current ? applyWsEvent(current, parsed) : current,
              );
            }
            return;
          }
          setChat(current => (current ? applyWsEvent(current, parsed) : current));
        } catch {
          // Ignore malformed WS payloads.
        }
      };

      currentSocket.onerror = () => {
        if (!active || socket !== currentSocket) return;
        markDisconnected();
      };

      currentSocket.onclose = () => {
        if (!active || socket !== currentSocket) return;
        markDisconnected();
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          if (active) connect();
        }, 3000);
      };
    }

    connect();

    return () => {
      active = false;
      wsOpenRef.current = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          // Ignore close errors.
        }
      }
    };
  }, [loadChat, token, viewingRequestId]);

  async function send() {
    const content = draft.trim();
    if (!content || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError('');
    try {
      const created = await chatApi.sendMessage(
        token,
        viewingRequestId,
        content,
      );
      if (!mounted.current) return;
      setDraft('');
      if (inFlightSyncRef.current) {
        bufferedEventsRef.current.push({
          type: 'MESSAGE',
          viewingRequestId,
          message: created,
        });
      }
      setChat(current =>
        current
          ? {
              ...current,
              messages: appendUniqueMessage(current.messages, created),
            }
          : current,
      );
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof ApiError && failure.status === 401) {
        onExpiredRef.current();
      } else {
        setError(
          failure instanceof Error ? failure.message : 'Gửi tin nhắn thất bại.',
        );
      }
    } finally {
      sendingRef.current = false;
      if (mounted.current) setSending(false);
    }
  }

  async function toggleSharePhone(nextValue: boolean) {
    if (togglingRef.current) return;
    togglingRef.current = true;
    setTogglingShare(true);
    setError('');
    try {
      const updated = await chatApi.setContactSharing(
        token,
        viewingRequestId,
        nextValue,
      );
      if (mounted.current) {
        if (inFlightSyncRef.current) {
          bufferedEventsRef.current.push({
            type: 'CONTACT_SHARING',
            viewingRequestId,
            ownerPhoneShared: updated.ownerPhoneShared,
            ownerPhone: updated.ownerPhone ?? null,
          });
        }
        setChat(updated);
      }
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof ApiError && failure.status === 401) {
        onExpiredRef.current();
      } else {
        setError(
          failure instanceof Error
            ? failure.message
            : 'Không thể cập nhật chia sẻ số điện thoại.',
        );
      }
    } finally {
      togglingRef.current = false;
      if (mounted.current) setTogglingShare(false);
    }
  }

  function callOwner(phone: string) {
    Linking.openURL('tel:' + phone).catch(() => {
      if (mounted.current) {
        setError('Không thể mở ứng dụng gọi điện trên thiết bị này.');
      }
    });
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={[
          styles.header,
          { paddingTop: Math.max(topInset, 8) + 8 },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          onPress={onBack}
          style={styles.backButton}
        >
          <Text style={styles.backText}>‹ Quay lại</Text>
        </Pressable>
        <View style={styles.headerCenter}>
          <Text numberOfLines={1} style={styles.headerTitle}>
            {chat?.otherPartyName || 'Trò chuyện lịch xem'}
          </Text>
          <Text style={styles.wsStatus}>
            {wsConnected && !contactStale
              ? '● Trực tiếp (WebSocket)'
              : '○ Đang đồng bộ...'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Làm mới tin nhắn"
          onPress={loadChat}
          style={styles.refreshButton}
        >
          <Text style={styles.backText}>Tải lại</Text>
        </Pressable>
      </View>

      {chat ? (
        <View style={styles.contactCard}>
          <Text numberOfLines={1} style={styles.listingTitle}>
            {chat.listingTitle || 'Lịch hẹn xem phòng'}
          </Text>
          <Text style={styles.muted}>
            {`Lịch xem: ${formatViewingTime(chat.preferredAt)}`}
          </Text>
          {chat.owner ? (
            <View style={styles.shareRow}>
              <View style={styles.flex}>
                <Text style={styles.shareLabel}>
                  Chia sẻ số điện thoại cho người thuê
                </Text>
                <Text style={styles.muted}>
                  {chat.ownerPhoneShared && chat.ownerPhone
                    ? `Đang chia sẻ: ${chat.ownerPhone}`
                    : 'Số điện thoại đang được ẩn.'}
                </Text>
              </View>
              <Switch
                accessibilityLabel="Chia sẻ số điện thoại"
                value={chat.ownerPhoneShared}
                onValueChange={toggleSharePhone}
                disabled={togglingShare}
              />
            </View>
          ) : contactStale ? (
            <Text style={styles.muted}>
              Mất kết nối — đang đồng bộ lại thông tin liên hệ...
            </Text>
          ) : chat.ownerPhoneShared && chat.ownerPhone ? (
            <View style={styles.shareRow}>
              <View style={styles.flex}>
                <Text style={styles.shareLabel}>Số điện thoại chủ phòng</Text>
                <Text style={styles.phoneText}>{chat.ownerPhone}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Gọi chủ phòng"
                onPress={() => callOwner(chat.ownerPhone!)}
                style={styles.callButton}
              >
                <Text style={styles.callButtonText}>Gọi ngay</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.muted}>
              Chủ phòng chưa chia sẻ số điện thoại.
            </Text>
          )}
        </View>
      ) : null}

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={styles.messagesContent}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      >
        {loading && !chat ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={colors.green} />
            <Text style={styles.muted}>Đang tải cuộc trò chuyện...</Text>
          </View>
        ) : chat && chat.messages.length === 0 ? (
          <View style={styles.centerBox}>
            <Text style={styles.muted}>
              Chưa có tin nhắn nào. Hãy bắt đầu trao đổi lịch xem phòng.
            </Text>
          </View>
        ) : (
          chat?.messages.map(msg => {
            const isMine = msg.senderId === chat.currentUserId;
            return (
              <View
                key={msg.id}
                style={[
                  styles.bubbleWrap,
                  isMine ? styles.bubbleWrapMine : styles.bubbleWrapOther,
                ]}
              >
                <Text style={styles.senderName}>
                  {isMine ? 'Bạn' : msg.senderName || 'Đối tác'}
                </Text>
                <View
                  style={[
                    styles.bubble,
                    isMine ? styles.bubbleMine : styles.bubbleOther,
                  ]}
                >
                  <Text
                    style={
                      isMine ? styles.bubbleTextMine : styles.bubbleTextOther
                    }
                  >
                    {msg.content}
                  </Text>
                </View>
                <Text style={styles.timeText}>
                  {formatViewingTime(msg.createdAt)}
                </Text>
              </View>
            );
          })
        )}
      </ScrollView>

      {chat && !sending && !draft && <View style={styles.suggestions}>
        {(chat.owner ? ['Bạn đến lúc mấy giờ?', 'Mình sẽ đón bạn.'] : ['Mình sắp đến.', 'Có chỗ gửi xe không?']).map(reply =>
          <Pressable key={reply} accessibilityRole="button" onPress={() => setDraft(reply)} style={styles.reply}>
            <Text style={styles.replyText}>{reply}</Text>
          </Pressable>)}
      </View>}
      <View
        style={[
          styles.composer,
          { paddingBottom: Math.max(bottomInset, 10) },
        ]}
      >
        <TextInput
          accessibilityLabel="Nội dung tin nhắn"
          placeholder="Nhập tin nhắn..."
          placeholderTextColor={colors.muted}
          value={draft}
          onChangeText={setDraft}
          maxLength={1000}
          multiline
          editable={!sending && Boolean(chat)}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Gửi tin nhắn"
          disabled={sending || !draft.trim() || !chat}
          onPress={send}
          style={[
            styles.sendButton,
            (sending || !draft.trim() || !chat) && styles.disabled,
          ]}
        >
          {sending ? (
            <ActivityIndicator color={colors.white} size="small" />
          ) : (
            <Icon name="send" color={colors.white} />
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    gap: 8,
  },
  backButton: { minHeight: 40, justifyContent: 'center', paddingRight: 6 },
  refreshButton: { minHeight: 40, justifyContent: 'center', paddingLeft: 6 },
  backText: { color: colors.green, fontWeight: '700', fontSize: 14 },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  wsStatus: { color: colors.green, fontSize: 11, fontWeight: '600', marginTop: 2 },
  contactCard: {
    margin: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 6,
  },
  listingTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  shareLabel: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  phoneText: { color: colors.green, fontSize: 16, fontWeight: '800', marginTop: 2 },
  callButton: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callButtonText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  error: {
    color: '#A92827',
    paddingHorizontal: 16,
    paddingBottom: 6,
    fontSize: 13,
    fontWeight: '600',
  },
  messagesContent: { padding: 14, gap: 10, flexGrow: 1 },
  centerBox: {
    flex: 1,
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  muted: { color: colors.muted, fontSize: 12 },
  bubbleWrap: { maxWidth: '82%', gap: 3 },
  bubbleWrapMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  bubbleWrapOther: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  senderName: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  bubble: { borderRadius: 14, paddingHorizontal: 13, paddingVertical: 10 },
  bubbleMine: { backgroundColor: colors.green },
  bubbleOther: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  bubbleTextMine: { color: colors.white, fontSize: 14, lineHeight: 20 },
  bubbleTextOther: { color: colors.ink, fontSize: 14, lineHeight: 20 },
  timeText: { color: colors.muted, fontSize: 10 },
  suggestions:{flexDirection:'row',gap:8,paddingHorizontal:12,flexWrap:'wrap'},
  reply:{backgroundColor:colors.white,borderRadius:14,paddingHorizontal:12,minHeight:44,justifyContent:'center',borderWidth:1,borderColor:colors.line},
  replyText:{fontSize:13,color:colors.green,fontWeight:'600'},
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.ink,
    backgroundColor: colors.paper,
    fontSize: 14,
  },
  sendButton: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.55 },
});
