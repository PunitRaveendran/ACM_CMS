import { FormEvent, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FolderOpen,
  UserPlus,
  Users,
} from "lucide-react";
import { del, get, patch, post } from "../api/client";
import type { JoinRequest, MemberRow, Path, Sig, SigStats, Submission, Task } from "../api/types";
import { useAuth } from "../auth";
import GitHubPreview from "../components/GitHubPreview";
import TaskCard from "../components/TaskCard";
import TaskModal from "../components/TaskModal";
import {
  Badge,
  Button,
  ConfirmModal,
  Empty,
  ErrorNote,
  Field,
  Input,
  Loading,
  Progress,
  Select,
  Tabs,
  Textarea,
} from "../components/ui";
import { act, fmtDate, pretty, toIso, useLoad } from "../lib";

type Tab = "members" | "requests" | "assign" | "review" | "tasks" | "paths";

export default function LeadDashboard() {
  const { me } = useAuth();
  const { data: sigs } = useLoad(() => get<Sig[]>("/sigs"));
  const [sigId, setSigId] = useState("");
  const [tab, setTab] = useState<Tab>("members");
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MemberRow | null>(null);

  const mySigs = (sigs ?? []).filter((s) => me && (me.is_officer || me.led_sig_ids.includes(s.id)));
  useEffect(() => {
    if (!sigId && mySigs.length) setSigId(mySigs[0].id);
  }, [mySigs.length]); // eslint-disable-line

  const { data: members, reload: reloadMembers } = useLoad(
    () => (sigId ? get<MemberRow[]>(`/sigs/${sigId}/members`) : Promise.resolve([])),
    [sigId]
  );
  const { data: requests, reload: reloadReq } = useLoad(() => get<JoinRequest[]>("/membership-requests"));
  const { data: queue, reload: reloadQueue } = useLoad(() => get<Submission[]>("/submissions"));
  const { data: stats } = useLoad(() => get<{ sigs: SigStats[] }>("/stats"), [queue?.length, requests?.length]);
  const { data: tasks, reload: reloadTasks } = useLoad(
    () => (sigId ? get<Task[]>(`/tasks?sig_id=${sigId}`) : Promise.resolve([])),
    [sigId]
  );

  if (!me || !sigs) return <Loading />;
  if (!mySigs.length) return <Empty title="You do not lead a SIG yet" icon={Users}>Officer access required.</Empty>;

  const sig = mySigs.find((s) => s.id === sigId);
  const st = stats?.sigs.find((s) => s.sig_id === sigId);
  const myReq = (requests ?? []).filter((r) => r.sig_id === sigId);
  const myQueue = (queue ?? []).filter((q) => q.sig_name === sig?.name);

  const refreshAll = () => {
    reloadMembers();
    reloadReq();
    reloadQueue();
    reloadTasks();
    window.dispatchEvent(new Event("notifications-changed"));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-bone">
            {sig?.name}
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Lead: {sig?.lead_name ?? "Vacant"} · Co-Lead: {sig?.co_lead_name ?? "Vacant"}
          </p>
        </div>
        {mySigs.length > 1 && (
          <Select value={sigId} onChange={(e) => setSigId(e.target.value)}>
            {mySigs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        )}
      </div>

      {/* Stat Cards */}
      {st && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: "Members", count: st.members, icon: Users, color: "text-[#0A84FF]", bg: "bg-[#0A84FF]/15" },
            { label: "Tasks Done", count: `${st.tasks_done}/${st.tasks_total}`, icon: CheckCircle2, color: "text-emerald-500", bg: "bg-emerald-500/15" },
            { label: "Overdue", count: st.tasks_overdue, icon: AlertTriangle, color: "text-[#E5484D]", bg: "bg-[#E5484D]/15" },
            { label: "Awaiting Review", count: st.awaiting_review, icon: Eye, color: "text-amber-500", bg: "bg-amber-500/15" },
            { label: "Join Requests", count: st.pending_requests, icon: UserPlus, color: "text-purple-400", bg: "bg-purple-500/15" },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface p-3.5 shadow-xs"
              >
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.bg} ${item.color}`}>
                  <Icon size={18} />
                </div>
                <div>
                  <p className="text-xl font-bold text-bone">{item.count}</p>
                  <p className="text-[11px] text-secondary font-medium">{item.label}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tabs */}
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "members", label: "Members" },
          { id: "requests", label: "Join requests", badge: myReq.length },
          { id: "assign", label: "Assign work" },
          { id: "review", label: "Review", badge: myQueue.length },
          { id: "tasks", label: "Board view" },
          { id: "paths", label: "Learning paths" },
        ]}
      />

      {/* Tab: Members */}
      {tab === "members" && (
        <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface shadow-xs">
          <table className="w-full text-left text-sm">
            <thead className="bg-raised/60 text-xs font-semibold text-secondary">
              <tr>
                <th className="p-3.5">Member</th>
                <th>Role</th>
                <th>Semester</th>
                <th className="w-40">Avg Progress</th>
                <th>Done</th>
                <th>Overdue</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-sm">
              {(members ?? []).map((m) => (
                <tr key={m.id} className="hover:bg-raised/40 transition-colors">
                  <td className="p-3.5">
                    <p className="font-semibold text-bone">{m.full_name}</p>
                    <p className="text-xs text-secondary">{m.roll_number ?? m.email}</p>
                  </td>
                  <td>
                    {m.sig_role !== "MEMBER" ? (
                      <Badge tone="indigo">{pretty(m.sig_role)}</Badge>
                    ) : (
                      <span className="text-secondary text-xs">Member</span>
                    )}
                  </td>
                  <td className="text-secondary">{m.semester ?? "–"}</td>
                  <td className="pr-4">
                    <Progress value={m.avg_progress} />
                  </td>
                  <td className="text-bone font-medium">
                    {m.tasks_done}/{m.tasks_total}
                  </td>
                  <td className={m.tasks_overdue ? "font-semibold text-[#E5484D]" : "text-secondary"}>
                    {m.tasks_overdue}
                  </td>
                  <td className="pr-3 text-right">
                    {m.sig_role === "MEMBER" && (
                      <Button variant="ghost" size="sm" onClick={() => setRemoveTarget(m)}>
                        Remove
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab: Join Requests */}
      {tab === "requests" && (
        <div className="space-y-3">
          {!myReq.length && <Empty title="No pending requests" icon={UserPlus}>All incoming requests have been reviewed.</Empty>}
          {myReq.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-hairline bg-surface p-4 flex flex-wrap items-center gap-3 shadow-xs"
            >
              <div className="mr-auto">
                <p className="font-semibold text-bone">{r.full_name}</p>
                <p className="text-xs text-secondary mt-0.5">
                  {r.roll_number ?? r.email} · Semester {r.semester ?? "?"} · Asked {fmtDate(r.requested_at)}
                </p>
              </div>
              <Button onClick={() => act(() => post(`/membership-requests/${r.id}/approve`), refreshAll, "Approved")}>
                Approve
              </Button>
              <Button variant="ghost" onClick={() => act(() => post(`/membership-requests/${r.id}/reject`), refreshAll, "Declined")}>
                Decline
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Tab: Assign Work */}
      {tab === "assign" && sig && (
        <AssignForm
          sigId={sig.id}
          members={members ?? []}
          onDone={() => {
            refreshAll();
            setTab("tasks");
          }}
        />
      )}

      {/* Tab: Review Queue */}
      {tab === "review" && (
        <div className="space-y-3">
          {!myQueue.length && <Empty title="Nothing waiting for review" icon={Eye}>Submitted proof of work will appear here for grading.</Empty>}
          {myQueue.map((s) => (
            <div
              key={s.id}
              className="rounded-2xl border border-hairline bg-surface p-4 space-y-2.5 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
                <div>
                  <p className="font-semibold text-bone text-sm">{s.task_title}</p>
                  <p className="text-xs text-secondary mt-0.5">
                    {s.assignee_name} · Submitted {fmtDate(s.created_at)}
                  </p>
                </div>
                <Button size="sm" onClick={() => setOpenTask(s.task_id)}>
                  Open to Review
                </Button>
              </div>
              {s.note && (
                <p className="text-sm text-secondary whitespace-pre-wrap leading-relaxed">
                  {s.note}
                </p>
              )}
              {s.proof_url && (
                <div className="pt-1">
                  {s.proof_url.includes("github.com") ? (
                    <GitHubPreview url={s.proof_url} />
                  ) : (
                    <a
                      className="text-xs font-semibold text-[#0A84FF] hover:underline"
                      href={s.proof_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Proof Link: {s.proof_url}
                    </a>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Tab: Board View */}
      {tab === "tasks" && (
        <LeadKanban tasks={tasks ?? []} onOpen={(id) => setOpenTask(id)} onReload={refreshAll} />
      )}

      {/* Tab: Paths */}
      {tab === "paths" && sig && <PathsEditor sigId={sig.id} />}

      {openTask && (
        <TaskModal taskId={openTask} onClose={() => setOpenTask(null)} onChanged={refreshAll} />
      )}

      <ConfirmModal
        isOpen={!!removeTarget}
        title="Remove Member from SIG"
        description={
          removeTarget
            ? `Remove ${removeTarget.full_name} from this SIG? They will return to unassigned member status.`
            : ""
        }
        confirmLabel="Remove from SIG"
        danger
        onConfirm={() =>
          removeTarget &&
          act(() => del(`/memberships/${removeTarget.membership_id}`), refreshAll, "Removed from SIG")
        }
        onClose={() => setRemoveTarget(null)}
      />
    </div>
  );
}

function AssignForm({
  sigId,
  members,
  onDone,
}: {
  sigId: string;
  members: MemberRow[];
  onDone: () => void;
}) {
  const [f, setF] = useState({
    title: "",
    description: "",
    priority: "MEDIUM",
    due: "",
    checklist: "",
    mode: "ALL",
    user_id: "",
    semester: "1",
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const target =
      f.mode === "INDIVIDUAL"
        ? { mode: f.mode, user_id: f.user_id }
        : f.mode === "SEMESTER"
        ? { mode: f.mode, semester: Number(f.semester) }
        : { mode: "ALL" };

    act(
      () =>
        post<{ tasks_created: number }>("/deliverables", {
          sig_id: sigId,
          title: f.title,
          description: f.description,
          priority: f.priority,
          due_at: toIso(f.due),
          checklist: f.checklist.split("\n").map((x) => x.trim()).filter(Boolean),
          target,
        }),
      () => {
        onDone();
      },
      "Work assigned"
    );
  };

  return (
    <div className="rounded-2xl border border-hairline bg-surface p-6 shadow-xs">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Deliverable Title">
            <Input
              required
              placeholder="e.g. Implement Transformer Attention Layer from scratch"
              value={f.title}
              onChange={(e) => setF({ ...f, title: e.target.value })}
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Description &amp; Requirements">
            <Textarea
              rows={3}
              placeholder="Requirements, reference papers, repos, deliverables..."
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Assign To">
          <Select
            className="w-full"
            value={f.mode}
            onChange={(e) => setF({ ...f, mode: e.target.value })}
          >
            <option value="ALL">Everyone in this SIG</option>
            <option value="SEMESTER">One semester batch</option>
            <option value="INDIVIDUAL">One person</option>
          </Select>
        </Field>
        {f.mode === "SEMESTER" && (
          <Field label="Semester">
            <Select
              className="w-full"
              value={f.semester}
              onChange={(e) => setF({ ...f, semester: e.target.value })}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  Semester {n}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {f.mode === "INDIVIDUAL" && (
          <Field label="Member">
            <Select
              required
              className="w-full"
              value={f.user_id}
              onChange={(e) => setF({ ...f, user_id: e.target.value })}
            >
              <option value="">Choose member...</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.roll_number ?? m.email})
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Deadline">
          <Input
            type="datetime-local"
            value={f.due}
            onChange={(e) => setF({ ...f, due: e.target.value })}
          />
        </Field>
        <Field label="Priority">
          <Select
            className="w-full"
            value={f.priority}
            onChange={(e) => setF({ ...f, priority: e.target.value })}
          >
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Checklist (One item per line, optional)">
            <Textarea
              rows={3}
              placeholder="Setup repo and environment&#10;Implement core logic and tests&#10;Submit PR proof URL"
              value={f.checklist}
              onChange={(e) => setF({ ...f, checklist: e.target.value })}
            />
          </Field>
        </div>
        <div className="sm:col-span-2 pt-2 border-t border-hairline flex justify-end">
          <Button type="submit">Assign Work</Button>
        </div>
      </form>
    </div>
  );
}

function PathsEditor({ sigId }: { sigId: string }) {
  const { data: paths, reload } = useLoad(() => get<Path[]>(`/sigs/${sigId}/paths`), [sigId]);
  const [name, setName] = useState("");
  const [topic, setTopic] = useState<Record<string, string>>({});

  return (
    <div className="space-y-4">
      {paths?.map((p) => (
        <div key={p.id} className="rounded-2xl border border-hairline bg-surface p-5 space-y-3 shadow-xs">
          <p className="font-bold text-bone">{p.name}</p>
          <ol className="list-decimal pl-5 space-y-1 text-secondary text-sm">
            {p.topics.map((t) => (
              <li key={t.id}>{t.title}</li>
            ))}
          </ol>
          <form
            className="flex gap-2 pt-2 border-t border-hairline"
            onSubmit={(e) => {
              e.preventDefault();
              if ((topic[p.id] ?? "").trim()) {
                act(
                  () => post(`/paths/${p.id}/topics`, { title: topic[p.id] }),
                  () => {
                    setTopic({ ...topic, [p.id]: "" });
                    reload();
                  }
                );
              }
            }}
          >
            <Input
              placeholder="Add next topic..."
              value={topic[p.id] ?? ""}
              onChange={(e) => setTopic({ ...topic, [p.id]: e.target.value })}
            />
            <Button type="submit" variant="soft">
              Add Topic
            </Button>
          </form>
        </div>
      ))}

      <div className="rounded-2xl border border-dashed border-hairline bg-surface p-5">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) {
              act(
                () => post(`/sigs/${sigId}/paths`, { name }),
                () => {
                  setName("");
                  reload();
                },
                "Path created"
              );
            }
          }}
        >
          <Input
            className="flex-1 min-w-[220px]"
            placeholder="New learning path or sub-domain (e.g. Cryptography)..."
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit">Create Path</Button>
        </form>
      </div>
    </div>
  );
}

function LeadKanban({
  tasks,
  onOpen,
  onReload,
}: {
  tasks: Task[];
  onOpen: (id: string) => void;
  onReload: () => void;
}) {
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

  const active = tasks.filter((t) => t.status === "TODO" || t.status === "IN_PROGRESS");
  const waiting = tasks.filter((t) => t.status === "SUBMITTED");
  const finished = tasks.filter((t) => t.status === "DONE");

  const handleDrop = async (col: "active" | "waiting" | "finished", e: React.DragEvent) => {
    e.preventDefault();
    setDragOverColumn(null);
    const taskId = e.dataTransfer.getData("text/plain");
    if (!taskId) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    if (col === "active" && task.status !== "IN_PROGRESS" && task.status !== "TODO") {
      await act(() => patch(`/tasks/${taskId}`, { status: "IN_PROGRESS" }), onReload, "Moved to In Progress");
    } else if (col === "waiting" && task.status !== "SUBMITTED") {
      await act(() => patch(`/tasks/${taskId}`, { status: "SUBMITTED" }), onReload, "Moved to Review");
    } else if (col === "finished" && task.status !== "DONE") {
      await act(() => patch(`/tasks/${taskId}`, { status: "DONE", progress: 100 }), onReload, "Marked as completed");
    }
  };

  const Column = ({
    colKey,
    title,
    items,
    badgeColor,
    emptyMessage,
  }: {
    colKey: "active" | "waiting" | "finished";
    title: string;
    items: Task[];
    badgeColor: string;
    emptyMessage: string;
  }) => {
    const isOver = dragOverColumn === colKey;
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverColumn(colKey);
        }}
        onDragLeave={() => setDragOverColumn(null)}
        onDrop={(e) => handleDrop(colKey, e)}
        className={`flex flex-col rounded-2xl border p-4 transition-colors duration-150 min-h-[420px] ${
          isOver ? "border-[#0A84FF] bg-raised" : "border-hairline bg-surface/50"
        }`}
      >
        <div className="mb-3.5 flex items-center justify-between">
          <h2 className="text-sm font-bold text-bone">{title}</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${badgeColor}`}>
            {items.length}
          </span>
        </div>
        <div className="space-y-3 flex-1">
          {items.length ? (
            items.map((t) => <TaskCard key={t.id} task={t} showAssignee onOpen={() => onOpen(t.id)} />)
          ) : (
            <Empty title="Queue empty" icon={FolderOpen}>
              {emptyMessage}
            </Empty>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <Column
        colKey="active"
        title="Assigned / In Progress"
        items={active}
        badgeColor="bg-[#0A84FF]/15 text-[#0A84FF]"
        emptyMessage="No tasks currently in progress."
      />
      <Column
        colKey="waiting"
        title="Awaiting Review"
        items={waiting}
        badgeColor="bg-amber-500/15 text-amber-500"
        emptyMessage="No deliverables waiting for review."
      />
      <Column
        colKey="finished"
        title="Completed"
        items={finished}
        badgeColor="bg-emerald-500/15 text-emerald-500"
        emptyMessage="0 completed deliverables logged in this SIG."
      />
    </div>
  );
}
