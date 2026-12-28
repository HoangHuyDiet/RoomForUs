import { colors } from '../ui/colors';
import { Sheet, Icon } from '../ui/Controls';
import { RoomImage } from './ListingControls';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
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
import type { Listing } from './api';
import { viewingApi } from './viewingApi';
import type { ViewingRequest } from './viewingApi';

export type ViewingListingSummary = Pick<
  Listing,
  'id' | 'title' | 'wardCommune' | 'provinceCity' | 'maxOccupants' | 'petsAllowed'
> & { photoUrls?: string[]; availableSpots?: number | null; roommateWanted?: boolean };

type Props = {
  token: string;
  listing: ViewingListingSummary;
  onBack: () => void;
  onExpired: () => void;
  onOpenMyRequests?: () => void;
  onOpenSentRequests?: () => void;
  topInset?: number;
  bottomInset?: number;
};

function localDefaults() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

export function parseLocalViewingDate(dateText: string, timeText: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeText);
  if (!dateMatch || !timeMatch) {
    return null;
  }
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null;
  }
  const parsed = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day ||
    parsed.getHours() !== hour ||
    parsed.getMinutes() !== minute
  ) {
    return null;
  }
  return parsed;
}

export default function ViewingRequestScreen({
  token,
  listing,
  onBack,
  onExpired,
  onOpenMyRequests,
  onOpenSentRequests,

  bottomInset = 0,
}: Props) {
  const defaults = useRef(localDefaults()).current;
  const [date, setDate] = useState(defaults.date);
  const [time, setTime] = useState(defaults.time);
  const [occupants, setOccupants] = useState('1');
  const places = listing.roommateWanted
    ? listing.availableSpots ?? listing.maxOccupants
    : listing.maxOccupants;
  const quantity = Number(occupants) || 0;
  const [hasPets, setHasPets] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submittedRequest, setSubmittedRequest] = useState<ViewingRequest | null>(null);
  const pending = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    setSubmittedRequest(null);
    setError('');
    setHasPets(false);
  }, [listing.id]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!pending.current) {
        onBack();
      }
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  async function reportFailure(failure: unknown) {
    if (!mounted.current) {
      return;
    }
    if (failure instanceof ApiError && failure.status === 401) {
      onExpired();
      return;
    }
    setError(failure instanceof Error ? failure.message : 'Vui lòng thử lại.');
  }

  async function submit() {
    if (pending.current || submittedRequest) {
      return;
    }
    setError('');
    const count = Number(occupants);
    if (!/^\d+$/.test(occupants) || count < 1) {
      setError('Số người ở phải là số nguyên dương.');
      return;
    }
    if (!listing.petsAllowed && hasPets) {
      setError('Tin này không cho phép mang theo thú cưng.');
      return;
    }
    const trimmedDate = date.trim();
    const trimmedTime = time.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) || !/^\d{2}:\d{2}$/.test(trimmedTime)) {
      setError('Nhập thời gian theo định dạng YYYY-MM-DD và HH:mm.');
      return;
    }
    const preferredAt = parseLocalViewingDate(trimmedDate, trimmedTime);
    if (!preferredAt) {
      setError('Thời gian xem phòng không hợp lệ.');
      return;
    }
    if (preferredAt.getTime() <= Date.now()) {
      setError('Thời gian xem phòng phải ở trong tương lai.');
      return;
    }
    if (listing.roommateWanted && listing.availableSpots != null && count > listing.availableSpots) {
      setError('Phòng này chỉ còn ' + listing.availableSpots + ' chỗ ở ghép.');
      return;
    }
    if (count > listing.maxOccupants) {
      setError(`Tin này chỉ cho phép tối đa ${listing.maxOccupants} người ở.`);
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const saved = await viewingApi.create(token, listing.id, {
        preferredAt: preferredAt.toISOString(),
        occupantCount: count,
        hasPets,
        note: note.trim(),
      });
      if (!mounted.current) {
        return;
      }
      setSubmittedRequest(saved);
    } catch (failure) {
      await reportFailure(failure);
    } finally {
      pending.current = false;
      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  const primaryOpenAction = onOpenSentRequests
    ? { label: 'Yêu cầu đã gửi', onPress: onOpenSentRequests }
    : onOpenMyRequests
    ? { label: 'Xem yêu cầu của tôi', onPress: onOpenMyRequests }
    : null;

  return (
    <Sheet
      onClose={() => {
        if (!pending.current) onBack();
      }}
    >
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            {
              paddingBottom: Math.max(bottomInset, 16) + 16,
            },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>
              Hẹn xem phòng
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại chi tiết phòng"
              hitSlop={8}
              onPress={() => {
                if (!pending.current) onBack();
              }}
              style={styles.back}
            >
              <Icon name="close" />
            </Pressable>
          </View>

          {submittedRequest ? (
            <View style={styles.listing}>
              <Text style={styles.confirmBadge}>Đã gửi yêu cầu</Text>
              <View style={styles.heading}>
                {listing.photoUrls?.[0] && <RoomImage uri={listing.photoUrls[0]} style={styles.cover} />}
                <Text style={styles.listingTitle}>{listing.title}</Text>
              </View>
              <Text style={styles.description}>
                {listing.wardCommune}, {listing.provinceCity}
              </Text>
              <Text accessibilityRole="alert" style={styles.notice}>
                {`Yêu cầu đã được gửi với trạng thái ${submittedRequest.status}.`}
              </Text>
              <Text style={styles.description}>{`Thời gian hẹn: ${date.trim()} ${time.trim()}`}</Text>
              <Text style={styles.description}>
                {`Số người ở: ${submittedRequest.occupantCount} · Thú cưng: ${
                  submittedRequest.hasPets ? 'Có' : 'Không'
                }`}
              </Text>
              {submittedRequest.note ? (
                <Text style={styles.description}>{`Ghi chú: ${submittedRequest.note}`}</Text>
              ) : null}
              {primaryOpenAction ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={primaryOpenAction.label}
                  onPress={primaryOpenAction.onPress}
                  style={[styles.action, styles.confirmAction]}
                >
                  <Text style={styles.actionText}>{primaryOpenAction.label}</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Quay lại chi tiết phòng"
                onPress={onBack}
                style={[styles.action, primaryOpenAction ? styles.secondaryAction : styles.confirmAction]}
              >
                <Text style={primaryOpenAction ? styles.link : styles.actionText}>
                  Quay lại chi tiết phòng
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.listing}>
              <View style={styles.heading}>
                {listing.photoUrls?.[0] && <RoomImage uri={listing.photoUrls[0]} style={styles.cover} />}
                <Text style={styles.listingTitle}>{listing.title}</Text>
              </View>
              <Text style={styles.description}>
                {listing.wardCommune}, {listing.provinceCity}
              </Text>
              <Text style={styles.description}>
                {listing.roommateWanted && listing.availableSpots != null
                  ? 'Còn ' + listing.availableSpots + ' chỗ ở ghép'
                  : 'Tối đa ' + listing.maxOccupants + ' người'}{' '}
                · Thú cưng {listing.petsAllowed ? 'được phép' : 'không được phép'}
              </Text>

              <View style={styles.heading}>
                <View style={styles.half}>
                  <Text style={styles.label}>Ngày (YYYY-MM-DD)</Text>
                  <TextInput
                    accessibilityLabel="Ngày xem"
                    value={date}
                    onChangeText={setDate}
                    style={styles.input}
                    editable={!busy}
                  />
                </View>
                <View style={styles.half}>
                  <Text style={styles.label}>Giờ (HH:mm)</Text>
                  <TextInput
                    accessibilityLabel="Giờ xem"
                    value={time}
                    onChangeText={setTime}
                    style={styles.input}
                    editable={!busy}
                  />
                </View>
              </View>
              <View style={styles.heading}>
                <Text style={styles.label}>Số người ở</Text>
                <View style={styles.counter}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Giảm số người"
                    disabled={busy || quantity <= 1}
                    onPress={() => setOccupants(String(quantity - 1))}
                    style={styles.step}
                  >
                    <Text style={styles.link}>−</Text>
                  </Pressable>
                  <TextInput
                    accessibilityLabel="Số người ở"
                    value={occupants}
                    onChangeText={setOccupants}
                    keyboardType="number-pad"
                    style={styles.quantity}
                    editable={!busy}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tăng số người"
                    disabled={busy || quantity >= places}
                    onPress={() => setOccupants(String(quantity + 1))}
                    style={styles.step}
                  >
                    <Icon name="plus" size={16} />
                  </Pressable>
                </View>
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.label}>Mang theo thú cưng</Text>
                <Switch
                  accessibilityLabel="Mang theo thú cưng"
                  value={hasPets}
                  onValueChange={setHasPets}
                  disabled={busy}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Ghi chú</Text>
                <TextInput
                  accessibilityLabel="Ghi chú"
                  value={note}
                  onChangeText={setNote}
                  placeholder="Ví dụ: Tôi muốn xem buổi sáng"
                  placeholderTextColor={colors.muted}
                  style={[styles.input, styles.note]}
                  multiline
                  maxLength={1000}
                  editable={!busy}
                />
              </View>
              <Text style={styles.hint}>Bạn có thể nhắn tin sau khi chủ phòng chấp nhận lịch hẹn.</Text>
              {error ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Gửi yêu cầu xem"
                disabled={busy}
                onPress={submit}
                style={[styles.action, busy && styles.disabled]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.actionText}>Gửi yêu cầu xem</Text>
                )}
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  heading: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 8,
  },
  half: { flex: 1, gap: 6 },
  cover: { width: 66, height: 66, borderRadius: 12 },
  content: { paddingHorizontal: 18, paddingBottom: 30 },
  step: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
  },
  quantity: { width: 52, color: colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  counter: { flexDirection: 'row', alignItems: 'center' },
  hint: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    color: colors.greenDark,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 12,
  },
  back: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  link: { color: colors.green, fontWeight: '700', fontSize: 14 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  listing: {
    marginTop: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    padding: 16,
  },
  confirmBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.greenSoft,
    color: colors.green,
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginBottom: 10,
    overflow: 'hidden',
  },
  listingTitle: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '800' },
  description: { color: colors.muted, fontSize: 14, marginTop: 6, lineHeight: 20 },
  field: { marginTop: 14 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    color: colors.ink,
    backgroundColor: colors.white,
    paddingHorizontal: 15,
    fontSize: 16,
  },
  note: { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
  },
  action: {
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  confirmAction: { marginTop: 20 },
  secondaryAction: {
    marginTop: 10,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  disabled: { opacity: 0.7 },
  actionText: { color: colors.white, fontSize: 16, fontWeight: '700' },
  error: { color: colors.error, marginTop: 12, fontSize: 14 },
  notice: { color: colors.green, marginTop: 12, fontSize: 15, fontWeight: '700' },
});
