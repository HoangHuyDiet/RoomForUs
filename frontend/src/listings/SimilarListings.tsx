import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, RoomImage } from './ListingControls';
import { publicListingApi } from './publicApi';
import type { Listing } from './types';

export function SimilarListings({ room, onOpen }: { room: Listing; onOpen: (item: Listing) => void }) {
  const [items, setItems] = useState<Listing[]>([]);
  useEffect(() => {
    let current = true;
    publicListingApi.similar(room).then(
      rows => { if (current) setItems(rows); },
      () => { if (current) setItems([]); },
    );
    return () => { current = false; };
  }, [room]);
  if (!items.length) return null;
  return <View style={s.stack}>
    <Text accessibilityRole="header" style={s.title}>Phòng tương tự</Text>
    <Text style={s.text}>Cùng khu vực · Ưu tiên giá gần nhất</Text>
    {items.map(item => (
      <Pressable key={item.id} accessibilityRole="button" onPress={() => onOpen(item)} style={s.card}>
        <RoomImage uri={item.photoUrls[0]} style={s.photo} />
        <View style={s.info}>
          <Text style={s.name} numberOfLines={2}>{item.title}</Text>
          <Text style={s.price}>{item.monthlyRent.toLocaleString('vi-VN')} đ/tháng</Text>
          <Text style={s.text}>{item.areaM2} m² · {item.maxOccupants} người</Text>
        </View>
      </Pressable>
    ))}
  </View>;
}

const s = StyleSheet.create({
  stack: { gap: 10, marginTop: 12 },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink },
  text: { color: colors.ink, fontSize: 13 },
  card: { flexDirection: 'row', padding: 10, borderRadius: 14, gap: 12, alignItems: 'center',
    backgroundColor: colors.white, borderColor: colors.line, borderWidth: 1 },
  photo: { width: 96, height: 88, borderRadius: 10 },
  info: { flex: 1, gap: 5 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink },
  price: { color: colors.greenDark, fontWeight: '700' },
});
