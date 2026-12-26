import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../api/client';
import AuthScreen from '../auth/AuthScreen';
import { ListingFeedback } from '../feedback/ListingFeedback';
import { authSessionStorage } from '../auth/sessionStorage';
import OwnerListingsScreen from './OwnerListingsScreen';
import { useSavedListings } from './useSavedListings';
import { RoomMap } from './RoomMap';
import { located, withinRadius, type Pin } from './location';
import { useNearby } from './useNearby';
import { ActionButton, colors, RoomImage } from './ListingControls';
import SavedComparison from './SavedComparison';
import { SimilarListings } from './SimilarListings';
import { publicListingApi } from './publicApi';
import { SAMPLE_LISTINGS } from './sampleListings';
import MyViewingRequestsScreen from './MyViewingRequestsScreen';
import ViewingRequestScreen from './ViewingRequestScreen';
import {
  EMPTY_FILTERS,
  filterListings,
  formatPriceInput,
  parsePrice,
  type Listing,
  type ListingSummary,
  type ListingFilters,
} from './types';

type Screen = 'list' | 'filters' | 'detail' | 'unavailable' | 'saved' | 'comparison' | 'requests' | 'owner' | 'account' | 'viewingRequest';
type DataSource = 'loading' | 'api' | 'sample';

const SESSION_EXPIRED_NOTICE = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';

function money(value: number) {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions.toFixed(0) : millions.toFixed(1).replace('.', ',')} triệu`;
  }
  return `${value.toLocaleString('vi-VN')} đ`;
}

function availabilityLabel(listing: ListingSummary) {
  if (!listing.roommateWanted) return 'Còn phòng';
  if (listing.availableSpots == null) return 'Ở ghép';
  return listing.availableSpots > 0 ? `Ở ghép · Còn ${listing.availableSpots} chỗ` : 'Ở ghép · Hết chỗ';
}

function RoomCard({
  listing,
  onPress,
  saved = false,
  saving = false,
  onToggleSave,
}: {
  listing: ListingSummary;
  onPress: () => void;
  saved?: boolean;
  saving?: boolean;
  onToggleSave?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mở chi tiết ${listing.title}, giá ${money(listing.monthlyRent)}`}
      onPress={onPress}
      style={({ pressed }) => [styles.roomCard, pressed && styles.pressed]}
    >
      <View style={styles.cardPhotoWrap}>
        <RoomImage uri={listing.photoUrls[0]} style={styles.cardPhoto} />
        {onToggleSave ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Bỏ lưu phòng' : 'Lưu phòng'}
            accessibilityState={{ selected: saved, disabled: saving }}
            disabled={saving}
            onPress={event => { event.stopPropagation(); onToggleSave(); }}
            style={styles.saveIconButton}
          >
            {saving ? <ActivityIndicator size="small" color={colors.green} /> : (
              <Text style={[styles.saveIcon, saved && styles.saveIconSelected]}>{saved ? '♥' : '♡'}</Text>
            )}
          </Pressable>
        ) : null}
        <View style={styles.photoBadge}><Text style={styles.photoBadgeText}>{availabilityLabel(listing)}</Text></View>
      </View>
      <View style={styles.cardBody}>
        <View style={styles.priceRow}>
          <Text style={styles.cardPrice}>{money(listing.monthlyRent)}</Text>
          <Text style={styles.perMonth}>/ tháng</Text>
        </View>
        <Text numberOfLines={1} style={styles.cardTitle}>{listing.title}</Text>
        <Text numberOfLines={1} style={styles.addressLine}>{listing.wardCommune}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.metaText}>{listing.areaM2} m²</Text>
          <Text style={styles.metaDot}>•</Text>
          <Text style={styles.metaText}>Tối đa {listing.maxOccupants} người</Text>
          {'petsAllowed' in listing ? <>
            <Text style={styles.metaDot}>•</Text>
            <Text style={styles.metaText}>{listing.petsAllowed ? 'Cho nuôi thú cưng' : 'Không thú cưng'}</Text>
          </> : null}
        </View>
      </View>
    </Pressable>
  );
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, selected && styles.choiceSelected, pressed && styles.pressed]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function PriceField({
  label,
  value,
  onChangeText,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
}) {
  return (
    <View style={styles.priceFieldWrap}>
      <Text style={styles.fieldCaption}>{label}</Text>
      <TextInput
        accessibilityLabel={label === 'Từ' ? 'Giá tối thiểu' : 'Giá tối đa'}
        keyboardType="number-pad"
        placeholder="Không giới hạn"
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={text => onChangeText(formatPriceInput(text))}
        style={styles.priceInput}
      />
    </View>
  );
}

