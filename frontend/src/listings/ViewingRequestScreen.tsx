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
import { listingApi } from './api';
import type { Listing } from './api';
import { viewingApi } from './viewingApi';

export type ViewingListingSummary = Pick<
  Listing,
  | 'id'
  | 'title'
  | 'wardCommune'
  | 'provinceCity'
  | 'maxOccupants'
  | 'petsAllowed'
>;

type Props = {
  token: string;
  onBack: () => void;
  onExpired: () => void;
  initialListing?: ViewingListingSummary;
};

const colors = {
  ink: '#17352D',
  muted: '#546961',
  green: '#146B52',
  soft: '#EAF4ED',
  paper: '#F7F9F6',
  white: '#FFFFFF',
  border: '#DFE7E1',
  error: '#A92827',
};

function localDefaults() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

export function parseLocalViewingDate(
  dateText: string,
  timeText: string,
): Date | null {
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
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59
  ) {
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
  onBack,
  onExpired,
  initialListing,
}: Props) {
  const defaults = useRef(localDefaults()).current;
  const [listingId, setListingId] = useState(initialListing?.id ?? '');
  const [listing, setListing] = useState<ViewingListingSummary | null>(null);
  const [date, setDate] = useState(defaults.date);
  const [time, setTime] = useState(defaults.time);
  const [occupants, setOccupants] = useState('1');
  const [hasPets, setHasPets] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = useRef(false);
  const activeListing = initialListing ?? listing;

  useEffect(() => {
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
  }, [onBack]);

  async function reportFailure(failure: unknown) {
    setNotice('');
    if (failure instanceof ApiError && failure.status === 401) {
      onExpired();
      return;
    }
    setError(failure instanceof Error ? failure.message : 'Vui lòng thử lại.');
  }

  function handleListingIdChange(value: string) {
    setListingId(value);
    if (listing && value.trim() !== listing.id) {
      setListing(null);
      setHasPets(false);
    }
    setError('');
    setNotice('');
  }

  async function loadListing() {
    if (pending.current) return;
    setError('');
    setNotice('');
    const id = listingId.trim();
    if (!id) {
      setError('Nhập mã tin phòng.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setListing(null);
    setHasPets(false);
    try {
      setListing(await listingApi.published(id));
    } catch (failure) {
      await reportFailure(failure);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submit() {
    if (
      pending.current ||
      !activeListing ||
      (!initialListing && listingId.trim() !== activeListing.id)
    ) {
      return;
    }
    setError('');
    setNotice('');
    const count = Number(occupants);
    if (!/^\d+$/.test(occupants) || count < 1) {
      setError('Số người ở phải là số nguyên dương.');
      return;
    }
    if (!activeListing.petsAllowed && hasPets) {
      setError('Tin này không cho phép mang theo thú cưng.');
      return;
    }
    const trimmedDate = date.trim();
    const trimmedTime = time.trim();
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) ||
      !/^\d{2}:\d{2}$/.test(trimmedTime)
    ) {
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
    if (count > activeListing.maxOccupants) {
      setError(
        `Tin này chỉ cho phép tối đa ${activeListing.maxOccupants} người ở.`,
      );
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const saved = await viewingApi.create(token, activeListing.id, {
        preferredAt: preferredAt.toISOString(),
        occupantCount: count,
        hasPets,
        note: note.trim(),
      });
      setNotice(`Yêu cầu đã được gửi với trạng thái ${saved.status}.`);
    } catch (failure) {
      await reportFailure(failure);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.back}>
          <Text style={styles.link}>← Quay lại</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>Yêu cầu xem phòng</Text>

        {!initialListing ? (
          <>
            <View style={styles.field}>
              <Text style={styles.label}>Mã tin công khai</Text>
              <TextInput
                accessibilityLabel="Mã tin công khai"
                value={listingId}
                onChangeText={handleListingIdChange}
                placeholder="Dán mã UUID của tin"
                placeholderTextColor={colors.muted}
                style={styles.input}
                editable={!busy}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tải tin công khai"
              disabled={busy}
              onPress={loadListing}
              style={[styles.action, busy && styles.disabled]}
            >
              {busy && !activeListing ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.actionText}>Tải tin công khai</Text>
              )}
            </Pressable>
          </>
        ) : null}

        {activeListing ? (
          <View style={styles.listing}>
            <Text style={styles.listingTitle}>{activeListing.title}</Text>
            <Text style={styles.description}>
              {activeListing.wardCommune}, {activeListing.provinceCity}
            </Text>
            <Text style={styles.description}>
              Tối đa {activeListing.maxOccupants} người · Thú cưng{' '}
              {activeListing.petsAllowed ? 'được phép' : 'không được phép'}
            </Text>

            <View style={styles.field}>
              <Text style={styles.label}>Ngày xem (YYYY-MM-DD)</Text>
              <TextInput accessibilityLabel="Ngày xem" value={date} onChangeText={setDate} style={styles.input} editable={!busy} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Giờ xem (HH:mm)</Text>
              <TextInput accessibilityLabel="Giờ xem" value={time} onChangeText={setTime} style={styles.input} editable={!busy} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Số người ở</Text>
              <TextInput accessibilityLabel="Số người ở" value={occupants} onChangeText={setOccupants} keyboardType="number-pad" style={styles.input} editable={!busy} />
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
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
            ) : notice ? (
              <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gửi yêu cầu xem"
              disabled={busy}
              onPress={submit}
              style={[styles.action, busy && styles.disabled]}
            >
              {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.actionText}>Gửi yêu cầu xem</Text>}
            </Pressable>
          </View>
        ) : (
          <>
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
            ) : notice ? (
              <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 30 },
  back: { alignSelf: 'flex-start', paddingVertical: 8, marginBottom: 8 },
  link: { color: colors.green, fontWeight: '700', fontSize: 14 },
  title: { color: colors.ink, fontSize: 30, fontWeight: '800', marginBottom: 20 },
  listing: { marginTop: 18, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, padding: 16 },
  listingTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  description: { color: colors.muted, fontSize: 14, marginTop: 6, lineHeight: 20 },
  field: { marginTop: 14 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  input: { minHeight: 52, borderWidth: 1, borderColor: colors.border, borderRadius: 14, color: colors.ink, backgroundColor: colors.white, paddingHorizontal: 15, fontSize: 16 },
  note: { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  action: { minHeight: 54, borderRadius: 14, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  disabled: { opacity: 0.7 },
  actionText: { color: colors.white, fontSize: 16, fontWeight: '700' },
  error: { color: colors.error, marginTop: 12, fontSize: 14 },
  notice: { color: colors.green, marginTop: 12, fontSize: 14 },
});
