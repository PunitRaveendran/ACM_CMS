import { useState } from "react";
import { Download, Users } from "lucide-react";
import { del, get, patch, post } from "../api/client";
import type { AccountStatus, AuditEntry, GlobalRole, JoinRequest, PositionRequest, Sig, SigRole, SigStats, User } from "../api/types";
import { useAuth } from "../auth";
import { Badge, Button, Card, ConfirmModal, Empty, ErrorNote, Input, Loading, Modal, PromptModal, Select, Tabs } from "../components/ui";
import { act, fmtDate, fmtDateTime, pretty, useLoad } from "../lib";

type Tab = "overview" | "roster" | "requests" | "positions" | "audit" | "handover";
const STATUSES: AccountStatus[] = ["ACTIVE", "INACTIVE", "ALUMNI"];
const ROLES: GlobalRole[] = ["MEMBER", "TREASURER", "WEBMASTER", "SECRETARY", "VICE_CHAIR"];
const SIG_ROLES: SigRole[] = ["MEMBER", "CO_LEAD", "LEAD"];

export default function ClubDashboard() {
  const { me } = useAuth();
  const [tab, setTab] = useState<Tab>("overview");
  const { data: requests, reload: reloadReq } = useLoad(() => get<JoinRequest[]>("/membership-requests"));
  const isChair = me?.global_role === "CHAIRPERSON";
  const { data: applications, reload: reloadApps } = useLoad(
    () => (isChair ? get<PositionRequest[]>("/position-requests") : Promise.resolve([] as PositionRequest[])),
    [isChair]
  );

  if (!me) return null;
  if (!me.is_officer) return <ErrorNote message="Officers only." />;

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "roster", label: "Roster" },
    { id: "requests", label: "Join requests", badge: requests?.length },
    ...(isChair ? [{ id: "positions" as Tab, label: "Position applications", badge: applications?.length }] : []),
    { id: "audit", label: "Audit log" },
    ...(me.global_role === "CHAIRPERSON" ? [{ id: "handover" as Tab, label: "Hand over chair" }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-bone">
          Club Admin
        </h1>
        <p className="mt-1 text-sm text-secondary">
          Club-wide view for the Chairperson, Vice-Chairpersons and Secretary.
        </p>
      </div>

      <Tabs value={tab} onChange={setTab} tabs={tabs} />

      {tab === "overview" && <Overview />}
      {tab === "roster" && <Roster />}
      {tab === "requests" && <Requests requests={requests ?? []} reload={reloadReq} />}
      {tab === "positions" && isChair && <Applications items={applications ?? []} reload={reloadApps} />}
      {tab === "audit" && <Audit />}
      {tab === "handover" && <Handover />}
    </div>
  );
}