function ListingAppContent() {
  const insets = useSafeAreaInsets();
  const [screen, setScreen] = useState<Screen>('list');
  const [detailReturnScreen, setDetailReturnScreen] = useState<'list' | 'saved'>('list');
  const [filters, setFilters] = useState<ListingFilters>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<ListingFilters>(EMPTY_FILTERS);
  const [searchText, setSearchText] = useState('');
  const [allListings, setListings] = useState<Listing[]>([]);
  const [mapOpen, setMapOpen] = useState(false);
  const nearby = useNearby(screen === 'list' && !mapOpen);
  const listings = useMemo(() => withinRadius(allListings, nearby.origin, nearby.radius),
    [allListings, nearby.origin, nearby.radius]);
  const pins = useMemo(() => listings.filter((row): row is Pin => located(row)), [listings]);
  const [needsRefresh, setNeedsRefresh] = useState(true);
  const [dataSource, setDataSource] = useState<DataSource>('loading');
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [detailImageIndex, setDetailImageIndex] = useState(0);
  const [pendingDetail, setPendingDetail] = useState<ListingSummary | null>(null);
  const [detailError, setDetailError] = useState('');
  const [accountNotice, setAccountNotice] = useState('');
  const [openSentRequestsOnAccount, setOpenSentRequestsOnAccount] = useState(false);
  const {
    token, changeSession, savedListings, savedIds, savingIds,
    savedLoading, savedError, refreshSaved, toggle, removeFromSaved,
  } = useSavedListings();
  const pendingSearch = useRef<{ filters: ListingFilters } | null>(null);
  const detailRequestSequence = useRef(0);
  const pendingViewingAfterLogin = useRef(false);
  const pendingRequestsAfterLogin = useRef(false);
  const pendingOwnerAfterLogin = useRef(false);
  const selectedListingRef = useRef<Listing | null>(null);

  useEffect(() => {
    selectedListingRef.current = selectedListing;
  }, [selectedListing]);

  const handleSessionTokenChange = useCallback((nextToken: string | null) => {
    changeSession(nextToken);
    if (nextToken) {
      setAccountNotice('');
      if (pendingViewingAfterLogin.current && selectedListingRef.current) {
        pendingViewingAfterLogin.current = false;
        pendingRequestsAfterLogin.current = false;
        pendingOwnerAfterLogin.current = false;
        setScreen('viewingRequest');
      } else if (pendingRequestsAfterLogin.current) {
        pendingRequestsAfterLogin.current = false;
        pendingOwnerAfterLogin.current = false;
        setScreen('requests');
      } else if (pendingOwnerAfterLogin.current) {
        pendingOwnerAfterLogin.current = false;
        setScreen('owner');
      }
    } else {
      pendingViewingAfterLogin.current = false;
      pendingRequestsAfterLogin.current = false;
      pendingOwnerAfterLogin.current = false;
    }
  }, [changeSession]);

  const handleViewingExpired = useCallback(() => {
    pendingViewingAfterLogin.current = false;
    pendingRequestsAfterLogin.current = false;
    pendingOwnerAfterLogin.current = false;
    setOpenSentRequestsOnAccount(false);
    authSessionStorage.clear().catch(() => undefined);
    changeSession(null);
    setAccountNotice(SESSION_EXPIRED_NOTICE);
    setScreen('account');
  }, [changeSession]);

  useEffect(() => {
    if (screen === 'viewingRequest' && !token) {
      pendingViewingAfterLogin.current = false;
      pendingRequestsAfterLogin.current = false;
      pendingOwnerAfterLogin.current = false;
      setOpenSentRequestsOnAccount(false);
      setAccountNotice(SESSION_EXPIRED_NOTICE);
      setScreen('account');
    }
  }, [screen, token]);

  const loadListings = useCallback(async (nextFilters: ListingFilters, keepResultsOnError = false) => {
    // A retry with identical filters must still supersede the previous request.
    const request = { filters: nextFilters };
    pendingSearch.current = request;
    setLoading(true);
    setErrorMessage('');
    try {
      const result = await publicListingApi.list(nextFilters);
      if (pendingSearch.current !== request) return;
      setListings(Array.isArray(result) ? result : []);
      setDataSource('api');
    } catch (error) {
      if (pendingSearch.current !== request) return;
      if (keepResultsOnError) {
        setErrorMessage('Chưa cập nhật được danh sách. Nhấn Tìm phòng để thử lại.');
        return;
      }
      const localResults = filterListings(SAMPLE_LISTINGS, nextFilters);
      setListings(localResults);
      setDataSource('sample');
      setErrorMessage(
        error instanceof Error ? error.message : 'Không kết nối được máy chủ. Đang dùng dữ liệu mẫu.',
      );
    } finally {
      if (pendingSearch.current === request) {
        pendingSearch.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!needsRefresh || screen !== 'list') return;
    setNeedsRefresh(false);
    loadListings(filters, dataSource === 'api' && !pendingSearch.current);
  }, [needsRefresh, screen, filters, dataSource, loadListings]);

  const currentFilters = useMemo(() => {
    const active: string[] = [];
    if (filters.q) active.push(`“${filters.q}”`);
    if (filters.roommateOnly) active.push('Ở ghép');
    if (filters.area.trim()) active.push(filters.area.trim());
    if (filters.minPrice) active.push(`Từ ${money(Number(filters.minPrice.replace(/\D/g, '')))}`);
    if (filters.maxPrice) active.push(`Đến ${money(Number(filters.maxPrice.replace(/\D/g, '')))}`);
    if (filters.occupants !== null) active.push(`${filters.occupants}+ người`);
    if (filters.petsAllowed !== null) active.push(filters.petsAllowed ? 'Cho phép thú cưng' : 'Không thú cưng');
    return active;
  }, [filters]);

  function openFilters() {
    setDraft({ ...filters, q: searchText });
    setScreen('filters');
  }

  function togglePriceLimit() {
    const maxPrice = parsePrice(filters.maxPrice) === 3000000 ? '' : '3000000';
    const next = { ...filters, q: searchText, maxPrice };
    if (maxPrice && (parsePrice(filters.minPrice) ?? 0) > 3000000) {
      setDraft(next);
      setScreen('filters');
      return;
    }
    applyFilters(next);
  }

  function applyFilters(nextFilters: ListingFilters) {
    if (nextFilters === EMPTY_FILTERS) nearby.clear();
    const cleaned = { ...nextFilters, q: nextFilters.q.trim(), area: nextFilters.area.trim() };
    setFilters(cleaned);
    setSearchText(cleaned.q);
    setScreen('list');
    loadListings(cleaned);
  }

  function openSearchTab() {
    pendingViewingAfterLogin.current = false;
    pendingRequestsAfterLogin.current = false;
    pendingOwnerAfterLogin.current = false;
    setOpenSentRequestsOnAccount(false);
    setAccountNotice('');
    if (screen === 'list') setNeedsRefresh(true);
    setScreen('list');
  }

  function openAccountTab() {
    pendingViewingAfterLogin.current = false;
    pendingRequestsAfterLogin.current = false;
    pendingOwnerAfterLogin.current = false;
    setOpenSentRequestsOnAccount(false);
    setAccountNotice('');
    setScreen('account');
  }

  function openOwnerTab() {
    pendingViewingAfterLogin.current = false;
    pendingRequestsAfterLogin.current = false;
    pendingOwnerAfterLogin.current = false;
    setOpenSentRequestsOnAccount(false);
    setAccountNotice('');
    setScreen('owner');
  }

  function openSaved() {
    pendingViewingAfterLogin.current = false;
    pendingRequestsAfterLogin.current = false;
    pendingOwnerAfterLogin.current = false;
    setOpenSentRequestsOnAccount(false);
    setAccountNotice('');
    setScreen('saved');
    refreshSaved();
  }

  function openRequestsTab() {
    pendingViewingAfterLogin.current = false;
    pendingRequestsAfterLogin.current = false;
    pendingOwnerAfterLogin.current = false;
    setOpenSentRequestsOnAccount(false);
    setAccountNotice('');
    setScreen('requests');
  }

  function openSignInForRequests() {
    pendingViewingAfterLogin.current = false;
    pendingRequestsAfterLogin.current = true;
    pendingOwnerAfterLogin.current = false;
    setOpenSentRequestsOnAccount(false);
    setAccountNotice('Đăng nhập để xem yêu cầu của bạn.');
    setScreen('account');
  }

  function openSignInForOwner() {
    pendingViewingAfterLogin.current = false;
    pendingRequestsAfterLogin.current = false;
    pendingOwnerAfterLogin.current = true;
    setOpenSentRequestsOnAccount(false);
    setAccountNotice('Đăng nhập để quản lý tin của bạn.');
    setScreen('account');
  }

  function openViewingRequest() {
    if (!selectedListing) return;
    if (!token) {
      pendingRequestsAfterLogin.current = false;
      pendingOwnerAfterLogin.current = false;
      pendingViewingAfterLogin.current = true;
      setOpenSentRequestsOnAccount(false);
      setAccountNotice('Đăng nhập để gửi yêu cầu xem phòng.');
      setScreen('account');
      return;
    }
    setAccountNotice('');
    setScreen('viewingRequest');
  }

  function openSentRequests() {
    pendingViewingAfterLogin.current = false;
    pendingRequestsAfterLogin.current = false;
    pendingOwnerAfterLogin.current = false;
    setAccountNotice('');
    setOpenSentRequestsOnAccount(true);
    setScreen('account');
  }

  const consumeSentRequests = useCallback(() => {
    setOpenSentRequestsOnAccount(false);
  }, []);

  function backFromDetail() {
    detailRequestSequence.current += 1;
    setDetailLoading(false);
    setErrorMessage('');
    setScreen(detailReturnScreen);
  }

  function removeUnavailable(id: string) {
    setListings(current => current.filter(item => item.id !== id));
    removeFromSaved(id);
    if (savedLoading) refreshSaved();
    if (pendingSearch.current) loadListings(pendingSearch.current.filters);
  }

  async function openDetail(listing: ListingSummary, returnTo: 'list' | 'saved', preview?: Listing) {
    const requestSequence = ++detailRequestSequence.current;
    setDetailReturnScreen(returnTo);
    setPendingDetail(listing);
    setSelectedListing(preview ?? null);
    setDetailError('');
    setDetailImageIndex(0);
    setScreen('detail');
    setDetailLoading(true);
    try {
      const detail = await publicListingApi.detail(listing.id);
      if (requestSequence !== detailRequestSequence.current) return;
      setDetailImageIndex(0);
      setSelectedListing(detail);
      if (dataSource === 'api') {
        if (returnTo === 'list' && filterListings([detail], filters).length === 0) {
          setListings(current => current.filter(item => item.id !== detail.id));
          setNeedsRefresh(true);
        } else {
          setListings(current => current.map(item =>
            item.id === detail.id ? {
              ...item, photoUrls: detail.photoUrls, latitude: detail.latitude, longitude: detail.longitude,
              roommateWanted: detail.roommateWanted, availableSpots: detail.availableSpots,
            } : item,
          ));
        }
      }
    } catch (error) {
      if (requestSequence !== detailRequestSequence.current) return;
      if (error instanceof ApiError && error.status === 404) {
        removeUnavailable(listing.id);
        setScreen('unavailable');
        return;
      }
      setDetailError('Chưa tải được chi tiết phòng. Vui lòng thử lại.');
    } finally {
      if (requestSequence === detailRequestSequence.current) setDetailLoading(false);
    }
  }

  function openPublicDetail(listing: Listing) {
    if (dataSource === 'api') {
      return openDetail(listing, 'list', listing);
    } else {
      setDetailReturnScreen('list');
      setDetailError('');
      setPendingDetail(null);
      setSelectedListing(listing);
      setDetailImageIndex(0);
      setScreen('detail');
    }
  }

  function toggleSaved(listing: ListingSummary) {
    if (!token) {
      setScreen('account');
      return;
    }
    return toggle(listing);
  }

  const filteredSamples = dataSource === 'sample';
  const viewingSessionLost = screen === 'viewingRequest' && !token;
  const activeScreen: Screen = viewingSessionLost ? 'account' : screen;
  const activeAccountNotice = viewingSessionLost ? SESSION_EXPIRED_NOTICE : accountNotice;
  const comparing = activeScreen === 'comparison' && Boolean(token);
  const activeTab = activeScreen === 'comparison' ? 'saved' : activeScreen === 'list' ? 'search' : activeScreen;
  const showBottomBar = !comparing &&
    (activeTab === 'search' || activeTab === 'saved' || activeTab === 'requests' || activeTab === 'owner' || activeTab === 'account');

  function expireOwnerSession() {
    authSessionStorage.clear().catch(() => undefined);
    changeSession(null);
  }

  return (
    <View style={styles.app}>
      <StatusBar barStyle="dark-content" />
      {activeScreen === 'list' ? (
        <>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[styles.listContent, { paddingTop: Math.max(insets.top, 10) + 8 }]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.locationTop}>
              <View style={styles.flex}>
                <Text style={styles.eyebrow}>BẠN MUỐN Ở ĐÂU?</Text>
                <Text style={styles.locationText} numberOfLines={1}>⌖  {filters.area || 'Tất cả khu vực'}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={token ? 'Hồ sơ' : 'Đăng nhập'}
                onPress={openAccountTab}
                style={({ pressed }) => [styles.signInButton, pressed && styles.pressed]}
              >
                <Text style={styles.signInButtonText}>{token ? 'Hồ sơ' : 'Đăng nhập'}</Text>
              </Pressable>
            </View>

            <Text accessibilityRole="header" style={styles.heroTitle}>Một căn phòng,{ '\n' }một khởi đầu mới.</Text>
            <Text style={styles.heroSub}>Tìm nơi ở phù hợp với bạn và túi tiền.</Text>

            <View style={styles.searchRow}>
              <Pressable accessibilityRole="button" accessibilityLabel="Tìm theo từ khóa"
                hitSlop={8} onPress={() => applyFilters({ ...filters, q: searchText })}>
                <Text style={styles.searchGlyph}>⌕</Text>
              </Pressable>
              <TextInput
                accessibilityLabel="Tìm theo tiêu đề hoặc địa chỉ"
                placeholder="Tiêu đề hoặc địa chỉ..."
                placeholderTextColor={colors.muted}
                value={searchText}
                onChangeText={setSearchText}
                onSubmitEditing={() => applyFilters({ ...filters, q: searchText })}
                returnKeyType="search"
                style={styles.searchInput}
              />
              <Pressable accessibilityRole="button" accessibilityLabel="Mở bộ lọc" onPress={openFilters} style={styles.filterButton}>
                <Text style={styles.filterButtonGlyph}>☷</Text>
              </Pressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickChips}>
              <Choice
                label="Tất cả"
                selected={currentFilters.length === 0}
                onPress={() => applyFilters(EMPTY_FILTERS)}
              />
              <Choice label="Ở ghép" selected={filters.roommateOnly}
                onPress={() => applyFilters({ ...filters, q: searchText, roommateOnly: !filters.roommateOnly })} />
              <Choice label="Tối đa 3 triệu" selected={parsePrice(filters.maxPrice) === 3000000}
                onPress={togglePriceLimit} />
              <Choice label="Cho nuôi thú cưng" selected={filters.petsAllowed === true}
                onPress={() => applyFilters({ ...filters, q: searchText, petsAllowed: filters.petsAllowed === true ? null : true })} />
            </ScrollView>

            {Platform.OS === 'android' && (
              <>
                <View style={styles.mapActions}>
                  <Pressable accessibilityRole="button" disabled={loading || nearby.busy}
                    style={styles.mapAction} onPress={() => setMapOpen(true)}>
                    <Text style={styles.mapLabel}>{`Bản đồ (${pins.length})`}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.mapAction}
                    onPress={nearby.origin || nearby.busy ? nearby.clear : nearby.locate}>
                    <Text style={styles.mapLabel}>
                      {nearby.busy ? 'Hủy định vị' : nearby.origin ? 'Tắt Quanh đây' : 'Quanh đây'}
                    </Text>
                  </Pressable>
                </View>
                {nearby.busy && <Text style={styles.geoNote}>Đang lấy vị trí…</Text>}
                {nearby.origin && (
                  <View style={styles.optionsRow}>
                    {[1, 3, 5].map(km => (
                      <Choice key={km} label={km + ' km'} selected={km === nearby.radius}
                        onPress={() => nearby.setRadius(km)} />
                    ))}
                  </View>
                )}
                {nearby.origin && <Text style={styles.geoNote}>Gần nhất trước · Chỉ tính các phòng đã ghim.</Text>}
                {nearby.message ? <Text accessibilityRole="alert" style={styles.geoNote}>{nearby.message}</Text> : null}
                {mapOpen && <RoomMap mode="browse" sample={filteredSamples} pins={pins}
                  missing={listings.length - pins.length} onClose={() => setMapOpen(false)}
                  onOpen={openPublicDetail} />}
              </>
            )}
            <View style={styles.sectionHeading}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>Phòng dành cho bạn</Text>
              <Text style={styles.resultCount}>{loading ? 'Đang tải...' : `${listings.length} phòng`}</Text>
            </View>
            {currentFilters.length > 0 && (
              <View style={styles.activeFilters}>
                <Text numberOfLines={2} style={styles.activeFilterText}>Đang lọc: {currentFilters.join(' · ')}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Xóa bộ lọc" onPress={() => applyFilters(EMPTY_FILTERS)}>
                  <Text style={styles.clearText}>Xóa</Text>
                </Pressable>
              </View>
            )}
            {filteredSamples && (
              <View style={styles.sampleNotice}>
                <Text style={styles.sampleNoticeText}>Đang xem JSON mẫu · Kết nối backend để tải tin thật</Text>
                {errorMessage ? <Text style={styles.sampleErrorText}>{errorMessage}</Text> : null}
                <Pressable accessibilityRole="button" onPress={() => loadListings(filters)}>
                  <Text style={styles.sampleRetry}>Thử kết nối lại</Text>
                </Pressable>
              </View>
            )}
            {!filteredSamples && (errorMessage || savedError) ? <Text accessibilityRole="alert" style={styles.listOperationError}>{errorMessage || savedError}</Text> : null}
            {!loading && !listings.length && (dataSource === 'api' || dataSource === 'sample') ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>Chưa có phòng phù hợp</Text>
                <Text style={styles.emptyText}>Thử đổi bộ lọc hoặc quay lại xem tất cả phòng.</Text>
                <ActionButton label="Xóa bộ lọc" secondary onPress={() => applyFilters(EMPTY_FILTERS)} />
              </View>
            ) : null}
            {listings.map(listing => (
              <RoomCard
                key={listing.id}
                listing={listing}
                saved={savedIds.has(listing.id)}
                saving={savedLoading || savingIds.has(listing.id)}
                onToggleSave={!filteredSamples ? () => toggleSaved(listing) : undefined}
                onPress={() => openPublicDetail(listing)}
              />
            ))}
            {loading && !listings.length && (
              <View style={styles.loadingBox}><ActivityIndicator color={colors.green} /><Text style={styles.emptyText}>Đang tải danh sách phòng...</Text></View>
            )}
            <View style={styles.listEndSpace} />
          </ScrollView>
        </>
      ) : null}

      {activeScreen === 'filters' ? (
        <FilterScreen
          filters={draft}
          onChange={setDraft}
          loading={loading}
          onBack={() => setScreen('list')}
          onApply={() => applyFilters(draft)}
          onReset={() => setDraft(EMPTY_FILTERS)}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
      ) : null}

      {activeScreen === 'detail' && !selectedListing && pendingDetail ? (
        <View style={styles.unavailableScreen}>
          <Text style={styles.emptyTitle}>{pendingDetail.title}</Text>
          {detailLoading ? (
            <ActivityIndicator accessibilityLabel="Đang tải chi tiết phòng" color={colors.green} />
          ) : (
            <>
              <Text accessibilityRole="alert" style={styles.emptyText}>{detailError}</Text>
              <ActionButton label="Thử lại" onPress={() => openDetail(pendingDetail, detailReturnScreen)} />
            </>
          )}
          <ActionButton label="Quay lại danh sách" secondary onPress={backFromDetail} />
        </View>
      ) : null}

      {activeScreen === 'detail' && selectedListing ? (
        <DetailScreen
          listing={selectedListing}
          imageIndex={detailImageIndex}
          onSimilar={pendingDetail && !detailError ? room => openDetail(room, detailReturnScreen) : undefined}
          feedbackToken={token}
          onExpired={handleViewingExpired}
          onSignIn={openAccountTab}
          onImageIndex={setDetailImageIndex}
          onBack={backFromDetail}
          topInset={insets.top}
          bottomInset={insets.bottom}
          loading={detailLoading}
          saved={savedIds.has(selectedListing.id)}
          saving={savedLoading || savingIds.has(selectedListing.id)}
          onToggleSave={() => toggleSaved(selectedListing)}
          onRequestViewing={openViewingRequest}
          message={detailError || savedError}
          showSaveAction={pendingDetail !== null}
          showViewingAction={pendingDetail !== null}
        />
      ) : null}

      {activeScreen === 'viewingRequest' && selectedListing && token ? (
        <ViewingRequestScreen
          token={token}
          listing={selectedListing}
          onBack={() => setScreen('detail')}
          onExpired={handleViewingExpired}
          onOpenSentRequests={openSentRequests}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
      ) : null}

      {activeScreen === 'unavailable' ? (
        <UnavailableListingScreen
          onBack={backFromDetail}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
      ) : null}

      {activeScreen === 'saved' || activeScreen === 'comparison' ? (
        <SavedScreen
          listings={savedListings}
          loading={savedLoading}
          error={savedError}
          token={token}
          savedIds={savedIds}
          savingIds={savingIds}
          onSignIn={openAccountTab}
          onOpen={listing => openDetail(listing, 'saved')}
          onExpired={handleViewingExpired}
          onUnavailable={removeUnavailable}
          comparing={comparing}
          onCompare={() => setScreen('comparison')}
          onExitComparison={() => setScreen('saved')}
          onToggleSave={listing => toggleSaved(listing)}
          onRetry={refreshSaved}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
      ) : null}

      {activeScreen === 'requests' ? (
        <View style={styles.flex}>
          {token ? (
            <MyViewingRequestsScreen
              token={token}
              onExpired={handleViewingExpired}
              topInset={insets.top}
              bottomInset={0}
            />
          ) : (
            <ScrollView contentContainerStyle={[styles.savedContent, { paddingTop: Math.max(insets.top, 10) + 8 }]}>
              <Text style={styles.eyebrow}>THEO DÕI HẸN XEM</Text>
              <Text accessibilityRole="header" style={styles.savedTitle}>Yêu cầu của tôi</Text>
              <Text style={styles.heroSub}>Đăng nhập để theo dõi lịch hẹn xem phòng của bạn.</Text>
              <View style={styles.savedEmpty}>
                <Text style={styles.savedEmptyGlyph}>◷</Text>
                <Text style={styles.emptyTitle}>Đăng nhập để xem yêu cầu của bạn</Text>
                <Text style={styles.emptyText}>Theo dõi trạng thái chấp nhận, từ chối hoặc hủy lịch hẹn đang chờ.</Text>
                <ActionButton label="Đăng nhập" onPress={openSignInForRequests} />
              </View>
            </ScrollView>
          )}
        </View>
      ) : null}

      {activeScreen === 'owner' ? (
        <View style={styles.flex}>
          {token ? (
            <View style={[styles.flex, { paddingTop: insets.top }]}>
              <OwnerListingsScreen
                token={token}
                onBack={openSearchTab}
                onExpired={expireOwnerSession}
                onPublicListingsChanged={() => setNeedsRefresh(true)}
              />
            </View>
          ) : (
            <ScrollView contentContainerStyle={[styles.savedContent, { paddingTop: Math.max(insets.top, 10) + 8 }]}>
              <Text style={styles.eyebrow}>QUẢN LÝ CHO THUÊ</Text>
              <Text accessibilityRole="header" style={styles.savedTitle}>Tin của tôi</Text>
              <Text style={styles.heroSub}>Đăng nhập để quản lý tin đăng, yêu cầu xem phòng và hợp đồng.</Text>
              <View style={styles.savedEmpty}>
                <Text style={styles.savedEmptyGlyph}>▤</Text>
                <Text style={styles.emptyTitle}>Đăng nhập để quản lý tin của bạn</Text>
                <Text style={styles.emptyText}>Đăng tin mới, xử lý yêu cầu xem phòng và quản lý hợp đồng, hóa đơn cho thuê.</Text>
                <ActionButton label="Đăng nhập" onPress={openSignInForOwner} />
              </View>
            </ScrollView>
          )}
        </View>
      ) : null}

      {activeScreen === 'account' ? (
        <>
          <View style={[styles.accountHeader, { paddingTop: Math.max(insets.top, 12) + 8 }]}>
            <Text style={styles.brand}>RoomForUs</Text>
          </View>
          <View style={styles.flex}>
            <AuthScreen
              sessionToken={token}
              onSessionTokenChange={handleSessionTokenChange}
              externalNotice={activeAccountNotice}
              showOwnerEntry={false}
              initialShowSentRequests={openSentRequestsOnAccount}
              onConsumedSentRequests={consumeSentRequests}
            />
          </View>
        </>
      ) : null}
      {showBottomBar ? (
        <BottomBar
          active={activeTab}
          onSearch={openSearchTab}
          onSaved={openSaved}
          onRequests={openRequestsTab}
          onOwner={openOwnerTab}
          onAccount={openAccountTab}
          bottomInset={insets.bottom}
        />
      ) : null}
    </View>
  );
}

