import { useState } from "react";
import { Award, Medal, Trophy } from "lucide-react";
import { get } from "../api/client";
import type { LeaderboardResponse, Sig } from "../api/types";
import { useAuth } from "../auth";
import { ErrorNote, Loading } from "../components/ui";
import { useLoad } from "../lib";

export default function Leaderboard() {
  const { me } = useAuth();
  const [selectedSig, setSelectedSig] = useState<string>("");

  const { data: sigs } = useLoad(() => get<Sig[]>("/sigs"));
  const {
    data,
    error,
    loading,
  } = useLoad(
    () =>
      get<LeaderboardResponse>(
        selectedSig ? `/leaderboard?sig_id=${selectedSig}` : "/leaderboard"
      ),
    [selectedSig]
  );

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorNote message={error ?? "Could not load leaderboard"} />;

  const entries = data.leaderboard;
  const topThree = entries.slice(0, 3);

  const podiumColors = [
    { text: "text-amber-400", bg: "bg-amber-400/10", border: "border-amber-400/30", label: "1st Place" },
    { text: "text-slate-300", bg: "bg-slate-300/10", border: "border-slate-300/30", label: "2nd Place" },
    { text: "text-amber-600", bg: "bg-amber-600/10", border: "border-amber-600/30", label: "3rd Place" },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-bone">
            Chapter Hall of Fame
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Recognizing member contributions, verified deliverables, and domain mastery.
          </p>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center rounded-xl border border-hairline bg-surface p-1 text-xs">
          <button
            onClick={() => setSelectedSig("")}
            className={`rounded-lg px-3 py-1.5 font-medium transition cursor-pointer ${
              !selectedSig
                ? "bg-[#0A84FF] text-white"
                : "text-secondary hover:text-bone"
            }`}
          >
            All SIGs
          </button>
          {sigs?.map((s) => (
            <button
              key={s.id}
              onClick={() => setSelectedSig(s.id)}
              className={`rounded-lg px-3 py-1.5 font-medium transition cursor-pointer ${
                selectedSig === s.id
                  ? "bg-[#0A84FF] text-white"
                  : "text-secondary hover:text-bone"
              }`}
            >
              {s.name.replace("Special Interest Group", "").trim()}
            </button>
          ))}
        </div>
      </div>

      {/* Top 3 Podium Cards */}
      {topThree.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {topThree.map((user, idx) => {
            const initials = user.full_name
              .split(" ")
              .map((n) => n[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();
            const medal = podiumColors[idx] || podiumColors[0];
            const sigName = user.sig_names[0] ?? "";

            return (
              <div
                key={user.user_id}
                className={`relative rounded-2xl border ${medal.border} bg-surface p-5 space-y-4 shadow-xs`}
              >
                <div className="flex items-center justify-between">
                  <div className={`flex items-center gap-1.5 rounded-full ${medal.bg} ${medal.text} px-3 py-1 text-xs font-bold`}>
                    <Trophy size={14} />
                    <span>{medal.label}</span>
                  </div>
                  <span className="text-lg font-bold text-bone">
                    {user.points} XP
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-raised text-bone font-bold text-base select-none border border-hairline">
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-bone truncate">{user.full_name}</p>
                    <p className="text-xs text-secondary truncate">
                      {sigName ? `/${sigName.replace("Special Interest Group", "").trim()}` : "Member"}
                    </p>
                  </div>
                </div>

                {user.badges.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-t border-hairline pt-3">
                    {user.badges.map((b) => (
                      <span
                        key={b.id}
                        className="rounded-full bg-raised px-2.5 py-0.5 text-[11px] font-medium text-secondary"
                        title={b.description}
                      >
                        {b.title}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Full Leaderboard Table */}
      <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="bg-raised/60 text-xs font-semibold text-secondary">
            <tr>
              <th className="p-3.5">Rank</th>
              <th>Member</th>
              <th>SIG</th>
              <th>Completed</th>
              <th>Topics</th>
              <th>Badges</th>
              <th className="text-right pr-4">Total XP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {entries.map((u) => {
              const isMe = u.user_id === me?.id;
              const primarySig = u.sig_names[0] ?? "";
              return (
                <tr
                  key={u.user_id}
                  className={`hover:bg-raised/40 transition-colors ${
                    isMe ? "bg-[#0A84FF]/5 font-medium" : ""
                  }`}
                >
                  <td className="p-3.5 font-bold text-bone">
                    {u.rank <= 3 ? (
                      <span className="flex items-center gap-1">
                        <Medal size={14} className={u.rank === 1 ? "text-amber-400" : u.rank === 2 ? "text-slate-300" : "text-amber-600"} />
                        #{u.rank}
                      </span>
                    ) : (
                      `#${u.rank}`
                    )}
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-bone">{u.full_name}</span>
                      {isMe && <span className="rounded-full bg-[#0A84FF]/15 px-2 py-0.2 text-[10px] font-bold text-[#0A84FF]">You</span>}
                    </div>
                  </td>
                  <td className="text-secondary text-xs">
                    {primarySig ? primarySig.replace("Special Interest Group", "").trim() : "–"}
                  </td>
                  <td className="text-bone">{u.tasks_completed}</td>
                  <td className="text-bone">{u.topics_completed}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {u.badges.map((b) => (
                        <span
                          key={b.id}
                          className="rounded-full bg-raised px-2 py-0.2 text-[10px] text-secondary"
                          title={b.description}
                        >
                          {b.title}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="text-right pr-4 font-bold text-bone">
                    {u.points} XP
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Available Badges Showcase */}
      {data.available_badges.length > 0 && (
        <div>
          <h2 className="mb-3 text-base font-bold text-bone flex items-center gap-2">
            <Award size={18} className="text-[#0A84FF]" />
            Achievement Badges
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.available_badges.map((b) => (
              <div
                key={b.id}
                className="rounded-2xl border border-hairline bg-surface p-4 space-y-1.5 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-bone text-sm">{b.title}</span>
                </div>
                <p className="text-xs text-secondary leading-relaxed">{b.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
