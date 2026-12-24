import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { get, post } from "./api/client";
import type { Me } from "./api/types";

interface AuthState { me: Me | null; ready: boolean; refresh: () => Promise<void>; logout: () => Promise<void>; setMe: (m: Me | null) => void }
const Ctx = createContext<AuthState>(null as unknown as AuthState);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async () => {
    try { setMe(await get<Me>("/me")); } catch { setMe(null); } finally { setReady(true); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const logout = async () => { await post("/auth/logout"); setMe(null); };
  return <Ctx.Provider value={{ me, ready, refresh, logout, setMe }}>{children}</Ctx.Provider>;
}

export const isLead = (me: Me) => me.led_sig_ids.length > 0;
export const homePath = (me: Me) => (me.is_officer ? "/club" : isLead(me) ? "/sig" : me.global_role === "WEBMASTER" ? "/accounts" : "/work");
