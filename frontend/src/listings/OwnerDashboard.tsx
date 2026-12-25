import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { request } from '../api/client';
import { ActionButton, colors } from './ListingControls';

type Summary = { drafts: number; published: number; closed: number };

export function OwnerDashboard({token, onBack}: {token: string; onBack: () => void}) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    request<Summary>('/me/owner-dashboard', {
      headers: { Authorization: 'Bearer ' + token },
    }).then(result => {
      if (active) setSummary(result);
    }).catch(failure => {
      if (active) setError(failure.message);
    });
    return () => { active = false; };
  }, [token, attempt]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>Quản lý cho thuê</Text>
      {summary ? (
        <View style={styles.totalRow}>
          {([
            ['Bản nháp', summary.drafts],
            ['Công khai', summary.published],
            ['Đã đóng', summary.closed],
          ] as const).map(([label, count]) => (
            <View key={label} style={styles.total}>
              <Text style={styles.count}>{count}</Text>
              <Text style={styles.label}>{label}</Text>
            </View>
          ))}
        </View>
      ) : error ? (
        <>
          <Text accessibilityRole="alert" style={styles.label}>{error}</Text>
          <ActionButton label="Thử lại" onPress={() => setAttempt(n => n + 1)} />
        </>
      ) : <ActivityIndicator color={colors.green} />}
      <ActionButton label="Quản lý tin đăng" onPress={onBack} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: 22, gap: 16 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '800' },
  totalRow: { flexDirection: 'row', gap: 8 },
  total: { flex: 1, alignItems: 'center', padding: 10, gap: 4, borderRadius: 12, backgroundColor: colors.greenSoft },
  count: { fontSize: 22, fontWeight: '800', color: colors.greenDark },
  label: { color: colors.ink },
});
