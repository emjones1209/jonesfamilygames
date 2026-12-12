import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api, { forgetLogin, sendSavedScores } from '../utils/api';
import { savedUser, saveUser, tokenUser } from '../utils/offline';
import { stillNotifying } from '../utils/push';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // Restore session on load. The player is remembered on this device, so the app
  // opens straight away — with or without a connection — and then checks with the
  // server in the background. Only the server saying no signs you out; being
  // offline doesn't (see utils/offline).
  const [user, setUser] = useState(() => {
    const token = localStorage.getItem('accessToken');
    return token ? savedUser() ?? tokenUser(token) : null;
  });
  const [loading, setLoading] = useState(() => !!localStorage.getItem('accessToken') && !user);

  useEffect(() => {
    if (!localStorage.getItem('accessToken')) return;
    api.get('/users/me')
      .then(({ data }) => { setUser(data); saveUser(data); sendSavedScores(); stillNotifying(); })
      .catch(err => {
        if ([401, 403, 404].includes(err?.response?.status)) { forgetLogin(); setUser(null); }
      })
      .finally(() => setLoading(false));
  }, []);

  // Back online: send any scores saved while offline
  useEffect(() => {
    const onOnline = () => { if (localStorage.getItem('accessToken')) sendSavedScores(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const signedIn = useCallback(data => {
    localStorage.setItem('accessToken', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    saveUser(data.user);
    setUser(data.user);
    sendSavedScores();
    return data.user;
  }, []);

  const login = useCallback(async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    return signedIn(data);
  }, [signedIn]);

  const register = useCallback(async (email, displayName, password, inviteCode) => {
    const { data } = await api.post('/auth/register', { email, displayName, password, inviteCode });
    return signedIn(data);
  }, [signedIn]);

  const logout = useCallback(async () => {
    const refreshToken = localStorage.getItem('refreshToken');
    await api.post('/auth/logout', { refreshToken }).catch(() => {});
    forgetLogin();             // (scores still waiting to be sent are kept for your next sign-in)
    setUser(null);
  }, []);

  const updateUser = useCallback((updates) => {
    setUser(prev => { const next = { ...prev, ...updates }; saveUser(next); return next; });
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
