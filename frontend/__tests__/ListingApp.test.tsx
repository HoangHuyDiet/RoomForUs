import React from 'react';
import { Alert, Image, PermissionsAndroid, Platform, Text, TextInput } from 'react-native';
import { LocationManager, type GeolocationPosition } from '@maplibre/maplibre-react-native';
import { RoomMap } from '../src/listings/RoomMap';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { launchImageLibrary } from 'react-native-image-picker';
import { ApiError } from '../src/api/client';
import AuthScreen from '../src/auth/AuthScreen';
import ListingApp from '../src/listings/ListingApp';
import { listingApi } from '../src/listings/api';
import { publicListingApi } from '../src/listings/publicApi';
import { savedListingApi } from '../src/listings/savedApi';
import { viewingApi } from '../src/listings/viewingApi';
import { authSessionStorage } from '../src/auth/sessionStorage';
import type { Listing } from '../src/listings/types';

jest.mock('../src/auth/AuthScreen', () => ({ __esModule: true, default: () => null }));
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: jest.fn() }));
jest.mock('../src/listings/publicApi', () => ({
  publicListingApi: { list: jest.fn(), detail: jest.fn(), similar: jest.fn() },
}));
jest.mock('../src/listings/savedApi', () => ({
  isUnauthorized: (error: { status?: number }) => error.status === 401,
  savedListingApi: { list: jest.fn(), save: jest.fn(), remove: jest.fn() },
}));
jest.mock('../src/listings/viewingApi', () => ({
  viewingApi: {
    create: jest.fn(),
    mine: jest.fn(),
    forListing: jest.fn(),
    cancel: jest.fn(),
    updateStatus: jest.fn(),
  },
}));
jest.mock('../src/auth/sessionStorage', () => ({
  authSessionStorage: {
    getToken: jest.fn().mockResolvedValue(null),
    saveToken: jest.fn(),
    clear: jest.fn(),
  },
}));
jest.mock('react-native-safe-area-context', () => {
  const { View: NativeView } = require('react-native');
  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => <NativeView>{children}</NativeView>,
    SafeAreaView: NativeView,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

const room = (id: string, title: string): Listing => ({
  id,
  title,
  description: 'Phòng có ban công.',
  provinceCity: 'TP. Hồ Chí Minh',
  wardCommune: 'Phường Linh Trung',
  streetAddress: '12 đường số 8',
  monthlyRent: 3_200_000,
  areaM2: 25,
  maxOccupants: 2,
  furnished: true,
  petsAllowed: false,
  photoUrls: [],
});

function roomImages(tree: ReactTestRenderer.ReactTestRenderer) {
  return tree.root.findAllByType(Image).map(image => image.props.source?.uri).filter(Boolean);
}

function pressableWithText(text: string, tree: ReactTestRenderer.ReactTestRenderer) {
  return tree.root.findAll(node => typeof node.props.onPress === 'function').find(node =>
    node.findAllByType(Text).some(child => child.props.children === text),
  );
}

function visibleText(tree: ReactTestRenderer.ReactTestRenderer) {
  return tree.root.findAllByType(Text).map(node => String(node.props.children)).join(' ');
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('public listing screens', () => {
  let tree: ReactTestRenderer.ReactTestRenderer;
  const api = jest.mocked(publicListingApi);
  const saved = jest.mocked(savedListingApi);
  const viewing = jest.mocked(viewingApi);
  const storage = jest.mocked(authSessionStorage);

  beforeEach(() => {
    api.list.mockReset();
    api.similar.mockReset().mockResolvedValue([]);
    api.detail.mockReset();
    saved.list.mockReset();
    saved.save.mockReset();
    saved.remove.mockReset();
    jest.mocked(launchImageLibrary).mockReset();
    viewing.create.mockReset();
    viewing.mine.mockReset();
    viewing.forListing.mockReset();
    viewing.cancel.mockReset();
    viewing.updateStatus.mockReset();
    viewing.mine.mockResolvedValue({
      items: [],
      page: 0,
      size: 20,
      totalElements: 0,
      totalPages: 0,
    });
    storage.getToken.mockReset();
    storage.saveToken.mockReset();
    storage.clear.mockReset();
    storage.clear.mockResolvedValue(undefined);
    saved.list.mockResolvedValue([]);
    storage.getToken.mockResolvedValue(null);
  });

  afterEach(() => act(() => tree?.unmount()));

  async function press(text: string) {
    await act(async () => { pressableWithText(text, tree)!.props.onPress(); });
  }

  async function switchAccount(token: string) {
    await press('Tài khoản');
    await act(async () => {
      tree.root.findByType(AuthScreen).props.onSessionTokenChange(token);
    });
  }

  function tapHeart(label: string) {
    act(() => {
      tree.root.findByProps({ accessibilityLabel: label }).props.onPress({ stopPropagation: jest.fn() });
    });
  }

  it('opens a live detail from an appointment and returns to the calendar', async () => {
    const listing = room('room-from-calendar', 'Phòng đã hẹn');
    storage.getToken.mockResolvedValue('viewer');
    api.list.mockResolvedValue([]);
    api.detail.mockResolvedValue(listing);
    viewing.mine.mockResolvedValue({ page:0,totalPages:1,items:[{
      id:'appointment',listingId:listing.id,listingTitle:listing.title,listingStatus:'PUBLISHED',
      preferredAt:'2026-12-30T06:00:00Z',requesterId:'tenant',createdAt:'2026-12-26T07:00:00Z',
      status:'PENDING',occupantCount:1,hasPets:false,note:'',
    }]});
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press('Lịch xem');
    await press('Xem chi tiết');
    expect(api.detail).toHaveBeenCalledWith(listing.id);
    await act(async () => { tree.root.findByProps({accessibilityLabel: 'Quay lại danh sách phòng'}).props.onPress(); });
    expect(pressableWithText('Lịch xem', tree)!.props.accessibilityState.selected).toBe(true);
    expect(visibleText(tree)).toContain(listing.title);
  });

  it('switches from sent appointments to published and closed owner listings', async () => {
    storage.getToken.mockResolvedValue('viewer');
    api.list.mockResolvedValue([]);
    const mine = jest.spyOn(listingApi, 'mine').mockResolvedValue({
      items: (['DRAFT', 'PUBLISHED', 'CLOSED'] as const).map(status => ({
        ...room(status, 'Tin ' + status), status, photos: [],
      })),
      page: 0, totalPages: 1,
    });
    try {
      await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
      await press('Lịch xem');
      expect(viewing.mine).toHaveBeenCalled();
      await press('Nhận được');
      expect(mine).toHaveBeenCalledWith('viewer', 0);
      expect(visibleText(tree)).toContain('Tin PUBLISHED');
      expect(visibleText(tree)).toContain('Tin CLOSED');
      expect(visibleText(tree)).not.toContain('Tin DRAFT');
      await press('Đã gửi');
      expect(visibleText(tree)).not.toContain('Tin PUBLISHED');
    } finally {
      mine.mockRestore();
    }
  });

  it('opens the requested photo from the gallery thumbnails', async () => {
    const source = { ...room('a','Phòng có hai ảnh'), photoUrls:['a.jpg','b.jpg'] };
    api.list.mockResolvedValue([source]);
    api.detail.mockResolvedValue(source);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(source.title);
    act(() => tree.root.findByProps({accessibilityLabel:'Xem ảnh 2'}).props.onPress());
    expect(roomImages(tree)[0]).toBe('b.jpg');
    expect(tree.root.findByProps({accessibilityLabel:'Xem ảnh 2'}).props.accessibilityState.selected).toBe(true);
  });

  it('prevents requesting more roommate places than are available', async () => {
    storage.getToken.mockResolvedValue('viewer');
    const source = { ...room('a','Phòng còn một chỗ'), maxOccupants:4, roommateWanted:true, availableSpots:1 };
    api.list.mockResolvedValue([source]);
    api.detail.mockResolvedValue(source);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(source.title);
    await press('Yêu cầu xem phòng');
    act(() => tree.root.findByProps({accessibilityLabel:'Số người ở'}).props.onChangeText('2'));
    await press('Gửi yêu cầu xem');
    expect(viewing.create).not.toHaveBeenCalled();
    expect(visibleText(tree)).toContain('chỉ còn 1 chỗ ở ghép');
  });

  it('keeps the original detail usable if similar listings fail to load', async () => {
    const source = room('a', 'Phòng gốc');
    api.list.mockResolvedValue([source]);
    api.detail.mockResolvedValueOnce(source);
    api.similar.mockRejectedValueOnce(new Error('Mất mạng'));
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(source.title);
    expect(visibleText(tree)).toContain(source.title);
    expect(visibleText(tree)).toContain('Yêu cầu xem phòng');
    expect(visibleText(tree)).not.toContain('Phòng tương tự');
    await act(async () => { tree.root.findByProps({ accessibilityLabel: 'Quay lại danh sách phòng' }).props.onPress(); });
    expect(visibleText(tree)).toContain(source.title);
  });

  it('prevents a viewing request when a suggestion has just closed', async () => {
    const source = room('a', 'Phòng gốc');
    const suggestion = room('b', 'Phòng gợi ý');
    api.list.mockResolvedValue([source]);
    api.detail.mockResolvedValueOnce(source).mockRejectedValueOnce(new ApiError('Closed', 404));
    api.similar.mockResolvedValueOnce([suggestion]);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(source.title);
    await press(suggestion.title);
    expect(api.detail).toHaveBeenLastCalledWith(suggestion.id);
    expect(visibleText(tree)).toContain('Tin này không còn khả dụng');
    expect(visibleText(tree)).not.toContain('Yêu cầu xem phòng');
    await press('Quay lại danh sách');
    expect(visibleText(tree)).toContain(source.title);
    expect(visibleText(tree)).not.toContain(suggestion.title);
  });

  it('opens a suggestion through live detail, keeping the search list intact', async () => {
    const source = room('a', 'Phòng gốc');
    const suggestion = room('b', 'Phòng gợi ý');
    api.list.mockResolvedValue([source]);
    api.detail.mockResolvedValueOnce(source).mockResolvedValueOnce({ ...suggestion, title: 'Giá đã đổi' });
    api.similar.mockResolvedValueOnce([suggestion]);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(source.title);
    await press(suggestion.title);
    expect(api.detail).toHaveBeenLastCalledWith('b');
    expect(visibleText(tree)).toContain('Giá đã đổi');
    expect(visibleText(tree)).not.toContain('Phòng tương tự');
    await act(async () => { tree.root.findByProps({ accessibilityLabel: 'Quay lại danh sách phòng' }).props.onPress(); });
    expect(visibleText(tree)).toContain(source.title);
    expect(visibleText(tree)).not.toContain('Giá đã đổi');
  });

  it('opens the owner tab directly after signing in from that tab', async () => {
    api.list.mockResolvedValue([]);
    const mine = jest.spyOn(listingApi, 'mine').mockResolvedValue({ items: [], page: 0, totalPages: 0 });
    try {
      await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
      await press('Quản lý');
      expect(visibleText(tree)).toContain('Đăng nhập để quản lý tin của bạn');
      await press('Đăng nhập');
      expect(tree.root.findByType(AuthScreen).props.showOwnerEntry).toBe(false);
      expect(tree.root.findByType(AuthScreen).props.externalNotice).toBe('Đăng nhập để quản lý tin của bạn.');
      await act(async () => {
        tree.root.findByType(AuthScreen).props.onSessionTokenChange('owner');
      });
      expect(mine).toHaveBeenCalledWith('owner', 0);
      expect(visibleText(tree)).toContain('Bạn chưa có tin phòng nào.');
    } finally {
      mine.mockRestore();
    }
  });

  describe('map and nearby rooms on Android', () => {
    const a = { ...room('a', 'Ban công'), latitude: 21, longitude: 105 };
    const b = { ...room('b', 'Cửa sổ'), latitude: 21.02, longitude: 105 };
    const missing = room('c', 'Chưa ghim');
    const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
    const coarse = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
    type Grants = Awaited<ReturnType<typeof PermissionsAndroid.requestMultiple>>;
    const grants = (precise: boolean, approx: boolean) => ({
      [fine]: precise ? 'granted' : 'denied',
      [coarse]: approx ? 'granted' : 'denied',
    } as Grants);

    beforeEach(async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue(grants(true, true));
      jest.mocked(LocationManager.addListener).mockClear();
      jest.mocked(LocationManager.removeListener).mockClear();
      api.list.mockResolvedValue([a, b, missing]);
      await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    });
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('maps only coordinates from the filtered list and opens the selected ID without GPS', async () => {
      expect(visibleText(tree)).toContain('Chưa ghim');
      api.list.mockResolvedValue([b, missing]);
      await press('Cho nuôi thú cưng');
      await press('Bản đồ (1)');
      const map = tree.root.findByType(RoomMap);
      expect(map.props.pins).toEqual([b]);
      expect(map.props.missing).toBe(1);
      expect(PermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
      expect(LocationManager.addListener).not.toHaveBeenCalled();
      api.detail.mockResolvedValue(b);
      await act(async () => { await map.props.onOpen(map.props.pins[0],true); });
      expect(api.detail).toHaveBeenCalledWith('b');
      expect(visibleText(tree)).toContain('Cửa sổ');
      await act(async () => { tree.root.findByProps({ accessibilityLabel: 'Quay lại danh sách phòng' }).props.onPress(); });
      expect(tree.root.findByType(RoomMap).props.pins).toEqual([b]);
      expect(tree.root.findByType(RoomMap).props.previous).toEqual({id:'b', offline:true});
    });

    it('keeps keyword, area and price after permission denial', async () => {
      jest.mocked(PermissionsAndroid.requestMultiple).mockResolvedValue(grants(false, false));
      await press('Tối đa 3 triệu');
      await press('Quanh đây');
      expect(visibleText(tree)).toContain('Chưa có quyền vị trí');
      expect(visibleText(tree)).toContain('Chưa ghim');
      expect(LocationManager.addListener).not.toHaveBeenCalled();
      const input = tree.root.findByType(TextInput);
      act(() => input.props.onChangeText('Linh Trung'));
      await act(async () => { input.props.onSubmitEditing(); });
      await act(async () => tree.root.findByProps({accessibilityLabel:'Chọn khu vực'}).props.onPress());
      const area = tree.root.findByProps({accessibilityLabel:'Khu vực tìm phòng'});
      act(() => area.props.onChangeText('Thủ Đức'));
      await press('Áp dụng bộ lọc');
      expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Linh Trung', area: 'Thủ Đức', maxPrice: '3000000' }));
      expect(PermissionsAndroid.requestMultiple).toHaveBeenCalledTimes(1);
    });

    it('accepts approximate fixes, applies the radius locally and restores missing rooms', async () => {
      jest.mocked(PermissionsAndroid.requestMultiple).mockResolvedValue(grants(false, true));
      await press('Quanh đây');
      const fix = jest.mocked(LocationManager.addListener).mock.calls[0][0];
      act(() => fix({ coords: a, timestamp: Date.now() } as unknown as GeolocationPosition));
      expect(LocationManager.removeListener).toHaveBeenCalledWith(fix);
      expect(visibleText(tree)).toContain('Vị trí gần đúng');
      expect(visibleText(tree)).not.toContain('Chưa ghim');
      expect(visibleText(tree)).toContain('Cửa sổ');
      await press('1 km');
      expect(visibleText(tree)).toContain('Ban công');
      expect(visibleText(tree)).not.toContain('Cửa sổ');
      await press('Tắt Quanh đây');
      expect(visibleText(tree)).toContain('Chưa ghim');
      expect(api.list).toHaveBeenCalledTimes(1);
    });

    it('ignores a cached fix and stops GPS if location is turned off', async () => {
      const timers = jest.spyOn(globalThis, 'setTimeout');
      await press('Quanh đây');
      const fix = jest.mocked(LocationManager.addListener).mock.calls[0][0];
      act(() => {
        fix({ coords: a, timestamp: Date.now() - 100000 } as unknown as GeolocationPosition);
        const timeout = timers.mock.calls.find(([, delay]) => delay === 15000);
        if (!timeout) throw new Error('Missing location timeout');
        timeout[0]();
      });
      expect(LocationManager.removeListener).toHaveBeenCalledWith(fix);
      expect(visibleText(tree)).toContain('Hãy bật định vị');
      expect(visibleText(tree)).toContain('Chưa ghim');
    });

    it('ignores delayed permission after leaving search', async () => {
      const result = deferred<Grants>();
      jest.mocked(PermissionsAndroid.requestMultiple).mockReturnValueOnce(result.promise);
      await press('Quanh đây');
      await press('Tài khoản');
      await act(async () => result.resolve(grants(true, true)));
      expect(LocationManager.addListener).not.toHaveBeenCalled();
    });
  });

  describe('RF-11 saved room comparison', () => {
    const a = room('a', 'Phòng số một');
    const b = room('b', 'Phòng số hai');
    const c = room('c', 'Phòng số ba');

    async function openPicker() {
      storage.getToken.mockResolvedValue('A');
      api.list.mockResolvedValue([a, b, c]);
      saved.list.mockResolvedValue([a, b, c]);
      await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
      await press('Đã lưu');
      await press('Chọn phòng để so sánh');
    }

    async function tap(label: string) {
      await act(async () => {
        tree.root.findByProps({ accessibilityLabel: label }).props.onPress();
      });
    }

    async function comparePair() {
      await openPicker();
      await press(a.title);
      await press(b.title);
      await press('So sánh');
    }

    it('requires two different IDs, supports deselection and keeps the pair on a third tap', async () => {
      await openPicker();
      expect(visibleText(tree)).toContain('Đã chọn 0/2');
      await press(a.title);
      expect(pressableWithText('So sánh', tree)!.props.disabled).toBe(true);
      await press(a.title);
      expect(visibleText(tree)).toContain('Đã chọn 0/2');
      await press(b.title);
      await press(a.title);
      await press(c.title);
      expect(visibleText(tree)).toContain('Chỉ được chọn 2 phòng');
      expect(visibleText(tree)).toContain('Đã chọn 2/2');
      expect(pressableWithText('So sánh', tree)!.props.disabled).toBe(false);
      api.detail.mockResolvedValueOnce(b).mockResolvedValueOnce(a);
      await press('So sánh');
      expect(api.detail.mock.calls).toEqual([['b'], ['a']]);
    });

    it('aligns fresh detail values and covers by selection order, with a return path from both rooms', async () => {
      const first = deferred<Listing>();
      api.detail.mockReturnValueOnce(first.promise).mockResolvedValueOnce({
        ...b, monthlyRent: 2_890_000, furnished: false, photoUrls: ['second.jpg'],
      });
      await comparePair();
      expect(api.detail).toHaveBeenCalledTimes(2);
      expect(visibleText(tree)).toContain('Đang tải thông tin hai phòng');
      await act(async () => {
        first.resolve({ ...a, monthlyRent: 3_250_000, petsAllowed: true, photoUrls: ['first.jpg', 'extra.jpg'] });
      });
      const labels = tree.root.findAllByType(Text).map(node => node.props.accessibilityLabel);
      expect(labels).toEqual(expect.arrayContaining([
        'Phòng số một, Giá thuê mỗi tháng, 3.250.000 đ',
        'Phòng số hai, Giá thuê mỗi tháng, 2.890.000 đ',
        'Phòng số một, Thú cưng, Cho phép nuôi',
        'Phòng số hai, Thú cưng, Không cho nuôi',
        'Phòng số hai, Nội thất, Cơ bản',
      ]));
      expect(roomImages(tree)).toEqual(['first.jpg', 'second.jpg']);
      api.detail
        .mockResolvedValueOnce({ ...a, photoUrls: ['updated.jpg', 'extra.jpg'] })
        .mockResolvedValueOnce({ ...b, photoUrls: ['second.jpg'] });
      await tap('Xem chi tiết Phòng số một');
      expect(roomImages(tree)[0]).toBe('updated.jpg');
      await tap('Ảnh tiếp theo');
      expect(roomImages(tree)[0]).toBe('extra.jpg');
      await tap('Quay lại so sánh');
      expect(roomImages(tree)).toEqual(['updated.jpg', 'second.jpg']);
      await tap('Xem chi tiết Phòng số hai');
      expect(roomImages(tree)[0]).toBe('second.jpg');
      await tap('Quay lại so sánh');
      expect(visibleText(tree)).toContain('So sánh phòng');
      expect(api.detail.mock.calls).toEqual([['a'], ['b'], ['a'], ['b']]);
    });

    it('replaces only the room closed after the comparison table was loaded', async () => {
      const recheck = deferred<Listing>();
      api.detail.mockResolvedValueOnce(a).mockResolvedValueOnce(b).mockReturnValueOnce(recheck.promise);
      await comparePair();
      await tap('Xem chi tiết Phòng số hai');
      expect(visibleText(tree)).not.toContain('Còn phòng');
      expect(visibleText(tree)).toContain('Đang tải chi tiết phòng');
      await act(async () => { recheck.reject(new ApiError('Closed', 404)); });
      expect(visibleText(tree)).toContain('“Phòng số hai” không còn khả dụng.');
      expect(visibleText(tree)).not.toContain('Còn phòng');
      await press('Chọn phòng khác');
      expect(visibleText(tree)).not.toContain(b.title);
      expect(visibleText(tree)).toContain('Đã chọn 1/2');
      await press(c.title);
      api.detail.mockResolvedValueOnce(a).mockResolvedValueOnce(c);
      await press('So sánh');
      expect(api.detail.mock.calls).toEqual([['a'], ['b'], ['b'], ['a'], ['c']]);
      expect(saved.remove).not.toHaveBeenCalled();
    });

    it('retries only the opened detail on a network error without showing a stale preview', async () => {
      api.detail.mockResolvedValueOnce(a).mockResolvedValueOnce(b)
        .mockRejectedValueOnce(new Error('Offline'))
        .mockResolvedValueOnce({ ...a, description: 'Thông tin mới nhất' });
      await comparePair();
      await tap('Xem chi tiết Phòng số một');
      expect(visibleText(tree)).not.toContain('Còn phòng');
      expect(visibleText(tree)).not.toContain(a.description);
      await press('Thử lại');
      expect(api.detail.mock.calls).toEqual([['a'], ['b'], ['a'], ['a']]);
      expect(visibleText(tree)).toContain('Thông tin mới nhất');
      await tap('Quay lại so sánh');
      expect(visibleText(tree)).toContain('Giá thuê mỗi tháng');
    });

    it('ignores a late detail 404 after returning to the table and opening the other room', async () => {
      const late = deferred<Listing>();
      api.detail.mockResolvedValueOnce(a).mockResolvedValueOnce(b)
        .mockReturnValueOnce(late.promise).mockResolvedValueOnce(b);
      await comparePair();
      await tap('Xem chi tiết Phòng số một');
      expect(api.detail.mock.calls).toEqual([['a'], ['b'], ['a']]);
      await tap('Quay lại so sánh');
      await tap('Xem chi tiết Phòng số hai');
      await act(async () => { late.reject(new ApiError('Closed', 404)); });
      expect(visibleText(tree)).toContain(b.title);
      expect(visibleText(tree)).not.toContain('không còn khả dụng');
      await tap('Quay lại so sánh');
      expect(visibleText(tree)).toContain(a.title);
    });

    it('stays on the table if the user backs out before detail loading finishes', async () => {
      const late = deferred<Listing>();
      api.detail.mockResolvedValueOnce(a).mockResolvedValueOnce(b).mockReturnValueOnce(late.promise);
      await comparePair();
      await tap('Xem chi tiết Phòng số hai');
      await tap('Quay lại so sánh');
      await act(async () => { late.resolve(b); });
      expect(visibleText(tree)).toContain('Giá thuê mỗi tháng');
      expect(visibleText(tree)).not.toContain('Còn phòng');
    });

    it('keeps the available room and replaces only the one that returned 404', async () => {
      api.detail.mockRejectedValueOnce(new ApiError('Closed', 404)).mockResolvedValueOnce(b);
      await comparePair();
      expect(visibleText(tree)).toContain('“Phòng số một” không còn khả dụng.');
      await press('Chọn phòng khác');
      expect(visibleText(tree)).not.toContain(a.title);
      expect(visibleText(tree)).toContain('Đã chọn 1/2');
      await press(c.title);
      api.detail.mockResolvedValueOnce(b).mockResolvedValueOnce(c);
      await press('So sánh');
      expect(api.detail.mock.calls.slice(-2)).toEqual([['b'], ['c']]);
      expect(saved.remove).not.toHaveBeenCalled();
      await tap('Quay lại chọn phòng');
      await tap('Quay lại Đã lưu');
      expect(visibleText(tree)).not.toContain(a.title);
      await press('Tìm phòng');
      expect(visibleText(tree)).not.toContain(a.title);
    });

    it('clears both slots when both listings are unavailable', async () => {
      api.detail.mockRejectedValue(new ApiError('Closed', 404));
      await comparePair();
      expect(visibleText(tree)).toContain('“Phòng số một” không còn khả dụng.');
      expect(visibleText(tree)).toContain('“Phòng số hai” không còn khả dụng.');
      await press('Chọn phòng khác');
      expect(visibleText(tree)).toContain('Đã chọn 0/2');
      expect(visibleText(tree)).toContain('Bạn cần lưu ít nhất hai phòng');
      expect(visibleText(tree)).toContain(c.title);
    });

    it('ignores an older comparison after choosing a different pair', async () => {
      const late = deferred<Listing>();
      api.detail.mockReturnValueOnce(late.promise).mockResolvedValueOnce(b);
      await comparePair();
      await tap('Quay lại chọn phòng');
      await press(b.title);
      await press(c.title);
      api.detail.mockResolvedValueOnce(a).mockResolvedValueOnce(c);
      await press('So sánh');
      await act(async () => { late.reject(new ApiError('Closed', 404)); });
      expect(visibleText(tree)).toContain('Giá thuê mỗi tháng');
      expect(visibleText(tree)).toContain(a.title);
      expect(visibleText(tree)).toContain(c.title);
      expect(visibleText(tree)).not.toContain(b.title);
    });

    it('retries after a network error without reselecting either room', async () => {
      api.detail.mockResolvedValueOnce(a).mockRejectedValueOnce(new Error('Offline'));
      await comparePair();
      expect(visibleText(tree)).toContain('Hãy kiểm tra kết nối');
      api.detail.mockResolvedValueOnce(a).mockResolvedValueOnce(b);
      await press('Thử lại');
      expect(api.detail.mock.calls).toEqual([['a'], ['b'], ['a'], ['b']]);
      expect(visibleText(tree)).toContain('Giá thuê mỗi tháng');
    });

    it('discards selections and late responses after leaving comparison and changing accounts', async () => {
      const pending = deferred<Listing>();
      api.detail.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(b);
      await comparePair();
      await tap('Quay lại chọn phòng');
      await tap('Quay lại Đã lưu');
      await switchAccount('B');
      await press('Đã lưu');
      await press('Chọn phòng để so sánh');
      await act(async () => { pending.reject(new ApiError('Closed', 404)); });
      expect(visibleText(tree)).toContain('Đã chọn 0/2');
      expect(visibleText(tree)).toContain(a.title);
      expect(visibleText(tree)).not.toContain('không còn khả dụng');
    });
  });

  it.each(['save', 'remove'] as const)('ignores a late %s after changing accounts', async operation => {
    const listing = room('a', 'Phòng đang thao tác');
    const pending = deferred<null>();
    const removing = operation === 'remove';
    storage.getToken.mockResolvedValue('A');
    api.list.mockResolvedValue([listing]);
    saved.list.mockResolvedValue(removing ? [listing] : []);
    saved[operation].mockReturnValueOnce(pending.promise);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    tapHeart(removing ? 'Bỏ lưu phòng' : 'Lưu phòng');
    expect(saved[operation]).toHaveBeenCalledWith('A', listing.id);

    await switchAccount('B');
    await press('Đã lưu');
    expect(saved.list).toHaveBeenLastCalledWith('B');
    await act(async () => { pending.resolve(null); });
    expect(visibleText(tree).includes(listing.title)).toBe(removing);
  });

  it('ignores an old 401 and leaves the new account’s pending save disabled', async () => {
    const listing = room('shared', 'Cùng một phòng');
    const first = deferred<null>();
    const second = deferred<null>();
    storage.getToken.mockResolvedValue('A');
    api.list.mockResolvedValue([listing]);
    saved.save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    tapHeart('Lưu phòng');
    await switchAccount('B');
    await press('Tìm phòng');
    tapHeart('Lưu phòng');
    expect(saved.save).toHaveBeenLastCalledWith('B', listing.id);
    await act(async () => { first.reject(new ApiError('Expired A', 401)); });
    expect(storage.clear).not.toHaveBeenCalled();
    expect(tree.root.findByProps({ accessibilityLabel: 'Lưu phòng' }).props.disabled).toBe(true);
    await act(async () => { second.resolve(null); });
    expect(tree.root.findByProps({ accessibilityLabel: 'Bỏ lưu phòng' }).props.disabled).toBe(false);
  });

  it('refreshes the filtered results after replacing a published cover from the owner tab', async () => {
    const before = { ...room('studio', 'Studio gần đại học'), monthlyRent: 2_900_000, photoUrls: ['old-cover.png'] };
    const after = { ...before, photoUrls: ['new-cover.png'] };
    const owned = { ...before, status: 'PUBLISHED' as const, photos: [{ imageUrl: 'old-cover.png', sortOrder: 0 }] };
    const photos = [{ imageUrl: 'new-cover.png', sortOrder: 0 }];
    storage.getToken.mockResolvedValue('owner');
    api.list.mockResolvedValue([before]);
    jest.spyOn(listingApi, 'mine').mockResolvedValue({ items: [owned], page: 0, totalPages: 1 });
    jest.spyOn(listingApi, 'uploadImage').mockResolvedValue({ imageUrl: 'new-cover.png' });
    const update = jest.spyOn(listingApi, 'update').mockResolvedValue({ ...owned, photos });
    jest.mocked(launchImageLibrary).mockResolvedValueOnce({
      assets: [{ uri: 'file:///studio.png', type: 'image/png', fileName: 'studio.png' }],
    });
    try {
      await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
      await press('Tối đa 3 triệu');
      expect(roomImages(tree)[0]).toBe('old-cover.png');
      await press('Quản lý');
      await press('Sửa tin');
      await press('Bỏ ảnh 1');
      await press('Chọn ảnh từ bộ sưu tập');
      await press('Lưu thay đổi');
      expect(update).toHaveBeenCalledWith('owner', before.id, expect.objectContaining({ photos }));
      api.list.mockResolvedValue([after]);
      await press('Tìm phòng');
      expect(roomImages(tree)[0]).toBe('new-cover.png');
      expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ maxPrice: '3000000' }));
      expect(visibleText(tree)).not.toContain('Chưa có ảnh phòng');
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('refreshes the active search when the detail price exceeds the selected maximum', async () => {
    const listing = { ...room('changed', 'Phòng tăng giá'), monthlyRent: 2_800_000 };
    api.list.mockResolvedValue([listing]);
    api.detail.mockResolvedValue({ ...listing, monthlyRent: 3_500_000 });
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press('Tối đa 3 triệu');
    expect(visibleText(tree)).toContain('2,8 triệu');
    const refresh = deferred<Listing[]>();
    api.list.mockClear().mockReturnValueOnce(refresh.promise);
    await press(listing.title);
    expect(visibleText(tree)).toContain('3,5 triệu');
    await act(async () => { tree.root.findByProps({ accessibilityLabel: 'Quay lại danh sách phòng' }).props.onPress(); });
    expect(visibleText(tree)).not.toContain(listing.title);
    expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ maxPrice: '3000000' }));
    await act(async () => { refresh.resolve([]); });
    expect(visibleText(tree)).toContain('Chưa có phòng phù hợp');
  });

  it('keeps the last public results if refreshing the search tab fails', async () => {
    const studio = { ...room('studio', 'Studio thực tế'), photoUrls: ['cover.jpg'] };
    api.list.mockResolvedValueOnce([studio]).mockRejectedValueOnce(new Error('Offline'));
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press('Tìm phòng');
    expect(visibleText(tree)).toContain(studio.title);
    expect(visibleText(tree)).toContain('Chưa cập nhật được danh sách');
    expect(visibleText(tree)).not.toContain('Đang xem JSON mẫu');
    api.list.mockResolvedValueOnce([{ ...studio, photoUrls: [] }]);
    await press('Tìm phòng');
    expect(visibleText(tree)).toContain('Chưa có ảnh phòng');
    expect(visibleText(tree)).not.toContain('Chưa cập nhật được danh sách');
  });

  it('refreshes saved rooms when the tab is reopened', async () => {
    const listing = room('removed', 'Phòng vừa đóng');
    storage.getToken.mockResolvedValue('A');
    api.list.mockResolvedValue([]);
    saved.list.mockResolvedValue([listing]);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press('Đã lưu');
    expect(visibleText(tree)).toContain(listing.title);
    await press('Tìm phòng');
    saved.list.mockResolvedValue([]);
    await press('Đã lưu');
    expect(visibleText(tree)).not.toContain(listing.title);
    expect(visibleText(tree)).toContain('Chưa có phòng nào được lưu');
  });

  it('shows an unavailable state and removes only the closed room on return', async () => {
    const listing = room('listing-1', 'Studio đã đóng');
    const available = room('listing-2', 'Studio còn trống');
    api.list.mockResolvedValue([listing, available]);
    api.detail.mockRejectedValue(new ApiError('Not found', 404));

    await act(async () => {
      tree = ReactTestRenderer.create(<ListingApp />);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    const listingCard = tree.root.findAll(node => typeof node.props.onPress === 'function').find(node =>
      String(node.props.accessibilityLabel ?? '').includes(listing.title),
    );
    expect(listingCard).toBeDefined();

    await act(async () => {
      await listingCard!.props.onPress();
    });

    expect(visibleText(tree)).toContain('Tin này không còn khả dụng');
    expect(visibleText(tree)).not.toContain(listing.title);

    act(() => { pressableWithText('Quay lại danh sách', tree)!.props.onPress(); });
    expect(visibleText(tree)).not.toContain(listing.title);
    expect(visibleText(tree)).toContain(available.title);
    expect(visibleText(tree)).toContain('1 phòng');
  });

  it('retries the active filter after a detail 404 and ignores the earlier search', async () => {
    const closed = { ...room('closed', 'Phòng đã đóng'), monthlyRent: 2_500_000 };
    const available = { ...room('open', 'Phòng mới'), monthlyRent: 2_800_000 };
    const stale = deferred<Listing[]>();
    const refreshed = deferred<Listing[]>();
    api.list
      .mockResolvedValueOnce([closed])
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(refreshed.promise);
    api.detail.mockRejectedValueOnce(new ApiError('Not found', 404));

    await act(async () => {
      tree = ReactTestRenderer.create(<ListingApp />);
    });
    act(() => { pressableWithText('Tối đa 3 triệu', tree)!.props.onPress(); });
    await act(async () => {
      await pressableWithText(closed.title, tree)!.props.onPress();
    });
    expect(visibleText(tree)).toContain('Tin này không còn khả dụng');
    act(() => { pressableWithText('Quay lại danh sách', tree)!.props.onPress(); });

    await act(async () => {
      stale.resolve([closed]);
      await stale.promise;
    });
    expect(visibleText(tree)).not.toContain(closed.title);
    expect(visibleText(tree)).toContain('Đang tải...');
    expect(api.list).toHaveBeenCalledTimes(3);
    expect(api.list.mock.calls[2][0]).toEqual(api.list.mock.calls[1][0]);
    expect(api.list.mock.calls[2][0].maxPrice).toBe('3000000');

    await act(async () => {
      refreshed.resolve([available]);
      await refreshed.promise;
    });
    expect(visibleText(tree)).toContain(available.title);
    expect(visibleText(tree)).toContain('1 phòng');
    expect(visibleText(tree)).not.toContain(closed.title);
  });

  it('saves a room, restores it on restart and removes it for the signed-in account', async () => {
    const listing = room('room-1', 'Studio gần trường');
    storage.getToken.mockResolvedValue('session');
    api.list.mockResolvedValue([listing]);
    saved.list.mockResolvedValueOnce([]).mockResolvedValue([listing]);
    saved.save.mockResolvedValueOnce(null);
    saved.remove.mockResolvedValueOnce(null);

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Lưu phòng' }).props.onPress({ stopPropagation: jest.fn() });
    });
    expect(saved.save).toHaveBeenCalledWith('session', listing.id);
    await act(async () => { pressableWithText('Đã lưu', tree)!.props.onPress(); });
    expect(visibleText(tree)).toContain(listing.title);

    act(() => tree.unmount());
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    expect(saved.list).toHaveBeenLastCalledWith('session');
    await act(async () => { pressableWithText('Đã lưu', tree)!.props.onPress(); });
    expect(visibleText(tree)).toContain(listing.title);
    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Bỏ lưu phòng' }).props.onPress({ stopPropagation: jest.fn() });
    });
    expect(saved.remove).toHaveBeenCalledWith('session', listing.id);
    expect(visibleText(tree)).toContain('Chưa có phòng nào được lưu');
  });

  it('removes an unavailable room from both tabs without deleting the saved record', async () => {
    const closed = room('closed', 'Tin hết phòng');
    storage.getToken.mockResolvedValue('session');
    api.list.mockResolvedValue([closed]);
    saved.list.mockResolvedValue([closed]);
    api.detail.mockRejectedValueOnce(new ApiError('Not found', 404));

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await act(async () => { pressableWithText('Đã lưu', tree)!.props.onPress(); });
    await act(async () => { await pressableWithText(closed.title, tree)!.props.onPress(); });
    act(() => { pressableWithText('Quay lại danh sách', tree)!.props.onPress(); });
    expect(visibleText(tree)).toContain('Chưa có phòng nào được lưu');
    expect(saved.remove).not.toHaveBeenCalled();
    act(() => { pressableWithText('Tìm phòng', tree)!.props.onPress(); });
    expect(visibleText(tree)).toContain('Chưa có phòng phù hợp');
  });

  it('shows no guessed details while a saved room is loading or offline and supports retry', async () => {
    const listing = { ...room('pet', 'Studio'), petsAllowed: true };
    const pending = deferred<Listing>();
    storage.getToken.mockResolvedValue('A');
    api.list.mockResolvedValue([]);
    saved.list.mockResolvedValue([{
      id: listing.id, title: listing.title, provinceCity: listing.provinceCity,
      wardCommune: listing.wardCommune, monthlyRent: listing.monthlyRent,
      areaM2: listing.areaM2, maxOccupants: listing.maxOccupants, photoUrls: [],
    }]);
    api.detail.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(listing);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press('Đã lưu');
    await press(listing.title);
    expect(visibleText(tree)).not.toMatch(/Không nhận thú cưng|Nội thất cơ bản|Phường Linh Trung/);
    await act(async () => { pending.reject(new Error('offline')); });
    expect(visibleText(tree)).not.toMatch(/Không nhận thú cưng|Nội thất cơ bản|Phường Linh Trung/);
    await press('Thử lại');
    expect(visibleText(tree)).toContain('Cho phép thú cưng');
    expect(visibleText(tree)).toContain(listing.streetAddress);
  });

  it('resets the photo index when the room detail has fewer images', async () => {
    const listing = { ...room('photos', 'Phòng nhiều ảnh'), photoUrls: ['a', 'b', 'c'] };
    const pending = deferred<Listing>();
    api.list.mockResolvedValue([listing]);
    api.detail.mockReturnValueOnce(pending.promise);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(listing.title);
    for (let i = 0; i < 2; i++) {
      act(() => { tree.root.findByProps({ accessibilityLabel: 'Ảnh tiếp theo' }).props.onPress(); });
    }
    expect(roomImages(tree)[0]).toBe('c');
    await act(async () => { pending.resolve({ ...listing, photoUrls: ['updated'] }); });
    expect(roomImages(tree)[0]).toBe('updated');
    expect(visibleText(tree).replace(/,/g, '')).toContain('1 / 1');
    await act(async () => { tree.root.findByProps({ accessibilityLabel: 'Quay lại danh sách phòng' }).props.onPress(); });
    expect(roomImages(tree)[0]).toBe('updated');
  });

  it('blocks an inverted price range but allows equal bounds', async () => {
    api.list.mockResolvedValue([]);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    act(() => { tree.root.findByProps({ accessibilityLabel: 'Mở bộ lọc' }).props.onPress(); });
    function price(label: string, value: string) {
      const field = tree.root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === label)!;
      act(() => { field.props.onChangeText(value); });
    }
    price('Giá tối thiểu', '3000000');
    price('Giá tối đa', '2000000');
    expect(visibleText(tree)).toContain('Giá tối thiểu không được lớn hơn giá tối đa.');
    expect(pressableWithText('Áp dụng bộ lọc', tree)!.props.disabled).toBe(true);
    expect(api.list).toHaveBeenCalledTimes(1);
    price('Giá tối đa', '3000000');
    expect(pressableWithText('Áp dụng bộ lọc', tree)!.props.disabled).toBe(false);
    await press('Áp dụng bộ lọc');
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('keeps the keyword and filters on a title-only match after opening details', async () => {
    const shared = { ...room('shared', 'Studio yên tĩnh'), monthlyRent: 2800000,
      maxOccupants: 4, roommateWanted: true, availableSpots: 1, ownerVerified: true, petsAllowed: true };
    api.list.mockResolvedValue([shared]);
    api.detail.mockResolvedValue(shared);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press('Tối đa 3 triệu');
    await press('Ở ghép');
    const search = tree.root.findByType(TextInput);
    act(() => search.props.onChangeText('  Studio  '));
    await act(async () => search.props.onSubmitEditing());
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({
      q: 'Studio', area: '', roommateOnly: true, maxPrice: '3000000',
    }));
    act(() => tree.root.findByProps({ accessibilityLabel: 'Mở bộ lọc' }).props.onPress());
    const area = tree.root.findAllByType(TextInput).find(n => n.props.accessibilityLabel === 'Khu vực tìm phòng')!;
    act(() => area.props.onChangeText('Linh Trung'));
    await press('1 người');
    await press('Cho phép nuôi');
    await press('Áp dụng bộ lọc');
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({
      q: 'Studio', area: 'Linh Trung', roommateOnly: true, occupants: 1, petsAllowed: true, maxPrice: '3000000',
    }));
    expect(visibleText(tree)).toContain('Ở ghép · Còn 1 chỗ');
    await press(shared.title);
    expect(visibleText(tree)).toContain('Chủ nhà đã xác minh');
    expect(visibleText(tree)).toContain('Ở ghép · Còn 1 chỗ');
    await act(async () => { tree.root.findByProps({ accessibilityLabel: 'Quay lại danh sách phòng' }).props.onPress(); });
    expect(visibleText(tree)).toContain(shared.title);
    expect(tree.root.findByType(TextInput).props.value).toBe('Studio');
    await press('Tất cả');
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: '', area: '', roommateOnly: false }));
  });

  it('removes a room if its last vacancy is taken while opening the detail', async () => {
    const shared = { ...room('last-slot', 'Phòng ở ghép'), maxOccupants: 4,
      roommateWanted: true, availableSpots: 1 };
    api.list.mockResolvedValue([shared]);
    api.detail.mockResolvedValue({ ...shared, roommateWanted: false, availableSpots: null });
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press('Ở ghép');
    api.list.mockResolvedValue([]);
    await press(shared.title);
    expect(visibleText(tree)).not.toContain('Ở ghép · Còn 1 chỗ');
    await act(async () => { tree.root.findByProps({ accessibilityLabel: 'Quay lại danh sách phòng' }).props.onPress(); });
    expect(visibleText(tree)).toContain('Chưa có phòng phù hợp');
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ roommateOnly: true }));
  });

  it('excludes a four-person sample with one vacancy for two roommates', async () => {
    api.list.mockRejectedValue(new Error('Offline'));
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Mở bộ lọc' }).props.onPress());
    await press('Chỉ tin ở ghép');
    await press('2 người');
    await press('Áp dụng bộ lọc');
    expect(visibleText(tree)).toContain('Ở ghép · Còn 2 chỗ');
    expect(visibleText(tree)).not.toContain('Ở ghép · Còn 1 chỗ');
  });

  it('keeps the account tab selected when a quick filter finishes loading', async () => {
    const search = deferred<Listing[]>();
    api.list.mockResolvedValueOnce([]).mockReturnValueOnce(search.promise);

    await act(async () => {
      tree = ReactTestRenderer.create(<ListingApp />);
    });
    act(() => { pressableWithText('Tối đa 3 triệu', tree)!.props.onPress(); });
    act(() => { pressableWithText('Tài khoản', tree)!.props.onPress(); });
    expect(pressableWithText('Tài khoản', tree)!.props.accessibilityState.selected).toBe(true);

    await act(async () => {
      search.resolve([{ ...room('cheap', 'Phòng giá tốt'), monthlyRent: 2_500_000 }]);
      await search.promise;
    });

    expect(pressableWithText('Tài khoản', tree)!.props.accessibilityState.selected).toBe(true);
    act(() => { pressableWithText('Tìm phòng', tree)!.props.onPress(); });
    expect(visibleText(tree)).toContain('Phòng giá tốt');
  });

  it('keeps the newest filter response when older searches finish later', async () => {
    const olderSearch = deferred<Listing[]>();
    const newerSearch = deferred<Listing[]>();
    api.list
      .mockResolvedValueOnce([room('initial', 'Phòng ban đầu')])
      .mockReturnValueOnce(olderSearch.promise)
      .mockReturnValueOnce(newerSearch.promise);

    await act(async () => {
      tree = ReactTestRenderer.create(<ListingApp />);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    const cheapFilter = pressableWithText('Tối đa 3 triệu', tree);
    const petFilter = pressableWithText('Cho nuôi thú cưng', tree);
    expect(cheapFilter).toBeDefined();
    expect(petFilter).toBeDefined();
    act(() => { cheapFilter!.props.onPress(); });
    act(() => { petFilter!.props.onPress(); });

    await act(async () => {
      newerSearch.resolve([room('new', 'Kết quả mới')]);
      await newerSearch.promise;
    });
    await act(async () => {
      olderSearch.resolve([room('old', 'Kết quả cũ')]);
      await olderSearch.promise;
    });

    expect(visibleText(tree)).toContain('Kết quả mới');
    expect(visibleText(tree)).not.toContain('Kết quả cũ');
  });

  it('redirects to account when requesting viewing while logged out and opens the form after sign-in', async () => {
    const listing = room('room-auth', 'Phòng cần đăng nhập');
    api.list.mockResolvedValue([listing]);
    api.detail.mockResolvedValue(listing);

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(listing.title);
    await press('Yêu cầu xem phòng');

    const auth = tree.root.findByType(AuthScreen);
    expect(auth.props.externalNotice).toBe('Đăng nhập để gửi yêu cầu xem phòng.');

    await act(async () => {
      auth.props.onSessionTokenChange('signed-in-token');
    });
    expect(visibleText(tree)).toContain('Yêu cầu xem phòng');
    expect(visibleText(tree)).toContain(listing.title);
    expect(pressableWithText('Gửi yêu cầu xem', tree)).toBeDefined();
  });

  it('clears the pending viewing request when returning to search before signing in to save', async () => {
    const listing = room('room-auth', 'Phòng cần đăng nhập');
    api.list.mockResolvedValue([listing]);
    api.detail.mockResolvedValue(listing);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(listing.title);
    await press('Yêu cầu xem phòng');
    await press('Tìm phòng');
    tapHeart('Lưu phòng');
    const auth = tree.root.findByType(AuthScreen);
    expect(auth.props.externalNotice).toBe('');
    await act(async () => { auth.props.onSessionTokenChange('signed-in-token'); });
    expect(tree.root.findByType(AuthScreen)).toBeDefined();
    expect(pressableWithText('Gửi yêu cầu xem', tree)).toBeUndefined();
  });

  it('opens viewing request from room detail, submits with the viewed listing, and locks re-submit on confirmation', async () => {
    const listing = room('room-view', 'Studio ban công rộng');
    storage.getToken.mockResolvedValue('session-token');
    api.list.mockResolvedValue([listing]);
    api.detail.mockResolvedValue(listing);
    viewing.create.mockResolvedValueOnce({
      id: 'req-1',
      listingId: listing.id,
      requesterId: 'user-1',
      preferredAt: '2027-01-10T09:00:00Z',
      occupantCount: 1,
      hasPets: false,
      note: '',
      status: 'PENDING',
      createdAt: '2026-12-21T10:00:00Z',
    });

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(listing.title);
    await press('Yêu cầu xem phòng');

    expect(visibleText(tree)).toContain(listing.title);
    expect(
      tree.root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === 'Mã tin công khai'),
    ).toBeUndefined();

    await press('Gửi yêu cầu xem');
    expect(viewing.create).toHaveBeenCalledTimes(1);
    expect(viewing.create).toHaveBeenCalledWith(
      'session-token',
      listing.id,
      expect.objectContaining({ occupantCount: 1, hasPets: false }),
    );
    expect(visibleText(tree)).toContain('Yêu cầu đã được gửi với trạng thái PENDING.');
    expect(pressableWithText('Gửi yêu cầu xem', tree)).toBeUndefined();

    await press('Quay lại chi tiết phòng');
    expect(visibleText(tree)).toContain('Chi tiết phòng');
    expect(visibleText(tree)).toContain(listing.title);
  });

  it('clears stored token and closes viewing form when submit returns 401', async () => {
    const listing = room('room-401', 'Phòng hết phiên');
    storage.getToken.mockResolvedValue('expired-token');
    api.list.mockResolvedValue([listing]);
    api.detail.mockResolvedValue(listing);
    viewing.create.mockRejectedValueOnce(new ApiError('Vui lòng đăng nhập để tiếp tục.', 401));

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(listing.title);
    await press('Yêu cầu xem phòng');
    await press('Gửi yêu cầu xem');

    expect(storage.clear).toHaveBeenCalledTimes(1);
    const auth = tree.root.findByType(AuthScreen);
    expect(auth.props.sessionToken).toBeNull();
    expect(auth.props.externalNotice).toBe('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  });

  it('redirects to account with an expiry notice when another API clears the token while the viewing form is open', async () => {
    const listing = room('room-bg-401', 'Phòng đang mở form');
    const pendingSaved = deferred<Listing[]>();
    storage.getToken.mockResolvedValue('expired-token');
    api.list.mockResolvedValue([listing]);
    api.detail.mockResolvedValue(listing);
    saved.list.mockReturnValueOnce(pendingSaved.promise);

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(listing.title);
    await press('Yêu cầu xem phòng');
    expect(pressableWithText('Gửi yêu cầu xem', tree)).toBeDefined();

    await act(async () => {
      pendingSaved.reject(new ApiError('Vui lòng đăng nhập để tiếp tục.', 401));
    });

    expect(storage.clear).toHaveBeenCalledTimes(1);
    expect(pressableWithText('Gửi yêu cầu xem', tree)).toBeUndefined();
    const auth = tree.root.findByType(AuthScreen);
    expect(auth.props.sessionToken).toBeNull();
    expect(auth.props.externalNotice).toBe('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    expect(pressableWithText('Tài khoản', tree)!.props.accessibilityState.selected).toBe(true);
  });

  it('ignores a late 401 from an unmounted viewing submit after signing into a new session', async () => {
    const listing = room('room-stale-submit', 'Phòng gửi trễ');
    const pendingSaved = deferred<Listing[]>();
    const pendingSubmit = deferred<never>();
    storage.getToken.mockResolvedValue('old-token');
    api.list.mockResolvedValue([listing]);
    api.detail.mockResolvedValue(listing);
    saved.list.mockReturnValueOnce(pendingSaved.promise).mockResolvedValue([]);
    viewing.create.mockReturnValueOnce(pendingSubmit.promise);

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(listing.title);
    await press('Yêu cầu xem phòng');
    act(() => { pressableWithText('Gửi yêu cầu xem', tree)!.props.onPress(); });
    expect(viewing.create).toHaveBeenCalledTimes(1);

    await act(async () => {
      pendingSaved.reject(new ApiError('Expired old session', 401));
    });
    const auth = tree.root.findByType(AuthScreen);
    expect(auth.props.sessionToken).toBeNull();

    await act(async () => {
      auth.props.onSessionTokenChange('new-token');
    });
    expect(tree.root.findByType(AuthScreen).props.sessionToken).toBe('new-token');

    await act(async () => {
      pendingSubmit.reject(new ApiError('Late 401 from old session', 401));
    });
    expect(storage.clear).toHaveBeenCalledTimes(1);
    expect(tree.root.findByType(AuthScreen).props.sessionToken).toBe('new-token');
    expect(tree.root.findByType(AuthScreen).props.externalNotice).toBe('');
  });

  it('navigates to sign-in when pressing the top-right Đăng nhập button on the home screen', async () => {
    api.list.mockResolvedValue([]);
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await act(async () => { tree.root.findByProps({accessibilityLabel:'Đăng nhập'}).props.onPress(); });
    expect(tree.root.findByType(AuthScreen)).toBeDefined();
  });

  it('shows sign-in prompt on Yêu cầu tab when logged out and opens requests after sign-in', async () => {
    api.list.mockResolvedValue([]);
    viewing.mine.mockResolvedValueOnce({
      items: [],
      page: 0,
      size: 20,
      totalElements: 0,
      totalPages: 0,
    });

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press('Lịch xem');
    expect(visibleText(tree)).toContain('Đăng nhập để xem yêu cầu của bạn');

    await press('Đăng nhập');
    const auth = tree.root.findByType(AuthScreen);
    expect(auth.props.externalNotice).toBe('Đăng nhập để xem yêu cầu của bạn.');

    await act(async () => {
      auth.props.onSessionTokenChange('token-req');
    });
    expect(viewing.mine).toHaveBeenCalledWith('token-req', 0);
    expect(visibleText(tree)).toContain('Đã gửi');
    expect(visibleText(tree)).toContain('Bạn chưa gửi yêu cầu xem phòng nào.');
  });

  it('reloads updated status and cancels a pending request from Yêu cầu tab', async () => {
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) => {
        buttons?.[1]?.onPress?.();
      });
    const acceptedCandidate = {
      id: 'req-1',
      listingId: 'listing-1',
      listingTitle: 'Phòng gần trường',
      listingStatus: 'PUBLISHED' as const,
      requesterId: 'user-1',
      requesterName: 'An',
      preferredAt: '2027-01-15T09:00:00Z',
      occupantCount: 1,
      hasPets: false,
      note: 'Xem sáng',
      status: 'PENDING' as const,
      createdAt: '2026-12-21T10:00:00Z',
      updatedAt: '2026-12-21T10:00:00Z',
    };
    const cancelCandidate = {
      ...acceptedCandidate,
      id: 'req-2',
      listingId: 'listing-2',
      listingTitle: 'Studio ban công',
      note: '',
    };
    storage.getToken.mockResolvedValue('token-seeker');
    api.list.mockResolvedValue([]);
    viewing.mine
      .mockResolvedValueOnce({
        items: [acceptedCandidate],
        page: 0,
        size: 20,
        totalElements: 1,
        totalPages: 1,
      })
      .mockResolvedValueOnce({
        items: [{ ...acceptedCandidate, status: 'ACCEPTED' }, cancelCandidate],
        page: 0,
        size: 20,
        totalElements: 2,
        totalPages: 1,
      });
    viewing.updateStatus.mockResolvedValueOnce({
      ...cancelCandidate,
      status: 'CANCELLED',
    });

    try {
      await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
      await press('Lịch xem');
      expect(visibleText(tree)).toContain('Phòng gần trường');
      expect(visibleText(tree)).toContain('Đang chờ');

      await press('Làm mới');
      expect(viewing.mine).toHaveBeenCalledTimes(2);
      expect(visibleText(tree)).toContain('Đã chấp nhận');
      expect(visibleText(tree)).toContain('Studio ban công');

      await press('Hủy yêu cầu');
      expect(viewing.updateStatus).toHaveBeenCalledWith(
        'token-seeker',
        'req-2',
        'CANCELLED',
      );
      expect(visibleText(tree)).toContain('Đã hủy');
    } finally {
      alertSpy.mockRestore();
    }
  });

  it('opens Yêu cầu đã gửi in Tài khoản from viewing confirmation and resets the flag after consuming', async () => {
    const listing = room('room-sent-link', 'Phòng mở yêu cầu đã gửi');
    storage.getToken.mockResolvedValue('session-token');
    api.list.mockResolvedValue([listing]);
    api.detail.mockResolvedValue(listing);
    viewing.create.mockResolvedValueOnce({
      id: 'req-sent-1',
      listingId: listing.id,
      requesterId: 'user-1',
      preferredAt: '2027-01-10T09:00:00Z',
      occupantCount: 1,
      hasPets: false,
      note: '',
      status: 'PENDING',
      createdAt: '2026-12-22T10:00:00Z',
    });

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await press(listing.title);
    await press('Yêu cầu xem phòng');
    await press('Gửi yêu cầu xem');
    expect(pressableWithText('Yêu cầu đã gửi', tree)).toBeDefined();

    await press('Yêu cầu đã gửi');
    const auth = tree.root.findByType(AuthScreen);
    expect(auth.props.initialShowSentRequests).toBe(true);
    expect(pressableWithText('Tài khoản', tree)!.props.accessibilityState.selected).toBe(true);

    await act(async () => {
      auth.props.onConsumedSentRequests();
    });
    expect(tree.root.findByType(AuthScreen).props.initialShowSentRequests).toBe(false);

    await press('Tìm phòng');
    await press('Tài khoản');
    expect(tree.root.findByType(AuthScreen).props.initialShowSentRequests).toBe(false);
  });

  it('deduplicates overlapping pages on Xem thêm and ignores cancel alert confirmation after unmount', async () => {
    let confirmCancel: (() => void) | undefined;
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) => {
        const handler = buttons?.[1]?.onPress;
        confirmCancel = handler ? () => handler() : undefined;
      });
    const req1 = {
      id: 'req-dup-1',
      listingId: 'listing-1',
      listingTitle: 'Phòng trang một',
      listingStatus: 'PUBLISHED' as const,
      requesterId: 'user-1',
      requesterName: 'An',
      preferredAt: '2027-01-15T09:00:00Z',
      occupantCount: 1,
      hasPets: false,
      note: '',
      status: 'PENDING' as const,
      createdAt: '2026-12-21T10:00:00Z',
      updatedAt: '2026-12-21T10:00:00Z',
    };
    const req2 = {
      ...req1,
      id: 'req-dup-2',
      listingId: 'listing-2',
      listingTitle: 'Phòng trang hai',
    };
    storage.getToken.mockResolvedValue('token-seeker');
    api.list.mockResolvedValue([]);
    viewing.mine
      .mockResolvedValueOnce({
        items: [req1],
        page: 0,
        size: 20,
        totalElements: 2,
        totalPages: 2,
      })
      .mockResolvedValueOnce({
        items: [req1, req2],
        page: 1,
        size: 20,
        totalElements: 2,
        totalPages: 2,
      });

    try {
      await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
      await press('Lịch xem');
      await press('Xem thêm');

      const titles = tree.root
        .findAllByType(Text)
        .map(node => String(node.props.children));
      expect(titles.filter(text => text === req1.listingTitle)).toHaveLength(1);
      expect(titles.filter(text => text === req2.listingTitle)).toHaveLength(1);

      act(() => { pressableWithText('Hủy yêu cầu', tree)!.props.onPress(); });
      expect(confirmCancel).toBeDefined();

      await press('Tìm phòng');
      await act(async () => { confirmCancel?.(); });
      expect(viewing.updateStatus).not.toHaveBeenCalled();
    } finally {
      alertSpy.mockRestore();
    }
  });
});
