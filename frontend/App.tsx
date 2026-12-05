import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_URL = `http://${Platform.OS === 'android' ? '10.0.2.2' : 'localhost'}:8080/api/v1`;
type SavedRoom = {
  id: string;
  title: string;
  provinceCity: string;
  wardCommune: string;
  monthlyRent: number;
  areaM2: number;
  maxOccupants: number;
  photoUrl?: string | null;
};

async function request<T>(path: string, method = 'GET'): Promise<T> {
  const token = await AsyncStorage.getItem('roomforus.accessToken');
  if (!token) {
    throw new Error('Vui lòng đăng nhập để lưu và xem danh sách phòng đã lưu.');
  }
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.message || 'Không thể kết nối máy chủ.');
  }
  return body.data as T;
}

function App() {
  const [tab, setTab] = useState<'search' | 'saved'>('search');
  const [saved, setSaved] = useState(false);
  const [rooms, setRooms] = useState<SavedRoom[]>([]);
  const [availableRooms, setAvailableRooms] = useState<SavedRoom[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<SavedRoom | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const loadSaved = useCallback(async () => {
    setLoading(true);
    try {
      const results = await request<SavedRoom[]>('/saved-listings');
      setRooms(results);
      setSaved(selectedRoom ? results.some(room => room.id === selectedRoom.id) : false);
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Có lỗi xảy ra.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'saved') {
      loadSaved();
    }
  }, [tab, loadSaved]);

  useEffect(() => {
    request<SavedRoom[]>('/listings').then(setAvailableRooms).catch(error => {
      setMessage(error instanceof Error ? error.message : 'Có lỗi xảy ra.');
    });
  }, []);

  useEffect(() => {
    setSaved(selectedRoom ? rooms.some(room => room.id === selectedRoom.id) : false);
  }, [selectedRoom, rooms]);

  const toggleSaved = async () => {
    if (!selectedRoom) {
      return;
    }
    setBusy(true);
    try {
      await request<null>(`/saved-listings/${selectedRoom.id}`, saved ? 'DELETE' : 'PUT');
      setSaved(!saved);
      if (saved) {
        setRooms(current => current.filter(room => room.id !== selectedRoom.id));
      } else {
        setRooms(current => [selectedRoom, ...current.filter(room => room.id !== selectedRoom.id)]);
      }
      setMessage(saved ? 'Đã bỏ lưu phòng.' : 'Đã lưu phòng.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể cập nhật tin đã lưu.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#f5f8f5" />
      <View style={styles.header}>
        <Text style={styles.brand}>⌂ RoomForUs</Text>
        <Text style={styles.headerCaption}>Tìm phòng phù hợp với bạn</Text>
      </View>
      <View style={styles.content}>
        {tab === 'search' ? (
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.eyebrow}>GỢI Ý CHO BẠN</Text>
            <Text style={styles.heading}>Một căn phòng,{ '\n' }một khởi đầu mới.</Text>
            <Text style={styles.subheading}>Khám phá nơi ở phù hợp với bạn và túi tiền.</Text>
            <Text style={styles.eyebrow}>PHÒNG ĐANG HIỂN THỊ</Text>
            {availableRooms.map(room => <RoomCard key={room.id} room={room} onPress={() => { setSelectedRoom(room); setMessage(''); }} />)}
            {!availableRooms.length && <View style={styles.empty}><Text style={styles.muted}>Chưa có phòng đang hiển thị.</Text></View>}
            {selectedRoom && <View style={styles.detail}>
              <Text style={styles.eyebrow}>CHI TIẾT PHÒNG</Text>
              <Text style={styles.title}>{selectedRoom.title}</Text>
              <Text style={styles.muted}>⌖  {selectedRoom.wardCommune}, {selectedRoom.provinceCity}</Text>
              <Text style={styles.price}>{selectedRoom.monthlyRent.toLocaleString('vi-VN')} đ<Text style={styles.muted}> / tháng</Text></Text>
              <View style={styles.facts}>
                <Text style={styles.fact}>{selectedRoom.areaM2} m²</Text>
                <Text style={styles.fact}>Tối đa {selectedRoom.maxOccupants} người</Text>
              </View>
              <TouchableOpacity style={[styles.saveButton, saved && styles.savedButton]} onPress={toggleSaved} disabled={busy}>
                {busy ? <ActivityIndicator color={saved ? '#176b54' : '#fff'} /> : <Text style={[styles.saveText, saved && styles.savedText]}>{saved ? '♥  Đã lưu phòng' : '♡  Lưu phòng'}</Text>}
              </TouchableOpacity>
            </View>}
            {!!message && <Text style={styles.message}>{message}</Text>}
          </ScrollView>
        ) : (
          <View style={styles.savedPage}>
            <Text style={styles.heading}>Góc nhỏ đã lưu</Text>
            <Text style={styles.subheading}>{rooms.length} căn phòng bạn đang cân nhắc</Text>
            {loading ? <ActivityIndicator color="#176b54" style={styles.loader} /> : rooms.length ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                {rooms.map(room => <RoomCard key={room.id} room={room} onPress={() => { setSelectedRoom(room); setTab('search'); }} />)}
              </ScrollView>
            ) : <View style={styles.empty}><Text style={styles.heart}>♡</Text><Text style={styles.title}>Chưa có phòng nào</Text><Text style={styles.muted}>Chạm biểu tượng trái tim để lưu phòng.</Text></View>}
            {!!message && <Text style={styles.message}>{message}</Text>}
          </View>
        )}
      </View>
      <View style={styles.tabbar}>
        <Tab label="⌕" title="Tìm phòng" active={tab === 'search'} onPress={() => setTab('search')} />
        <Tab label="♡" title="Đã lưu" active={tab === 'saved'} onPress={() => setTab('saved')} />
        <Tab label="☷" title="Tin của tôi" active={false} onPress={() => setMessage('')} />
        <Tab label="▦" title="Yêu cầu" active={false} onPress={() => setMessage('')} />
        <Tab label="⚙" title="Cài đặt" active={false} onPress={() => setMessage('')} />
      </View>
    </SafeAreaView>
  );
}

function RoomCard({ room, onPress }: { room: SavedRoom; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.9}>
      {room.photoUrl ? <Image source={{ uri: room.photoUrl }} style={styles.photo} /> : <View style={[styles.photo, styles.photoPlaceholder]}><Text style={styles.muted}>RoomForUs</Text></View>}
      <View style={styles.cardBody}>
        <Text style={styles.price}>{room.monthlyRent.toLocaleString('vi-VN')} đ<Text style={styles.muted}> / tháng</Text></Text>
        <Text style={styles.title}>{room.title}</Text>
        <Text style={styles.muted}>⌖  {room.wardCommune}, {room.provinceCity}</Text>
        <Text style={styles.smallMuted}>{room.areaM2} m²  ·  Tối đa {room.maxOccupants} người  ·  Có nội thất</Text>
      </View>
    </TouchableOpacity>
  );
}

