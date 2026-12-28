import { EmptyPanel } from '../ui/Controls';
import { useMemo, useState } from 'react';
import { InvoiceOverview, latestInvoices } from './InvoiceOverview';
import type { Invoice } from '../listings/invoiceApi';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { ActionButton } from '../listings/ListingControls';
import ContractInvoicesScreen from '../listings/ContractInvoicesScreen';
import PaymentSandboxScreen from '../payments/PaymentSandboxScreen';
import { Note, s, Status, useBack, useFeedback, useItems, type Screen, type Session } from './feedback';

type Rental = {
  id: string;
  title: string;
  startsOn: string;
  active: boolean;
  reviewed: boolean;
};
const labels = { NEW: 'Mới', IN_PROGRESS: 'Đang xử lý', RESOLVED: 'Đã xử lý' };
type Incident = { id: string; description: string; status: keyof typeof labels; createdAt: string };

function Stars({
  label,
  value,
  change,
  busy,
}: {
  label: string;
  value: number;
  change: (score: number) => void;
  busy: boolean;
}) {
  return (
    <View style={s.stack}>
      <Text style={s.text}>
        {label} · {value || '–'}/5
      </Text>
      <View style={s.row}>
        {[1, 2, 3, 4, 5].map(score => (
          <Pressable
            key={score}
            accessibilityRole="button"
            accessibilityLabel={label + ' ' + score + ' sao'}
            accessibilityState={{ selected: score === value }}
            disabled={busy}
            style={[s.choice, score <= value && s.selected]}
            onPress={() => change(score)}
          >
            <Text style={[s.name, score <= value && s.selectedText]}>★</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Rating({
  token,
  onExpired,
  contract,
  onDone,
}: Session & { contract: string; onDone: () => void }) {
  const [roomRating, setRoom] = useState(0);
  const [ownerRating, setOwner] = useState(0);
  const [comment, setComment] = useState('');
  const { run, busy, error } = useFeedback(token, onExpired);
  return (
    <View style={s.stack}>
      <Text style={s.text}>
        Mỗi hợp đồng được đánh giá một lần. Nhận xét hiển thị công khai, hãy tránh ghi thông tin cá nhân.
      </Text>
      <Stars label="Phòng" value={roomRating} change={setRoom} busy={busy} />
      <Stars label="Chủ nhà" value={ownerRating} change={setOwner} busy={busy} />
      <Note label="Nhận xét (tùy chọn)" value={comment} change={setComment} busy={busy} />
      <Status busy={busy} error={error} />
      <ActionButton
        label="Gửi đánh giá"
        disabled={busy || !roomRating || !ownerRating}
        onPress={() =>
          run('/rental-contracts/' + contract + '/reviews', onDone, 'POST', {
            roomRating,
            ownerRating,
            comment: comment.trim(),
          })
        }
      />
    </View>
  );
}

export function Incidents({
  token,
  onExpired,
  onBack,
  contract,
  title,
  owner,
  active,
}: Screen & {
  contract: string;
  title: string;
  owner: boolean;
  active: boolean;
}) {
  const path = '/rental-contracts/' + contract + '/incidents';
  const { items, setItems, run, busy, error, reload } = useItems<Incident>(path, token, onExpired);
  const [description, setDescription] = useState('');
  useBack(onBack);

  function send() {
    run<Incident>(
      path,
      result => {
        setItems(previous => [result, ...(previous ?? [])]);
        setDescription('');
      },
      'POST',
      { description: description.trim() },
    );
  }

  function advance(item: Incident) {
    const status = item.status === 'NEW' ? 'IN_PROGRESS' : 'RESOLVED';
    run<Incident>(
      path + '/' + item.id,
      result => {
        setItems(previous => previous?.map(row => (row.id === result.id ? result : row)) ?? null);
      },
      'PATCH',
      { status },
    );
  }

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <ActionButton label="Quay lại hợp đồng" secondary onPress={onBack} />
      <Text accessibilityRole="header" style={s.title}>
        Sự cố phòng thuê
      </Text>
      <Text style={s.name}>{title}</Text>
      {!owner && active && (
        <View style={s.card}>
          <Note label="Mô tả sự cố" value={description} change={setDescription} busy={busy} />
          <ActionButton
            label="Gửi sự cố"
            disabled={!items || busy || !description.trim()}
            onPress={send}
          />
        </View>
      )}
      <Status busy={busy} error={error} reload={reload} />
      {items?.length === 0 && <Text style={s.text}>Chưa có sự cố nào.</Text>}
      {items?.map(item => (
        <View key={item.id} style={s.card}>
          <Text style={s.badge}>{labels[item.status]}</Text>
          <Text style={s.text}>{new Date(item.createdAt).toLocaleString('vi-VN')}</Text>
          <Text style={s.name}>{item.description}</Text>
          {owner && item.status !== 'RESOLVED' && (
            <ActionButton
              disabled={busy}
              label={item.status === 'NEW' ? 'Bắt đầu xử lý' : 'Xác nhận đã xử lý'}
              onPress={() => advance(item)}
            />
          )}
        </View>
      ))}
    </ScrollView>
  );
}

type PaymentTarget = {
  rental: Rental;
  invoiceId?: string;
  defaultAmount?: number;
};

type Props = Screen & { header?: React.ReactNode };

export function TenantRentals(props: Props) {
  return props.header ? <RentalDashboard {...props} /> : <RentalList {...props} />;
}

function RentalDashboard(props: Props) {
  const invoices = useItems<Invoice>('/me/invoices', props.token, props.onExpired);
  const latest = useMemo(() => latestInvoices(invoices.items ?? []), [invoices.items]);
  return (
    <RentalList {...props} bills={latest} invoiceError={invoices.error} refreshBills={invoices.reload} />
  );
}

function RentalList({
  token,
  onBack,
  onExpired,
  header,
  bills,
  invoiceError,
  refreshBills,
}: Props & {
  bills?: Map<string, Invoice>;
  invoiceError?: string;
  refreshBills?: () => void;
}) {
  const { items, busy, error, reload } = useItems<Rental>('/me/rental-contracts', token, onExpired);
  // A successful review is final, even if an earlier refresh finishes later.
  const [submitted, setSubmitted] = useState<string[]>([]);
  const [selected, select] = useState<Rental | null>(null);
  const [invoiceRental, setInvoiceRental] = useState<Rental | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<PaymentTarget | null>(null);
  const [rating, setRating] = useState('');
  useBack(onBack);

  if (paymentTarget) {
    return (
      <PaymentSandboxScreen
        key={`${paymentTarget.rental.id}-${paymentTarget.invoiceId ?? 'default'}`}
        token={token}
        contractId={paymentTarget.rental.id}
        title={paymentTarget.rental.title}
        defaultAmount={paymentTarget.defaultAmount}
        initialInvoiceId={paymentTarget.invoiceId ?? null}
        onBack={() => {
          setPaymentTarget(null);
          refreshBills?.();
        }}
        onExpired={onExpired}
      />
    );
  }
  if (invoiceRental) {
    return (
      <ContractInvoicesScreen
        key={invoiceRental.id}
        token={token}
        contractId={invoiceRental.id}
        title={invoiceRental.title}
        owner={false}
        active={invoiceRental.active}
        onPayInvoice={invoice => {
          const rental = invoiceRental;
          setInvoiceRental(null);
          setPaymentTarget({
            rental,
            invoiceId: invoice.id,
            defaultAmount: invoice.totalAmount,
          });
        }}
        onBack={() => {
          setInvoiceRental(null);
          refreshBills?.();
        }}
        onExpired={onExpired}
      />
    );
  }
  if (selected)
    return (
      <Incidents
        key={selected.id}
        token={token}
        onExpired={onExpired}
        title={selected.title}
        contract={selected.id}
        active={selected.active}
        owner={false}
        onBack={() => select(null)}
      />
    );

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {header ?? (
        <>
          <ActionButton label="Quay lại tài khoản" onPress={onBack} secondary />
          <Text accessibilityRole="header" style={s.title}>
            Hợp đồng của tôi
          </Text>
        </>
      )}
      <Status
        busy={busy}
        error={error}
        reload={() => {
          reload();
          refreshBills?.();
        }}
      />
      {!!invoiceError && (
        <Text accessibilityRole="alert" style={s.error}>
          Chưa tải được tóm tắt hóa đơn. Bạn có thể thử tải lại.
        </Text>
      )}
      {items?.length === 0 && (
        <EmptyPanel
          icon="doc"
          message="Bạn chưa có hợp đồng thuê phòng."
          hint="Khi có hợp đồng, bạn có thể xem hóa đơn, báo sự cố và đánh giá tại đây."
        />
      )}
      {items?.map(item => {
        const bill = bills?.get(item.id);
        return (
          <View key={item.id} style={s.card}>
            <Text style={s.badge}>{item.active ? 'Đang thuê' : 'Đã kết thúc'}</Text>
            <Text style={s.name}>{item.title}</Text>
            <Text style={s.text}>Từ {item.startsOn.split('-').reverse().join('/')}</Text>
            {bill && <InvoiceOverview bill={bill} />}
            <ActionButton label="Xem hóa đơn" secondary onPress={() => setInvoiceRental(item)} />
            {item.active ? (
              <ActionButton
                label="Thanh toán & Đặt cọc (VNPay)"
                onPress={() => setPaymentTarget({ rental: item })}
              />
            ) : null}
            <ActionButton
              label={item.active ? 'Báo và xem sự cố' : 'Lịch sử sự cố'}
              secondary
              onPress={() => select(item)}
            />
            {item.reviewed || submitted.includes(item.id) ? (
              <Text style={s.badge}>Đã đánh giá</Text>
            ) : rating === item.id ? (
              <Rating
                contract={item.id}
                token={token}
                onExpired={onExpired}
                onDone={() => {
                  setSubmitted(previous => [...previous, item.id]);
                  setRating('');
                }}
              />
            ) : (
              <ActionButton label="Đánh giá phòng và chủ nhà" onPress={() => setRating(item.id)} />
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}
