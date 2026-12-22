import { useCallback, useEffect, useState } from 'react';
import api from './api';
import { isNetworkError } from './offline';

/** The family's results on a game's daily puzzle: { rows (null while loading), offline, reload }. */
export function useFamilyDaily(game, day) {
  const [rows, setRows] = useState(null);
  const [offline, setOffline] = useState(false);
  const reload = useCallback(() => {
    api.get(`/scores/daily/${game}?date=${day}`)
      .then(({ data }) => { setRows(data); setOffline(false); })
      .catch(err => { setRows([]); setOffline(isNetworkError(err)); });
  }, [game, day]);
  useEffect(() => { reload(); }, [reload]);
  return { rows, offline, reload };
}