function Overview() {
  const { data, error } = useLoad(() => get<{ sigs: SigStats[]; active_users: number }>("/stats"));
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3.5 rounded-2xl border border-hairline bg-surface p-4 w-56 shadow-xs">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0A84FF]/15 text-[#0A84FF]">
          <Users size={20} />
        </div>
        <div>
          <p className="text-2xl font-bold text-bone">{data.active_users}</p>
          <p className="text-xs text-secondary font-medium">Active Members</p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="bg-raised/60 text-xs font-semibold text-secondary">
            <tr>
              <th className="p-3.5">SIG</th>
              <th>Members</th>
              <th>Tasks Done</th>
              <th>Overdue</th>
              <th>Awaiting Review</th>
              <th>Join Requests</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {data.sigs.map((s) => (
              <tr key={s.sig_id} className="hover:bg-raised/40 transition-colors">
                <td className="p-3.5 font-semibold text-bone">{s.sig_name}</td>
                <td>{s.members}</td>
                <td className="font-medium text-bone">{s.tasks_done}/{s.tasks_total}</td>
                <td className={s.tasks_overdue ? "font-semibold text-[#E5484D]" : "text-secondary"}>
                  {s.tasks_overdue}
                </td>
                <td>{s.awaiting_review}</td>
                <td>{s.pending_requests}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Roster() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [sigId, setSigId] = useState("");
  const { data: sigs } = useLoad(() => get<Sig[]>("/sigs"));
  const { data: users, error, reload } = useLoad(() => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (status) p.set("status", status);
    if (sigId) p.set("sig_id", sigId);
    return get<User[]>(`/users?${p}`);
  }, [q, status, sigId]);
  const [managing, setManaging] = useState<string | null>(null);
  const target = users?.find((u) => u.id === managing);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-xs"
          placeholder="Search name, email or roll number"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select value={sigId} onChange={(e) => setSigId(e.target.value)}>
          <option value="">All SIGs</option>
          {sigs?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          {["ACTIVE", "INACTIVE", "ALUMNI", "REMOVED"].map((s) => (
            <option key={s} value={s}>
              {pretty(s)}
            </option>
          ))}
        </Select>
        <a href="/api/admin/roster.csv" className="ml-auto">
          <Button variant="ghost">
            <Download size={14} /> Export CSV
          </Button>
        </a>
      </div>

      {error && <ErrorNote message={error} />}

      <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="bg-raised/60 text-xs font-semibold text-secondary">
            <tr>
              <th className="p-3.5">Name</th>
              <th>Club Role</th>
              <th>SIG</th>
              <th>Status</th>
              <th>Last Sign-In</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {users?.map((u) => (
              <tr key={u.id} className="hover:bg-raised/40 transition-colors">
                <td className="p-3.5">
                  <p className="font-semibold text-bone">{u.full_name}</p>
                  <p className="text-xs text-secondary">{u.email}</p>
                </td>
                <td>
                  {u.global_role === "MEMBER" ? (
                    <span className="text-secondary text-xs">Member</span>
                  ) : (
                    <Badge tone="indigo">{pretty(u.global_role)}</Badge>
                  )}
                </td>
                <td className="text-xs text-secondary">
                  {u.memberships
                    .filter((m) => m.status === "APPROVED")
                    .map((m) => `${m.sig_name}${m.role !== "MEMBER" ? ` (${pretty(m.role)})` : ""}`)
                    .join(", ") || "–"}
                </td>
                <td>
                  <Badge tone={u.status === "ACTIVE" ? "green" : u.status === "REMOVED" ? "red" : "slate"}>
                    {pretty(u.status)}
                  </Badge>
                </td>
                <td className="text-secondary text-xs">
                  {u.last_login_at ? fmtDate(u.last_login_at) : "Never"}
                </td>
                <td className="pr-3 text-right">
                  <Button variant="ghost" size="sm" onClick={() => setManaging(u.id)}>
                    Manage
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {target && sigs && (
        <Manage user={target} sigs={sigs} onClose={() => setManaging(null)} onChanged={reload} />
      )}
    </div>
  );
}

function Manage({
  user,
  sigs,
  onClose,
  onChanged,
}: {
  user: User;
  sigs: Sig[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const { me } = useAuth();
  const [addSig, setAddSig] = useState(sigs[0]?.id ?? "");
  const [addRole, setAddRole] = useState<SigRole>("MEMBER");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const removed = user.status === "REMOVED";
  const isChair = user.global_role === "CHAIRPERSON";
  const iAmChair = me?.global_role === "CHAIRPERSON";
  const upd = (body: object, ok: string) => act(() => patch(`/users/${user.id}`, body), onChanged, ok);
  const approved = user.memberships.filter((m) => m.status === "APPROVED");

  return (
    <Modal title={user.full_name} onClose={onClose} wide>
      <p className="mb-4 text-sm text-secondary">
        {user.email}
        {user.roll_number && ` · ${user.roll_number}`}
        {user.semester && ` · Semester ${user.semester}`}
      </p>

      {removed ? (
        <div className="rounded-xl border border-[#E5484D]/30 bg-[#E5484D]/10 p-3.5 text-sm text-[#E5484D]">
          This member was removed. Historical logs and tasks remain on record.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-secondary">Club role</p>
              {isChair ? (
                <Badge tone="indigo">Chairperson (use Hand over chair)</Badge>
              ) : !iAmChair ? (
                <Badge tone="indigo">{pretty(user.global_role)}</Badge>
              ) : (
                <Select
                  className="w-full text-xs"
                  value={user.global_role}
                  onChange={(e) => upd({ global_role: e.target.value }, "Role updated")}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {pretty(r)}
                    </option>
                  ))}
                </Select>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-secondary">Status</p>
              <Select
                className="w-full text-xs"
                value={user.status}
                disabled={isChair}
                onChange={(e) => upd({ status: e.target.value }, "Status updated")}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {pretty(s)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-secondary">SIG memberships</p>
            {!approved.length && <p className="text-sm text-secondary italic">Not in any SIG.</p>}
            {approved.map((m) => (
              <div key={m.id} className="mb-2 flex items-center gap-2 rounded-xl border border-hairline bg-surface p-2.5 text-sm">
                <span className="mr-auto font-semibold text-bone">{m.sig_name}</span>
                {iAmChair ? (
                  <Select
                    className="text-xs"
                    value={m.role}
                    onChange={(e) =>
                      act(() => patch(`/memberships/${m.id}`, { role: e.target.value }), onChanged, "SIG role updated")
                    }
                  >
                    {SIG_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {pretty(r)}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Badge>{pretty(m.role)}</Badge>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => act(() => del(`/memberships/${m.id}`), onChanged, "Removed from SIG")}
                >
                  Remove
                </Button>
              </div>
            ))}
            <div className="mt-3 flex flex-wrap gap-2">
              <Select value={addSig} onChange={(e) => setAddSig(e.target.value)} className="text-xs">
                {sigs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              {iAmChair && (
                <Select value={addRole} onChange={(e) => setAddRole(e.target.value as SigRole)} className="text-xs">
                  {SIG_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {pretty(r)}
                    </option>
                  ))}
                </Select>
              )}
              <Button
                variant="soft"
                onClick={() =>
                  act(
                    () =>
                      post("/memberships", {
                        user_id: user.id,
                        sig_id: addSig,
                        role: iAmChair ? addRole : "MEMBER",
                      }),
                    onChanged,
                    "Added to SIG"
                  )
                }
              >
                Add to SIG
              </Button>
            </div>
          </div>

          {!isChair && user.id !== me?.id && (
            <div className="border-t border-hairline pt-4 flex justify-between items-center">
              <span className="text-xs text-secondary">Danger zone</span>
              <Button variant="danger" size="sm" onClick={() => setConfirmRemove(true)}>
                Remove from club
              </Button>
              <ConfirmModal
                isOpen={confirmRemove}
                title="Remove Member from Club"
                description={`Remove ${user.full_name} from the club? Historical logs will persist but credentials will be deactivated.`}
                confirmLabel="Remove from club"
                danger
                onConfirm={() =>
                  act(
                    () => del(`/users/${user.id}`),
                    () => {
                      onChanged();
                      onClose();
                    },
                    "Member removed"
                  )
                }
                onClose={() => setConfirmRemove(false)}
              />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function Requests({ requests, reload }: { requests: JoinRequest[]; reload: () => void }) {
  if (!requests.length) return <Empty title="No pending join requests">All requests have been answered.</Empty>;

  return (
    <div className="space-y-3">
      <p className="text-sm text-secondary">
        Requests normally go to each SIG's Lead. You see all of them so you can approve for a SIG that has no Lead yet.
      </p>
      {requests.map((r) => (
        <div key={r.id} className="rounded-2xl border border-hairline bg-surface p-4 flex flex-wrap items-center gap-3 shadow-xs">
          <div className="mr-auto">
            <p className="font-semibold text-bone">
              {r.full_name} <span className="text-secondary font-normal">&rarr; {r.sig_name}</span>
            </p>
            <p className="text-xs text-secondary mt-0.5">
              {r.roll_number ?? r.email} · Asked {fmtDate(r.requested_at)}
            </p>
          </div>
          <Button onClick={() => act(() => post(`/membership-requests/${r.id}/approve`), reload, "Approved")}>
            Approve
          </Button>
          <Button variant="ghost" onClick={() => act(() => post(`/membership-requests/${r.id}/reject`), reload, "Declined")}>
            Decline
          </Button>
        </div>
      ))}
    </div>
  );
}

function Audit() {
  const { data, error } = useLoad(() => get<AuditEntry[]>("/audit?limit=200"));
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;

  return (
    <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface shadow-xs">
      <table className="w-full text-left text-sm">
        <thead className="bg-raised/60 text-xs font-semibold text-secondary">
          <tr>
            <th className="p-3.5">When</th>
            <th>Who</th>
            <th>Action</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {data.map((a) => (
            <tr key={a.id} className="hover:bg-raised/40 transition-colors align-top">
              <td className="whitespace-nowrap p-3.5 text-xs text-secondary">{fmtDateTime(a.created_at)}</td>
              <td className="font-semibold text-bone text-xs">{a.actor_name ?? "System"}</td>
              <td>
                <Badge>{a.action}</Badge>
              </td>
              <td className="max-w-md truncate text-xs text-secondary" title={JSON.stringify(a.detail)}>
                {Object.entries(a.detail)
                  .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
                  .join(" · ")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Handover() {
  const { me, refresh } = useAuth();
  const { data: users } = useLoad(() => get<User[]>("/users?status=ACTIVE"));
  const [pick, setPick] = useState("");
  const [confirmHandover, setConfirmHandover] = useState(false);
  const pickedUser = users?.find((u) => u.id === pick);

  return (
    <div className="max-w-lg rounded-2xl border border-hairline bg-surface p-6 space-y-4 shadow-xs">
      <h2 className="text-base font-bold text-bone">
        Hand over the Chairperson seat
      </h2>
      <p className="text-sm text-secondary leading-relaxed">
        You will become a regular Member and lose officer access immediately. This is recorded in the audit log.
      </p>
      <Select className="w-full text-xs" value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="">Choose the new Chairperson…</option>
        {users
          ?.filter((u) => u.id !== me?.id)
          .map((u) => (
            <option key={u.id} value={u.id}>
              {u.full_name} ({pretty(u.global_role)})
            </option>
          ))}
      </Select>
      <Button variant="danger" disabled={!pick} onClick={() => setConfirmHandover(true)}>
        Hand over
      </Button>
      <ConfirmModal
        isOpen={confirmHandover}
        title="Transfer Chairperson Seat"
        description={`Hand over the Chairperson seat to ${pickedUser?.full_name ?? "selected member"}? You will become a regular Member and lose officer access immediately. This cannot be undone by you.`}
        confirmLabel="Transfer seat"
        danger
        onConfirm={() =>
          act(() => post("/admin/chair-transfer", { successor_id: pick }), refresh, "Seat handed over")
        }
        onClose={() => setConfirmHandover(false)}
      />
    </div>
  );
}

function Applications({ items, reload }: { items: PositionRequest[]; reload: () => void }) {
  const [rejecting, setRejecting] = useState<PositionRequest | null>(null);
  const [replacing, setReplacing] = useState<PositionRequest | null>(null);

  if (!items.length) return <Empty title="No applications waiting">Members apply from Positions page.</Empty>;

  const decide = (r: PositionRequest, verb: "approve" | "reject", replace = false, note = "") => {
    act(
      () => post(`/position-requests/${r.id}/${verb}`, { replace, note }),
      reload,
      verb === "approve" ? "Approved" : "Declined"
    );
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-secondary">
        Only the Chairperson decides. If a seat is taken, approving can move the current holder back to Member.
      </p>
      {items.map((r) => {
        const sigSeat =
          r.position === "SIG_LEAD" ||
          r.position === "SIG_CO_LEAD" ||
          r.position === "SECRETARY" ||
          r.position === "TREASURER";
        return (
          <div key={r.id} className="rounded-2xl border border-hairline bg-surface p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
              <div>
                <p className="font-semibold text-bone">
                  {r.full_name}{" "}
                  <span className="font-normal text-secondary">
                    applies for {r.label}
                    {r.sig_name && ` · ${r.sig_name}`}
                  </span>
                </p>
                <p className="text-xs text-secondary mt-0.5">
                  {r.roll_number ?? r.email} · {fmtDate(r.requested_at)}
                </p>
              </div>
              <div className="flex gap-2">
                {r.seat_full && sigSeat ? (
                  <Button variant="danger" size="sm" onClick={() => setReplacing(r)}>
                    Approve &amp; Replace
                  </Button>
                ) : r.seat_full ? (
                  <Badge tone="amber">Seats Full</Badge>
                ) : (
                  <Button size="sm" onClick={() => decide(r, "approve")}>
                    Approve
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setRejecting(r)}>
                  Decline
                </Button>
              </div>
            </div>
            {r.reason && (
              <p className="rounded-xl border border-hairline bg-raised p-3 text-secondary text-sm">
                &ldquo;{r.reason}&rdquo;
              </p>
            )}
            <p className="text-xs text-secondary">
              Currently held by: {r.current_holders?.length ? r.current_holders.join(", ") : "nobody (vacant)"}
            </p>
          </div>
        );
      })}

      <PromptModal
        isOpen={!!rejecting}
        title="Decline Position Application"
        description={rejecting ? `Decline ${rejecting.full_name}'s application for ${rejecting.label}?` : ""}
        label="Reason for declining (optional, applicant sees it)"
        placeholder="e.g. Please gain more SIG project experience first..."
        confirmLabel="Decline Application"
        onSubmit={(note) => rejecting && decide(rejecting, "reject", false, note)}
        onClose={() => setRejecting(null)}
      />

      <ConfirmModal
        isOpen={!!replacing}
        title="Replace Current Seat Holder"
        description={
          replacing
            ? `Approve ${replacing.full_name} and replace ${replacing.current_holders?.join(", ")}? The current holder will return to plain Member status.`
            : ""
        }
        confirmLabel="Approve & Replace"
        danger
        onConfirm={() => replacing && decide(replacing, "approve", true)}
        onClose={() => setReplacing(null)}
      />
    </div>
  );
}
