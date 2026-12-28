import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { LocationManager, type GeolocationPosition } from '@maplibre/maplibre-react-native';
import { located, type Point } from './location';

const unavailable = 'Chưa lấy được vị trí. Hãy bật định vị và thử lại hoặc tìm theo khu vực.';

export function useNearby(onList: boolean) {
  const [origin, setOrigin] = useState<Point | null>(null);
  const [radius, setRadius] = useState(5);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const cancel = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!onList) setBusy(false);
    return () => cancel.current?.();
  }, [onList]);

  const clear = useCallback(() => {
    cancel.current?.();
    setOrigin(null);
    setMessage('');
    setBusy(false);
  }, []);

  async function locate() {
    if (cancel.current || Platform.OS !== 'android') return;
    const { ACCESS_FINE_LOCATION: fine, ACCESS_COARSE_LOCATION: coarse } = PermissionsAndroid.PERMISSIONS;
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscribed = false;
    let approximate = false;
    function stop() {
      if (cancel.current !== stop) return;
      cancel.current = null;
      clearTimeout(timer);
      if (subscribed) LocationManager.removeListener(receive);
    }
    function finish(note: string, point: Point | null = null) {
      if (cancel.current !== stop) return;
      stop();
      setBusy(false);
      setMessage(note);
      setOrigin(point);
    }
    function receive({ coords, timestamp }: GeolocationPosition) {
      // MapLibre immediately replays its last fix when a listener is added.
      if (!located(coords) || !Number.isFinite(timestamp) || timestamp < started) return;
      finish(approximate || coords.accuracy > 200 ? 'Vị trí gần đúng, khoảng cách có thể sai lệch.' : '',
        { latitude: coords.latitude, longitude: coords.longitude });
    }
    cancel.current = stop;
    setBusy(true);
    setMessage('');
    try {
      const allowed = await PermissionsAndroid.requestMultiple([coarse, fine]);
      if (cancel.current !== stop) return;
      approximate = allowed[fine] !== PermissionsAndroid.RESULTS.GRANTED;
      if (approximate && allowed[coarse] !== PermissionsAndroid.RESULTS.GRANTED) {
        finish('Chưa có quyền vị trí. Bạn vẫn có thể nhập khu vực để tìm phòng.');
        return;
      }
      timer = setTimeout(() => finish(unavailable), 15000);
      subscribed = true;
      LocationManager.addListener(receive);
    } catch {
      finish(unavailable);
    }
  }
  return { origin, radius, setRadius, message, busy, locate, clear };
}
