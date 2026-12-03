import React, {useMemo, useState} from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';

type Room = {
  id: number;
  title: string;
  location: string;
  price: number;
  area: number;
  rating: string;
  image: string;
  tags: string[];
  description: string;
};

const rooms: Room[] = [
  {
    id: 1,
    title: 'Studio ban công, đầy đủ nội thất',
    location: 'Thảo Điền, TP. Thủ Đức',
    price: 6500000,
    area: 32,
    rating: '4.9',
    image: 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=1000&auto=format&fit=crop&q=85',
    tags: ['Đầy đủ nội thất', 'Ban công'],
    description: 'Căn studio sáng thoáng với ban công riêng, nội thất đầy đủ và không gian được chăm chút. Vị trí thuận tiện di chuyển, gần cửa hàng tiện lợi, quán cà phê và tuyến Metro.',
  },
  {
    id: 2,
    title: 'Phòng xinh gần Đại học Văn Lang',
    location: 'Bình Thạnh, TP. Hồ Chí Minh',
    price: 4200000,
    area: 25,
    rating: '4.8',
    image: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1000&auto=format&fit=crop&q=85',
    tags: ['Cửa sổ lớn', 'Giờ giấc tự do'],
    description: 'Phòng rộng rãi, cửa sổ lớn đón nắng tự nhiên. Khu vực an ninh, giờ giấc tự do, chỉ vài phút đến trường và các tiện ích xung quanh.',
  },
  {
    id: 3,
    title: 'Căn hộ mini yên tĩnh, có gác',
    location: 'Phú Nhuận, TP. Hồ Chí Minh',
    price: 5500000,
    area: 30,
    rating: '5.0',
    image: 'https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=1000&auto=format&fit=crop&q=85',
    tags: ['Có gác', 'Bếp riêng'],
    description: 'Căn hộ mini có gác lửng, bếp riêng và nhiều ánh sáng. Hẻm yên tĩnh, thuận tiện đi các quận trung tâm.',
  },
];

const formatPrice = (price: number) => `${(price / 1000000).toLocaleString('vi-VN')} triệu`;