function UnavailableListingScreen({
  onBack,
  topInset,
  bottomInset,
}: {
  onBack: () => void;
  topInset: number;
  bottomInset: number;
}) {
  return (
    <View style={[styles.unavailableScreen, { paddingTop: Math.max(topInset, 12) + 8, paddingBottom: Math.max(bottomInset, 12) }]}>
      <Text style={styles.unavailableGlyph}>⌂</Text>
      <Text accessibilityRole="header" style={styles.emptyTitle}>Tin này không còn khả dụng</Text>
      <Text style={styles.emptyText}>Chủ phòng có thể đã đóng hoặc gỡ tin. Hãy quay lại danh sách để chọn phòng khác.</Text>
      <ActionButton label="Quay lại danh sách" onPress={onBack} />
    </View>
  );
}

function SavedScreen({
  onExpired,
  listings,
  loading,
  error,
  token,
  savedIds,
  savingIds,
  onSignIn,
  onOpen,
  onUnavailable,
  comparing,
  onCompare,
  onExitComparison,
  onToggleSave,
  onRetry,
  topInset,
  bottomInset,
}: {
  listings: ListingSummary[];
  loading: boolean;
  error: string;
  token: string | null;
  savedIds: Set<string>;
  savingIds: Set<string>;
  onSignIn: () => void;
  onExpired: () => void;
  onOpen: (listing: ListingSummary) => void;
  onUnavailable: (id: string) => void;
  comparing: boolean;
  onCompare: () => void;
  onExitComparison: () => void;
  onToggleSave: (listing: ListingSummary) => void;
  onRetry: () => void;
  topInset: number;
  bottomInset: number;
}) {
  const [imageIndex, setImageIndex] = useState(0);

  if (comparing && token) {
    return (
      <SavedComparison
        listings={listings}
        onExit={onExitComparison}
        onUnavailable={onUnavailable}
        renderDetail={(listing, back) => (
          <DetailScreen
            listing={listing}
            imageIndex={imageIndex}
            onImageIndex={setImageIndex}
            onBack={back}
            backToComparison
            feedbackToken={token}
            onSignIn={onSignIn}
            onExpired={onExpired}
            topInset={topInset}
            bottomInset={bottomInset}
            loading={false}
            saved={savedIds.has(listing.id)}
            saving={savingIds.has(listing.id)}
            onToggleSave={() => onToggleSave(listing)}
            message={error}
            showSaveAction
          />
        )}
        onOpenDetail={() => setImageIndex(0)}
      />
    );
  }

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={[styles.savedContent, { paddingTop: Math.max(topInset, 10) + 8 }]}>
        <Text style={styles.eyebrow}>DANH SÁCH CỦA BẠN</Text>
        <Text accessibilityRole="header" style={styles.savedTitle}>Phòng đã lưu</Text>
        <Text style={styles.heroSub}>{token ? `${listings.length} phòng bạn đang cân nhắc` : 'Đăng nhập để xem những phòng đã lưu.'}</Text>
        {token && !loading && !error && listings.length > 0 && (
          <View style={styles.compareEntry}>
            <ActionButton
              label="Chọn phòng để so sánh"
              disabled={savingIds.size > 0}
              onPress={onCompare}
            />
          </View>
        )}
        {!token ? (
          <View style={styles.savedEmpty}>
            <Text style={styles.savedEmptyGlyph}>♡</Text>
            <Text style={styles.emptyTitle}>Đăng nhập để xem tin đã lưu</Text>
            <Text style={styles.emptyText}>Tin được lưu theo tài khoản và sẽ còn đó khi bạn mở lại ứng dụng.</Text>
            <ActionButton label="Đăng nhập" onPress={onSignIn} />
          </View>
        ) : loading ? (
          <View style={styles.loadingBox}><ActivityIndicator color={colors.green} /><Text style={styles.emptyText}>Đang tải tin đã lưu...</Text></View>
        ) : error ? (
          <View style={styles.savedEmpty}>
            <Text style={styles.emptyTitle}>Chưa tải được danh sách</Text>
            <Text style={styles.emptyText}>{error}</Text>
            <ActionButton label="Thử lại" onPress={onRetry} />
          </View>
        ) : listings.length ? (
          listings.map(listing => (
            <RoomCard
              key={listing.id}
              listing={listing}
              saved={savedIds.has(listing.id)}
              saving={savingIds.has(listing.id)}
              onToggleSave={() => onToggleSave(listing)}
              onPress={() => onOpen(listing)}
            />
          ))
        ) : (
          <View style={styles.savedEmpty}>
            <Text style={styles.savedEmptyGlyph}>♡</Text>
            <Text style={styles.emptyTitle}>Chưa có phòng nào được lưu</Text>
            <Text style={styles.emptyText}>Chạm biểu tượng trái tim trên phòng bạn thích để lưu lại.</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function FilterScreen({
  filters,
  onChange,
  loading,
  onBack,
  onApply,
  onReset,
  topInset,
  bottomInset,
}: {
  filters: ListingFilters;
  onChange: (filters: ListingFilters) => void;
  loading: boolean;
  onBack: () => void;
  onApply: () => void;
  onReset: () => void;
  topInset: number;
  bottomInset: number;
}) {
  const min = parsePrice(filters.minPrice);
  const max = parsePrice(filters.maxPrice);
  const invalidPrice = min !== undefined && max !== undefined && min > max;

  function update(patch: Partial<ListingFilters>) {
    onChange({ ...filters, ...patch });
  }

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={[styles.filterContent, { paddingTop: Math.max(topInset, 10) + 4, paddingBottom: 112 + bottomInset }]} keyboardShouldPersistTaps="handled">
        <View style={styles.subHeader}>
          <Pressable accessibilityRole="button" accessibilityLabel="Quay lại danh sách" onPress={onBack} style={styles.backButton}><Text style={styles.backGlyph}>‹</Text></Pressable>
          <Text style={styles.subHeaderTitle}>Bộ lọc tìm phòng</Text>
          <View style={styles.backButton} />
        </View>
        <Text accessibilityRole="header" style={styles.filterHero}>Thu hẹp tìm kiếm,{ '\n' }tìm đúng nơi mình cần.</Text>
        <Text style={styles.filterIntro}>Chọn những điều quan trọng với bạn.</Text>

        <Text style={styles.formSection}>Từ khóa</Text>
        <View style={styles.locationInputWrap}>
          <TextInput accessibilityLabel="Từ khóa tìm phòng" placeholder="Tiêu đề hoặc địa chỉ"
            placeholderTextColor={colors.muted} value={filters.q}
            onChangeText={q => update({ q })} style={styles.locationInput} />
        </View>
        <Text style={styles.formSection}>Khu vực</Text>
        <Text style={styles.fieldCaption}>Tỉnh / Thành phố, quận / huyện, phường / xã</Text>
        <View style={styles.locationInputWrap}>
          <Text style={styles.locationInputGlyph}>⌖</Text>
          <TextInput
            accessibilityLabel="Khu vực tìm phòng"
            placeholder="Ví dụ: TP. Thủ Đức"
            placeholderTextColor={colors.muted}
            value={filters.area}
            onChangeText={area => update({ area })}
            style={styles.locationInput}
          />
        </View>
        <Text style={styles.helperText}>Có thể nhập thành phố, quận, phường hoặc tên đường.</Text>

        <Text style={styles.formSection}>Ngân sách mỗi tháng</Text>
        <View style={styles.priceFields}>
          <PriceField label="Từ" value={filters.minPrice} onChangeText={minPrice => update({ minPrice })} />
          <PriceField label="Đến" value={filters.maxPrice} onChangeText={maxPrice => update({ maxPrice })} />
        </View>
        {invalidPrice ? (
          <Text accessibilityRole="alert" style={styles.listOperationError}>Giá tối thiểu không được lớn hơn giá tối đa.</Text>
        ) : <Text style={styles.helperText}>Giá thuê tính theo đồng Việt Nam.</Text>}

        <Text style={styles.formSection}>Hình thức thuê</Text>
        <View style={styles.optionsRow}>
          <Choice label="Tất cả" selected={!filters.roommateOnly} onPress={() => update({ roommateOnly: false })} />
          <Choice label="Chỉ tin ở ghép" selected={filters.roommateOnly} onPress={() => update({ roommateOnly: true })} />
        </View>
        {filters.roommateOnly && <Text style={styles.helperText}>Chỉ hiện phòng còn đủ chỗ cho nhóm của bạn.</Text>}
        <Text style={styles.formSection}>{filters.roommateOnly ? 'Số người cần ở ghép' : 'Số người ở'}</Text>
        <View style={styles.optionsRow}>
          <Choice label="Bất kỳ" selected={filters.occupants === null} onPress={() => update({ occupants: null })} />
          <Choice label="1 người" selected={filters.occupants === 1} onPress={() => update({ occupants: 1 })} />
          <Choice label="2 người" selected={filters.occupants === 2} onPress={() => update({ occupants: 2 })} />
          <Choice label="3 người" selected={filters.occupants === 3} onPress={() => update({ occupants: 3 })} />
          <Choice label="4+" selected={filters.occupants === 4} onPress={() => update({ occupants: 4 })} />
        </View>

        <Text style={styles.formSection}>Thú cưng</Text>
        <View style={styles.optionsRow}>
          <Choice label="Không yêu cầu" selected={filters.petsAllowed === null} onPress={() => update({ petsAllowed: null })} />
          <Choice label="Cho phép nuôi" selected={filters.petsAllowed === true} onPress={() => update({ petsAllowed: true })} />
          <Choice label="Không cho nuôi" selected={filters.petsAllowed === false} onPress={() => update({ petsAllowed: false })} />
        </View>

        <View style={styles.tipBox}>
          <Text style={styles.tipMark}>✓</Text>
          <Text style={styles.tipText}>Kết quả chỉ gồm phòng đã được đăng công khai.</Text>
        </View>
      </ScrollView>
      <View style={[styles.filterFooter, { paddingBottom: Math.max(bottomInset, 12) }]}>
        <ActionButton label="Đặt lại" secondary onPress={onReset} />
        <View style={styles.footerSpacer} />
        <ActionButton label={loading ? 'Đang tìm...' : 'Áp dụng bộ lọc'} onPress={onApply} disabled={loading || invalidPrice} />
      </View>
    </View>
  );
}

function DetailScreen({
  onSimilar,
  feedbackToken,
  onExpired,
  onSignIn,
  listing,
  backToComparison = false,
  imageIndex,
  onImageIndex,
  onBack,
  topInset,
  bottomInset,
  loading,
  saved,
  saving,
  onToggleSave,
  onRequestViewing,
  message,
  showSaveAction,
  showViewingAction = false,
}: {
  listing: Listing;
  imageIndex: number;
  onImageIndex: (index: number) => void;
  onBack: () => void;
  topInset: number;
  bottomInset: number;
  loading: boolean;
  saved: boolean;
  saving: boolean;
  onToggleSave: () => void;
  onRequestViewing?: () => void;
  message: string;
  showSaveAction: boolean;
  showViewingAction?: boolean;
  backToComparison?: boolean;
  onSimilar?: (room: Listing) => void;
  feedbackToken: string | null;
  onExpired: () => void;
  onSignIn: () => void;
}) {
  const photos = listing.photoUrls || [];
  const currentPhoto = photos[imageIndex];

  function moveImage(delta: number) {
    if (photos.length > 1) onImageIndex((imageIndex + delta + photos.length) % photos.length);
  }

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={{ paddingBottom: (showViewingAction ? 160 : 100) + bottomInset }}>
        <View style={[styles.detailHeader, { paddingTop: Math.max(topInset, 8) + 6 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={backToComparison ? 'Quay lại so sánh' : 'Quay lại danh sách phòng'} onPress={onBack} style={styles.detailBack}>
            <Text style={styles.backGlyph}>‹</Text><Text style={styles.detailHeaderText}>Chi tiết phòng</Text>
          </Pressable>
          {loading && <ActivityIndicator color={colors.green} />}
        </View>

        <View style={styles.galleryWrap}>
          <RoomImage uri={currentPhoto} style={styles.galleryImage} />
          {photos.length > 1 && (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel="Ảnh trước" onPress={() => moveImage(-1)} style={[styles.galleryArrow, styles.galleryArrowLeft]}><Text style={styles.galleryArrowText}>‹</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Ảnh tiếp theo" onPress={() => moveImage(1)} style={[styles.galleryArrow, styles.galleryArrowRight]}><Text style={styles.galleryArrowText}>›</Text></Pressable>
            </>
          )}
          <View style={styles.photoCount}><Text style={styles.photoCountText}>{photos.length ? imageIndex + 1 : 0} / {photos.length}</Text></View>
        </View>

        <View style={styles.detailContent}>
          <View style={styles.tagsRow}>
            <Text style={styles.tag}>{availabilityLabel(listing)}</Text>
            {listing.furnished && <Text style={styles.tag}>Đầy đủ nội thất</Text>}
            {listing.petsAllowed && <Text style={styles.tag}>Cho nuôi thú cưng</Text>}
          </View>
          <Text accessibilityRole="header" style={styles.detailTitle}>{listing.title}</Text>
          {listing.ownerVerified ? <Text style={styles.tag}>Chủ nhà đã xác minh</Text> : null}
          <Text style={styles.detailAddress}>⌖  {listing.streetAddress}, {listing.wardCommune}</Text>
          <View style={styles.detailPriceRow}>
            <Text style={styles.detailPrice}>{money(listing.monthlyRent)}</Text>
            <Text style={styles.perMonth}>đồng / tháng</Text>
          </View>

          <View style={styles.statsCard}>
            <Stat value={`${listing.areaM2} m²`} label="Diện tích" />
            <View style={styles.statDivider} />
            <Stat value={`${listing.maxOccupants} người`} label="Số người ở" />
            <View style={styles.statDivider} />
            <Stat value={listing.furnished ? 'Đầy đủ' : 'Cơ bản'} label="Nội thất" />
          </View>

          <DetailSection title="Một nơi để gọi là nhà">
            <Text style={styles.bodyText}>{listing.description || 'Chủ nhà chưa thêm mô tả cho phòng này.'}</Text>
          </DetailSection>
          <DetailSection title="Thông tin & tiện ích">
            <View style={styles.tagsRow}>
              <Text style={styles.tagSoft}>{listing.furnished ? 'Đầy đủ nội thất' : 'Nội thất cơ bản'}</Text>
              <Text style={styles.tagSoft}>{listing.petsAllowed ? 'Cho phép thú cưng' : 'Không nhận thú cưng'}</Text>
              <Text style={styles.tagSoft}>{listing.areaM2} m²</Text>
            </View>
          </DetailSection>
          <View style={styles.tipBox}>
            <Text style={styles.tipMark}>✓</Text>
            <Text style={styles.tipText}>Tin đăng công khai đã được chủ nhà đăng lên RoomForUs.</Text>
          </View>
          {showSaveAction && !loading && <ListingFeedback key={listing.id + ':' + feedbackToken}
            listing={listing.id} token={feedbackToken} onExpired={onExpired} onSignIn={onSignIn} />}
          {onSimilar && !loading && <SimilarListings key={listing.id} room={listing} onOpen={onSimilar} />}
        </View>
      </ScrollView>
      {message ? <Text accessibilityRole="alert" style={[styles.detailNotice, showViewingAction && styles.detailNoticeRaised]}>{message}</Text> : null}
      <View style={[styles.detailFooter, { paddingBottom: Math.max(bottomInset, 12) }]}>
        {showViewingAction && onRequestViewing ? (
          <ActionButton label="Yêu cầu xem phòng" onPress={onRequestViewing} />
        ) : null}
        <View style={styles.detailFooterRow}>
          <ActionButton label={backToComparison ? '‹  Quay lại so sánh' : '‹  Quay lại danh sách'} secondary onPress={onBack} />
          {showSaveAction ? <>
            <View style={styles.detailSaveSpacer} />
            <Pressable
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Bỏ lưu phòng' : 'Lưu phòng'}
            accessibilityState={{ selected: saved, disabled: saving }}
            disabled={saving}
            onPress={onToggleSave}
            style={[styles.detailSaveButton, saved && styles.detailSaveButtonActive, saving && styles.disabled]}
          >
            {saving ? <ActivityIndicator color={colors.green} /> : (
              <Text style={[styles.detailSaveText, saved && styles.detailSaveTextActive]}>{saved ? '♥ Đã lưu' : '♡ Lưu phòng'}</Text>
            )}
            </Pressable>
          </> : null}
        </View>
      </View>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function DetailSection({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <View style={styles.detailSection}>
      <Text style={styles.detailSectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function BottomBar({
  active,
  onSearch,
  onSaved,
  onRequests,
  onOwner,
  onAccount,
  bottomInset,
}: {
  active: 'search' | 'saved' | 'requests' | 'owner' | 'account';
  onSearch: () => void;
  onSaved: () => void;
  onRequests: () => void;
  onOwner: () => void;
  onAccount: () => void;
  bottomInset: number;
}) {
  return (
    <View style={[styles.bottomBar, { paddingBottom: Math.max(bottomInset, 6) }]}>
      <Pressable accessibilityRole="tab" accessibilityState={{ selected: active === 'search' }} onPress={onSearch} style={styles.tabButton}>
        <Text style={[styles.tabGlyph, active === 'search' && styles.tabActive]}>⌕</Text>
        <Text style={[styles.tabLabel, active === 'search' && styles.tabActive]}>Tìm phòng</Text>
      </Pressable>
      <Pressable accessibilityRole="tab" accessibilityState={{ selected: active === 'saved' }} onPress={onSaved} style={styles.tabButton}>
        <Text style={[styles.tabGlyph, active === 'saved' && styles.tabActive]}>{active === 'saved' ? '♥' : '♡'}</Text>
        <Text style={[styles.tabLabel, active === 'saved' && styles.tabActive]}>Đã lưu</Text>
      </Pressable>
      <Pressable accessibilityRole="tab" accessibilityState={{ selected: active === 'requests' }} onPress={onRequests} style={styles.tabButton}>
        <Text style={[styles.tabGlyph, active === 'requests' && styles.tabActive]}>◷</Text>
        <Text style={[styles.tabLabel, active === 'requests' && styles.tabActive]}>Yêu cầu</Text>
      </Pressable>
      <Pressable accessibilityRole="tab" accessibilityState={{ selected: active === 'owner' }} onPress={onOwner} style={styles.tabButton}>
        <Text style={[styles.tabGlyph, active === 'owner' && styles.tabActive]}>▤</Text>
        <Text style={[styles.tabLabel, active === 'owner' && styles.tabActive]}>Tin của tôi</Text>
      </Pressable>
      <Pressable accessibilityRole="tab" accessibilityState={{ selected: active === 'account' }} onPress={onAccount} style={styles.tabButton}>
        <Text style={[styles.tabGlyph, active === 'account' && styles.tabActive]}>◯</Text>
        <Text style={[styles.tabLabel, active === 'account' && styles.tabActive]}>Tài khoản</Text>
      </Pressable>
    </View>
  );
}

export default function ListingApp() {
  return (
    <SafeAreaProvider>
      <ListingAppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  mapActions: { flexDirection: 'row', gap: 10, marginVertical: 10 },
  mapAction: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.greenSoft, borderRadius: 12 },
  mapLabel: { color: colors.greenDark, fontWeight: '700' },
  geoNote: { color: colors.ink, fontSize: 13, lineHeight: 18, marginVertical: 5 },
  app: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  listContent: { paddingHorizontal: 16, paddingBottom: 12 },
  locationTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 },
  eyebrow: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 0.7 },
  locationText: { color: colors.ink, fontSize: 14, fontWeight: '700', marginTop: 4 },
  signInButton: { minHeight: 42, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  signInButtonText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  heroTitle: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.4 },
  heroSub: { color: colors.muted, fontSize: 13, marginTop: 7, marginBottom: 17 },
  searchRow: { minHeight: 52, borderWidth: 1, borderColor: colors.line, borderRadius: 15, backgroundColor: colors.white, flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingRight: 5 },
  searchGlyph: { color: colors.muted, fontSize: 27, marginRight: 5, lineHeight: 32 },
  searchInput: { flex: 1, color: colors.ink, fontSize: 14, paddingVertical: 10 },
  filterButton: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  filterButtonGlyph: { color: colors.white, fontSize: 20 },
  quickChips: { gap: 8, paddingTop: 12, paddingBottom: 20 },
  choice: { minHeight: 40, paddingHorizontal: 13, borderRadius: 11, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, justifyContent: 'center', alignItems: 'center' },
  choiceSelected: { backgroundColor: colors.green, borderColor: colors.green },
  choiceText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  choiceTextSelected: { color: colors.white },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  resultCount: { color: colors.muted, fontSize: 12 },
  activeFilters: { borderRadius: 11, backgroundColor: colors.greenSoft, paddingVertical: 9, paddingHorizontal: 11, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  activeFilterText: { flex: 1, color: colors.greenDark, fontSize: 12 },
  clearText: { color: colors.greenDark, fontWeight: '700', fontSize: 12 },
  sampleNotice: { marginBottom: 10, padding: 9, borderRadius: 10, backgroundColor: '#FFF5E6' },
  sampleNoticeText: { color: colors.warning, fontSize: 11, textAlign: 'center', fontWeight: '600' },
  sampleErrorText: { color: colors.muted, textAlign: 'center', fontSize: 10, marginTop: 3 },
  listOperationError: { color: colors.warning, backgroundColor: '#FFF5E6', borderRadius: 10, padding: 10, fontSize: 12, marginBottom: 10 },
  sampleRetry: { color: colors.greenDark, textAlign: 'center', fontSize: 11, fontWeight: '800', marginTop: 6 },
  listEndSpace: { height: 18 },
  roomCard: { backgroundColor: colors.white, borderRadius: 17, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, marginBottom: 13 },
  cardPhotoWrap: { height: 174, backgroundColor: colors.subtle },
  cardPhoto: { width: '100%', height: '100%' },
  photoBadge: { position: 'absolute', top: 10, left: 10, backgroundColor: colors.white, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 5 },
  saveIconButton: { position: 'absolute', top: 8, right: 8, width: 38, height: 38, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', elevation: 2 },
  saveIcon: { color: colors.ink, fontSize: 23, lineHeight: 27 },
  saveIconSelected: { color: colors.green },
  photoBadgeText: { color: colors.green, fontSize: 10, fontWeight: '700' },
  cardBody: { paddingHorizontal: 13, paddingTop: 11, paddingBottom: 12 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  cardPrice: { color: colors.green, fontSize: 19, fontWeight: '800' },
  perMonth: { color: colors.muted, fontSize: 11 },
  cardTitle: { color: colors.ink, fontSize: 14, fontWeight: '700', marginTop: 3 },
  addressLine: { color: colors.muted, fontSize: 11, marginTop: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 },
  metaText: { color: colors.muted, fontSize: 10 },
  metaDot: { color: '#AAB8B0', fontSize: 10 },
  emptyState: { padding: 22, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', gap: 10, marginTop: 6 },
  emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  loadingBox: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 12 },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.82 },
  accountHeader: { paddingHorizontal: 20, paddingBottom: 8 },
  brand: { color: colors.green, fontSize: 21, fontWeight: '800' },
  bottomBar: { minHeight: 58, flexDirection: 'row', backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 7 },
  tabButton: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', gap: 1 },
  savedContent: { flexGrow: 1, paddingHorizontal: 16 },
  compareEntry: { marginBottom: 14 },
  savedTitle: { color: colors.ink, fontSize: 27, lineHeight: 34, fontWeight: '800', marginTop: 8 },
  savedEmpty: { flex: 1, minHeight: 280, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 12 },
  savedEmptyGlyph: { color: colors.green, fontSize: 46, lineHeight: 54 },
  unavailableScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 14, backgroundColor: colors.paper },
  unavailableGlyph: { color: colors.muted, fontSize: 40, lineHeight: 48 },
  tabGlyph: { color: colors.muted, fontSize: 21, lineHeight: 24 },
  tabLabel: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  tabActive: { color: colors.green, fontWeight: '800' },
  filterContent: { paddingHorizontal: 16 },
  subHeader: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  backButton: { width: 40, height: 42, alignItems: 'flex-start', justifyContent: 'center' },
  backGlyph: { color: colors.ink, fontSize: 31, lineHeight: 34 },
  subHeaderTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  filterHero: { color: colors.ink, fontSize: 24, lineHeight: 31, fontWeight: '800' },
  filterIntro: { color: colors.muted, fontSize: 13, marginTop: 7, marginBottom: 23 },
  formSection: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: 18, marginBottom: 10 },
  fieldCaption: { color: colors.muted, fontSize: 11, marginBottom: 6 },
  locationInputWrap: { height: 50, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.white, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  locationInputGlyph: { color: colors.green, fontSize: 20, marginRight: 8 },
  locationInput: { flex: 1, color: colors.ink, fontSize: 14, paddingVertical: 8 },
  helperText: { color: colors.muted, fontSize: 11, marginTop: 7, lineHeight: 16 },
  priceFields: { flexDirection: 'row', gap: 10 },
  priceFieldWrap: { flex: 1 },
  priceInput: { height: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 11, backgroundColor: colors.white, paddingHorizontal: 11, color: colors.ink, fontSize: 14 },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tipBox: { marginTop: 20, padding: 13, backgroundColor: colors.greenSoft, borderRadius: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  tipMark: { color: colors.green, fontSize: 15, fontWeight: '800' },
  tipText: { flex: 1, color: colors.greenDark, fontSize: 12, lineHeight: 18 },
  filterFooter: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingTop: 10, backgroundColor: colors.paper, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 9 },
  footerSpacer: { flex: 1 },
  detailHeader: { minHeight: 52, paddingHorizontal: 14, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  detailBack: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7 },
  detailHeaderText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  galleryWrap: { marginHorizontal: 12, height: 238, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.subtle },
  galleryImage: { width: '100%', height: '100%' },
  galleryArrow: { position: 'absolute', top: '43%', width: 38, height: 42, borderRadius: 13, backgroundColor: 'rgba(23,59,50,0.68)', alignItems: 'center', justifyContent: 'center' },
  galleryArrowLeft: { left: 9 },
  galleryArrowRight: { right: 9 },
  galleryArrowText: { color: colors.white, fontSize: 29, lineHeight: 32 },
  photoCount: { position: 'absolute', right: 10, bottom: 10, backgroundColor: 'rgba(23,59,50,0.78)', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 },
  photoCountText: { color: colors.white, fontSize: 11, fontWeight: '700' },
  detailContent: { paddingHorizontal: 16, paddingTop: 14 },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tag: { color: colors.green, backgroundColor: colors.greenSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, fontSize: 10, fontWeight: '700', overflow: 'hidden' },
  detailTitle: { color: colors.ink, fontSize: 21, lineHeight: 27, fontWeight: '800', marginTop: 12 },
  detailAddress: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 6 },
  detailPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 10 },
  detailPrice: { color: colors.green, fontSize: 21, fontWeight: '800' },
  statsCard: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', marginTop: 14 },
  stat: { flex: 1, alignItems: 'center', gap: 5 },
  statValue: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  statLabel: { color: colors.muted, fontSize: 10 },
  statDivider: { height: 31, width: 1, backgroundColor: colors.line },
  detailSection: { marginTop: 20 },
  detailSectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', marginBottom: 9 },
  bodyText: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  tagSoft: { color: colors.greenDark, backgroundColor: colors.greenSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, fontSize: 10, overflow: 'hidden' },
  detailFooter: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: colors.paper, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 12, paddingTop: 9, gap: 8 },
  detailFooterRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  detailSaveSpacer: { flex: 1 },
  detailSaveButton: { minWidth: 112, minHeight: 48, borderRadius: 12, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  detailSaveButtonActive: { backgroundColor: colors.greenSoft, borderWidth: 1, borderColor: colors.line },
  detailSaveText: { color: colors.white, fontWeight: '700', fontSize: 13 },
  detailSaveTextActive: { color: colors.greenDark },
  detailNotice: { position: 'absolute', bottom: 72, left: 16, right: 16, color: colors.warning, backgroundColor: colors.white, borderRadius: 10, padding: 10, fontSize: 12 },
  detailNoticeRaised: { bottom: 130 },
});
