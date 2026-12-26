import { Icon, Sheet, Shortcut } from '../ui/Controls';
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
import { RoomCard } from './RoomCard';
import { Choice, FilterScreen } from './FilterScreen';
import { DetailScreen } from './DetailScreen';
import { money } from './listingDisplay';
import { authSessionStorage } from '../auth/sessionStorage';
import { WorkspaceTab } from './WorkspaceTab';
import { useSavedListings } from './useSavedListings';
import { RoomMap } from './RoomMap';
import { located, withinRadius, type Pin } from './location';
import { useNearby } from './useNearby';
import { ActionButton, colors } from './ListingControls';
import SavedComparison from './SavedComparison';
import { publicListingApi } from './publicApi';
import { SAMPLE_LISTINGS } from './sampleListings';

import ViewingRequestScreen from './ViewingRequestScreen';
import {
  EMPTY_FILTERS,
  filterListings,
  parsePrice,
  type Listing,
  type ListingSummary,
  type ListingFilters,
} from './types';

type Screen =
  | 'list'
  | 'filters'
  | 'detail'
  | 'unavailable'
  | 'saved'
  | 'comparison'
  | 'requests'
  | 'owner'
  | 'account'
  | 'viewingRequest';
type DetailSource = 'list' | 'saved' | 'requests';
type DetailLink = Pick<ListingSummary, 'id' | 'title'>;
type DataSource = 'loading' | 'api' | 'sample';

const SESSION_EXPIRED_NOTICE = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';

