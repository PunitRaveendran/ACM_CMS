import { useEffect, useState } from "react";
import { Navigate, NavLink, Outlet, Route, Routes } from "react-router-dom";
import {
  Award,
  Bell,
  CalendarDays,
  FileText,
  Flame,
  GraduationCap,
  LayoutList,
  ListTodo,
  LogOut,
  ShieldCheck,
  Trophy,
  Users,
  UserCog,
} from "lucide-react";
import { get } from "./api/client";
import { homePath, isLead, useAuth } from "./auth";
import AnnouncementBanner from "./components/AnnouncementBanner";
import Logo from "./components/Logo";
import ThemeToggle from "./components/ThemeToggle";
import { Loading } from "./components/ui";
import { pretty } from "./lib";
import Accounts from "./pages/Accounts";
import ChangePassword from "./pages/ChangePassword";
import CalendarPage from "./pages/CalendarPage";
import ClubDashboard from "./pages/ClubDashboard";
import LeadDashboard from "./pages/LeadDashboard";
import Leaderboard from "./pages/Leaderboard";
import Learning from "./pages/Learning";
import Login from "./pages/Login";
import MonthlyReportsPage from "./pages/MonthlyReportsPage";
import MyWork from "./pages/MyWork";
import Notifications from "./pages/Notifications";
import Positions from "./pages/Positions";
import PublicPortfolioPage from "./pages/PublicPortfolioPage";
import StandupPage from "./pages/StandupPage";
import TodoPage from "./pages/TodoPage";