function App() {
  const [screen, setScreen] = useState<'list' | 'filter' | 'detail'>('list');
  const [selectedRoom, setSelectedRoom] = useState<Room>(rooms[0]);
  const [saved, setSaved] = useState<number[]>([]);
  const [selectedArea, setSelectedArea] = useState('Tất cả');
  const [selectedPrice, setSelectedPrice] = useState('Tất cả');
  const [applied, setApplied] = useState(false);
  const [requested, setRequested] = useState(false);

  const visibleRooms = useMemo(() => {
    if (!applied) return rooms;
    return rooms.filter(room => {
      const priceOk = selectedPrice === 'Tất cả' || (selectedPrice === 'Dưới 5 triệu' ? room.price < 5000000 : selectedPrice === '5 – 7 triệu' ? room.price >= 5000000 && room.price <= 7000000 : room.price > 7000000);
      const areaOk = selectedArea === 'Tất cả' || (selectedArea === 'Dưới 25 m²' ? room.area < 25 : selectedArea === '25 – 35 m²' ? room.area >= 25 && room.area <= 35 : room.area > 35);
      return priceOk && areaOk;
    });
  }, [applied, selectedArea, selectedPrice]);

  const toggleSaved = (id: number) => setSaved(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  const openDetail = (room: Room) => { setSelectedRoom(room); setRequested(false); setScreen('detail'); };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" backgroundColor="#F7F9F6" />
        {screen === 'list' && (
          <View style={styles.page}>
            <View style={styles.topBar}>
              <View><Text style={styles.brand}>room<Text style={{color: '#6C8B64'}}>for</Text>us</Text><Text style={styles.eyebrow}>TÌM CHỖ Ở CỦA BẠN</Text></View>
              <Pressable style={styles.avatar}><Text style={styles.avatarText}>A</Text></Pressable>
            </View>
            <View style={styles.searchBox}><Text style={styles.searchIcon}>⌕</Text><View style={{flex: 1}}><Text style={styles.searchMain}>TP. Hồ Chí Minh</Text><Text style={styles.searchSub}>Ngày dọn vào · Bất kỳ</Text></View><Pressable style={styles.filterButton} onPress={() => setScreen('filter')}><Text style={styles.filterIcon}>☷</Text></Pressable></View>
            <View style={styles.headingRow}><View><Text style={styles.heading}>Phòng dành cho bạn</Text><Text style={styles.muted}>{applied ? visibleRooms.length : rooms.length} chỗ ở phù hợp</Text></View><Pressable onPress={() => setScreen('filter')}><Text style={styles.sort}>Bộ lọc  ↗</Text></Pressable></View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
              {visibleRooms.map(room => <RoomCard key={room.id} room={room} saved={saved.includes(room.id)} onSave={() => toggleSaved(room.id)} onPress={() => openDetail(room)} />)}
              {visibleRooms.length === 0 && <View style={styles.empty}><Text style={styles.emptyIcon}>⌂</Text><Text style={styles.heading}>Chưa tìm thấy phòng phù hợp</Text><Text style={styles.muted}>Hãy thử điều chỉnh bộ lọc của bạn nhé.</Text><Pressable style={styles.primaryButton} onPress={() => {setApplied(false); setSelectedArea('Tất cả'); setSelectedPrice('Tất cả');}}><Text style={styles.primaryButtonText}>Xóa bộ lọc</Text></Pressable></View>}
            </ScrollView>
            <BottomNav active="Tìm phòng" />
          </View>
        )}
        {screen === 'filter' && <FilterScreen selectedArea={selectedArea} selectedPrice={selectedPrice} onArea={setSelectedArea} onPrice={setSelectedPrice} onBack={() => setScreen('list')} onReset={() => {setSelectedArea('Tất cả'); setSelectedPrice('Tất cả');}} onApply={() => {setApplied(true); setScreen('list');}} />}
        {screen === 'detail' && <DetailScreen room={selectedRoom} saved={saved.includes(selectedRoom.id)} requested={requested} onBack={() => setScreen('list')} onSave={() => toggleSaved(selectedRoom.id)} onRequest={() => setRequested(true)} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function RoomCard({room, saved, onSave, onPress}: {room: Room; saved: boolean; onSave: () => void; onPress: () => void}) {
  return <View style={styles.card}><Pressable onPress={onPress}><View><Image source={{uri: room.image}} style={styles.cardImage} /><View style={styles.imageBadge}><Text style={styles.badgeText}>✦  ĐƯỢC YÊU THÍCH</Text></View></View></Pressable><Pressable style={styles.heart} onPress={onSave}><Text style={[styles.heartText, saved && styles.heartSelected]}>{saved ? '♥' : '♡'}</Text></Pressable><Pressable style={styles.cardInfo} onPress={onPress}><View style={styles.cardTitleRow}><Text style={styles.cardTitle} numberOfLines={1}>{room.title}</Text><Text style={styles.rating}>★ {room.rating}</Text></View><Text style={styles.muted}>{room.location}</Text><View style={styles.tagRow}>{room.tags.map(tag => <Text key={tag} style={styles.tag}>{tag}</Text>)}</View><View style={styles.cardFooter}><Text style={styles.price}>{formatPrice(room.price)}<Text style={styles.perMonth}> / tháng</Text></Text><Text style={styles.area}>{room.area} m²</Text></View></Pressable></View>;
}

function FilterScreen({selectedArea, selectedPrice, onArea, onPrice, onBack, onReset, onApply}: {selectedArea: string; selectedPrice: string; onArea: (value: string) => void; onPrice: (value: string) => void; onBack: () => void; onReset: () => void; onApply: () => void}) {
  return <View style={styles.page}><View style={styles.screenHeader}><Pressable onPress={onBack} style={styles.backButton}><Text style={styles.backText}>‹</Text></Pressable><Text style={styles.headerTitle}>Bộ lọc</Text><Pressable onPress={onReset}><Text style={styles.reset}>Đặt lại</Text></Pressable></View><ScrollView contentContainerStyle={styles.filterContent} showsVerticalScrollIndicator={false}><Text style={styles.filterTitle}>Tìm căn phòng phù hợp</Text><Text style={styles.filterIntro}>Điều chỉnh tiêu chí để tìm không gian dành riêng cho bạn.</Text><OptionGroup title="Khoảng giá mỗi tháng" options={['Tất cả', 'Dưới 5 triệu', '5 – 7 triệu', 'Trên 7 triệu']} selected={selectedPrice} onSelect={onPrice} /><OptionGroup title="Diện tích phòng" options={['Tất cả', 'Dưới 25 m²', '25 – 35 m²', 'Trên 35 m²']} selected={selectedArea} onSelect={onArea} /><Text style={styles.sectionTitle}>Tiện nghi</Text><View style={styles.checkGrid}><Text style={styles.checkChip}>✓  Đầy đủ nội thất</Text><Text style={styles.checkChip}>＋  Ban công</Text><Text style={styles.checkChip}>＋  Cho nuôi thú cưng</Text><Text style={styles.checkChip}>＋  Có máy giặt</Text></View><Text style={styles.sectionTitle}>Khu vực</Text><View style={styles.locationBox}><Text style={styles.locationPin}>⌖</Text><View><Text style={styles.searchMain}>TP. Hồ Chí Minh</Text><Text style={styles.muted}>Thay đổi khu vực tìm kiếm</Text></View><Text style={styles.locationArrow}>›</Text></View></ScrollView><View style={styles.filterActions}><Text style={styles.muted}>Có 3 phòng phù hợp</Text><Pressable style={styles.primaryButton} onPress={onApply}><Text style={styles.primaryButtonText}>Xem phòng phù hợp  →</Text></Pressable></View></View>;
}

function OptionGroup({title, options, selected, onSelect}: {title: string; options: string[]; selected: string; onSelect: (value: string) => void}) {
  return <View style={styles.optionGroup}><Text style={styles.sectionTitle}>{title}</Text><View style={styles.optionGrid}>{options.map(option => <Pressable key={option} onPress={() => onSelect(option)} style={[styles.option, selected === option && styles.optionActive]}><Text style={[styles.optionText, selected === option && styles.optionTextActive]}>{option}</Text></Pressable>)}</View></View>;
}

function DetailScreen({room, saved, requested, onBack, onSave, onRequest}: {room: Room; saved: boolean; requested: boolean; onBack: () => void; onSave: () => void; onRequest: () => void}) {
  return <View style={styles.page}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom: 28}}><View><Image source={{uri: room.image}} style={styles.detailImage} /><Pressable style={styles.detailBack} onPress={onBack}><Text style={styles.detailBackText}>‹</Text></Pressable><Pressable style={styles.detailHeart} onPress={onSave}><Text style={[styles.heartText, saved && styles.heartSelected]}>{saved ? '♥' : '♡'}</Text></Pressable><View style={styles.photoCount}><Text style={styles.photoCountText}>▣  1 / 8</Text></View></View><View style={styles.detailBody}><Text style={styles.detailKicker}>PHÒNG CHO THUÊ  ·  THẢO ĐIỀN</Text><Text style={styles.detailTitle}>{room.title}</Text><Text style={styles.detailLocation}>⌖  {room.location}</Text><View style={styles.detailMetrics}><Metric icon="⌂" value={`${room.area} m²`} label="Diện tích" /><Metric icon="♙" value="2 người" label="Sức chứa" /><Metric icon="★" value={room.rating} label="Đánh giá" /></View><Text style={styles.sectionTitle}>Về căn phòng này</Text><Text style={styles.description}>{room.description}</Text><Text style={styles.sectionTitle}>Tiện nghi nổi bật</Text><View style={styles.amenities}><Amenity icon="⌂" label="Nội thất đầy đủ" /><Amenity icon="☼" label="Ban công thoáng" /><Amenity icon="⌁" label="Wifi tốc độ cao" /><Amenity icon="◷" label="Giờ giấc tự do" /></View><View style={styles.hostCard}><View style={styles.hostAvatar}><Text style={styles.hostAvatarText}>L</Text></View><View style={{flex: 1}}><Text style={styles.hostName}>Minh Linh</Text><Text style={styles.muted}>Chủ nhà · Phản hồi nhanh</Text></View><Text style={styles.hostVerified}>✓ Đã xác minh</Text></View></View></ScrollView><View style={styles.bookingBar}><View><Text style={styles.price}>{formatPrice(room.price)}<Text style={styles.perMonth}> / tháng</Text></Text><Text style={styles.bookingCaption}>Chưa bao gồm điện, nước</Text></View><Pressable style={[styles.primaryButton, requested && styles.confirmedButton]} onPress={onRequest}><Text style={styles.primaryButtonText}>{requested ? '✓ Đã gửi yêu cầu' : 'Đặt lịch xem phòng'}</Text></Pressable></View></View>;
}

function Metric({icon, value, label}: {icon: string; value: string; label: string}) {return <View style={styles.metric}><Text style={styles.metricIcon}>{icon}</Text><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;}
function Amenity({icon, label}: {icon: string; label: string}) {return <View style={styles.amenity}><Text style={styles.amenityIcon}>{icon}</Text><Text style={styles.amenityLabel}>{label}</Text></View>;}
function BottomNav({active}: {active: string}) {return <View style={styles.bottomNav}><NavItem icon="⌂" label="Khám phá" active={active === 'Tìm phòng'} /><NavItem icon="♡" label="Đã lưu" active={false} /><NavItem icon="▣" label="Tin nhắn" active={false} /><NavItem icon="◉" label="Tài khoản" active={false} /></View>;}
function NavItem({icon, label, active}: {icon: string; label: string; active: boolean}) {return <View style={styles.navItem}><Text style={[styles.navIcon, active && styles.navActive]}>{icon}</Text><Text style={[styles.navLabel, active && styles.navActive]}>{label}</Text></View>;}

const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: '#F7F9F6'}, page: {flex: 1, backgroundColor: '#F7F9F6'}, topBar: {paddingHorizontal: 22, paddingTop: 10, paddingBottom: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, brand: {fontSize: 23, fontWeight: '800', letterSpacing: -1, color: '#1D3127'}, eyebrow: {fontSize: 9, color: '#859187', letterSpacing: 1.5, marginTop: 2}, avatar: {height: 42, width: 42, borderRadius: 22, backgroundColor: '#E1E9DF', alignItems: 'center', justifyContent: 'center'}, avatarText: {color: '#52704D', fontWeight: '700', fontSize: 16}, searchBox: {marginHorizontal: 20, backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E9EDE7', padding: 11, flexDirection: 'row', alignItems: 'center', gap: 12}, searchIcon: {fontSize: 26, color: '#63805A', paddingHorizontal: 5}, searchMain: {fontSize: 14, fontWeight: '700', color: '#28362D'}, searchSub: {fontSize: 11, color: '#8C958D', marginTop: 3}, filterButton: {width: 40, height: 40, borderRadius: 13, backgroundColor: '#EAF0E7', alignItems: 'center', justifyContent: 'center'}, filterIcon: {fontSize: 21, color: '#53744C'}, headingRow: {paddingHorizontal: 22, marginTop: 26, marginBottom: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, heading: {fontSize: 19, fontWeight: '750', color: '#26382D'}, muted: {fontSize: 12, color: '#879188', marginTop: 4}, sort: {color: '#52734C', fontWeight: '700', fontSize: 12}, listContent: {paddingHorizontal: 20, paddingBottom: 20}, card: {backgroundColor: '#FFFFFF', borderRadius: 20, overflow: 'hidden', marginBottom: 17, borderWidth: 1, borderColor: '#EDF0EB'}, cardImage: {width: '100%', height: 184, backgroundColor: '#E5EAE2'}, imageBadge: {position: 'absolute', top: 13, left: 13, backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 20}, badgeText: {fontSize: 9, color: '#50734B', fontWeight: '800', letterSpacing: 0.4}, heart: {position: 'absolute', right: 12, top: 12, width: 36, height: 36, borderRadius: 20, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center'}, heartText: {fontSize: 22, color: '#647067'}, heartSelected: {color: '#D96F63'}, cardInfo: {paddingHorizontal: 15, paddingTop: 12, paddingBottom: 14}, cardTitleRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8}, cardTitle: {flex: 1, fontSize: 14, fontWeight: '700', color: '#2A382F'}, rating: {fontSize: 11, color: '#9B7635', fontWeight: '700'}, tagRow: {flexDirection: 'row', gap: 7, marginTop: 11}, tag: {fontSize: 10, color: '#617260', backgroundColor: '#F0F4EE', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8}, cardFooter: {marginTop: 12, paddingTop: 11, borderTopWidth: 1, borderColor: '#F0F2EF', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, price: {fontSize: 17, color: '#38583A', fontWeight: '800'}, perMonth: {fontSize: 11, color: '#879188', fontWeight: '400'}, area: {fontSize: 12, color: '#778078'}, bottomNav: {height: 62, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', borderTopWidth: 1, borderColor: '#ECF0EA'}, navItem: {alignItems: 'center', gap: 3}, navIcon: {fontSize: 19, color: '#9BA39A'}, navLabel: {fontSize: 9, color: '#9BA39A'}, navActive: {color: '#55774F', fontWeight: '700'}, screenHeader: {height: 56, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: '#E9EDE7'}, backButton: {width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDF2EA'}, backText: {fontSize: 30, color: '#38583A', lineHeight: 32}, headerTitle: {fontSize: 16, fontWeight: '700', color: '#28362D'}, reset: {color: '#62805B', fontWeight: '700', fontSize: 12}, filterContent: {paddingHorizontal: 22, paddingBottom: 25}, filterTitle: {fontSize: 23, fontWeight: '800', color: '#26382D', marginTop: 25}, filterIntro: {fontSize: 13, color: '#879188', lineHeight: 20, marginTop: 7, marginBottom: 22}, optionGroup: {marginBottom: 21}, sectionTitle: {fontSize: 15, fontWeight: '700', color: '#2D3C32', marginTop: 19, marginBottom: 12}, optionGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 9}, option: {width: '48%', borderWidth: 1, borderColor: '#E3E9E0', backgroundColor: '#FFFFFF', borderRadius: 13, paddingHorizontal: 13, paddingVertical: 13}, optionActive: {borderColor: '#63845A', backgroundColor: '#EDF3E9'}, optionText: {color: '#667168', fontSize: 12}, optionTextActive: {color: '#42643E', fontWeight: '700'}, checkGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8}, checkChip: {overflow: 'hidden', fontSize: 11, color: '#60705F', borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5EAE2', paddingHorizontal: 11, paddingVertical: 9}, locationBox: {backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E8EDE6', padding: 14, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 12}, locationPin: {fontSize: 25, color: '#63845A'}, locationArrow: {marginLeft: 'auto', fontSize: 23, color: '#8B958C'}, filterActions: {padding: 17, paddingBottom: 20, borderTopWidth: 1, borderColor: '#E9EDE7', backgroundColor: '#FFFFFF', alignItems: 'center'}, primaryButton: {backgroundColor: '#54764F', paddingHorizontal: 20, paddingVertical: 13, borderRadius: 13, alignItems: 'center', justifyContent: 'center'}, primaryButtonText: {color: '#FFFFFF', fontSize: 12, fontWeight: '700'}, detailImage: {width: '100%', height: 300, backgroundColor: '#E5EAE2'}, detailBack: {position: 'absolute', top: 14, left: 17, width: 40, height: 40, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center'}, detailBackText: {fontSize: 30, color: '#344638', lineHeight: 34}, detailHeart: {position: 'absolute', top: 14, right: 17, width: 40, height: 40, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center'}, photoCount: {position: 'absolute', bottom: 13, right: 17, backgroundColor: 'rgba(30,40,32,0.68)', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 7}, photoCountText: {color: '#FFFFFF', fontSize: 10}, detailBody: {paddingHorizontal: 21, paddingTop: 19}, detailKicker: {fontSize: 9, color: '#6D8766', letterSpacing: 1.1, fontWeight: '700'}, detailTitle: {fontSize: 22, lineHeight: 29, fontWeight: '800', color: '#26382D', marginTop: 8}, detailLocation: {color: '#7D887F', fontSize: 12, marginTop: 8}, detailMetrics: {marginTop: 19, paddingVertical: 15, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E8EDE6', flexDirection: 'row', justifyContent: 'space-around'}, metric: {alignItems: 'center', minWidth: 75}, metricIcon: {fontSize: 18, color: '#67835E'}, metricValue: {fontSize: 12, fontWeight: '700', color: '#334437', marginTop: 5}, metricLabel: {fontSize: 10, color: '#8A948B', marginTop: 3}, description: {fontSize: 13, lineHeight: 21, color: '#69756C'}, amenities: {flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, marginTop: 1}, amenity: {width: '50%', flexDirection: 'row', alignItems: 'center', gap: 9}, amenityIcon: {fontSize: 17, color: '#65805D'}, amenityLabel: {fontSize: 12, color: '#56645A'}, hostCard: {marginTop: 22, borderWidth: 1, borderColor: '#E8EDE6', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10}, hostAvatar: {height: 40, width: 40, borderRadius: 22, backgroundColor: '#E3EBDF', alignItems: 'center', justifyContent: 'center'}, hostAvatarText: {fontSize: 15, fontWeight: '700', color: '#587450'}, hostName: {fontWeight: '700', fontSize: 12, color: '#334437'}, hostVerified: {fontSize: 9, color: '#54784D'}, bookingBar: {paddingHorizontal: 18, paddingVertical: 12, paddingBottom: 18, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: '#E8EDE6', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, bookingCaption: {fontSize: 9, color: '#8A948B', marginTop: 4}, confirmedButton: {backgroundColor: '#416B49'}, empty: {alignItems: 'center', paddingVertical: 60}, emptyIcon: {fontSize: 42, color: '#6F8A68', marginBottom: 10},
});

export default App;
