import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError, request } from '../api/client';
import { ActionButton, colors } from '../listings/ListingControls';

export type Session = { token: string; onExpired: () => void };
export type Screen = Session & { onBack: () => void };
export type Review = { roomRating: number; ownerRating: number; comment: string; createdAt: string };
export const reasons = {
  WRONG_INFO: 'Thông tin sai lệch', SCAM: 'Nghi lừa đảo', UNAVAILABLE: 'Phòng đã cho thuê',
  DUPLICATE: 'Tin trùng lặp', OTHER: 'Lý do khác',
};
export type Reason = keyof typeof reasons;

// Each form is keyed by session and object ID. Ignore late responses after navigating away.
export function useFeedback(token: string | null, onExpired: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<object | null>(null);
  const expire = useRef(onExpired);
  useEffect(() => { expire.current = onExpired; }, [onExpired]);
  useEffect(() => () => { active.current = null; }, [token]);

  const run = useCallback(async <T,>(path: string, accept: (value: T) => void,
    method: 'GET' | 'POST' | 'PATCH' = 'GET', body?: object) => {
    if (active.current) return;
    const job = {};
    active.current = job;
    setBusy(true);
    setError('');
    try {
      const result = await request<T>(path, {
        method,
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (active.current === job) accept(result);
    } catch (failure) {
      if (active.current !== job) return;
      if (token && failure instanceof ApiError && failure.status === 401) expire.current();
      else setError(failure instanceof Error ? failure.message : 'Vui lòng thử lại.');
    } finally {
      if (active.current === job) {
        active.current = null;
        setBusy(false);
      }
    }
  }, [token]);
  return { run, busy, error };
}

export function useItems<T>(path: string, token: string | null, onExpired: () => void) {
  const state = useFeedback(token, onExpired);
  const { run } = state;
  const [items, setItems] = useState<T[] | null>(null);
  const reload = useCallback(() => run<T[]>(path, setItems), [path, run]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, items, setItems, reload };
}

export function useBack(onBack: () => void) {
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);
}

export function Status({ busy, error, reload }: { busy: boolean; error: string; reload?: () => void }) {
  return <>
    {busy && <ActivityIndicator color={colors.green} />}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {reload && <ActionButton label="Tải lại" secondary disabled={busy} onPress={reload} />}
  </>;
}

export function Note({ label, value, change, busy }: {
  label: string; value: string; change: (value: string) => void; busy: boolean;
}) {
  return <View style={s.stack}>
    <Text style={s.text}>{label}</Text>
    <TextInput accessibilityLabel={label} multiline style={s.input} editable={!busy}
      maxLength={1000} value={value} onChangeText={change} placeholder="Nhập nội dung…" placeholderTextColor={colors.muted} />
  </View>;
}

export const s = StyleSheet.create({
  hidden: { display: 'none' },
  page: { flex: 1, backgroundColor: colors.paper },
  content: { padding: 18, gap: 16, paddingBottom: 44 },
  stack: { gap: 10 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  card: { borderRadius: 16, backgroundColor: colors.white, borderColor: colors.line, borderWidth: 1, padding: 15, gap: 12 },
  title: { fontSize: 23, fontWeight: '800', color: colors.ink },
  name: { fontSize: 17, fontWeight: '700', color: colors.ink },
  text: { fontSize: 14, color: colors.ink, lineHeight: 21 },
  badge: { alignSelf: 'flex-start', backgroundColor: colors.greenSoft, color: colors.greenDark,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9, fontWeight: '700' },
  input: { minHeight: 80, padding: 12, borderColor: colors.line, color: colors.ink,
    borderWidth: 1, borderRadius: 10, textAlignVertical: 'top' },
  error: { color: '#9C361E', lineHeight: 20 },
  choice: { minWidth: 40, minHeight: 44, paddingHorizontal: 10, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.subtle },
  selected: { backgroundColor: colors.green },
  selectedText: { color: colors.white, fontWeight: '700' },
});
