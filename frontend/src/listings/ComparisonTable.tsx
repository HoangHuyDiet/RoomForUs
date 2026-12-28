import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, RoomImage } from './ListingControls';
import type { Listing } from './types';

const rows: { label: string; value: (room: Listing) => string }[] = [
  { label: 'Giá thuê mỗi tháng', value: room => `${room.monthlyRent.toLocaleString('vi-VN')} đ` },
  { label: 'Khu vực', value: room => [room.wardCommune, room.provinceCity].filter(Boolean).join(', ') },
  { label: 'Diện tích', value: room => `${room.areaM2} m²` },
  { label: 'Số người tối đa', value: room => `${room.maxOccupants} người` },
  {
    label: 'Chỗ còn nhận',
    value: room =>
      room.roommateWanted
        ? room.availableSpots == null
          ? 'Chưa rõ'
          : room.availableSpots + ' chỗ'
        : 'Nguyên phòng',
  },
  { label: 'Nội thất', value: room => (room.furnished ? 'Đầy đủ' : 'Cơ bản') },
  { label: 'Thú cưng', value: room => (room.petsAllowed ? 'Cho phép nuôi' : 'Không cho nuôi') },
];

export default function ComparisonTable({
  rooms,
  onOpen,
}: {
  rooms: [Listing, Listing];
  onOpen: (room: Listing) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.content} stickyHeaderIndices={[1]}>
      <View style={styles.columns}>
        {rooms.map(room => (
          <View key={room.id} style={styles.column}>
            <RoomImage uri={room.photoUrls[0]} style={styles.photo} />
          </View>
        ))}
      </View>
      <View>
        <View style={styles.titles}>
          {rooms.map(room => (
            <Text key={room.id} style={styles.title} numberOfLines={3}>
              {room.title}
            </Text>
          ))}
        </View>
      </View>
      <View style={styles.table}>
        {rows.map(({ label, value }, index) => (
          <View
            key={label}
            style={[
              styles.row,
              ['Chỗ còn nhận', 'Thú cưng'].includes(label) &&
                value(rooms[0]) !== value(rooms[1]) &&
                styles.difference,
            ]}
          >
            <Text style={styles.label}>{label}</Text>
            <View style={styles.columns}>
              {rooms.map((room, column) => (
                <Text
                  key={room.id}
                  accessibilityLabel={`${room.title}, ${label}, ${value(room)}`}
                  style={[styles.cell, column === 1 && styles.divider, index === 0 && styles.price]}
                >
                  {value(room)}
                </Text>
              ))}
            </View>
          </View>
        ))}
      </View>
      <View style={styles.columns}>
        {rooms.map(room => (
          <View key={room.id} style={styles.column}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Xem chi tiết ${room.title}`}
              onPress={() => onOpen(room)}
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            >
              <Text style={styles.buttonText}>Xem chi tiết</Text>
            </Pressable>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 12, paddingBottom: 12, gap: 14 },
  columns: { flexDirection: 'row' },
  column: { flex: 1, paddingHorizontal: 5 },
  titles: { flexDirection: 'row', backgroundColor: colors.paper, paddingVertical: 8 },
  photo: { width: '100%', aspectRatio: 1.45, borderRadius: 14 },
  title: {
    flex: 1,
    paddingHorizontal: 5,
    color: colors.ink,
    textAlign: 'center',
    fontWeight: '700',
    fontSize: 16,
  },
  table: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    overflow: 'hidden',
  },
  row: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
    gap: 6,
  },
  difference: { backgroundColor: colors.greenSoft },
  label: { color: '#526860', fontSize: 13, textAlign: 'center' },
  cell: {
    flex: 1,
    paddingHorizontal: 8,
    color: colors.ink,
    textAlign: 'center',
    fontWeight: '600',
    fontSize: 15,
  },
  divider: { borderLeftWidth: 1, borderLeftColor: colors.line },
  price: { color: colors.greenDark, fontSize: 17, fontWeight: '800' },
  button: {
    minHeight: 48,
    justifyContent: 'center',
    padding: 8,
    backgroundColor: colors.green,
    borderRadius: 12,
  },
  pressed: { backgroundColor: colors.greenDark },
  buttonText: { color: colors.white, fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
