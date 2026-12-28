import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Camera, Map, type MapRef, type LngLat } from '@maplibre/maplibre-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, RoomImage } from './ListingControls';
import type { Pin, Point } from './location';
import { localStyle } from './debugHanoi';

type Props = {
  onClose: () => void;
  area?: string;
} & (
  | {
      mode: 'browse';
      pins: Pin[];
      missing: number;
      sample: boolean;
      previous?: { id: string; offline: boolean };
      onOpen: (room: Pin, offline: boolean) => void;
    }
  | {
      mode: 'pick';
      initial?: Point;
      onChoose: (point: Point) => void;
    }
);

const pair = (p: Point): LngLat => [p.longitude, p.latitude];
const price = (p: Pin) => p.monthlyRent.toLocaleString('vi-VN') + ' đ';
const padding = { top: 52, left: 62, bottom: 52, right: 62 };

function viewport(points: Point[], area = '') {
  const xs = points.map(p => p.longitude);
  const ys = points.map(p => p.latitude);
  if (new Set(xs).size > 1 || new Set(ys).size > 1) {
    const bounds: [number, number, number, number] = [
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs),
      Math.max(...ys),
    ];
    return { bounds, padding };
  }
  const center: LngLat = /hà nội|ha noi|hanoi/i.test(area) ? [105.84, 21.028] : [106.7, 10.78];
  return points.length ? { center: pair(points[0]), zoom: 15 } : { center, zoom: 11 };
}

