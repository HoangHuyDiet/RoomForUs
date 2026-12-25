import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ActionButton } from '../listings/ListingControls';
import { Note, reasons, s, Status, useFeedback, useItems, type Reason, type Review, type Session } from './feedback';

function Reviews({ listing }: { listing: string }) {
  const { items, busy, error, reload } = useItems<Review>('/listings/' + listing + '/reviews', null, () => {});
  return <View style={s.stack}>
    <Status busy={busy} error={error} reload={error ? reload : undefined} />
    {items?.length === 0 && <Text style={s.text}>Chưa có đánh giá từ người thuê.</Text>}
    {items?.map((item, index) => <View key={item.createdAt + index} style={s.card}>
      <Text style={s.badge}>Phòng {item.roomRating}/5 · Chủ nhà {item.ownerRating}/5</Text>
      {!!item.comment && <Text style={s.text}>{item.comment}</Text>}
      <Text style={s.text}>Người thuê · {new Date(item.createdAt).toLocaleDateString('vi-VN')}</Text>
    </View>)}
  </View>;
}

function ReportForm({ listing, token, onExpired }: Session & { listing: string }) {
  const [reason, setReason] = useState<Reason | null>(null);
  const [description, setDescription] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const { run, error, busy } = useFeedback(token, onExpired);
  if (submitted) return <Text style={s.badge}>Đã gửi báo cáo · Chờ xử lý</Text>;
  return <View style={s.card}>
    <Text style={s.name}>Lý do báo cáo</Text>
    <View style={s.row}>
      {(Object.keys(reasons) as Reason[]).map(code => (
        <Pressable accessibilityRole="radio" key={code} accessibilityLabel={reasons[code]}
          accessibilityState={{ checked: reason === code }} disabled={busy}
          onPress={() => setReason(code)} style={[s.choice, reason === code && s.selected]}>
          <Text style={[s.text, reason === code && s.selectedText]}>{reasons[code]}</Text>
        </Pressable>
      ))}
    </View>
    <Note label={reason === 'OTHER' ? 'Mô tả lý do' : 'Mô tả thêm (tùy chọn)'}
      change={setDescription} value={description} busy={busy} />
    <Status busy={busy} error={error} />
    <ActionButton label="Gửi báo cáo" disabled={busy || !reason || (reason === 'OTHER' && !description.trim())}
      onPress={() => run('/listings/' + listing + '/reports', () => setSubmitted(true),
        'POST', { reason, description: description.trim() })} />
  </View>;
}

export function ListingFeedback({ listing, token, onExpired, onSignIn }: {
  listing: string; token: string | null; onExpired: () => void; onSignIn: () => void;
}) {
  const [read, setRead] = useState(false);
  const [report, setReport] = useState(false);
  return <View style={s.stack}>
    <ActionButton label={read ? 'Thu gọn đánh giá' : 'Xem đánh giá từ người thuê'}
      secondary onPress={() => setRead(!read)} />
    {read && <Reviews listing={listing} />}
    <ActionButton label={report ? 'Thu gọn báo cáo' : 'Báo cáo tin đăng'}
      secondary onPress={() => token ? setReport(!report) : onSignIn()} />
    {token && <View style={!report && s.hidden}>
      <ReportForm listing={listing} token={token} onExpired={onExpired} />
    </View>}
  </View>;
}

type Report = { id: string; listingId: string; title: string; address: string; reason: Reason;
  description: string; createdAt: string };

export function ReportQueue({ token, onExpired }: Session) {
  const path = '/listing-reports';
  const { run, items, setItems, error, busy, reload } = useItems<Report>(path, token, onExpired);
  const [notice, setNotice] = useState('');
  async function decide(item: Report, status: 'RESOLVED' | 'DISMISSED') {
    setNotice('');
    let loadNext = false;
    await run(path + '/' + item.id, () => {
      const remaining = items?.filter(row => row.id !== item.id) ?? [];
      loadNext = remaining.length === 0;
      // Only an empty GET response confirms the entire queue is empty.
      setItems(loadNext ? null : remaining);
      setNotice((status === 'RESOLVED' ? 'Đã xử lý · ' : 'Đã bác báo cáo · ') + item.title);
    }, 'PATCH', { status });
    if (loadNext) await reload();
  }
  return <View style={s.stack}>
    <Text style={s.name}>Báo cáo tin chờ xử lý</Text>
    <Text style={s.text}>Quyết định chỉ cập nhật báo cáo. Trạng thái tin đăng được giữ nguyên.</Text>
    <Status busy={busy} error={error} reload={reload} />
    {!!notice && <Text style={s.badge}>{notice}</Text>}
    {items?.length === 0 && <Text style={s.text}>Không có báo cáo chờ xử lý.</Text>}
    {items?.map(row => <View key={row.id} style={s.card}>
      <Text style={s.badge}>{reasons[row.reason]}</Text>
      <Text style={s.name}>{row.title}</Text>
      <Text style={s.text}>{row.address}</Text>
      <Text selectable style={s.text}>Mã tin {row.listingId}</Text>
      {!!row.description && <Text style={s.text}>{row.description}</Text>}
      <Text style={s.text}>{new Date(row.createdAt).toLocaleString('vi-VN')}</Text>
      <ActionButton label="Đánh dấu đã xử lý" onPress={() => decide(row, 'RESOLVED')} disabled={busy} />
      <ActionButton label="Bác báo cáo" onPress={() => decide(row, 'DISMISSED')} disabled={busy} secondary />
    </View>)}
  </View>;
}
