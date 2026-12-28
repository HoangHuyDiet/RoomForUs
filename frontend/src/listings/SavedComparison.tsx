import {Icon} from '../ui/Controls';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../api/client';
import { ActionButton, colors, RoomImage } from './ListingControls';
import ComparisonTable from './ComparisonTable';
import { publicListingApi } from './publicApi';
import type { Listing, ListingSummary } from './types';

type Comparison =
  | { step: 'select' }
  | { step: 'loading' }
  | { step: 'error' }
  | { step: 'unavailable'; rooms: ListingSummary[] }
  | { step: 'ready'; rooms: [Listing, Listing] };

type Detail = {
  status: 'loading' | 'error' | 'ready';
  room: Listing;
};

function isUnavailable(error: unknown) {
  return error instanceof ApiError && error.status === 404;
}

type Props = {
  listings: ListingSummary[];
  onExit: () => void;
  onUnavailable: (id: string) => void;
  onOpenDetail: () => void;
  renderDetail: (room: Listing, onBack: () => void) => React.ReactNode;
};

export default function SavedComparison({
  listings, onExit, onUnavailable, onOpenDetail, renderDetail,
}: Props) {
  const insets = useSafeAreaInsets();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [limitReached, setLimitReached] = useState(false);
  const [comparison, setComparison] = useState<Comparison>({ step: 'select' });
  const [detail, setDetail] = useState<Detail | null>(null);
  const sequence = useRef(0);

  // Keep tap order even when the saved list is sorted differently.
  const selected = selectedIds
    .map(id => listings.find(room => room.id === id))
    .filter((room): room is ListingSummary => !!room);

  useEffect(() => () => { sequence.current += 1; }, []);

  function back() {
    sequence.current += 1;
    if (detail) {
      setDetail(null);
    } else if (comparison.step === 'select') {
      onExit();
    } else {
      setComparison({ step: 'select' });
      setLimitReached(false);
    }
    return true;
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => subscription.remove();
  });

  function toggle(id: string) {
    const ids = selected.map(room => room.id);
    setLimitReached(false);
    if (ids.includes(id)) {
      setSelectedIds(ids.filter(current => current !== id));
    } else if (ids.length === 2) {
      setLimitReached(true);
    } else {
      setSelectedIds([...ids, id]);
    }
  }

  function showUnavailable(rooms: ListingSummary[]) {
    const closedIds = new Set(rooms.map(room => room.id));
    closedIds.forEach(onUnavailable);
    setSelectedIds(ids => ids.filter(id => !closedIds.has(id)));
    setDetail(null);
    setComparison({ step: 'unavailable', rooms });
  }

  async function compare() {
    if (selected.length !== 2) return;
    const request = ++sequence.current;
    setComparison({ step: 'loading' });
    const results = await Promise.allSettled(selected.map(room => publicListingApi.detail(room.id)));
    if (request !== sequence.current) return;

    const closed = selected.filter((_, index) => {
      const result = results[index];
      return result.status === 'rejected' && isUnavailable(result.reason);
    });
    if (closed.length) {
      showUnavailable(closed);
    } else if (results[0].status === 'fulfilled' && results[1].status === 'fulfilled') {
      setComparison({ step: 'ready', rooms: [results[0].value, results[1].value] });
    } else {
      setComparison({ step: 'error' });
    }
  }

  async function openDetail(room: Listing) {
    if (comparison.step !== 'ready') return;
    const request = ++sequence.current;
    setDetail({ status: 'loading', room });
    try {
      const fresh = await publicListingApi.detail(room.id);
      if (request !== sequence.current) return;
      const [left, right] = comparison.rooms;
      setComparison({
        step: 'ready',
        rooms: left.id === room.id ? [fresh, right] : [left, fresh],
      });
      onOpenDetail();
      setDetail({ status: 'ready', room: fresh });
    } catch (error) {
      if (request !== sequence.current) return;
      if (isUnavailable(error)) showUnavailable([room]);
      else setDetail({ status: 'error', room });
    }
  }

  if (detail?.status === 'ready') return renderDetail(detail.room, back);

  const picking = comparison.step === 'select';
  const backLabel = picking ? 'Quay lại Đã lưu' : 'Quay lại chọn phòng';
  return (
    <View style={[styles.page, { paddingTop: insets.top, paddingBottom: Math.max(12, insets.bottom) }]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={detail ? 'Quay lại so sánh' : backLabel}
          onPress={back}
          style={styles.back}
        >
          <Icon name="back" />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          {detail ? 'Chi tiết phòng' : picking ? 'Chọn phòng để so sánh' : 'So sánh phòng'}
        </Text>
      </View>

      {picking && (
        <>
          <FlatList
            data={listings}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.list}
            ListHeaderComponent={listings.length < 2 ? (
              <Text style={styles.note}>Bạn cần lưu ít nhất hai phòng để so sánh.</Text>
            ) : undefined}
            renderItem={({ item }) => {
              const position = selected.findIndex(room => room.id === item.id);
              const checked = position >= 0;
              return (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={item.title}
                  accessibilityState={{ checked }}
                  onPress={() => toggle(item.id)}
                  style={({ pressed }) => [styles.option, checked && styles.chosen, pressed && styles.pressed]}
                >
                  <RoomImage uri={item.photoUrls[0]} style={styles.thumbnail} />
                  <View style={styles.info}>
                    <Text style={styles.name} numberOfLines={2}>{item.title}</Text>
                    <Text style={styles.price}>{item.monthlyRent.toLocaleString('vi-VN')} đ/tháng</Text>
                    <Text style={styles.location} numberOfLines={2}>{item.wardCommune}</Text>
                    {item.roommateWanted && item.availableSpots != null && <Text style={styles.price}>Còn {item.availableSpots} chỗ</Text>}
                  </View>
                  <View style={[styles.badge, checked && styles.checked]}>
                    {checked && <Text style={styles.number}>{position + 1}</Text>}
                  </View>
                </Pressable>
              );
            }}
          />
          <View style={styles.footer}>
            {limitReached && <Text accessibilityRole="alert" style={styles.warning}>Chỉ được chọn 2 phòng. Hãy bỏ chọn một phòng trước.</Text>}
            <View style={styles.actions}>
              <Text accessibilityLiveRegion="polite" style={styles.count}>{`Đã chọn ${selected.length}/2`}</Text>
              <ActionButton label="So sánh" disabled={selected.length !== 2} onPress={compare} />
            </View>
          </View>
        </>
      )}
      {(comparison.step === 'loading' || detail?.status === 'loading') && (
        <View style={styles.status}>
          <ActivityIndicator color={colors.green} />
          <Text style={styles.note}>{detail ? 'Đang tải chi tiết phòng...' : 'Đang tải thông tin hai phòng...'}</Text>
        </View>
      )}
      {(comparison.step === 'error' || detail?.status === 'error') && (
        <View style={styles.status}>
          <Text accessibilityRole="alert" style={styles.note}>Chưa tải được thông tin phòng. Hãy kiểm tra kết nối và thử lại.</Text>
          <ActionButton label="Thử lại" onPress={detail ? () => openDetail(detail.room) : compare} />
        </View>
      )}
      {comparison.step === 'unavailable' && (
        <View style={styles.status}>
          {comparison.rooms.map(room => (
            <Text key={room.id} accessibilityRole="alert" style={styles.note}>{`“${room.title}” không còn khả dụng.`}</Text>
          ))}
          <ActionButton label="Chọn phòng khác" onPress={back} />
        </View>
      )}
      {comparison.step === 'ready' && !detail && (
        <ComparisonTable rooms={comparison.rooms} onOpen={openDetail} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.paper },
  header: { flexDirection: 'row', alignItems: 'center', paddingRight: 16, paddingVertical: 6 },
  back: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 20, fontWeight: '800', color: colors.ink },
  list: { padding: 16, gap: 12 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white, padding: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.line },
  chosen: { borderColor: colors.green, backgroundColor: colors.greenSoft },
  pressed: { opacity: 0.8 },
  thumbnail: { width: 84, height: 84, borderRadius: 10 },
  info: { flex: 1, gap: 4 },
  name: { fontWeight: '700', fontSize: 16, color: colors.ink },
  price: { color: colors.greenDark, fontSize: 14, fontWeight: '700' },
  location: { color: '#526860', fontSize: 13 },
  badge: { width: 28, height: 28, borderWidth: 1, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  checked: { backgroundColor: colors.green, borderColor: colors.green },
  number: { color: colors.white, fontWeight: '800' },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopColor: colors.line, borderTopWidth: 1, gap: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  count: { flexShrink: 1, color: colors.ink, fontSize: 16, fontWeight: '700' },
  status: { flex: 1, padding: 24, gap: 16, justifyContent: 'center', alignItems: 'center' },
  note: { color: colors.ink, textAlign: 'center', fontSize: 16, lineHeight: 24 },
  warning: { color: '#88490A', fontSize: 14 },
});
