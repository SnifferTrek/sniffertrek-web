"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
} from "react";
import { AuthUser, getCurrentUser, onAuthStateChange, signOut } from "@/lib/auth";
import { isAuthEnabled } from "@/lib/authEnabled";
import { isSupabaseConfigured } from "@/lib/supabase";
import { mergeCloudAndLocal, verifySyncBeforeLogout } from "@/lib/cloudSync";
import { clearAllTrips } from "@/lib/tripStorage";

/** Max. Wartezeit für Cloud-Sync vor Logout – Abmelden darf nie hängen. */
const LOGOUT_SYNC_TIMEOUT_MS = 4000;
/** Auth-Init darf die UI nicht blockieren (z. B. Supabase pausiert). */
const AUTH_INIT_TIMEOUT_MS = 7000;

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  configured: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  configured: false,
  logout: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const authOn = isAuthEnabled();
  const configured = authOn && isSupabaseConfigured();

  useEffect(() => {
    if (!configured) {
      setUser(null);
      setLoading(false);
      return;
    }

    let syncedLogin = false;

    async function handleUserLogin(u: AuthUser) {
      if (syncedLogin) return;
      syncedLogin = true;
      try {
        await mergeCloudAndLocal(u.id);
      } catch {
        /* Cloud optional */
      }
    }

    const authReadyTimer = window.setTimeout(() => {
      setLoading(false);
    }, AUTH_INIT_TIMEOUT_MS);

    getCurrentUser()
      .then((u) => {
        setUser(u);
        setLoading(false);
        if (u) void handleUserLogin(u);
      })
      .catch(() => {
        setLoading(false);
      });

    const unsubscribe = onAuthStateChange((u) => {
      setUser(u);
      setLoading(false);
      if (u) void handleUserLogin(u);
    });

    return () => {
      window.clearTimeout(authReadyTimer);
      unsubscribe();
    };
  }, [configured]);

  const logout = async () => {
    if (!authOn) {
      setUser(null);
      return;
    }
    if (user) {
      try {
        await Promise.race([
          verifySyncBeforeLogout(user.id).then(() => undefined),
          new Promise<void>((resolve) => {
            setTimeout(resolve, LOGOUT_SYNC_TIMEOUT_MS);
          }),
        ]);
      } catch {
        /* Sync optional – Abmelden geht immer weiter */
      }
    }
    clearAllTrips();
    if (typeof window !== "undefined") {
      localStorage.removeItem("sniffertrek_trips_owner");
    }
    await signOut();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, configured, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
