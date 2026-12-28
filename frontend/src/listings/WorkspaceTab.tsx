import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../api/client';
import { TenantRentals } from '../feedback/TenantRentals';
import { Segments, Icon, EmptyPanel } from '../ui/Controls';
import { listingApi, listingImageSource, type Listing } from './api';
import { ActionButton, colors, RoomImage } from './ListingControls';
import MyViewingRequestsScreen from './MyViewingRequestsScreen';
import OwnerListingsScreen from './OwnerListingsScreen';
import ReceivedViewingRequestsScreen from './ReceivedViewingRequestsScreen';

type Session = { token: string; onExpired: () => void };
type Props = Session & {
  calendar: boolean;
  covers?: ReadonlyMap<string, string>;
  onListing?: (id: string, title: string) => void;
  onBack: () => void;
  onChanged: () => void;
  topInset: number;
};

export function WorkspaceTab({
  token,
  onExpired,
  calendar,
  onBack,
  onChanged,
  topInset,
  covers,
  onListing,
}: Props) {
  const [second, setSecond] = useState(!calendar);
  const header = (
    <View style={styles.heading}>
      <View style={styles.line}>
        <Text accessibilityRole="header" style={styles.title}>
          {calendar ? 'Lịch xem' : 'Quản lý'}
        </Text>
        <Icon name={calendar ? 'date' : 'doc'} size={23} />
      </View>
      <Segments
        labels={calendar ? ['Đã gửi', 'Nhận được'] : ['Tôi thuê', 'Tôi cho thuê']}
        second={second}
        onChange={setSecond}
      />
    </View>
  );
  const session = { token, onExpired, header };
  if (calendar && !second)
    return (
      <MyViewingRequestsScreen
        {...session}
        covers={covers}
        onListing={onListing}
        topInset={topInset}
        bottomInset={0}
      />
    );
  return (
    <View style={[styles.page, { paddingTop: topInset }]}>
      {calendar ? (
        <Inbox {...session} />
      ) : second ? (
        <OwnerListingsScreen {...session} onBack={onBack} onPublicListingsChanged={onChanged} />
      ) : (
        <TenantRentals {...session} onBack={onBack} />
      )}
    </View>
  );
}

// Received requests are scoped to one of the owner's listings by the API.
function Inbox({ token, onExpired, header }: Session & { header: React.ReactNode }) {
  const [listing, select] = useState<Listing>();
  const [page, setPage] = useState(0);
  const [attempt, retry] = useState(0);
  const [data, setData] = useState<Awaited<ReturnType<typeof listingApi.mine>>>();
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setError('');
    setData(undefined);
    listingApi
      .mine(token, page)
      .then(result => {
        if (current) setData(result);
      })
      .catch(reason => {
        if (!current) return;
        if (reason instanceof ApiError && reason.status === 401) onExpired();
        else setError('Chưa tải được danh sách phòng.');
      });
    return () => {
      current = false;
    };
  }, [attempt, token, page, onExpired]);
  if (listing)
    return (
      <ReceivedViewingRequestsScreen
        token={token}
        listing={listing}
        onExpired={onExpired}
        onBack={() => select(undefined)}
      />
    );
  const rooms = data?.items.filter(item => item.status !== 'DRAFT');
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {header}
      <Text style={styles.name}>Chọn tin để xem lịch hẹn</Text>
      {error ? (
        <>
          <Text accessibilityRole="alert">{error}</Text>
          <ActionButton label="Thử lại" onPress={() => retry(n => n + 1)} />
        </>
      ) : (
        !data && <ActivityIndicator color={colors.green} />
      )}
      {rooms?.length === 0 && (
        <EmptyPanel
          icon="date"
          message="Không có tin đã đăng trên trang này."
          hint="Chỉ tin đang đăng hoặc đã đóng mới có lịch hẹn."
        />
      )}
      {rooms?.map(room => (
        <Pressable
          key={room.id}
          style={styles.card}
          accessibilityRole="button"
          onPress={() => select(room)}
        >
          <RoomImage
            uri={room.photos[0] && listingImageSource(room.photos[0].imageUrl)}
            style={styles.cover}
          />
          <View style={styles.info}>
            <Text style={styles.name}>{room.title}</Text>
            <Text style={styles.muted}>
              {room.status === 'CLOSED' ? 'Đã đóng' : 'Đang đăng'} · {room.wardCommune}
            </Text>
          </View>
          <Icon name="next" />
        </Pressable>
      ))}
      {data && page + 1 < data.totalPages && (
        <ActionButton label="Trang sau" onPress={() => setPage(page + 1)} />
      )}
      {page > 0 && <ActionButton secondary label="Trang trước" onPress={() => setPage(page - 1)} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.paper },
  heading: { gap: 14, marginBottom: 6 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.ink, fontWeight: '800', fontSize: 27 },
  content: { padding: 18, gap: 12 },
  name: { fontSize: 16, color: colors.ink, fontWeight: '700' },
  muted: { fontSize: 13, color: colors.muted },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  cover: { width: 72, height: 76, borderRadius: 10 },
  info: { flex: 1, gap: 6 },
});
