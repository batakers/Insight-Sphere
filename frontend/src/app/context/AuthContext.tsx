"use client";

/**
 * AuthContext — Phase 0.3 rewrite (ADR-002 cookie-based).
 *
 * Perubahan dari versi lama:
 *   - Buang DEMO_CREDENTIALS hardcoded + localStorage persistence
 *   - Session di-hydrate via `useQuery(["auth", "me"])` dari cookie httpOnly
 *   - `login()` panggil Next proxy `/api/auth/login` (bukan backend langsung)
 *   - Listen global event `auth:unauthorized` dari api client → auto-logout
 *
 * Role naming (ADR-003 updated):
 *   - FE UserRole = "admin" | "owner" | "inventory_manager" | "cashier"
 *   - Backend BackendRole mirrors FE 1:1 (semua 4 role dibedakan)
 */

import React, {
  createContext,
  useContext,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { DemoRole } from "@/app/lib/demo-account";
import * as authClient from "@/app/lib/auth-client";
import type { BackendUser, BackendRole, SecureStep } from "@/app/lib/auth-client";
import { ApiError, API_EVENTS } from "@/app/lib/api";
import { useTranslation } from "@/app/i18n";
import { ME_QUERY_KEY, dropAccountData, dropCountSheet, endSession } from "@/app/lib/end-session";
import { announceSession, listenToSession, sessionNewsAction } from "@/app/lib/session-channel";
import { LOGIN_PATH, shouldHandleUnauthorizedRedirect, shouldHydrateAuth } from "@/app/lib/route-policy";
import { profileCacheAction } from "@/app/lib/sign-in";
import {
  DEFAULT_ROLE,
  ROLE_CODES,
  isRoleCode,
  type UserRole,
} from "@/app/domain/constants";

// ============================================================
// Types
// ============================================================

export type { UserRole };

export interface User {
  id: string;
  name: string;
  role: UserRole;
  username: string;
  storeNbr: number | null;
  email: string | null;
  phone: string | null;
  position: string | null;
  avatar?: string;
  twoFactorEnabled: boolean;
  isDemo: boolean;
  secureSteps: SecureStep[];
}

/**
 * `failed` carries the HTTP status (0 = never reached our server) and the
 * backend `detail`, so the sign-in screen maps them to its own messages
 * (`sign-in.ts`) instead of showing raw backend text.
 */
export type LoginResult =
  | { kind: "success" }
  | { kind: "requires_2fa"; challengeToken: string }
  | { kind: "failed"; error: string; status: number; detail: unknown };

export type TwoFactorResult =
  | { kind: "success" }
  | { kind: "failed"; status: number; detail: unknown };

interface AuthContextType {
  user: User | null;
  role: UserRole;
  actualRole: UserRole | null;
  mirrorSession: authClient.MirrorSession | null;
  login: (username: string, pin: string) => Promise<LoginResult>;
  /** Demo account, without a PIN (SPEC 4.14). */
  loginDemo: (role: DemoRole) => Promise<LoginResult>;
  /** Login step 2 for 2FA accounts (R3). */
  verifyTwoFactor: (challengeToken: string, code: string) => Promise<TwoFactorResult>;
  logout: () => Promise<void>;
  switchView: (role: UserRole) => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ============================================================
// Role mapping (ADR-003 transitional)
// ============================================================

function mapBackendRoleToFE(role: BackendRole): UserRole {
  return isRoleCode(role) ? role : DEFAULT_ROLE;
}

function mapBackendUserToFE(u: BackendUser): User {
  return {
    id: u.id,
    name: u.full_name || u.username,
    role: mapBackendRoleToFE(u.role),
    username: u.username,
    storeNbr: u.store_nbr,
    email: u.email,
    phone: u.phone,
    position: u.position,
    avatar: u.avatar_url || undefined,
    twoFactorEnabled: u.two_factor_enabled,
    isDemo: u.is_demo ?? false,
    secureSteps: u.secure_steps ?? [],
  };
}

// ============================================================
// Provider
// ============================================================

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const shouldHydrateSession = shouldHydrateAuth(pathname);

  // Hydrate session from cookie on mount (dan di-share ke component lain
  // via useQuery cache). Retry skip kalau 401 — tidak auth = baris kosong,
  // user harus login dulu.
  const {
    data: backendUser,
    isLoading: isAuthQueryLoading,
  } = useQuery<BackendUser | null, ApiError>({
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      try {
        const me = await authClient.fetchMe();
        dropCountSheet(me.id); // orang lain bisa masuk lewat tab lain setelah sesi di tab ini habis
        return me;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          // Not authenticated — itu state normal, bukan error. Sesi yang diakhiri server
          // tidak meninggalkan data akunnya di tab ini.
          dropAccountData(queryClient);
          return null;
        }
        throw err;
      }
    },
    enabled: shouldHydrateSession,
    retry: (failureCount, error) => {
      if (error instanceof ApiError && error.status === 401) return false;
      return failureCount < 2;
    },
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const user = backendUser ? mapBackendUserToFE(backendUser) : null;
  const isLoading = shouldHydrateSession ? isAuthQueryLoading : false;

  const { data: mirrorSession } = useQuery<authClient.MirrorSession | null, ApiError>({
    queryKey: ["auth", "mirror"],
    queryFn: async () => authClient.fetchMirrorSession(),
    // Selama akunnya masih ditahan (`secureSteps`), server menolaknya.
    enabled: Boolean(user?.role === ROLE_CODES.admin && user.secureSteps.length === 0 && shouldHydrateSession),
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  // Listen global 401 dari `api` client (data endpoint) → otomatis logout.
  useEffect(() => {
    const handleUnauthorized = () => {
      if (!endSession(queryClient)) return;
      if (
        typeof window !== "undefined" &&
        shouldHandleUnauthorizedRedirect(window.location.pathname)
      ) {
        toast.error(t("auth.session.expired"), {
          description: t("auth.session.expired_desc"),
        });
        router.push(LOGIN_PATH);
      }
    };
    window.addEventListener(API_EVENTS.UNAUTHORIZED, handleUnauthorized);

    const handleMirrorReadOnly = () => {
      toast.error(t("mirror.read_only.toast"), {
        description: t("mirror.read_only.desc"),
      });
    };
    window.addEventListener(API_EVENTS.MIRROR_READ_ONLY, handleMirrorReadOnly);

    return () => {
      window.removeEventListener(API_EVENTS.UNAUTHORIZED, handleUnauthorized);
      window.removeEventListener(API_EVENTS.MIRROR_READ_ONLY, handleMirrorReadOnly);
    };
  }, [queryClient, router, t]);

  // Tab lain di browser ini keluar, atau orang lain masuk di sana.
  useEffect(
    () =>
      listenToSession((news) => {
        const action = sessionNewsAction(queryClient.getQueryData<BackendUser | null>(ME_QUERY_KEY), news);
        if (action === "ignore") return;
        endSession(queryClient);
        dropCountSheet();
        if (action === "reload") window.location.reload();
        else if (shouldHandleUnauthorizedRedirect(window.location.pathname)) router.push(LOGIN_PATH);
      }),
    [queryClient, router],
  );

  // ============================================================
  // Actions
  // ============================================================

  // Sesi sudah dipasang server. Kalau profilnya ikut, isi cache; kalau
  // belum (null), buang cache supaya /auth/me diambil ulang di halaman
  // berikutnya, bukan dianggap belum masuk.
  const storeSignedInUser = useCallback(
    (signedInUser: BackendUser | null) => {
      if (signedInUser) dropCountSheet(signedInUser.id);
      dropAccountData(queryClient);
      if (profileCacheAction(signedInUser) === "set") {
        queryClient.setQueryData(ME_QUERY_KEY, signedInUser);
      } else {
        queryClient.removeQueries({ queryKey: ME_QUERY_KEY });
      }
      announceSession({ kind: "in", username: signedInUser?.username ?? "" });
    },
    [queryClient]
  );

  const login = useCallback(
    async (username: string, pin: string): Promise<LoginResult> => {
      try {
        const result = await authClient.login({ username, pin });
        if (authClient.isChallenge(result)) {
          return {
            kind: "requires_2fa",
            challengeToken: result.challenge_token,
          };
        }
        // Full success — sync query cache dari response payload
        // (hemat round-trip ke /auth/me).
        storeSignedInUser(result.user);
        return { kind: "success" };
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : t("auth.error.server");
        const { status, detail } = authClient.describeAuthError(err);
        return { kind: "failed", error: message, status, detail };
      }
    },
    [storeSignedInUser, t]
  );

  const loginDemo = useCallback(
    async (role: DemoRole): Promise<LoginResult> => {
      try {
        storeSignedInUser((await authClient.loginDemo(role)).user);
        return { kind: "success" };
      } catch (err) {
        const { status, detail } = authClient.describeAuthError(err);
        return { kind: "failed", error: err instanceof ApiError ? err.message : t("auth.error.server"), status, detail };
      }
    },
    [storeSignedInUser, t]
  );

  const verifyTwoFactor = useCallback(
    async (challengeToken: string, code: string): Promise<TwoFactorResult> => {
      try {
        const result = await authClient.verifyTwoFactorLogin({
          challenge_token: challengeToken,
          code,
        });
        // Sesi baru dipasang server (cookie); isi cache supaya RouteGuard tahu.
        storeSignedInUser(result.user);
        return { kind: "success" };
      } catch (err) {
        return { kind: "failed", ...authClient.describeAuthError(err) };
      }
    },
    [storeSignedInUser]
  );

  const logout = useCallback(async () => {
    try {
      await authClient.logout();
    } catch {
      // Cookie-nya hanya bisa dihapus server, dan permintaannya tidak sampai: akun ini masih masuk.
      toast.error(t("auth.logout.failed"), { description: t("auth.logout.failed_desc") });
      return;
    }
    endSession(queryClient);
    dropCountSheet();
    announceSession({ kind: "out" });
    router.push(LOGIN_PATH);
  }, [queryClient, router, t]);

  const switchView = useCallback(
    (newRole: UserRole) => {
      if (user?.role !== ROLE_CODES.admin) return;

      const applyMirror = async () => {
        try {
          if (newRole === ROLE_CODES.admin) {
            await authClient.stopMirrorSession();
            queryClient.setQueryData(["auth", "mirror"], null);
            return;
          }
          const session = await authClient.startMirrorSession(newRole);
          queryClient.setQueryData(["auth", "mirror"], session);
        } catch (err) {
          const message = err instanceof ApiError ? err.message : t("common.error");
          toast.error(message);
        }
      };

      void applyMirror();
    },
    [queryClient, t, user]
  );

  // ============================================================
  // Derived state
  // ============================================================

  const mirroredRole: UserRole | null =
    user?.role === ROLE_CODES.admin &&
    mirrorSession?.target_role &&
    isRoleCode(mirrorSession.target_role)
      ? mirrorSession.target_role
      : null;

  const effectiveRole: UserRole =
    mirroredRole || user?.role || ROLE_CODES.cashier;

  const value: AuthContextType = {
    user,
    role: effectiveRole,
    actualRole: user?.role ?? null,
    mirrorSession: mirrorSession ?? null,
    login,
    loginDemo,
    verifyTwoFactor,
    logout,
    switchView,
    isLoading,
  };

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
}

// ============================================================
// Hook
// ============================================================

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
