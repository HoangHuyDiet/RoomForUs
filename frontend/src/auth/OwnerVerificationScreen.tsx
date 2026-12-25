import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError, request } from '../api/client';
import { ActionButton, colors } from '../listings/ListingControls';
import { ReportQueue } from '../feedback/ListingFeedback';

type Profile = { status: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED'; reviewer: boolean };
type Applicant = { id: string; name: string; note: string };
type Decision = 'VERIFIED' | 'REJECTED';
const profilePath = '/me/owner-verification';
const reviewPath = '/owner-verification/reviews';
const statusLabels = {
  NOT_SUBMITTED: 'Chưa gửi yêu cầu',
  PENDING: 'Đang chờ duyệt',
  VERIFIED: 'Đã xác minh',
  REJECTED: 'Đã từ chối',
};

export function OwnerVerificationScreen({
  token, onBack, onExpired,
}: {
  token: string;
  onBack: () => void;
  onExpired: () => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [reports, setReports] = useState(false);
  const [pending, setPending] = useState<Applicant[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const mounted = useRef(false);

  const run = useCallback(async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'Vui lòng thử lại.');
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [onExpired]);

  const load = useCallback(() => run(async () => {
    const headers = { Authorization: 'Bearer ' + token };
    const profileResult = await request<Profile>(profilePath, { headers });
    if (!mounted.current) return;
    setProfile(profileResult);
    const waiting = profileResult.reviewer ? await request<Applicant[]>(reviewPath, { headers }) : [];
    if (mounted.current) {
      setPending(waiting);
    }
  }), [run, token]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => { mounted.current = false; };
  }, [load]);

  function back() {
    if (!running.current) onBack();
    return true;
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  });

  function submit() {
    if (!note.trim()) {
      setError('Nhập mô tả để người duyệt có thể kiểm tra.');
      return;
    }
    run(async () => {
      const saved = await request<Profile>(profilePath, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: note.trim() }),
      });
      if (mounted.current) {
        setProfile(saved);
        setNote('');
      }
    });
  }

  function decide(applicant: Applicant, decision: Decision) {
    run(async () => {
      const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
      await request<null>(reviewPath + '/' + applicant.id, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ decision }),
      });
      if (mounted.current) setPending(items => items.filter(item => item.id !== applicant.id));
      const waiting = await request<Applicant[]>(reviewPath, { headers });
      if (mounted.current) setPending(waiting);
    });
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ActionButton label="Quay lại tài khoản" onPress={back} disabled={busy} secondary />
      <Text accessibilityRole="header" style={styles.title}>{profile?.reviewer ? 'Duyệt xác minh' : 'Xác minh chủ nhà'}</Text>
      {busy ? <ActivityIndicator color={colors.green} /> : null}
      {error ? <Text accessibilityRole="alert" style={styles.text}>{error}</Text> : null}
      {error ? <ActionButton label="Tải lại trạng thái" onPress={load} disabled={busy} secondary /> : null}
      {profile?.reviewer ? (
        <>
          <ActionButton label={reports ? 'Thu gọn báo cáo tin' : 'Duyệt báo cáo tin'} secondary
            onPress={() => setReports(value => !value)} />
          {reports && <ReportQueue token={token} onExpired={onExpired} />}
          <Text style={styles.name}>Yêu cầu xác minh chủ nhà</Text>
          {pending.length === 0 ? <Text style={styles.text}>Chưa có yêu cầu chờ duyệt.</Text> : null}
          {pending.map(applicant => (
            <View key={applicant.id} style={styles.card}>
              <Text style={styles.name}>{applicant.name}</Text>
              <Text style={styles.text}>{applicant.note}</Text>
              <ActionButton label={'Duyệt ' + applicant.name} onPress={() => decide(applicant, 'VERIFIED')} disabled={busy} />
              <ActionButton label={'Từ chối ' + applicant.name} onPress={() => decide(applicant, 'REJECTED')} disabled={busy} secondary />
            </View>
          ))}
        </>
      ) : profile ? (
        <View style={styles.card}>
          <Text style={styles.name}>{statusLabels[profile.status]}</Text>
          {profile.status === 'NOT_SUBMITTED' || profile.status === 'REJECTED' ? (
            <>
              <TextInput accessibilityLabel="Mô tả xác minh" placeholder="Mô tả quyền quản lý phòng"
                maxLength={500} multiline style={styles.input} value={note} onChangeText={setNote} editable={!busy} />
              <ActionButton label="Gửi yêu cầu xác minh" onPress={submit} disabled={busy} />
            </>
          ) : <ActionButton label="Tải lại" onPress={load} disabled={busy} secondary />}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: 22, gap: 16 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '800' },
  name: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  text: { color: colors.ink },
  card: { borderRadius: 14, backgroundColor: colors.white, padding: 16, gap: 12 },
  input: { borderColor: colors.line, borderWidth: 1, borderRadius: 10, padding: 12, color: colors.ink },
});
