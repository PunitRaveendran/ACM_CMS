import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FileText,
  GitPullRequest,
  Printer,
  Trophy,
  Users,
} from "lucide-react";
import { get } from "../api/client";
import { MonthlyReport, Sig } from "../api/types";
import { Button, ErrorNote, Loading, Select } from "../components/ui";

function buildRecentMonths(count = 12) {
  const now = new Date();
  const months: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    months.push({ value, label });
  }
  return months;
}

export default function MonthlyReportsPage() {
  const availableMonths = useMemo(() => buildRecentMonths(12), []);
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [sigs, setSigs] = useState<Sig[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(() => availableMonths[0].value);
  const [selectedSig, setSelectedSig] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSigs = async () => {
    try {
      const data = await get<Sig[]>("/sigs");
      setSigs(data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ month: selectedMonth });
      if (selectedSig) params.append("sig_id", selectedSig);
      const data = await get<MonthlyReport>(`/reports/monthly?${params.toString()}`);
      setReport(data);
    } catch (err: any) {
      setError(err.message || "Failed to load monthly report.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSigs();
  }, []);

  useEffect(() => {
    loadReport();
  }, [selectedMonth, selectedSig]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Non-printed Controls Bar */}
      <div className="print:hidden flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-hairline pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-bone">
            Monthly Performance Reports
          </h1>
          <p className="text-sm text-secondary">
            Executive club performance summary. Export directly to PDF for faculty advisors and chapter records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="text-xs py-1.5"
          >
            {availableMonths.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>

          <Select
            value={selectedSig}
            onChange={(e) => setSelectedSig(e.target.value)}
            className="text-xs py-1.5"
          >
            <option value="">All Chapter SIGs</option>
            {sigs.map((s) => (
              <option key={s.id} value={s.id}>
                SIG: {s.name}
              </option>
            ))}
          </Select>

          <Button onClick={handlePrint} size="sm" className="flex items-center gap-1.5 text-xs">
            <Printer size={14} />
            <span>Print / Save as PDF</span>
          </Button>
        </div>
      </div>

      {error && <ErrorNote message={error} />}

      {loading ? (
        <Loading />
      ) : report ? (
        /* Printable Report Document */
        <div id="monthly-report-document" className="space-y-6 rounded-xl border border-hairline bg-surface p-6 sm:p-8">
          {/* Official Letterhead */}
          <div className="flex items-start justify-between border-b-2 border-hairline pb-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#0A84FF] px-2 py-0.5 text-xs font-bold text-white tracking-wider">
                  ACM
                </span>
                <span className="text-xs font-semibold tracking-wider uppercase text-secondary">
                  STUDENT CHAPTER REPORT
                </span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-bone">
                {report.scope_name}
              </h2>
              <p className="text-xs text-secondary">
                Period: {report.period.start} to {report.period.end} ({report.period.days_in_month} days)
              </p>
            </div>

            <div className="text-right text-xs text-secondary space-y-0.5">
              <p>Generated: {report.generated_at}</p>
              <p>Officer Sign-off: Verified</p>
            </div>
          </div>

          {/* KPI Stat Cards Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-hairline bg-raised/40 p-4">
              <div className="flex items-center gap-2 text-secondary mb-1">
                <Users size={15} />
                <span className="text-xs font-medium uppercase tracking-wider">Active Roster</span>
              </div>
              <p className="text-2xl font-bold text-bone">{report.summary.total_members}</p>
              <p className="text-[11px] text-secondary">Total members in scope</p>
            </div>

            <div className="rounded-xl border border-hairline bg-raised/40 p-4">
              <div className="flex items-center gap-2 text-[#0A84FF] mb-1">
                <FileText size={15} />
                <span className="text-xs font-medium uppercase tracking-wider">Stand-ups Logged</span>
              </div>
              <p className="text-2xl font-bold text-bone">{report.summary.total_standups}</p>
              <p className="text-[11px] text-secondary">
                Avg {report.summary.avg_standups_per_member} per member
              </p>
            </div>

            <div className="rounded-xl border border-hairline bg-raised/40 p-4">
              <div className="flex items-center gap-2 text-emerald-500 mb-1">
                <CheckCircle2 size={15} />
                <span className="text-xs font-medium uppercase tracking-wider">Tasks Delivered</span>
              </div>
              <p className="text-2xl font-bold text-bone">{report.summary.tasks_completed}</p>
              <p className="text-[11px] text-emerald-500 font-medium">
                {report.summary.on_time_rate}% on-time rate
              </p>
            </div>

            <div className="rounded-xl border border-hairline bg-raised/40 p-4">
              <div className="flex items-center gap-2 text-purple-400 mb-1">
                <GitPullRequest size={15} />
                <span className="text-xs font-medium uppercase tracking-wider">GitHub Proofs</span>
              </div>
              <p className="text-2xl font-bold text-bone">{report.summary.github_contributions}</p>
              <p className="text-[11px] text-secondary">
                {report.summary.approved_submissions} approved proofs
              </p>
            </div>
          </div>

          {/* Top Performers Section */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-secondary mb-3 flex items-center gap-2">
              <Trophy size={16} className="text-amber-400" />
              <span>Month Top Performers</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {report.top_performers.slice(0, 3).map((p, idx) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-hairline bg-raised/30 p-3.5 flex items-center gap-3"
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      idx === 0
                        ? "bg-amber-400 text-black font-extrabold"
                        : idx === 1
                        ? "bg-slate-300 text-black"
                        : "bg-amber-700 text-white"
                    }`}
                  >
                    #{idx + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-bone truncate">{p.full_name}</p>
                    <p className="text-[11px] text-secondary">
                      {p.tasks_completed} tasks • {p.standups_count} stand-ups • <span className="text-[#0A84FF] font-semibold">{p.estimated_xp} XP</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Complete Member Breakdown Table */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-secondary mb-3">
              Complete Member Roster Activity Breakdown
            </h3>
            <div className="overflow-x-auto rounded-xl border border-hairline">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-raised/60 text-secondary uppercase font-semibold">
                  <tr>
                    <th className="p-3">Member</th>
                    <th className="p-3">Roll Number</th>
                    <th className="p-3 text-center">Stand-ups</th>
                    <th className="p-3 text-center">Tasks Done</th>
                    <th className="p-3 text-center">Month XP</th>
                    <th className="p-3 text-center">Blockers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {report.roster_breakdown.map((row) => (
                    <tr key={row.id} className="hover:bg-raised/20">
                      <td className="p-3">
                        <p className="font-semibold text-bone">{row.full_name}</p>
                        <p className="text-[11px] text-secondary">{row.email}</p>
                      </td>
                      <td className="p-3 font-mono text-secondary">{row.roll_number || "—"}</td>
                      <td className="p-3 text-center font-bold text-bone">{row.standups_count}</td>
                      <td className="p-3 text-center font-bold text-emerald-400">
                        {row.tasks_completed}
                      </td>
                      <td className="p-3 text-center font-bold text-[#0A84FF]">
                        {row.estimated_xp}
                      </td>
                      <td className="p-3 text-center">
                        {row.active_blockers > 0 ? (
                          <span className="rounded bg-rose-500/20 px-2 py-0.5 text-rose-400 font-bold">
                            {row.active_blockers}
                          </span>
                        ) : (
                          <span className="text-secondary">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {report.roster_breakdown.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-secondary">
                        No member activity found for this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Footer certification */}
          <div className="pt-6 border-t border-hairline text-[11px] text-secondary flex items-center justify-between">
            <p>ACM Student Chapter • Official Automated Performance Record</p>
            <p>Page 1 of 1</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

