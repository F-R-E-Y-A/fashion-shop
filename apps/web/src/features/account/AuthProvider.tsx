import { QueryClientContext } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  apiBlob,
  type ApiBlobResult,
  ApiError,
  apiRequest,
  type ApiRequestOptions,
  apiStream,
  clearCartMergeNotice,
  rememberCartMergeIntent,
  saveCartMergeNotice,
  sessionQueryKeys,
  setAccessTokenGetter,
  setAuthenticatedRequester,
  takeCartMergeIntent,
} from '@/core';
import { cartKeys, mergeCart } from '@/features/cart';
import {
  clearAppliedPromotion,
  clearAppliedPromotionForOtherUser,
  promotionKeys,
} from '@/features/promotions';

import {
  completeOAuthCallback,
  login as loginRequest,
  logout as logoutRequest,
  refresh,
  register as registerRequest,
  verifyTwoFactorLogin as verifyTwoFactorRequest,
} from './api/index.js';
import {
  clearPendingLogout,
  createAuthLock,
  hasPendingLogout,
  holdsCurrentSession,
  linkAbortSignals,
  markPendingLogout,
  openSessionChannel,
  readSessionMarker,
  SessionChangedError,
  type SessionChannel,
  type SessionMarker,
  sessionMarkerChanged,
  writeSessionMarker,
} from './session-sync.js';
import type {
  AuthenticatedUser,
  AuthResponse,
  Credentials,
  LoginOutcome,
  OAuthLoginOutcome,
  OAuthProviderSlug,
  RegisterResponse,
} from './types.js';

interface AuthContextValue {
  user: AuthenticatedUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /**
   * Dang gop gio khach vao tai khoan vua dang nhap (ADR-237). Bat cung luc voi user nen trang thanh
   * toan doc duoc ngay lan ve dau, khong bao gia tren gio chua gop.
   */
  isMergingCart: boolean;
  login(credentials: Credentials): Promise<LoginOutcome>;
  verifyTwoFactor(challengeToken: string, code: string): Promise<void>;
  completeOAuthLogin(
    provider: OAuthProviderSlug,
    code: string,
    state: string,
  ): Promise<OAuthLoginOutcome>;
  /** Chi tao tai khoan PENDING_VERIFICATION va gui OTP; KHONG dang nhap. */
  register(credentials: Credentials): Promise<RegisterResponse>;
  logout(): Promise<void>;
  /** Thanh cong thi xoa access token/user o bo nho: nguoi dung phai dang nhap lai. */
  changePassword(
    currentPassword: string,
    newPassword: string,
    options?: { loginNotice?: string },
  ): Promise<void>;
  /** Thong bao chuyen sang trang dang nhap sau khi ket thuc phien chu dong (vd: doi mat khau). */
  loginNotice: string | null;
  clearLoginNotice(): void;
  /** Ket qua thuoc phien da ket thuc hay da doi danh tinh thi nem SessionChangedError. */
  authenticatedRequest<T>(
    path: string,
    options?: Omit<ApiRequestOptions, 'accessToken'>,
  ): Promise<T>;
  authenticatedBlob(
    path: string,
    options?: Omit<ApiRequestOptions, 'accessToken'>,
  ): Promise<ApiBlobResult>;
  authenticatedStream(
    path: string,
    options: Pick<ApiRequestOptions, 'headers' | 'signal'>,
    consume: (body: ReadableStream<Uint8Array>) => Promise<void>,
  ): Promise<void>;
  /**
   * So hieu phien hien tai trong tab. Doi khi dang nhap, dang xuat, het phien, ke ca cung nguoi dung
   * dang nhap lai; refresh cung phien thi khong doi. Ket qua chi ghi khi so hieu con nguyen.
   */
  getSessionEpoch(): number;
}

const AuthContext = createContext<AuthContextValue | null>(null);

type RefreshOutcome =
  | { status: 'ROTATED'; accessToken: string }
  | { status: 'FAILED' }
  | { status: 'UNAVAILABLE'; error: unknown }
  | { status: 'SESSION_CHANGED' };

