import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  MessageSquare,
  Send,
  Share2,
  Sparkles,
  Users,
} from "lucide-react";
import { get, post } from "../api/client";
import { StandupsFeedResponse, StandupTodayResponse } from "../api/types";
import { useAuth } from "../auth";
import { Button, Card, ErrorNote, Input, Loading, Textarea } from "../components/ui";

export default function StandupPage() {
  const { me } = useAuth();
  const [data, setData] = useState<StandupTodayResponse | null>(null);
  const [feed, setFeed] = useState<StandupsFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<"checkin" | "feed">("checkin");
  const [feedFilter, setFeedFilter] = useState<"all" | "blocked">("all");
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Form states
  const [summary, setSummary] = useState("");
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockers, setBlockers] = useState("");
  const [hours, setHours] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [notifGranted, setNotifGranted] = useState(
    typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted" &&
      localStorage.getItem("acm_standup_reminder") === "1"
  );

  const loadData = async () => {
    try {
      const [todayRes, feedRes] = await Promise.all([
        get<StandupTodayResponse>("/standups/today"),
        get<StandupsFeedResponse>("/standups/feed"),
      ]);
      setData(todayRes);
      setFeed(feedRes);
      if (todayRes.standup) {
        setSummary(todayRes.standup.tasks_summary);
        setIsBlocked(todayRes.standup.is_blocked);
        setBlockers(todayRes.standup.blockers || "");
        setHours(todayRes.standup.hours_spent ? String(todayRes.standup.hours_spent) : "");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim()) return;
    setSubmitting(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      await post("/standups", {
        tasks_summary: summary.trim(),
        is_blocked: isBlocked,
        blockers: isBlocked ? blockers.trim() : null,
        hours_spent: hours ? parseFloat(hours) : null,
      });
      setIsEditing(false);
      setStatusNotice("Daily check-in saved!");
      await loadData();
    } catch (err: any) {
      setStatusError(err?.message || "Failed to submit daily stand-up. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnableReminders = async () => {
    setStatusError(null);
    if (!("Notification" in window)) {
      setStatusError("Browser notifications are not supported on this device/browser.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      localStorage.setItem("acm_standup_reminder", "1");
      setNotifGranted(true);
      setStatusNotice("8:30 PM browser reminder enabled while this app is open.");
      new Notification("ACM Daily Stand-up Reminder Active", {
        body: "We'll prompt you after 8:30 PM if you haven't checked in on an active club day.",
      });
    } else {
      setStatusError("Notification permission was denied in browser settings.");
    }
  };

  const handleWhatsAppBroadcast = async () => {
    setStatusError(null);
    try {
      const mySig = me?.memberships.find((m) => m.status === "APPROVED");
      const sigId = mySig ? mySig.sig_id : undefined;
      const res = await get<{ wa_url: string; text: string }>(
        `/standups/whatsapp-broadcast${sigId ? `?sig_id=${sigId}` : ""}`
      );
      window.open(res.wa_url, "_blank", "noopener,noreferrer");
    } catch (err: any) {
      setStatusError(err?.message || "Failed to generate WhatsApp reminder.");
    }
  };

  if (loading) return <Loading />;

  const isAlreadySubmitted = !!data?.standup && !isEditing;
  const isOfficerOrLead = me?.is_officer || me?.global_role === "CHAIRPERSON" || (me?.led_sig_ids && me.led_sig_ids.length > 0);

  return (
    <div className="space-y-6">
      {/* Header & Stats Strip */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-bone">
            Daily Progress & Stand-up
          </h1>
          <p className="text-sm text-secondary">
            Keep your momentum going. Submit what you accomplished today in under 60 seconds.
          </p>
        </div>

        {/* Free 8:30 PM Reminder & WhatsApp Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {!notifGranted ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleEnableReminders}
              className="flex items-center gap-1.5 text-xs"
            >
              <Bell size={14} className="text-[#0A84FF]" />
              <span>Enable 8:30 PM Prompt</span>
            </Button>
          ) : (
            <span className="flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-xs text-secondary">
              <CheckCircle2 size={13} className="text-emerald-500" />
              <span>8:30 PM Reminder Active</span>
            </span>
          )}

          {isOfficerOrLead && (
            <Button
              size="sm"
              onClick={handleWhatsAppBroadcast}
              className="flex items-center gap-1.5 bg-emerald-600 text-white hover:bg-emerald-500 text-xs"
            >
              <Share2 size={14} />
              <span>Broadcast WhatsApp Reminder</span>
            </Button>
          )}
        </div>
      </div>

      {/* Streak & Today's Status Banner */}
      {statusError && <ErrorNote message={statusError} />}
      {statusNotice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-400">
          {statusNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Streak Card */}
        <Card className="flex items-center gap-4 p-4 border border-hairline bg-surface">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-500">
            <Flame size={26} className="animate-pulse" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-secondary font-medium">Daily Streak</p>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-bone">{data?.streak || 0}</span>
              <span className="text-xs text-secondary font-medium">days on fire 🔥</span>
            </div>
          </div>
        </Card>

        {/* Total Check-ins */}
        <Card className="flex items-center gap-4 p-4 border border-hairline bg-surface">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0A84FF]/15 text-[#0A84FF]">
            <CheckCircle2 size={24} />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-secondary font-medium">Total Check-Ins</p>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-bone">{data?.total_standups || 0}</span>
              <span className="text-xs text-secondary font-medium">stand-ups recorded</span>
            </div>
          </div>
        </Card>

        {/* Club Operating Schedule Status */}
        <Card className="flex items-center gap-4 p-4 border border-hairline bg-surface">
          <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
            data?.is_club_active ? "bg-emerald-500/15 text-emerald-500" : "bg-amber-500/15 text-amber-500"
          }`}>
            <Calendar size={24} />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-secondary font-medium">Club Schedule</p>
            <p className="text-sm font-semibold text-bone">
              {data?.is_club_active ? "Active Operating Day" : (data?.inactive_reason || "Club Off / Holiday")}
            </p>
            {!data?.is_club_active && (
              <p className="text-[11px] text-secondary">Streaks are protected today.</p>
            )}
          </div>
        </Card>
      </div>

      {/* Tabs: My Check-in vs Chapter Feed */}
      <div className="flex border-b border-hairline">
        <button
          onClick={() => setActiveTab("checkin")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
            activeTab === "checkin"
              ? "border-[#0A84FF] text-[#0A84FF]"
              : "border-transparent text-secondary hover:text-bone"
          }`}
        >
          <Sparkles size={16} />
          <span>My Check-in for Today</span>
        </button>
        <button
          onClick={() => setActiveTab("feed")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
            activeTab === "feed"
              ? "border-[#0A84FF] text-[#0A84FF]"
              : "border-transparent text-secondary hover:text-bone"
          }`}
        >
          <Users size={16} />
          <span>Chapter Feed ({feed?.submitted_count || 0}/{feed?.total_members || 0})</span>
        </button>
      </div>

      {/* Tab 1: Check-in Form / Existing Submission */}
      {activeTab === "checkin" && (
        <Card className="border border-hairline bg-surface p-6">
          {isAlreadySubmitted ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-hairline pb-3">
                <div className="flex items-center gap-2 text-emerald-500">
                  <CheckCircle2 size={18} />
                  <span className="text-sm font-semibold">You've checked in for today!</span>
                </div>
                <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                  Edit Today's Check-in
                </Button>
              </div>

              <div>
                <p className="text-xs uppercase tracking-wider text-secondary font-medium">What you worked on:</p>
                <p className="mt-1.5 text-sm text-bone whitespace-pre-line bg-raised/50 p-3 rounded-lg border border-hairline">
                  {data?.standup?.tasks_summary}
                </p>
              </div>

              {data?.standup?.is_blocked && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3">
                  <div className="flex items-center gap-2 text-rose-400 font-semibold text-xs">
                    <AlertTriangle size={15} />
                    <span>Flagged Blocker</span>
                  </div>
                  <p className="mt-1 text-xs text-rose-300">
                    {data.standup.blockers || "Assistance needed."}
                  </p>
                </div>
              )}

              {data?.standup?.hours_spent && (
                <p className="text-xs text-secondary">
                  Logged time: <span className="font-semibold text-bone">{data.standup.hours_spent} hrs</span>
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-bone mb-1">
                  What did you work on today? <span className="text-rose-500">*</span>
                </label>
                <Textarea
                  required
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="e.g. Worked on the frontend auth flow, reviewed the SIG dataset, solved 2 LeetCode problems..."
                  className="w-full text-sm"
                />
              </div>

              {/* Blocker Toggle */}
              <div className="rounded-xl border border-hairline bg-raised/40 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle size={16} className={isBlocked ? "text-rose-400" : "text-secondary"} />
                    <span className="text-sm font-medium text-bone">Are you blocked on anything?</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsBlocked(!isBlocked)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      isBlocked
                        ? "bg-rose-500 text-white"
                        : "bg-surface border border-hairline text-secondary hover:text-bone"
                    }`}
                  >
                    {isBlocked ? "Yes, I'm Blocked" : "No Blockers"}
                  </button>
                </div>

                {isBlocked && (
                  <div>
                    <Input
                      required={isBlocked}
                      value={blockers}
                      onChange={(e) => setBlockers(e.target.value)}
                      placeholder="Explain what is blocking you so leads or officers can help..."
                      className="w-full text-sm border-rose-500/50"
                    />
                  </div>
                )}
              </div>

              {/* Hours Spent (Optional) */}
              <div className="flex items-center gap-3">
                <Clock size={16} className="text-secondary" />
                <label className="text-xs text-secondary font-medium">Approximate hours spent today:</label>
                <Input
                  type="number"
                  step="0.5"
                  min="0"
                  max="24"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  placeholder="e.g. 1.5"
                  className="w-24 text-sm"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <Button type="submit" disabled={submitting || !summary.trim()} className="flex items-center gap-2">
                  <Send size={15} />
                  <span>{isEditing ? "Update Check-in" : "Submit Daily Stand-up"}</span>
                </Button>
                {isEditing && (
                  <Button type="button" variant="outline" onClick={() => setIsEditing(false)}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          )}
        </Card>
      )}

      {/* Tab 2: Feed of Submissions */}
      {activeTab === "feed" && (
        <div className="space-y-4">
          {/* Feed Filter Bar */}
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setFeedFilter("all")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  feedFilter === "all"
                    ? "bg-[#0A84FF] text-white"
                    : "bg-surface border border-hairline text-secondary hover:text-bone"
                }`}
              >
                All Submissions ({feed?.submissions.length || 0})
              </button>
              <button
                onClick={() => setFeedFilter("blocked")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  feedFilter === "blocked"
                    ? "bg-rose-500 text-white"
                    : "bg-surface border border-hairline text-secondary hover:text-bone"
                }`}
              >
                <AlertTriangle size={13} />
                <span>Blocked Members ({feed?.blocked_count || 0})</span>
              </button>
            </div>

            <p className="text-xs text-secondary">
              Pending check-ins: <span className="font-semibold text-bone">{feed?.pending_count || 0}</span>
            </p>
          </div>

          {/* Submissions List */}
          <div className="grid grid-cols-1 gap-3">
            {feed?.submissions
              .filter((s) => (feedFilter === "blocked" ? s.is_blocked : true))
              .map((s) => (
                <Card key={s.id} className="border border-hairline bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF] text-xs font-bold text-white">
                        {s.user_name?.[0]?.toUpperCase() || "M"}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-bone">{s.user_name}</p>
                        <p className="text-[11px] text-secondary">
                          {s.hours_spent ? `${s.hours_spent} hrs logged` : "Check-in logged"}
                        </p>
                      </div>
                    </div>

                    {s.is_blocked && (
                      <span className="flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-rose-400">
                        <AlertTriangle size={12} />
                        <span>Blocked</span>
                      </span>
                    )}
                  </div>

                  <p className="mt-3 text-sm text-bone/90 whitespace-pre-line pl-10">
                    {s.tasks_summary}
                  </p>

                  {s.is_blocked && s.blockers && (
                    <div className="mt-2 ml-10 rounded-lg border border-rose-500/20 bg-rose-500/10 p-2.5 text-xs text-rose-300">
                      <strong>Blocker:</strong> {s.blockers}
                    </div>
                  )}
                </Card>
              ))}

            {feed?.submissions.length === 0 && (
              <div className="rounded-xl border border-dashed border-hairline p-8 text-center text-sm text-secondary">
                No check-ins submitted yet today. Be the first to check in!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

