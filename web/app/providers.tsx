"use client";

import { createContext, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { authService } from "@/services/authService";
import { configureApiClient } from "@/services/apiClient";
import type { AuthUser, LoginInput, RegisterInput } from "@/types/auth";

export interface AuthContextValue {
  user: AuthUser | null;
  // True only during the initial silent-refresh attempt on page load —
  // lets the UI show a neutral loading state instead of flashing a
  // "logged out" view for a split second before the session restores.
  isLoading: boolean;
  login: (input: LoginInput) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  updatePhone: (phone: string, currentPassword: string) => Promise<AuthUser>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateProfile: (data: { name?: string; businessName?: string }) => Promise<AuthUser>;
  uploadAvatar: (formData: FormData) => Promise<AuthUser>;
  reloadUser: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const authReadyRef = useRef<{ promise: Promise<void>; resolve: () => void } | null>(null);
  if (!authReadyRef.current) {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => { resolve = done; });
    authReadyRef.current = { promise, resolve };
  }

  // The access token lives ONLY here, in memory — never localStorage or a
  // JS-readable cookie. A full page reload wipes it on purpose; it's
  // recovered via a silent refresh using the httpOnly refresh cookie,
  // which JS can never read or steal (see apiClient.ts / backend Step 4).
  const accessTokenRef = useRef<string | null>(null);

  const clearSession = useCallback(() => {
    accessTokenRef.current = null;
    setUser(null);
  }, []);

  const refreshAccessToken = useCallback(async () => {
    try {
      const { accessToken } = await authService.refresh();
      accessTokenRef.current = accessToken;
      return accessToken;
    } catch {
      return null;
    }
  }, []);

  // Configure before rendering child pages. Their effects can poll protected
  // endpoints as soon as they mount, and the API client waits on authReadyRef
  // until the initial refresh and profile lookup complete.
  configureApiClient({
    getAccessToken: () => accessTokenRef.current,
    refreshAccessToken,
    onSessionExpired: clearSession,
    waitForAuthReady: () => authReadyRef.current!.promise,
  });

  // Share logout intent between tabs without ever putting a credential in
  // browser storage. Each tab owns a separate in-memory access token.
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === "nws:logout" && event.newValue) clearSession();
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [clearSession]);

  // On first load there's no token in memory yet. Attempt one silent
  // refresh; if it succeeds, fetch /api/auth/me to know who's logged in
  // (the refresh endpoint only returns a token, not the user's profile).
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const token = await refreshAccessToken();
        if (token) {
          try {
            const me = await authService.me();
            if (!cancelled) setUser(me);
          } catch {
            if (!cancelled) clearSession();
          }
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
          authReadyRef.current?.resolve();
        }
      }
    })();

    return () => {
      cancelled = true;
      authReadyRef.current?.resolve();
    };
    // Intentionally run once on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const { user: loggedInUser, accessToken } = await authService.login(input);
    accessTokenRef.current = accessToken;
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const { user: newUser, accessToken } = await authService.register(input);
    accessTokenRef.current = accessToken;
    setUser(newUser);
    return newUser;
  }, []);

  const updatePhone = useCallback(async (phone: string, currentPassword: string) => {
    const { user: updatedUser } = await authService.updatePhone(phone, currentPassword);
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await authService.changePassword(currentPassword, newPassword);
  }, []);

  const updateProfile = useCallback(async (data: { name?: string; businessName?: string }) => {
    const { user: updatedUser } = await authService.updateProfile(data);
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const uploadAvatar = useCallback(async (formData: FormData) => {
    const { user: updatedUser } = await authService.uploadAvatar(formData);
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const reloadUser = useCallback(async () => {
    try {
      const me = await authService.me();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // A network failure must not keep the local UI authenticated. The
      // short-lived access token remains server-validated until expiry.
    } finally {
      clearSession();
      try {
        localStorage.setItem("nws:logout", String(Date.now()));
      } catch {
        // Storage can be disabled; local logout still succeeds in this tab.
      }
    }
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        register,
        updatePhone,
        changePassword,
        updateProfile,
        uploadAvatar,
        reloadUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