interface RefreshFlight {
  epoch: number;
  promise: Promise<RefreshOutcome>;
}

/** Doc token gio khach ma khong nem khi trinh duyet chan storage. */
function readGuestToken(): string | null {
  try {
    return localStorage.getItem('guestToken');
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useContext(QueryClientContext);
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  // Mot lan gop cho mot epoch; doi tuong moi moi lan dang nhap de effect gop chay lai ca khi cung user.
  const [cartMerge, setCartMerge] = useState<{ epoch: number } | null>(null);
  const [authLock] = useState(createAuthLock);
  const accessTokenRef = useRef<string | null>(null);
  const userRef = useRef<AuthenticatedUser | null>(null);
  // `epoch` tang moi khi danh tinh trong tab doi (dang nhap, dang xuat, het phien, tab khac doi phien).
  // Moi ket qua mang ghi lai epoch luc bat dau; ve toi ma epoch da khac thi bi bo, khong ghi state.
  // Refresh xoay token cho CUNG nguoi dung khong doi epoch, nen request cung phien van thu lai duoc.
  const epochRef = useRef(0);
  // `intent` tang moi khi nguoi dung BAT DAU dang nhap hay dang xuat: thao tac sau thang thao tac truoc.
  const intentRef = useRef(0);
  const sessionAbortRef = useRef(new AbortController());
  const knownMarkerRef = useRef<SessionMarker>(undefined);
  const refreshInFlight = useRef<RefreshFlight | null>(null);
  const channelRef = useRef<SessionChannel | null>(null);

  const purgeAccountData = useCallback(() => {
    void queryClient?.cancelQueries({ queryKey: cartKeys.all });
    queryClient?.removeQueries({ queryKey: cartKeys.all });
    void queryClient?.cancelQueries({ queryKey: promotionKeys.all });
    queryClient?.removeQueries({ queryKey: promotionKeys.all });
    void queryClient?.cancelQueries({ queryKey: sessionQueryKeys.all });
    queryClient?.removeQueries({ queryKey: sessionQueryKeys.all });
    void queryClient?.cancelQueries({ queryKey: ['uncertain'] });
    queryClient?.removeQueries({ queryKey: ['uncertain'] });
  }, [queryClient]);

  /** Mo mot epoch moi: huy moi request cua phien truoc va xoa cache tai khoan cua no. */
  const startEpoch = useCallback(
    (next: AuthResponse | null) => {
      const previousUserId = userRef.current?.id ?? null;
      const nextUserId = next?.user.id ?? null;
      epochRef.current += 1;
      sessionAbortRef.current.abort();
      sessionAbortRef.current = new AbortController();
      accessTokenRef.current = next?.accessToken ?? null;
      userRef.current = next?.user ?? null;
      setAccessToken(next?.accessToken ?? null);
      setUser(next?.user ?? null);
      if (next !== null) setLoginNotice(null);
      // ADR-237: co gio khach thi danh dau dang gop ngay trong lan render co user; khong co thi bo
      // y dinh con sot de no khong ap vao lan dang nhap sau.
      if (next !== null && readGuestToken()) setCartMerge({ epoch: epochRef.current });
      else {
        setCartMerge(null);
        if (next !== null) takeCartMergeIntent();
      }
      // BUG-008 & BUG-070: doi/ket thuc phien thi xoa uu dai da luu; khoi phuc phien thi xoa neu thuoc tai khoan khac.
      if (previousUserId !== null) {
        clearAppliedPromotion();
        // Thong bao gop gio thuoc phien vua ket thuc: nguoi sau tren cung tab khong duoc thay.
        clearCartMergeNotice();
      } else {
        clearAppliedPromotionForOtherUser(nextUserId);
      }
      purgeAccountData();
    },
    [purgeAccountData],
  );

  /** Chi xoa trang thai trong tab nay; khong goi may chu, khong dang xuat phien cua tab khac. */
  const endLocalSession = useCallback(() => startEpoch(null), [startEpoch]);

  /**
   * Mot lan refresh cho epoch hien tai (single-flight: moi 401 cung epoch dung chung).
   * `expectedUserId === null` la khoi phuc phien luc tai trang: nhan phien cua cookie hien co.
   * Giua phien thi KHONG nhan nguoi dung khac: cookie da bi tab khac doi, chi xoa trang thai local.
   */
  const refreshSession = useCallback(
    (expectedUserId: string | null): Promise<RefreshOutcome> => {
      const epoch = epochRef.current;
      const existing = refreshInFlight.current;
      if (existing && existing.epoch === epoch) return existing.promise;

      const initial = expectedUserId === null;
      const intent = intentRef.current;
      const stale = () => epochRef.current !== epoch || (initial && intentRef.current !== intent);

      const flight: RefreshFlight = { epoch, promise: Promise.resolve({ status: 'FAILED' }) };
      flight.promise = authLock(async (signal) => {
        // Co the da cho khoa lau: kiem lai ngay truoc khi gui, roi moi xoay cookie.
        if (stale()) return { kind: 'STALE' } as const;
        if (initial && hasPendingLogout()) {
          // Lan dang xuat truoc loi mang nen cookie co the con song: thu thu hoi lai, khong khoi phuc phien (BUG-013).
          try {
            await logoutRequest(signal);
            clearPendingLogout();
          } catch {
            // Giu co cho lan tai lai sau.
          }
          return { kind: 'STALE' } as const;
        }
        const marker = readSessionMarker();
        if (!initial && sessionMarkerChanged(knownMarkerRef.current, marker)) {
          return { kind: 'MARKER_CHANGED' } as const;
        }
        try {
          return { kind: 'OK', response: await refresh(signal), marker } as const;
        } catch (error) {
          return { kind: 'ERROR', error } as const;
        }
      })
        .then((result): RefreshOutcome => {
          if (result.kind === 'STALE' || stale()) return { status: 'SESSION_CHANGED' };
          if (result.kind === 'MARKER_CHANGED') {
            endLocalSession();
            return { status: 'SESSION_CHANGED' };
          }
          if (result.kind === 'ERROR') {
            if (!(result.error instanceof ApiError) || result.error.body.statusCode !== 401) {
              return { status: 'UNAVAILABLE', error: result.error };
            }
            endLocalSession();
            return { status: 'FAILED' };
          }
          if (initial) {
            knownMarkerRef.current = result.marker;
            startEpoch(result.response);
          } else if (result.response.user.id !== expectedUserId) {
            endLocalSession();
            return { status: 'SESSION_CHANGED' };
          } else {
            accessTokenRef.current = result.response.accessToken;
            userRef.current = result.response.user;
            setAccessToken(result.response.accessToken);
            setUser(result.response.user);
          }
          return { status: 'ROTATED', accessToken: result.response.accessToken };
        })
        .finally(() => {
          if (refreshInFlight.current === flight) refreshInFlight.current = null;
        });
      refreshInFlight.current = flight;
      return flight.promise;
    },
    [authLock, endLocalSession, startEpoch],
  );

  useEffect(() => {
    setAccessTokenGetter(() => accessTokenRef.current);
    return () => {
      setAccessTokenGetter(null);
    };
  }, []);

  useEffect(() => {
    void refreshSession(null).finally(() => setIsLoading(false));
  }, [refreshSession]);

  // Tab khac dang nhap, dang xuat hay doi mat khau: chi xoa trang thai local, khong tu nhan phien moi.
  // Tin nhan khong noi phien nao; dau phien moi noi. Dau minh giu van la dau hien tai thi tin nay cu
  // hon phien cua tab (vd tin den muon cua lan dang nhap truoc khi tab nay dang nhap): bo qua.
  useEffect(() => {
    const channel = openSessionChannel(() => {
      if (userRef.current && !holdsCurrentSession(knownMarkerRef.current)) endLocalSession();
    });
    channelRef.current = channel;
    return () => {
      channel.close();
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [endLocalSession]);

  // Gop gio hang khach vang lai vao gio cua tai khoan ngay khi xac thuc thanh cong (dang nhap,
  // xac thuc email, hoac khoi phuc phien). Chay dung mot lan moi epoch co gio khach: sau khi gop,
  // guestToken o localStorage bi xoa nen lan sau khong con gi de gop. Gop that bai thi giu
  // nguyen guestToken — mon do van con o gio rieng, khong mat du lieu, lan dang nhap sau gop lai.
  const mergeStarted = useRef<{ epoch: number } | null>(null);
  useEffect(() => {
    const run = cartMerge;
    // StrictMode chay effect hai lan voi cung `run`: chi gui mot request gop.
    if (!run || mergeStarted.current === run) return;
    mergeStarted.current = run;
    const current = () => epochRef.current === run.epoch;
    const finish = () => setCartMerge((value) => (value === run ? null : value));
    // ADR-237: y dinh doc mot lan cho lan dang nhap nay.
    const intent = takeCartMergeIntent();
    const guestToken = readGuestToken();
    if (!guestToken) {
      finish();
      return;
    }
    void mergeCart(guestToken, intent)
      .then((merged) => {
        // May chu da xoa gio khach: bo token du phien da doi trong luc cho.
        if (readGuestToken() === guestToken) localStorage.removeItem('guestToken');
        if (!current()) return;
        if (merged?.merge) saveCartMergeNotice(merged.merge);
        void queryClient?.invalidateQueries({ queryKey: cartKeys.all });
        // Bao gia thanh toan co the da chay truoc khi gop xong (vd tab khac): tinh lai theo gio moi.
        void queryClient?.invalidateQueries({ queryKey: sessionQueryKeys.scope('checkout') });
      })
      .catch(() => {
        // Phien da doi (dang xuat, nguoi khac dang nhap) thi y dinh cu khong con la cua ai.
        if (current() && intent === 'checkout') rememberCartMergeIntent('checkout');
      })
      .finally(() => {
        if (current()) finish();
      });
  }, [cartMerge, queryClient]);

  const login = useCallback(
    async (credentials: Credentials): Promise<LoginOutcome> => {
      const intent = (intentRef.current += 1);
      const response = await authLock(async (signal) => {
        if (intentRef.current !== intent) return null;
        const result = await loginRequest(credentials, signal);
        if ('requiresTwoFactor' in result && result.requiresTwoFactor) {
          return result;
        }
        // Cookie da la cua phien moi ngay khi phan hoi ve, du ket qua co con duoc dung hay khong.
        clearPendingLogout();
        knownMarkerRef.current = writeSessionMarker();
        return result;
      });
      // Nguoi dung da dang xuat (hay dang nhap lai) sau khi bam: thao tac moi hon se thu hoi phien nay.
      if (!response || intentRef.current !== intent) throw new SessionChangedError();
      if ('requiresTwoFactor' in response) {
        return { requiresTwoFactor: true, challengeToken: response.challengeToken };
      }
      startEpoch(response);
      channelRef.current?.notify();
      return { requiresTwoFactor: false };
    },
    [authLock, startEpoch],
  );

  const verifyTwoFactor = useCallback(
    async (challengeToken: string, code: string): Promise<void> => {
      const intent = (intentRef.current += 1);
      const response = await authLock(async (signal) => {
        if (intentRef.current !== intent) return null;
        const result = await verifyTwoFactorRequest(challengeToken, code, signal);
        clearPendingLogout();
        knownMarkerRef.current = writeSessionMarker();
        return result;
      });
      if (!response || intentRef.current !== intent) throw new SessionChangedError();
      startEpoch(response);
      channelRef.current?.notify();
    },
    [authLock, startEpoch],
  );

  const completeOAuthLogin = useCallback(
    async (
      provider: OAuthProviderSlug,
      code: string,
      state: string,
    ): Promise<OAuthLoginOutcome> => {
      const intent = (intentRef.current += 1);
      const response = await authLock(async (signal) => {
        if (intentRef.current !== intent) return null;
        const result = await completeOAuthCallback(provider, code, state, signal);
        if (result.requiresTwoFactor && result.challengeToken) {
          return result;
        }
        if (result.accessToken && result.user) {
          clearPendingLogout();
          knownMarkerRef.current = writeSessionMarker();
        }
        return result;
      });
      if (!response || intentRef.current !== intent) throw new SessionChangedError();
      if (response.requiresTwoFactor && response.challengeToken) {
        return {
          requiresTwoFactor: true,
          challengeToken: response.challengeToken,
          redirect: response.redirect ?? null,
        };
      }
      if (!response.accessToken || !response.user) {
        throw new Error('Phản hồi đăng nhập OAuth không hợp lệ.');
      }
      startEpoch({ accessToken: response.accessToken, user: response.user });
      channelRef.current?.notify();
      return { requiresTwoFactor: false, redirect: response.redirect ?? null };
    },
    [authLock, startEpoch],
  );

  const logout = useCallback(async () => {
    intentRef.current += 1;
    setLoginNotice(null);
    endLocalSession();
    try {
      const ended = await authLock(async (signal) => {
        // Tab khac da dang nhap phien khac: cookie khong con la cua tab nay. Khong thu hoi, khong doi
        // dau phien, khong bao tin: phien cu khong duoc xoa phien moi.
        if (sessionMarkerChanged(knownMarkerRef.current, readSessionMarker())) return false;
        // Doi dau TRUOC khi goi mang: logout loi mang van ket thuc phien o moi tab cua trinh duyet.
        knownMarkerRef.current = writeSessionMarker();
        try {
          await logoutRequest(signal);
          clearPendingLogout();
        } catch {
          // Ghi nhan de lan tai lai trang thu thu hoi lai cookie thay vi tu khoi phuc phien cu (BUG-013).
          markPendingLogout();
        }
        return true;
      });
      if (ended) channelRef.current?.notify();
    } catch {
      // Khoa khong lay duoc: trang thai local da xoa o tren.
    }
  }, [authLock, endLocalSession]);

  const register = useCallback((credentials: Credentials) => registerRequest(credentials), []);

  const withAuthenticatedSession = useCallback(
    async <T,>(
      options: Omit<ApiRequestOptions, 'accessToken'>,
      request: (options: ApiRequestOptions) => Promise<T>,
    ): Promise<T> => {
      const epoch = epochRef.current;
      const userId = userRef.current?.id;
      const token = accessTokenRef.current;
      if (!token || !userId) throw new Error('Yeu cau nay can dang nhap');

      const sessionSignal = sessionAbortRef.current.signal;
      const sameSession = () => epochRef.current === epoch;
      const send = async (bearer: string): Promise<T> => {
        const linked = linkAbortSignals([options.signal, sessionSignal]);
        try {
          const result = await request({
            ...options,
            signal: linked.signal,
            accessToken: bearer,
            credentials: 'include',
          });
          if (!sameSession()) throw new SessionChangedError();
          return result;
        } catch (error) {
          if (!sameSession()) throw new SessionChangedError();
          throw error;
        } finally {
          linked.dispose();
        }
      };

      try {
        return await send(token);
      } catch (error) {
        if (!(error instanceof ApiError) || error.body.statusCode !== 401) throw error;

        // Backend phat hien replay refresh token (va thu hoi ca family) neu hai request cung mang
        // token cu di refresh, nen refresh phai la single-flight va khong duoc thua:
        //  - cung epoch ma token da xoay boi request khac: dung token do, khong rotate them;
        //  - con lai: chi MOT refresh chay cho epoch nay, moi request 401 khac cung cho ket qua do.
        // Khong bao gio gui lai bang token cua danh tinh khac: doi epoch la SessionChangedError.
        const current = accessTokenRef.current;
        let nextToken: string;
        if (current && current !== token) {
          nextToken = current;
        } else {
          const outcome = await refreshSession(userId);
          if (outcome.status === 'FAILED') throw error;
          if (outcome.status === 'UNAVAILABLE') throw outcome.error;
          if (outcome.status === 'SESSION_CHANGED' || !sameSession()) {
            throw new SessionChangedError();
          }
          nextToken = outcome.accessToken;
        }
        return send(nextToken);
      }
    },
    [refreshSession],
  );

  const authenticatedRequest = useCallback(
    <T,>(path: string, options: Omit<ApiRequestOptions, 'accessToken'> = {}) =>
      withAuthenticatedSession(options, (requestOptions) => apiRequest<T>(path, requestOptions)),
    [withAuthenticatedSession],
  );

  useEffect(() => {
    setAuthenticatedRequester(authenticatedRequest);
    return () => {
      setAuthenticatedRequester(null);
    };
  }, [authenticatedRequest]);

  const authenticatedBlob = useCallback<AuthContextValue['authenticatedBlob']>(
    (path, options = {}) =>
      withAuthenticatedSession(options, (requestOptions) => apiBlob(path, requestOptions)),
    [withAuthenticatedSession],
  );

  const authenticatedStream = useCallback<AuthContextValue['authenticatedStream']>(
    (path, options, consume) =>
      withAuthenticatedSession(options, (requestOptions) =>
        apiStream(path, requestOptions, consume),
      ),
    [withAuthenticatedSession],
  );

  const changePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string,
      options?: { loginNotice?: string },
    ): Promise<void> => {
      const epoch = epochRef.current;
      const userId = userRef.current?.id;
      if (!userId) throw new Error('Yeu cau nay can dang nhap');
      const sameSession = () => epochRef.current === epoch;

      // Doi mat khau XOA cookie refresh nen phai xep hang cung login/logout/refresh. Trong khoa chi
      // co mot lan goi tho; 401 thi lam moi phien NGOAI khoa (refresh tu xin khoa) roi moi thu lai.
      const attempt = () =>
        authLock(async (signal) => {
          const bearer = accessTokenRef.current;
          if (!sameSession() || !bearer) throw new SessionChangedError();
          if (sessionMarkerChanged(knownMarkerRef.current, readSessionMarker())) {
            endLocalSession();
            throw new SessionChangedError();
          }
          await apiRequest<void>('/auth/change-password', {
            method: 'POST',
            body: { currentPassword, newPassword },
            accessToken: bearer,
            credentials: 'include',
            signal,
          });
          // May chu da thu hoi moi phien va xoa cookie: phien cua trinh duyet ket thuc.
          knownMarkerRef.current = writeSessionMarker();
        });

      try {
        await attempt();
      } catch (error) {
        if (error instanceof SessionChangedError) throw error;
        if (!sameSession()) throw new SessionChangedError();
        if (!(error instanceof ApiError) || error.body.statusCode !== 401) throw error;
        const outcome = await refreshSession(userId);
        if (outcome.status === 'FAILED') throw error;
        if (outcome.status === 'UNAVAILABLE') throw outcome.error;
        if (outcome.status === 'SESSION_CHANGED' || !sameSession()) {
          throw new SessionChangedError();
        }
        await attempt();
      }
      setLoginNotice(options?.loginNotice ?? null);
      endLocalSession();
      channelRef.current?.notify();
    },
    [authLock, endLocalSession, refreshSession],
  );

  const clearLoginNotice = useCallback(() => setLoginNotice(null), []);
  const getSessionEpoch = useCallback(() => epochRef.current, []);

  const value: AuthContextValue = {
    user,
    accessToken,
    isAuthenticated: user !== null,
    isLoading,
    isMergingCart: cartMerge !== null,
    login,
    verifyTwoFactor,
    completeOAuthLogin,
    register,
    logout,
    changePassword,
    loginNotice,
    clearLoginNotice,
    authenticatedRequest,
    authenticatedBlob,
    authenticatedStream,
    getSessionEpoch,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth phai duoc dung ben trong AuthProvider');
  return context;
}

/**
 * Nhu useAuth nhung tra null ngoai AuthProvider: cho thanh phan cong khai (danh gia san pham) nhung
 * vao trang khong bat dang nhap va duoc kiem thu ma khong can dung ca phien.
 */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
