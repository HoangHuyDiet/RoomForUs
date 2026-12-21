import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authSessionStorage } from '../auth/sessionStorage';
import { isUnauthorized, savedListingApi } from './savedApi';
import type { ListingSummary } from './types';

type Session = { token: string | null };

export function useSavedListings() {
  const [session, setSession] = useState<Session>({ token: null });
  const sessionRef = useRef(session);
  const pendingLoad = useRef<Promise<ListingSummary[]> | null>(null);
  const pendingWrites = useRef(new Set<string>());
  const [savedListings, setSavedListings] = useState<ListingSummary[]>([]);
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState('');
  const savedIds = useMemo(() => new Set(savedListings.map(item => item.id)), [savedListings]);

  const changeSession = useCallback((token: string | null) => {
    if (sessionRef.current.token === token) return;
    // Retire all work from the old session before React renders the new one.
    sessionRef.current = { token };
    pendingLoad.current = null;
    pendingWrites.current.clear();
    setSession(sessionRef.current);
    setSavedListings([]);
    setSavingIds(new Set());
    setSavedError('');
    setSavedLoading(!!token);
  }, []);

  useEffect(() => {
    const initial = sessionRef.current;
    authSessionStorage.getToken().then(token => {
      if (sessionRef.current === initial) changeSession(token);
    }).catch(() => {
      // The account screen can retry reading storage.
    });
    return () => { sessionRef.current = { token: null }; };
  }, [changeSession]);

  const expireSession = useCallback(() => {
    changeSession(null);
    authSessionStorage.clear().catch(() => undefined);
  }, [changeSession]);

  const refreshSaved = useCallback(async () => {
    if (!session.token || session !== sessionRef.current) return;
    const request = savedListingApi.list(session.token);
    pendingLoad.current = request;
    const isCurrent = () => sessionRef.current === session && pendingLoad.current === request;
    setSavedLoading(true);
    setSavedError('');
    try {
      const results = await request;
      if (isCurrent()) setSavedListings(results);
    } catch (error) {
      if (!isCurrent()) return;
      if (isUnauthorized(error)) expireSession();
      else setSavedError(error instanceof Error ? error.message : 'Không tải được tin đã lưu.');
    } finally {
      if (isCurrent()) {
        pendingLoad.current = null;
        setSavedLoading(false);
      }
    }
  }, [session, expireSession]);

  useEffect(() => { refreshSaved(); }, [refreshSaved]);

  function removeFromSaved(id: string) {
    setSavedListings(items => items.filter(item => item.id !== id));
  }

  async function toggle(listing: ListingSummary) {
    const { id } = listing;
    if (!session.token || session !== sessionRef.current || savedLoading || pendingWrites.current.has(id)) return;
    const removing = savedIds.has(id);
    pendingWrites.current.add(id);
    setSavingIds(new Set(pendingWrites.current));
    setSavedError('');
    try {
      if (removing) await savedListingApi.remove(session.token, id);
      else await savedListingApi.save(session.token, id);
      if (sessionRef.current !== session) return;
      if (removing) removeFromSaved(id);
      else setSavedListings(items => [listing, ...items.filter(item => item.id !== id)]);
      // A tab refresh started during the write may still contain the previous data.
      if (pendingLoad.current) refreshSaved();
    } catch (error) {
      if (sessionRef.current !== session) return;
      if (isUnauthorized(error)) expireSession();
      else setSavedError(error instanceof Error ? error.message : 'Không thể cập nhật tin đã lưu.');
    } finally {
      if (sessionRef.current === session) {
        pendingWrites.current.delete(id);
        setSavingIds(new Set(pendingWrites.current));
      }
    }
  }

  return {
    token: session.token, changeSession, savedListings, savedIds, savingIds,
    savedLoading, savedError, refreshSaved, toggle, removeFromSaved,
  };
}