export function RoomMap(props: Props) {
  const [pick, setPick] = useState(props.mode === 'pick' ? props.initial : undefined);
  const [initial] = useState(() =>
    viewport(props.mode === 'browse' ? props.pins : pick ? [pick] : [], props.area),
  );
  const [attempt, setAttempt] = useState(0);
  const previous = props.mode === 'browse' ? props.previous : undefined;
  const [preferLocal, setOffline] = useState(previous?.offline ?? false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const ref = useRef<MapRef>(null);
  const frame = useRef(0);
  const [positions, setPositions] = useState<[number, number][]>([]);
  const pins = props.mode === 'browse' ? props.pins : undefined;
  const [selectedId, select] = useState(previous?.id);
  const selected = pins?.find(room => room.id === selectedId) ?? pins?.[0];
  const project = useCallback(async () => {
    const map = ref.current;
    if (!map) return;
    const id = ++frame.current;
    const points = pins ?? (pick ? [pick] : []);
    try {
      const pixels = await Promise.all(points.map(p => map.project(pair(p))));
      if (id === frame.current) setPositions(pixels);
    } catch {
      if (id === frame.current) setPositions([]);
    }
  }, [pins, pick]);

  useEffect(() => {
    if (status === 'ready') project();
    if (status !== 'loading') return;
    const timer = setTimeout(() => setStatus('error'), 15000);
    return () => clearTimeout(timer);
  }, [status, project]);

  const empty = pins?.length === 0;
  const canUseTile =
    __DEV__ &&
    pins &&
    !empty &&
    pins.every(
      p =>
        p.longitude >= 105.733 && p.longitude <= 105.82 && p.latitude >= 20.962 && p.latitude <= 21.043,
    );
  const offline = Boolean(canUseTile && preferLocal);
  // Only debug builds bundle this one tile. Keep the normal retry outside its bounds.
  useEffect(() => {
    if (status === 'error' && canUseTile && !offline && attempt === 0) {
      setOffline(true);
      setPositions([]);
      setAttempt(1);
      setStatus('loading');
    }
  }, [status, canUseTile, offline, attempt]);
  return (
    <Modal visible onRequestClose={props.onClose} animationType="slide">
      <SafeAreaView style={s.page}>
        <View style={s.header}>
          <Pressable accessibilityRole="button" onPress={props.onClose} hitSlop={8}>
            <Text style={s.action}>‹ {pins ? 'Danh sách' : 'Quay lại'}</Text>
          </Pressable>
          <Text style={s.heading}>{pins ? 'Bản đồ phòng' : 'Chọn vị trí'}</Text>
        </View>
        <Text style={s.note}>
          {props.mode === 'browse'
            ? (props.sample ? 'Dữ liệu mẫu · ' : '') +
              props.pins.length +
              ' phòng có vị trí · ' +
              props.missing +
              ' phòng chưa ghim'
            : 'Phóng to rồi chạm vào bản đồ để đặt hoặc di chuyển ghim.'}
        </Text>
        {empty ? (
          <Text style={s.note}>
            Chưa có phòng nào có tọa độ trong kết quả này. Quay lại danh sách để xem hoặc đổi bộ lọc.
          </Text>
        ) : (
          <View style={s.map}>
            <Map
              key={attempt}
              ref={ref}
              style={StyleSheet.absoluteFill}
              mapStyle={offline ? localStyle : 'https://tiles.openfreemap.org/styles/liberty'}
              onPress={event => {
                if (pins || status !== 'ready') return;
                const [lng, lat] = event.nativeEvent.lngLat;
                setPick({ latitude: +lat.toFixed(6), longitude: +lng.toFixed(6) });
              }}
              onRegionWillChange={() => {
                frame.current++;
                setPositions([]);
              }}
              onRegionDidChange={project}
              onDidFinishLoadingMap={() => setStatus('ready')}
              onDidFailLoadingMap={() => setStatus('error')}
            >
              <Camera initialViewState={initial} maxZoom={19} />
            </Map>
            {status === 'ready' &&
              positions.map(([x, y], i) => {
                if (props.mode === 'pick') {
                  return (
                    <View
                      pointerEvents="none"
                      key="pick"
                      style={[s.dot, { left: x - 10, top: y - 10 }]}
                    />
                  );
                }
                const room = props.pins[i];
                if (!room) return null;
                return (
                  <Pressable
                    key={room.id}
                    accessibilityRole="button"
                    accessibilityLabel={'Ghim ' + room.title}
                    accessibilityState={{ selected: selected?.id === room.id }}
                    style={[s.pin, selected?.id === room.id && s.selected, { left: x - 54, top: y - 21 }]}
                    onPress={() => select(room.id)}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[s.pinText, selected?.id !== room.id && s.action]}
                    >
                      {price(room)}
                    </Text>
                  </Pressable>
                );
              })}
            {status !== 'ready' && (
              <View style={s.message}>
                {status === 'loading' ? (
                  <Text style={s.action}>Đang tải bản đồ…</Text>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setPositions([]);
                      setStatus('loading');
                      setAttempt(n => n + 1);
                    }}
                  >
                    <Text style={s.action}>Không tải được nền bản đồ · Thử lại</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        )}
        {canUseTile && (
          <Pressable
            accessibilityRole="button"
            style={s.row}
            onPress={() => {
              setPositions([]);
              setOffline(!offline);
              setStatus('loading');
              setAttempt(n => n + 1);
            }}
          >
            <Text style={s.action}>
              {offline ? 'Nền Hà Nội cục bộ · Dùng mạng' : 'Dùng nền Hà Nội cục bộ (bản thử)'}
            </Text>
          </Pressable>
        )}
        {!empty && (
          <Text style={s.credit}>OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors</Text>
        )}
        {props.mode === 'pick' ? (
          <Pressable
            disabled={!pick}
            accessibilityRole="button"
            style={s.confirm}
            onPress={() => pick && props.onChoose(pick)}
          >
            <Text style={s.pinText}>{pick ? 'Dùng vị trí này' : 'Chưa đặt ghim'}</Text>
          </Pressable>
        ) : (
          !empty && (
            <ScrollView key={selected?.id} style={s.rooms}>
              {[selected, ...props.pins.filter(room => room.id !== selected?.id)].map(
                room =>
                  room && (
                    <Pressable
                      key={room.id}
                      accessibilityRole="button"
                      accessibilityLabel={'Xem chi tiết ' + room.title}
                      style={[s.preview, room.id === selected?.id && s.outline]}
                      onPress={() => props.onOpen(room, offline)}
                    >
                      <RoomImage style={s.thumb} uri={room.photoUrls[0]} />
                      <View style={s.info}>
                        <Text style={s.roomTitle} numberOfLines={1}>
                          {room.title}
                        </Text>
                        <Text numberOfLines={1} style={s.ward}>
                          {room.wardCommune}
                        </Text>
                        <Text style={s.action}>{price(room)} / tháng</Text>
                      </View>
                    </Pressable>
                  ),
              )}
            </ScrollView>
          )
        )}
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.paper },
  header: {
    flexDirection: 'row',
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
  },
  heading: { fontSize: 19, fontWeight: '800', color: colors.ink },
  action: { color: colors.greenDark, fontWeight: '700' },
  note: { paddingHorizontal: 18, paddingVertical: 12, lineHeight: 20, color: colors.ink },
  map: { flex: 1, overflow: 'hidden', backgroundColor: colors.greenSoft },
  pin: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    width: 108,
    height: 42,
    paddingHorizontal: 6,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.green,
    borderRadius: 15,
  },
  selected: { backgroundColor: colors.green, borderColor: colors.white, zIndex: 2 },
  outline: { borderColor: colors.green },
  preview: {
    padding: 10,
    marginHorizontal: 16,
    marginVertical: 5,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    backgroundColor: colors.white,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  info: { flex: 1, gap: 5 },
  ward: { fontSize: 13, color: colors.muted },
  thumb: { width: 74, height: 74, borderRadius: 12 },
  pinText: { fontWeight: '700', color: colors.white },
  dot: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 3,
    borderColor: colors.white,
    backgroundColor: colors.greenDark,
  },
  credit: { paddingVertical: 6, textAlign: 'center', fontSize: 10, color: colors.ink },
  message: {
    position: 'absolute',
    top: 20,
    alignSelf: 'center',
    padding: 14,
    backgroundColor: colors.white,
    borderRadius: 14,
  },
  confirm: {
    margin: 16,
    padding: 16,
    alignItems: 'center',
    backgroundColor: colors.green,
    borderRadius: 14,
  },
  rooms: { flexGrow: 0, maxHeight: 150 },
  roomTitle: { color: colors.ink, fontWeight: '600' },
  row: { padding: 16, borderTopWidth: 1, borderColor: colors.line, flexDirection: 'row', gap: 8 },
});
