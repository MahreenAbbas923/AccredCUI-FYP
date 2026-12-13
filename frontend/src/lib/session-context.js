"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, clearApiCache, registerSessionHandlers, requestOnce } from "./api";

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  const router = useRouter();
  const [session, setSession] = useState(null);

  const refresh = useCallback(() => apiRequest("/auth/me").then(setSession), []);

  useEffect(() => {
    registerSessionHandlers({
      onUnauthorized: () => {
        clearApiCache();
        router.replace("/login");
      },
      onPasswordChangeRequired: () => router.replace("/change-password"),
    });
  }, [router]);

  useEffect(() => {
    let active = true;
    requestOnce("session", "/auth/me").then(
      (data) => {
        if (!active) return;
        if (data.user.mustChangePassword) {
          router.replace("/change-password");
          return;
        }
        setSession(data);
      },
      () => active && router.replace("/login"),
    );
    return () => {
      active = false;
    };
  }, [router]);

  const logout = useCallback(async () => {
    await apiRequest("/auth/logout", { method: "POST" }).catch(() => null);
    clearApiCache();
    router.replace("/login");
  }, [router]);

  const switchRole = useCallback(
    async (roleCode) => {
      await apiRequest("/auth/switch-role", { method: "POST", body: { role: roleCode } });
      clearApiCache();
      await refresh();
      router.push("/dashboard");
    },
    [refresh, router],
  );

  return <SessionContext.Provider value={{ session, refresh, logout, switchRole }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}

export function useHasPermission() {
  const { session } = useSession();
  return useCallback((...codes) => codes.some((code) => session?.permissions.includes(code)), [session]);
}
