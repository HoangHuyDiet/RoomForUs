/* global jest */

jest.mock('@maplibre/maplibre-react-native', () => ({
  Map: 'MapLibreView',
  Camera: 'MapLibreCamera',
  LocationManager: { addListener: jest.fn(), removeListener: jest.fn() },
}));

jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(() => Promise.resolve({ didCancel: true })),
}));

jest.mock('@react-native-async-storage/async-storage', () => {
  const values = new Map();

  return {
    __esModule: true,
    default: {
      getItem: jest.fn(key => Promise.resolve(values.get(key) ?? null)),
      setItem: jest.fn((key, value) => {
        values.set(key, value);
        return Promise.resolve();
      }),
      removeItem: jest.fn(key => {
        values.delete(key);
        return Promise.resolve();
      }),
      clear: jest.fn(() => {
        values.clear();
        return Promise.resolve();
      }),
    },
  };
});
