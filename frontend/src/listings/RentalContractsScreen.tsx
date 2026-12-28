import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError, request } from '../api/client';
import { ActionButton, colors } from './ListingControls';
import type { Listing } from './api';
import { Incidents } from '../feedback/TenantRentals';
import ContractInvoicesScreen from './ContractInvoicesScreen';
import PaymentSandboxScreen from '../payments/PaymentSandboxScreen';

type Contract = {
  id: string;
  tenantName: string;
  tenantEmail: string;
  startsOn: string;
  monthlyRent: number;
  status: 'ACTIVE' | 'ENDED';
};

export function RentalContractsScreen({
  listing, token, onBack, onExpired,
}: {
  listing: Listing;
  token: string;
  onBack: () => void;
  onExpired: () => void;
}) {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [selected, select] = useState<Contract | null>(null);
  const [invoiceContract, setInvoiceContract] = useState<Contract | null>(null);
  const [paymentContract, setPaymentContract] = useState<Contract | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [email, setEmail] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [rent, setRent] = useState(String(listing.monthlyRent));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const mounted = useRef(false);
  const path = '/me/listings/' + listing.id + '/rental-contracts';

  const run = useCallback(async (action: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'Vui lòng thử lại.');
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [onExpired]);

  const load = useCallback(() => run(async () => {
    const items = await request<Contract[]>(path, { headers: { Authorization: 'Bearer ' + token } });
    if (mounted.current) {
      setContracts(items);
      setLoaded(true);
    }
  }), [path, run, token]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => { mounted.current = false; };
  }, [load]);

  function create() {
    if (!email.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(startsOn) ||
        !/^[1-9]\d{0,13}$/.test(rent)) {
      setError('Nhập email, ngày bắt đầu YYYY-MM-DD và giá thuê nguyên dương.');
      return;
    }
    run(async () => {
      const contract = await request<Contract>(path, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantEmail: email.trim(), startsOn, monthlyRent: Number(rent) }),
      });
      if (mounted.current) {
        setContracts(items => [contract, ...items]);
        setEmail('');
        setStartsOn('');
      }
    });
  }

  function end(contract: Contract) {
    Alert.alert('Kết thúc hợp đồng?', 'Người thuê sẽ được chuyển khỏi danh sách Đang thuê.', [
      { text: 'Quay lại', style: 'cancel' },
      { text: 'Kết thúc', onPress: () => run(async () => {
        const updated = await request<Contract>(path + '/' + contract.id + '/end', {
          method: 'PATCH',
          headers: { Authorization: 'Bearer ' + token },
        });
        if (mounted.current) setContracts(items => items.map(item => item.id === updated.id ? updated : item));
      }) },
    ]);
  }

  const active = contracts.find(item => item.status === 'ACTIVE');
  if (paymentContract) {
    return (
      <PaymentSandboxScreen
        key={paymentContract.id}
        token={token}
        contractId={paymentContract.id}
        title={listing.title + ' · ' + paymentContract.tenantName}
        defaultAmount={paymentContract.monthlyRent}
        ownerMode
        onBack={() => setPaymentContract(null)}
        onExpired={onExpired}
      />
    );
  }
  if (invoiceContract) {
    return (
      <ContractInvoicesScreen
        key={invoiceContract.id}
        token={token}
        contractId={invoiceContract.id}
        title={listing.title + ' · ' + invoiceContract.tenantName}
        defaultRoomRent={invoiceContract.monthlyRent}
        contractStartsOn={invoiceContract.startsOn}
        owner
        active={invoiceContract.status === 'ACTIVE'}
        onBack={() => setInvoiceContract(null)}
        onExpired={onExpired}
      />
    );
  }
  if (selected) return <Incidents key={selected.id} token={token} onExpired={onExpired}
    title={listing.title + ' · ' + selected.tenantName} contract={selected.id}
    active={selected.status === 'ACTIVE'} owner onBack={() => select(null)} />;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ActionButton label="Quay lại tin của tôi" onPress={onBack} disabled={busy} secondary />
      <Text accessibilityRole="header" style={styles.title}>Hợp đồng và người thuê</Text>
      <Text style={styles.text}>{listing.title}</Text>
      {error ? <Text accessibilityRole="alert" style={styles.text}>{error}</Text> : null}
      {busy ? <ActivityIndicator color={colors.green} /> : null}
      {!loaded && !busy ? <ActionButton label="Thử lại" onPress={load} /> : null}
      {loaded && active ? (
        <View style={styles.card}>
          <Text style={styles.section}>Đang thuê</Text>
          <Text style={styles.text}>{active.tenantName} · {active.tenantEmail}</Text>
          <Text style={styles.text}>Từ {active.startsOn} · {active.monthlyRent.toLocaleString('vi-VN')} đ/tháng</Text>
          <ActionButton label="Hóa đơn & điện nước" onPress={() => setInvoiceContract(active)} disabled={busy} />
          <ActionButton label="Xác nhận thanh toán & đặt cọc" onPress={() => setPaymentContract(active)} disabled={busy} secondary />
          <ActionButton label="Xử lý sự cố" onPress={() => select(active)} disabled={busy} secondary />
          <ActionButton label="Kết thúc hợp đồng" onPress={() => end(active)} disabled={busy} secondary />
        </View>
      ) : loaded ? (
        <View style={styles.card}>
          <Text style={styles.section}>Tạo hợp đồng</Text>
          <TextInput accessibilityLabel="Email người thuê" placeholder="Email người thuê"
            style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none"
            keyboardType="email-address" editable={!busy} />
          <TextInput accessibilityLabel="Ngày bắt đầu" placeholder="YYYY-MM-DD" style={styles.input}
            value={startsOn} onChangeText={setStartsOn} editable={!busy} />
          <TextInput accessibilityLabel="Giá thuê mỗi tháng" placeholder="Giá thuê mỗi tháng" style={styles.input}
            value={rent} onChangeText={setRent} keyboardType="number-pad" editable={!busy} />
          <ActionButton label="Lưu hợp đồng" onPress={create} disabled={busy} />
        </View>
      ) : null}
      {contracts.filter(item => item.status === 'ENDED').map(item => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.section}>Đã kết thúc</Text>
          <Text style={styles.text}>{item.tenantName} · Từ {item.startsOn}</Text>
          <Text style={styles.text}>{item.monthlyRent.toLocaleString('vi-VN')} đ/tháng</Text>
          <ActionButton label="Hóa đơn & điện nước" onPress={() => setInvoiceContract(item)} secondary disabled={busy} />
          <ActionButton label="Lịch sử sự cố" onPress={() => select(item)} secondary disabled={busy} />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: 22, gap: 16 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '800' },
  section: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  text: { color: colors.ink },
  card: { padding: 16, gap: 12, borderRadius: 16, backgroundColor: colors.white },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, minHeight: 48, color: colors.ink },
});
