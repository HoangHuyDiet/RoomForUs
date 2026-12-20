import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { ApiError } from '../src/api/client';
import ListingApp from '../src/listings/ListingApp';
import { publicListingApi } from '../src/listings/publicApi';
import { savedListingApi } from '../src/listings/savedApi';
import { authSessionStorage } from '../src/auth/sessionStorage';
import type { Listing } from '../src/listings/types';

jest.mock('../src/auth/AuthScreen', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/listings/publicApi', () => ({
  publicListingApi: { list: jest.fn(), detail: jest.fn() },
}));
jest.mock('../src/listings/savedApi', () => ({
  isUnauthorized: () => false,
  savedListingApi: { list: jest.fn(), save: jest.fn(), remove: jest.fn() },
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
  const storage = jest.mocked(authSessionStorage);

  beforeEach(() => {
    jest.clearAllMocks();
    storage.getToken.mockResolvedValue(null);
  });

  afterEach(() => act(() => tree?.unmount()));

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
    act(() => { pressableWithText('Dưới 3 triệu', tree)!.props.onPress(); });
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
    saved.list.mockResolvedValueOnce([]).mockResolvedValueOnce([listing]);
    saved.save.mockResolvedValueOnce(null);
    saved.remove.mockResolvedValueOnce(null);

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Lưu phòng' }).props.onPress({ stopPropagation: jest.fn() });
    });
    expect(saved.save).toHaveBeenCalledWith('session', listing.id);
    act(() => { pressableWithText('Đã lưu', tree)!.props.onPress(); });
    expect(visibleText(tree)).toContain(listing.title);

    act(() => tree.unmount());
    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    expect(saved.list).toHaveBeenLastCalledWith('session');
    act(() => { pressableWithText('Đã lưu', tree)!.props.onPress(); });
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
    saved.list.mockResolvedValueOnce([closed]);
    api.detail.mockRejectedValueOnce(new ApiError('Not found', 404));

    await act(async () => { tree = ReactTestRenderer.create(<ListingApp />); });
    act(() => { pressableWithText('Đã lưu', tree)!.props.onPress(); });
    await act(async () => { await pressableWithText(closed.title, tree)!.props.onPress(); });
    act(() => { pressableWithText('Quay lại danh sách', tree)!.props.onPress(); });
    expect(visibleText(tree)).toContain('Chưa có phòng nào được lưu');
    expect(saved.remove).not.toHaveBeenCalled();
    act(() => { pressableWithText('Tìm phòng', tree)!.props.onPress(); });
    expect(visibleText(tree)).toContain('Chưa có phòng phù hợp');
  });

  it('keeps the account tab selected when a quick filter finishes loading', async () => {
    const search = deferred<Listing[]>();
    api.list.mockResolvedValueOnce([]).mockReturnValueOnce(search.promise);

    await act(async () => {
      tree = ReactTestRenderer.create(<ListingApp />);
    });
    act(() => { pressableWithText('Dưới 3 triệu', tree)!.props.onPress(); });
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
    const cheapFilter = pressableWithText('Dưới 3 triệu', tree);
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
});