function Shell() {
  const { me, ready, logout } = useAuth();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!me || me.must_change_password) return;
    const load = () =>
      get<{ unread: number }>("/notifications")
        .then((r) => setUnread(r.unread))
        .catch(() => {});
    load();

    const onSse = () => load();
    let ev: EventSource | null = null;
    let reconnectTimer: number | undefined;

    const connect = () => {
      ev = new EventSource("/api/notifications/stream", { withCredentials: true });
      ev.addEventListener("notification", onSse);
      ev.onmessage = onSse;
      ev.onerror = () => {
        ev?.close();
        // Refresh session cookie via standard API call before reconnecting SSE
        reconnectTimer = window.setTimeout(() => {
          load();
          connect();
        }, 15000);
      };
    };
    connect();

    const handler = () => load();
    window.addEventListener("notifications-changed", handler);
    return () => {
      ev?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener("notifications-changed", handler);
    };
  }, [me?.id, me?.must_change_password]);

  // Trigger 8:30 PM local daily stand-up notification while tab is active
  useEffect(() => {
    if (!me || me.must_change_password) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;

    const checkReminder = async () => {
      if (Notification.permission !== "granted") return;
      if (localStorage.getItem("acm_standup_reminder") !== "1") return;
      const now = new Date();
      if (now.getHours() < 20 || (now.getHours() === 20 && now.getMinutes() < 30)) return;
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (localStorage.getItem("acm_standup_reminded_date") === todayKey) return;

      try {
        const res = await get<{ is_club_active: boolean; standup: unknown }>("/standups/today");
        if (res.is_club_active && !res.standup) {
          localStorage.setItem("acm_standup_reminded_date", todayKey);
          const n = new Notification("ACM Daily Stand-up (8:30 PM)", {
            body: "Take 60 seconds to log today's progress and keep your streak alive.",
          });
          n.onclick = () => {
            window.focus();
            window.location.href = "/standup";
          };
        }
      } catch {
        // Ignore transient network errors during background check
      }
    };

    checkReminder();
    const id = window.setInterval(checkReminder, 60000);
    return () => clearInterval(id);
  }, [me?.id, me?.must_change_password]);

  if (!ready) return <div className="p-8"><Loading /></div>;
  if (!me) return <Navigate to="/login" replace />;
  if (me.must_change_password) return <ChangePassword />;

  const approvedSig = me.memberships.find((m) => m.status === "APPROVED");

  const initials = me.full_name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join("");

  const link = (to: string, label: string, Icon: any, badge = 0) => (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition duration-120 cursor-pointer ${
          isActive
            ? "bg-[#0A84FF]/15 text-[#0A84FF]"
            : "text-secondary hover:bg-surface hover:text-bone"
        }`
      }
    >
      <div className="flex items-center gap-2.5 truncate">
        <Icon size={17} className="shrink-0" />
        <span className="truncate">{label}</span>
      </div>
      {badge > 0 && (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E5484D] px-1.5 text-[11px] font-bold text-white">
          {badge}
        </span>
      )}
    </NavLink>
  );

  return (
    <div className="mx-auto flex min-h-screen max-w-7xl gap-8 p-4 md:p-6">
      {/* Desktop Sidebar */}
      <aside className="sticky top-6 hidden h-[calc(100vh-3rem)] w-60 shrink-0 flex-col justify-between overflow-y-auto border-r border-hairline pr-6 md:flex">
        <div className="space-y-5">
          {/* Logo */}
          <div>
            <Logo />
          </div>

          {/* User Profile Block */}
          <div className="rounded-xl border border-hairline bg-surface p-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0A84FF] text-white font-bold text-sm select-none">
                {initials || "C"}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-bone">
                  {me.full_name}
                </p>
                <p className="truncate text-xs text-secondary">
                  {pretty(me.global_role)}
                  {approvedSig && (
                    <>
                      {" "}• <span className="text-[#0A84FF]">{approvedSig.sig_name.replace("Special Interest Group", "").trim()}</span>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-secondary">
              WORKSPACE
            </p>
            {link("/standup", "Daily Stand-up", Flame)}
            {link("/work", "My work", LayoutList)}
            {link("/todos", "Personal TODOs", ListTodo)}
            {link("/learning", "Learning & SIGs", GraduationCap)}
            {link("/leaderboard", "Hall of Fame", Trophy)}
            {link("/calendar", "Calendar", CalendarDays)}
            {link(`/portfolio/${me.id}`, "My Showcase", Award)}
            {me.global_role !== "CHAIRPERSON" && link("/positions", "Positions", Award)}
            {link("/notifications", "Notifications", Bell, unread)}

            {(isLead(me) || me.is_officer || me.can_administer_accounts) && (
              <p className="pt-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-secondary">
                ADMINISTRATION
              </p>
            )}
            {(isLead(me) || me.is_officer) && link("/reports", "Monthly Reports", FileText)}
            {(isLead(me) || me.is_officer) && link("/sig", "My SIG", Users)}
            {me.is_officer && link("/club", "Club admin", ShieldCheck)}
            {me.can_administer_accounts && link("/accounts", "Accounts", UserCog)}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="space-y-3 pt-4 border-t border-hairline">
          <ThemeToggle className="w-full" />
          <button
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-secondary transition duration-120 hover:text-[#E5484D] hover:border-[#E5484D] cursor-pointer"
          >
            <LogOut size={14} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="min-w-0 flex-1 pb-20 md:pb-8">
        <AnnouncementBanner />
        <Outlet />
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-1 overflow-x-auto border-t border-hairline bg-surface px-2 py-1.5 md:hidden">
        {[
          { to: "/standup", label: "Standup", Icon: Flame, badge: 0 },
          { to: "/work", label: "Work", Icon: LayoutList, badge: 0 },
          { to: "/todos", label: "TODOs", Icon: ListTodo, badge: 0 },
          { to: "/learning", label: "SIGs", Icon: GraduationCap, badge: 0 },
          { to: "/leaderboard", label: "Fame", Icon: Trophy, badge: 0 },
          { to: "/calendar", label: "Cal", Icon: CalendarDays, badge: 0 },
          ...(isLead(me) || me.is_officer ? [{ to: "/reports", label: "Reports", Icon: FileText, badge: 0 }] : []),
          { to: "/notifications", label: "Alerts", Icon: Bell, badge: unread },
        ].map(({ to, label, Icon, badge }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `relative flex shrink-0 flex-col items-center gap-0.5 px-2.5 py-1 text-[10px] font-medium transition ${
                isActive ? "text-[#0A84FF]" : "text-secondary hover:text-bone"
              }`
            }
          >
            <div className="relative">
              <Icon size={18} />
              {badge > 0 && (
                <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#E5484D] text-[9px] font-bold text-white">
                  {badge}
                </span>
              )}
            </div>
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function Home() {
  const { me } = useAuth();
  return <Navigate to={me ? homePath(me) : "/login"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/portfolio/:id" element={<PublicPortfolioPage />} />
      <Route path="/u/:id" element={<PublicPortfolioPage />} />
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="/standup" element={<StandupPage />} />
        <Route path="/work" element={<MyWork />} />
        <Route path="/todos" element={<TodoPage />} />
        <Route path="/learning" element={<Learning />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/reports" element={<MonthlyReportsPage />} />
        <Route path="/portfolio" element={<PublicPortfolioPage />} />
        <Route path="/positions" element={<Positions />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/sig" element={<LeadDashboard />} />
        <Route path="/club" element={<ClubDashboard />} />
        <Route path="/accounts" element={<Accounts />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