function ListingAppContent() {
  const insets = useSafeAreaInsets();
  const [screen, setScreen] = useState<Screen>('list');
  const [detailReturnScreen, setDetailReturnScreen] = useState<DetailSource>('list');
  const [filters, setFilters] = useState<ListingFilters>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<ListingFilters>(EMPTY_FILTERS);
  const [searchText, setSearchText] = useState('');
  const [allListings, setListings] = useState<Listing[]>([]);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapSelection, setMapSelection] = useState<{ id: string; offline: boolean }>();
  const nearby = useNearby(screen === 'list' && !mapOpen);
  const listings = useMemo(
    () => withinRadius(allListings, nearby.origin, nearby.radius),
    [allListings, nearby.origin, nearby.radius],
  );
  const pins = useMemo(() => listings.filter((row): row is Pin => located(row)), [listings]);
  const [needsRefresh, setNeedsRefresh] = useState(true);
  const [dataSource, setDataSource] = useState<DataSource>('loading');
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [detailImageIndex, setDetailImageIndex] = useState(0);
  const [pendingDetail, setPendingDetail] = useState<DetailLink | null>(null);
  const [detailError, setDetailError] = useState('');
  const [accountNotice, setAccountNotice] = useState('');
  const [openSentRequestsOnAccount, setOpenSentRequestsOnAccount] = useState(false);
  const {
    token,
    changeSession,
    savedListings,
    savedIds,
    savingIds,
    savedLoading,
    savedError,
    refreshSaved,
    toggle,
    removeFromSaved,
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

  const handleSessionTokenChange = useCallback(
    (nextToken: string | null) => {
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
    },
    [changeSession],
  );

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
    if (filters.petsAllowed !== null)
      active.push(filters.petsAllowed ? 'Cho phép thú cưng' : 'Không thú cưng');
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

  async function openDetail(listing: DetailLink, returnTo: DetailSource, preview?: Listing) {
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
          setListings(current =>
            current.map(item =>
              item.id === detail.id
                ? {
                    ...item,
                    photoUrls: detail.photoUrls,
                    latitude: detail.latitude,
                    longitude: detail.longitude,
                    roommateWanted: detail.roommateWanted,
                    availableSpots: detail.availableSpots,
                  }
                : item,
            ),
          );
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

  const discover = !currentFilters.length && !nearby.origin;
  const covers = useMemo(() => {
    const rooms = dataSource === 'api' ? [...savedListings, ...allListings] : savedListings;
    return new Map(rooms.map(room => [room.id, room.photoUrls[0]]));
  }, [dataSource, allListings, savedListings]);

  const filteredSamples = dataSource === 'sample';
  const viewingSessionLost = screen === 'viewingRequest' && !token;
  const activeScreen: Screen = viewingSessionLost ? 'account' : screen;
  const activeAccountNotice = viewingSessionLost ? SESSION_EXPIRED_NOTICE : accountNotice;
  const comparing = activeScreen === 'comparison' && Boolean(token);
  const activeTab =
    activeScreen === 'comparison' ? 'saved' : activeScreen === 'list' ? 'search' : activeScreen;
  const showBottomBar =
    !comparing &&
    (activeTab === 'search' ||
      activeTab === 'saved' ||
      activeTab === 'requests' ||
      activeTab === 'owner' ||
      activeTab === 'account');

  function expireOwnerSession() {
    authSessionStorage.clear().catch(() => undefined);
    changeSession(null);
  }

  return (
    <View style={styles.app}>
      <StatusBar barStyle="dark-content" />
      {activeScreen === 'list' || activeScreen === 'filters' ? (
        <>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[styles.listContent, { paddingTop: Math.max(insets.top, 10) + 8 }]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.locationTop}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chọn khu vực"
                style={styles.areaLink}
                onPress={openFilters}
              >
                <Icon name="pin" />
                <Text style={styles.locationText} numberOfLines={1}>
                  {filters.area || 'Tất cả khu vực'}
                </Text>
                <Icon name="down" size={16} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={token ? 'Hồ sơ' : 'Đăng nhập'}
                style={styles.brandLink}
                onPress={openAccountTab}
              >
                <Text style={styles.brand}>RoomForUs</Text>
                <Icon name="user" size={18} />
              </Pressable>
            </View>
            <View style={styles.searchRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tìm theo từ khóa"
                hitSlop={8}
                onPress={() => applyFilters({ ...filters, q: searchText })}
              >
                <Icon name="search" color={colors.muted} />
              </Pressable>
              <TextInput
                accessibilityLabel="Tìm theo tiêu đề hoặc địa chỉ"
                placeholder="Tìm phòng hoặc địa chỉ"
                placeholderTextColor={colors.muted}
                value={searchText}
                onChangeText={setSearchText}
                onSubmitEditing={() => applyFilters({ ...filters, q: searchText })}
                returnKeyType="search"
                style={styles.searchInput}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mở bộ lọc"
                onPress={openFilters}
                style={styles.filterButton}
              >
                <Icon name="filter" color={colors.white} />
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickChips}
            >
              {Platform.OS === 'android' && (
                <Shortcut
                  icon="target"
                  label={nearby.busy ? 'Hủy định vị' : nearby.origin ? 'Tắt Quanh đây' : 'Quanh đây'}
                  selected={!!nearby.origin || nearby.busy}
                  onPress={nearby.origin || nearby.busy ? nearby.clear : nearby.locate}
                />
              )}
              <Shortcut
                icon="user"
                label="Ở ghép"
                selected={filters.roommateOnly}
                onPress={() =>
                  applyFilters({ ...filters, q: searchText, roommateOnly: !filters.roommateOnly })
                }
              />
              <Shortcut
                icon="pay"
                label="Tối đa 3 triệu"
                selected={parsePrice(filters.maxPrice) === 3000000}
                onPress={togglePriceLimit}
              />
              {Platform.OS === 'android' && (
                <Shortcut
                  icon="map"
                  disabled={loading || nearby.busy}
                  label={'Bản đồ (' + pins.length + ')'}
                  onPress={() => setMapOpen(true)}
                />
              )}
              <Shortcut
                icon="heart"
                label="Cho nuôi thú cưng"
                selected={filters.petsAllowed === true}
                onPress={() =>
                  applyFilters({
                    ...filters,
                    q: searchText,
                    petsAllowed: filters.petsAllowed === true ? null : true,
                  })
                }
              />
              <Shortcut
                icon="filter"
                label="Tất cả"
                selected={!currentFilters.length}
                onPress={() => applyFilters(EMPTY_FILTERS)}
              />
            </ScrollView>
            {Platform.OS === 'android' && (
              <>
                {nearby.busy && <Text style={styles.geoNote}>Đang lấy vị trí…</Text>}
                {nearby.origin && (
                  <View style={styles.optionsRow}>
                    {[1, 3, 5].map(km => (
                      <Choice
                        key={km}
                        label={km + ' km'}
                        selected={km === nearby.radius}
                        onPress={() => nearby.setRadius(km)}
                      />
                    ))}
                  </View>
                )}
                {nearby.origin && (
                  <Text style={styles.geoNote}>Gần nhất trước · Chỉ tính các phòng đã ghim.</Text>
                )}
                {nearby.message ? (
                  <Text accessibilityRole="alert" style={styles.geoNote}>
                    {nearby.message}
                  </Text>
                ) : null}
                {mapOpen && (
                  <RoomMap
                    mode="browse"
                    sample={filteredSamples}
                    pins={pins}
                    missing={listings.length - pins.length}
                    previous={mapSelection}
                    onClose={() => {
                      setMapOpen(false);
                      setMapSelection(undefined);
                    }}
                    onOpen={(room, offline) => {
                      setMapSelection({ id: room.id, offline });
                      return openPublicDetail(room);
                    }}
                  />
                )}
              </>
            )}
            <View style={styles.sectionHeading}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                {currentFilters.length || nearby.origin ? 'Kết quả tìm kiếm' : 'Phòng mới đăng'}
              </Text>
              <Text style={styles.resultCount}>
                {loading ? 'Đang tải...' : `${listings.length} phòng`}
              </Text>
            </View>
            {currentFilters.length > 0 && (
              <View style={styles.activeFilters}>
                <Text numberOfLines={2} style={styles.activeFilterText}>
                  Đang lọc: {currentFilters.join(' · ')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Xóa bộ lọc"
                  onPress={() => applyFilters(EMPTY_FILTERS)}
                >
                  <Text style={styles.clearText}>Xóa</Text>
                </Pressable>
              </View>
            )}
            {filteredSamples && (
              <View style={styles.sampleNotice}>
                <Text style={styles.sampleNoticeText}>
                  Đang xem JSON mẫu · Kết nối backend để tải tin thật
                </Text>
                {errorMessage ? <Text style={styles.sampleErrorText}>{errorMessage}</Text> : null}
                <Pressable accessibilityRole="button" onPress={() => loadListings(filters)}>
                  <Text style={styles.sampleRetry}>Thử kết nối lại</Text>
                </Pressable>
              </View>
            )}
            {!filteredSamples && (errorMessage || savedError) ? (
              <Text accessibilityRole="alert" style={styles.listOperationError}>
                {errorMessage || savedError}
              </Text>
            ) : null}
            {!loading && !listings.length && (dataSource === 'api' || dataSource === 'sample') ? (
              <View style={styles.emptyState}>
                <Icon name="search" size={32} />
                <Text style={styles.emptyTitle}>Chưa có phòng phù hợp</Text>
                <Text style={styles.emptyText}>Thử đổi bộ lọc hoặc quay lại xem tất cả phòng.</Text>
                <ActionButton label="Xóa bộ lọc" secondary onPress={() => applyFilters(EMPTY_FILTERS)} />
              </View>
            ) : null}
            <View style={styles.grid}>
              {listings.map((listing, index) => (
                <View key={listing.id} style={discover && index > 0 ? styles.half : styles.full}>
                  <RoomCard
                    compact={!discover}
                    small={discover && index > 0}
                    listing={listing}
                    saved={savedIds.has(listing.id)}
                    saving={savedLoading || savingIds.has(listing.id)}
                    onToggleSave={!filteredSamples ? () => toggleSaved(listing) : undefined}
                    onPress={() => openPublicDetail(listing)}
                  />
                  {index === 0 && discover && listings.length > 1 && (
                    <Text accessibilityRole="header" style={[styles.sectionTitle, styles.more]}>
                      Khám phá thêm
                    </Text>
                  )}
                </View>
              ))}
            </View>
            {loading && !listings.length && (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={colors.green} />
                <Text style={styles.emptyText}>Đang tải danh sách phòng...</Text>
              </View>
            )}
            <View style={styles.listEndSpace} />
          </ScrollView>
        </>
      ) : null}

      {activeScreen === 'filters' ? (
        <Sheet onClose={() => setScreen('list')}>
          <FilterScreen
            filters={draft}
            onChange={setDraft}
            loading={loading}
            onBack={() => setScreen('list')}
            onApply={() => applyFilters(draft)}
            onReset={() => setDraft(EMPTY_FILTERS)}
            bottomInset={insets.bottom}
          />
        </Sheet>
      ) : null}

      {activeScreen === 'detail' && !selectedListing && pendingDetail ? (
        <View style={styles.unavailableScreen}>
          <Text style={styles.emptyTitle}>{pendingDetail.title}</Text>
          {detailLoading ? (
            <ActivityIndicator accessibilityLabel="Đang tải chi tiết phòng" color={colors.green} />
          ) : (
            <>
              <Text accessibilityRole="alert" style={styles.emptyText}>
                {detailError}
              </Text>
              <ActionButton
                label="Thử lại"
                onPress={() => openDetail(pendingDetail, detailReturnScreen)}
              />
            </>
          )}
          <ActionButton label="Quay lại danh sách" secondary onPress={backFromDetail} />
        </View>
      ) : null}

      {(activeScreen === 'detail' || activeScreen === 'viewingRequest') && selectedListing ? (
        <DetailScreen
          listing={selectedListing}
          imageIndex={detailImageIndex}
          onSimilar={
            pendingDetail && !detailError ? room => openDetail(room, detailReturnScreen) : undefined
          }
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
            <WorkspaceTab
              key={token}
              token={token}
              calendar={true}
              covers={covers}
              onListing={(id, title) => openDetail({ id, title }, 'requests')}
              topInset={insets.top}
              onExpired={handleViewingExpired}
              onBack={openSearchTab}
              onChanged={() => setNeedsRefresh(true)}
            />
          ) : (
            <ScrollView
              contentContainerStyle={[styles.savedContent, { paddingTop: Math.max(insets.top, 10) + 8 }]}
            >
              <Text style={styles.eyebrow}>THEO DÕI HẸN XEM</Text>
              <Text accessibilityRole="header" style={styles.savedTitle}>
                Lịch xem
              </Text>
              <Text style={styles.heroSub}>Đăng nhập để theo dõi lịch hẹn xem phòng của bạn.</Text>
              <View style={styles.savedEmpty}>
                <Icon name="date" size={38} />
                <Text style={styles.emptyTitle}>Đăng nhập để xem yêu cầu của bạn</Text>
                <Text style={styles.emptyText}>
                  Theo dõi trạng thái chấp nhận, từ chối hoặc hủy lịch hẹn đang chờ.
                </Text>
                <ActionButton label="Đăng nhập" onPress={openSignInForRequests} />
              </View>
            </ScrollView>
          )}
        </View>
      ) : null}

      {activeScreen === 'owner' ? (
        <View style={styles.flex}>
          {token ? (
            <WorkspaceTab
              key={token}
              token={token}
              calendar={false}
              topInset={insets.top}
              onExpired={expireOwnerSession}
              onBack={openSearchTab}
              onChanged={() => setNeedsRefresh(true)}
            />
          ) : (
            <ScrollView
              contentContainerStyle={[styles.savedContent, { paddingTop: Math.max(insets.top, 10) + 8 }]}
            >
              <Text style={styles.eyebrow}>QUẢN LÝ CHO THUÊ</Text>
              <Text accessibilityRole="header" style={styles.savedTitle}>
                Quản lý
              </Text>
              <Text style={styles.heroSub}>
                Đăng nhập để quản lý tin đăng, yêu cầu xem phòng và hợp đồng.
              </Text>
              <View style={styles.savedEmpty}>
                <Icon name="doc" size={38} />
                <Text style={styles.emptyTitle}>Đăng nhập để quản lý tin của bạn</Text>
                <Text style={styles.emptyText}>
                  Đăng tin mới, xử lý yêu cầu xem phòng và quản lý hợp đồng, hóa đơn cho thuê.
                </Text>
                <ActionButton label="Đăng nhập" onPress={openSignInForOwner} />
              </View>
            </ScrollView>
          )}
        </View>
      ) : null}

      {activeScreen === 'account' ? (
        <>
          <View style={[styles.flex, { paddingTop: insets.top }]}>
            <AuthScreen
              onExplore={openSearchTab}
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
    <View
      style={[
        styles.unavailableScreen,
        { paddingTop: Math.max(topInset, 12) + 8, paddingBottom: Math.max(bottomInset, 12) },
      ]}
    >
      <Icon name="house" size={40} />
      <Text accessibilityRole="header" style={styles.emptyTitle}>
        Tin này không còn khả dụng
      </Text>
      <Text style={styles.emptyText}>
        Chủ phòng có thể đã đóng hoặc gỡ tin. Hãy quay lại danh sách để chọn phòng khác.
      </Text>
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
      <ScrollView
        contentContainerStyle={[styles.savedContent, { paddingTop: Math.max(topInset, 10) + 8 }]}
      >
        <View style={styles.savedHeading}>
          <Text accessibilityRole="header" style={styles.savedTitle}>
            Phòng đã lưu
          </Text>
          {token && !loading && listings.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mở so sánh"
              hitSlop={12}
              disabled={savingIds.size > 0}
              onPress={onCompare}
            >
              <Icon name="compare" size={24} />
            </Pressable>
          )}
        </View>
        <Text style={styles.heroSub}>
          {token ? `${listings.length} phòng bạn đang cân nhắc` : 'Đăng nhập để xem những phòng đã lưu.'}
        </Text>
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
            <Icon name="heart" size={38} />
            <Text style={styles.emptyTitle}>Đăng nhập để xem tin đã lưu</Text>
            <Text style={styles.emptyText}>
              Tin được lưu theo tài khoản và sẽ còn đó khi bạn mở lại ứng dụng.
            </Text>
            <ActionButton label="Đăng nhập" onPress={onSignIn} />
          </View>
        ) : loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.green} />
            <Text style={styles.emptyText}>Đang tải tin đã lưu...</Text>
          </View>
        ) : error ? (
          <View style={styles.savedEmpty}>
            <Text style={styles.emptyTitle}>Chưa tải được danh sách</Text>
            <Text style={styles.emptyText}>{error}</Text>
            <ActionButton label="Thử lại" onPress={onRetry} />
          </View>
        ) : listings.length ? (
          listings.map(listing => (
            <RoomCard
              compact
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
            <Icon name="heart" size={38} />
            <Text style={styles.emptyTitle}>Chưa có phòng nào được lưu</Text>
            <Text style={styles.emptyText}>
              Chạm biểu tượng trái tim trên phòng bạn thích để lưu lại.
            </Text>
          </View>
        )}
      </ScrollView>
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
      {(
        [
          ['search', 'search', 'Tìm phòng', onSearch],
          ['saved', 'heart', 'Đã lưu', onSaved],
          ['requests', 'date', 'Lịch xem', onRequests],
          ['owner', 'home', 'Quản lý', onOwner],
          ['account', 'user', 'Tài khoản', onAccount],
        ] as const
      ).map(([tab, icon, label, onPress]) => (
        <Pressable
          key={tab}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === tab }}
          onPress={onPress}
          style={styles.tabButton}
        >
          <View style={[styles.tabIcon, active === tab && styles.tabPill]}>
            <Icon name={icon} color={active === tab ? colors.green : colors.muted} />
          </View>
          <Text style={[styles.tabLabel, active === tab && styles.tabActive]}>{label}</Text>
        </Pressable>
      ))}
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
  tabIcon: { width: 48, height: 30, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  tabPill: { backgroundColor: colors.greenSoft, borderRadius: 16, overflow: 'hidden' },
  more: { marginBottom: 12, marginTop: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  full: { width: '100%' },
  half: { width: '48.5%' },
  areaLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44 },
  brandLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  geoNote: { color: colors.ink, fontSize: 13, lineHeight: 18, marginVertical: 5 },
  app: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  listContent: { paddingHorizontal: 16, paddingBottom: 12 },
  locationTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  eyebrow: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 0.7 },
  locationText: { color: colors.ink, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  heroSub: { color: colors.muted, fontSize: 13, marginTop: 7, marginBottom: 17 },
  searchRow: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 15,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 5,
  },
  searchInput: { flex: 1, marginLeft: 7, color: colors.ink, fontSize: 14, paddingVertical: 10 },
  filterButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChips: { gap: 0, paddingTop: 12, paddingBottom: 20 },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  resultCount: { color: colors.muted, fontSize: 12 },
  activeFilters: {
    borderRadius: 11,
    backgroundColor: colors.greenSoft,
    paddingVertical: 9,
    paddingHorizontal: 11,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  activeFilterText: { flex: 1, color: colors.greenDark, fontSize: 12 },
  clearText: { color: colors.greenDark, fontWeight: '700', fontSize: 12 },
  sampleNotice: { marginBottom: 10, padding: 9, borderRadius: 10, backgroundColor: '#FFF5E6' },
  sampleNoticeText: { color: colors.warning, fontSize: 11, textAlign: 'center', fontWeight: '600' },
  sampleErrorText: { color: colors.muted, textAlign: 'center', fontSize: 10, marginTop: 3 },
  listOperationError: {
    color: colors.warning,
    backgroundColor: '#FFF5E6',
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
    marginBottom: 10,
  },
  sampleRetry: {
    color: colors.greenDark,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 6,
  },
  listEndSpace: { height: 18 },
  emptyState: {
    padding: 22,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  loadingBox: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 12 },
  brand: { color: colors.green, fontSize: 16, fontWeight: '800' },
  bottomBar: {
    minHeight: 58,
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 7,
  },
  tabButton: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', gap: 1 },
  savedContent: { flexGrow: 1, paddingHorizontal: 16 },
  compareEntry: { marginBottom: 14 },
  savedHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  savedTitle: { color: colors.ink, fontSize: 27, lineHeight: 34, fontWeight: '800', marginTop: 8 },
  savedEmpty: {
    flex: 1,
    minHeight: 280,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 12,
  },
  unavailableScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 14,
    backgroundColor: colors.paper,
  },
  tabLabel: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  tabActive: { color: colors.green, fontWeight: '800' },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
});