function Tab({ label, title, active, onPress }: { label: string; title: string; active: boolean; onPress: () => void }) {
  return <TouchableOpacity style={styles.tab} onPress={onPress}><Text style={[styles.tabIcon, active && styles.active]}>{label}</Text><Text style={[styles.tabTitle, active && styles.active]}>{title}</Text></TouchableOpacity>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f8f5' },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 18 },
  brand: { color: '#176b54', fontWeight: '800', fontSize: 20 },
  headerCaption: { color: '#7b8d85', fontSize: 12, marginTop: 3 },
  content: { flex: 1, paddingHorizontal: 18 },
  eyebrow: { color: '#75887f', fontSize: 11, fontWeight: '700', marginTop: 5 },
  heading: { color: '#173c32', fontSize: 25, lineHeight: 31, fontWeight: '800', marginTop: 10 },
  subheading: { color: '#809088', fontSize: 13, lineHeight: 19, marginTop: 7, marginBottom: 17 },
  card: { backgroundColor: '#fff', borderRadius: 17, overflow: 'hidden', marginBottom: 16, borderWidth: 1, borderColor: '#e4ebe6' },
  photo: { width: '100%', height: 205, backgroundColor: '#e5ede8' },
  photoPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  cardBody: { padding: 15 },
  price: { color: '#16805e', fontSize: 19, fontWeight: '800', marginVertical: 7 },
  title: { color: '#173c32', fontSize: 17, lineHeight: 23, fontWeight: '700', marginBottom: 6 },
  muted: { color: '#809088', fontSize: 12, lineHeight: 18 },
  smallMuted: { color: '#809088', fontSize: 11, marginTop: 11 },
  detail: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#e4ebe6', padding: 16, marginBottom: 12 },
  facts: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 15, paddingVertical: 11, borderTopWidth: 1, borderTopColor: '#edf1ee' },
  fact: { color: '#52675d', fontSize: 11, fontWeight: '600' },
  saveButton: { height: 48, borderRadius: 11, backgroundColor: '#176b54', alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  savedButton: { backgroundColor: '#eaf4ef', borderWidth: 1, borderColor: '#cfe4d9' },
  saveText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  savedText: { color: '#176b54' },
  savedPage: { flex: 1, paddingTop: 8 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heart: { fontSize: 42, color: '#8ea59b', marginBottom: 12 },
  loader: { marginTop: 45 },
  message: { color: '#176b54', fontSize: 12, marginBottom: 8 },
  tabbar: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 9, paddingBottom: 7, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e7ece8' },
  tab: { alignItems: 'center', minWidth: 55 },
  tabIcon: { color: '#829189', fontSize: 20, height: 23 },
  tabTitle: { color: '#829189', fontSize: 9 },
  active: { color: '#176b54', fontWeight: '800' },
});

export default App;
