import { FormEvent, useMemo, useState } from "react";
import { AlertTriangle, Calendar as CalendarIcon, CheckCircle2, ChevronLeft, ChevronRight, Palmtree, Plus } from "lucide-react";
import { del, get, post } from "../api/client";
import type { CalItem, ClubScheduleDay, Sig } from "../api/types";
import { isLead, useAuth } from "../auth";
import TaskModal from "../components/TaskModal";
import { Badge, Button, ConfirmModal, ErrorNote, Field, Input, Modal, Select, Textarea } from "../components/ui";
import { act, fmtDateTime, isOverdue, pretty, toIso, useLoad } from "../lib";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export default function CalendarPage() {
  const { me } = useAuth();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [mine, setMine] = useState(false);
  const [sigId, setSigId] = useState("");
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [openEvent, setOpenEvent] = useState<CalItem | null>(null);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState(false);
  const [adding, setAdding] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduleActive, setScheduleActive] = useState(false);
  const [scheduleReason, setScheduleReason] = useState("");

  const { data: scheduleDays, reload: reloadSchedule } = useLoad(() => get<ClubScheduleDay[]>("/schedule"));

  const grid = useMemo(() => {
    const first = new Date(cursor);
    const offset = (first.getDay() + 6) % 7; // week starts on Monday
    const start = new Date(first);
    start.setDate(1 - offset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor]);

  const { data: sigs } = useLoad(() => get<Sig[]>("/sigs"));
  const { data: items, error, reload } = useLoad(() => {
    const end = new Date(grid[41]);
    end.setHours(23, 59, 59);
    const q = new URLSearchParams({ start: grid[0].toISOString(), end: end.toISOString() });
    if (mine) q.set("mine", "true");
    if (sigId) q.set("sig_id", sigId);
    return get<CalItem[]>(`/calendar?${q}`);
  }, [grid, mine, sigId]);

  const byDay = useMemo(() => {
    const m = new Map<string, CalItem[]>();
    (items ?? []).forEach((i) => {
      const k = key(new Date(i.start));
      m.set(k, [...(m.get(k) ?? []), i]);
    });
    return m;
  }, [items]);

  const scheduleByDate = useMemo(() => {
    const m = new Map<string, ClubScheduleDay>();
    (scheduleDays ?? []).forEach((s) => {
      m.set(s.date, s);
    });
    return m;
  }, [scheduleDays]);

  if (!me) return null;
  const canAdd = me.is_officer || isLead(me);
  const shift = (n: number) => {
    const d = new Date(cursor);
    d.setMonth(d.getMonth() + n);
    setCursor(d);
  };
  const todayKey = key(new Date());

  const chip = (i: CalItem) => {
    const late = i.kind === "task" && isOverdue(i.start, i.status ?? "");
    const isDone = i.status === "DONE";

    return (
      <button
        key={i.kind + i.id}
        onClick={() => (i.kind === "task" ? setOpenTask(i.id) : setOpenEvent(i))}
        className={`block w-full truncate rounded-md px-1.5 py-0.5 text-left text-xs font-medium transition hover:opacity-85 cursor-pointer ${
          i.kind === "event"
            ? "bg-purple-500/15 text-purple-300 border border-purple-500/30"
            : late
            ? "bg-[#E5484D]/15 text-[#E5484D] border border-[#E5484D]/30 font-semibold"
            : isDone
            ? "bg-surface text-secondary border border-hairline line-through"
            : i.mine
            ? "bg-[#0A84FF]/15 text-[#0A84FF] border border-[#0A84FF]/30 font-semibold"
            : "bg-surface text-secondary border border-hairline"
        }`}
        title={i.title}
      >
        {i.kind === "event" ? "◆ " : late ? "! " : ""}
        {i.title}
        {i.kind === "task" && !i.mine && i.assignee_name ? ` · ${i.assignee_name.split(" ")[0]}` : ""}
      </button>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-bone">
            Calendar
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Synchronized schedule of task deadlines, SIG review sessions, and chapter events.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {(me.is_officer || isLead(me)) && (
            <label className="flex items-center gap-1.5 text-secondary cursor-pointer mr-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={mine}
                onChange={(e) => setMine(e.target.checked)}
                className="rounded accent-[#0A84FF]"
              />
              <span>My tasks only</span>
            </label>
          )}
          <Select value={sigId} onChange={(e) => setSigId(e.target.value)} className="text-xs">
            <option value="">All SIGs</option>
            {sigs
              ?.filter((s) => me.is_officer || s.my_status === "APPROVED")
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </Select>
          {me.is_officer && (
            <Button size="sm" variant="outline" onClick={() => setScheduleModalOpen(true)} className="text-xs">
              <Palmtree size={14} className="text-amber-400" />
              <span>Club Holidays / Off Days</span>
            </Button>
          )}
          {canAdd && (
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus size={14} /> Add Event
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorNote message={error} />}

      {/* Month Navigator & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" aria-label="Previous month" onClick={() => shift(-1)}>
            <ChevronLeft size={16} />
          </Button>
          <p className="w-44 text-center font-bold text-bone text-sm">
            {cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </p>
          <Button variant="ghost" size="sm" aria-label="Next month" onClick={() => shift(1)}>
            <ChevronRight size={16} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const d = new Date();
              d.setDate(1);
              d.setHours(0, 0, 0, 0);
              setCursor(d);
            }}
          >
            Today
          </Button>
        </div>

        <div className="hidden flex-wrap items-center gap-2 text-xs text-secondary sm:flex">
          <Badge tone="blue">My Deadline</Badge>
          <Badge tone="red">Overdue</Badge>
          <Badge tone="green">Completed</Badge>
          <span className="rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-0.5 text-xs font-semibold text-purple-300">
            ◆ Chapter Event
          </span>
        </div>
      </div>

      {/* Calendar Board */}
      <div className="grid grid-cols-7 rounded-2xl border border-hairline bg-surface text-sm overflow-hidden shadow-xs">
        {DAYS.map((d) => (
          <div
            key={d}
            className="border-b border-hairline bg-raised/50 p-2 text-center text-xs font-bold text-secondary"
          >
            {d}
          </div>
        ))}
        {grid.map((d) => {
          const isCurrentMonth = d.getMonth() === cursor.getMonth();
          const isToday = key(d) === todayKey;
          const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          const sched = scheduleByDate.get(dateStr);
          const isOffDay = sched && !sched.is_active;

          return (
            <div
              key={d.toISOString()}
              className={`min-h-24 border-b border-r border-hairline p-1.5 transition ${
                isOffDay
                  ? "bg-amber-500/10 text-amber-200"
                  : !isCurrentMonth
                  ? "bg-raised/20 text-dimmed"
                  : "bg-surface"
              }`}
            >
              <div className="mb-1 flex items-center justify-between">
                <span
                  className={`text-xs ${
                    isToday
                      ? "flex h-5 w-5 items-center justify-center rounded-full bg-[#0A84FF] font-bold text-white shadow-xs"
                      : isCurrentMonth
                      ? "font-semibold text-bone"
                      : "text-dimmed"
                  }`}
                >
                  {d.getDate()}
                </span>
                {isOffDay && (
                  <span className="rounded bg-amber-500/20 px-1 py-0.2 text-[9px] font-bold text-amber-300 truncate max-w-20" title={sched?.reason || "Club Off"}>
                    {sched?.reason || "Club Off"}
                  </span>
                )}
              </div>
              <div className="space-y-1">{(byDay.get(key(d)) ?? []).map(chip)}</div>
            </div>
          );
        })}
      </div>

      {openTask && <TaskModal taskId={openTask} onClose={() => setOpenTask(null)} onChanged={reload} />}

      {openEvent && (
        <Modal title={openEvent.title} onClose={() => setOpenEvent(null)}>
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Badge tone="indigo">{pretty(openEvent.event_type ?? "EVENT")}</Badge>
              <span className="text-secondary text-xs">
                {fmtDateTime(openEvent.start)}
                {openEvent.end && ` – ${fmtDateTime(openEvent.end)}`}
              </span>
            </div>
            <p className="font-sans text-sm text-bone whitespace-pre-wrap leading-relaxed">
              {openEvent.description || "No description provided."}
            </p>
            {openEvent.can_edit && (
              <div className="border-t border-hairline pt-3 flex justify-end">
                <Button variant="danger" size="sm" onClick={() => setConfirmDeleteEvent(true)}>
                  Delete Event
                </Button>
              </div>
            )}
          </div>
        </Modal>
      )}

      <ConfirmModal
        isOpen={confirmDeleteEvent}
        title="Delete Chapter Event"
        description={`Permanently remove "${openEvent?.title}" from the chapter calendar?`}
        confirmLabel="Delete Event"
        danger
        onConfirm={() => {
          if (openEvent) {
            act(
              () => del(`/events/${openEvent.id}`),
              () => {
                setOpenEvent(null);
                reload();
              },
              "Event deleted"
            );
          }
        }}
        onClose={() => setConfirmDeleteEvent(false)}
      />

      {scheduleModalOpen && (
        <Modal title="Configure Club Operating Days" onClose={() => setScheduleModalOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act(
                () =>
                  post("/schedule", {
                    date: scheduleDate,
                    is_active: scheduleActive,
                    reason: scheduleReason,
                  }),
                () => {
                  setScheduleModalOpen(false);
                  reloadSchedule();
                }
              );
            }}
            className="space-y-4 text-sm"
          >
            <p className="text-xs text-secondary">
              Mark dates when the club is not functioning (exams, breaks, vacations). Reminders and stand-up requirements will be muted on these days.
            </p>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">Target Date</label>
              <Input
                type="date"
                required
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className="w-full text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">Operating Status</label>
              <Select
                value={scheduleActive ? "active" : "inactive"}
                onChange={(e) => setScheduleActive(e.target.value === "active")}
                className="w-full text-sm"
              >
                <option value="inactive">Club Inactive / Holiday / Off Day</option>
                <option value="active">Active Operating Day</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">Reason / Note</label>
              <Input
                value={scheduleReason}
                onChange={(e) => setScheduleReason(e.target.value)}
                placeholder="e.g. Mid-term Exam Week, Diwali Break, ACM Hackathon Prep"
                className="w-full text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
              <Button type="button" variant="outline" onClick={() => setScheduleModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Day Schedule</Button>
            </div>
          </form>
        </Modal>
      )}

      {adding && (
        <AddEvent
          sigs={(sigs ?? []).filter((s) => me.is_officer || me.led_sig_ids.includes(s.id))}
          officer={me.is_officer}
          onClose={() => setAdding(false)}
          onDone={reload}
        />
      )}
    </div>
  );
}

function AddEvent({
  sigs,
  officer,
  onClose,
  onDone,
}: {
  sigs: Sig[];
  officer: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [f, setF] = useState({
    title: "",
    description: "",
    event_type: "EVENT",
    sig_id: officer ? "" : sigs[0]?.id ?? "",
    starts: "",
    ends: "",
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    act(
      () =>
        post("/events", {
          title: f.title,
          description: f.description,
          event_type: f.event_type,
          sig_id: f.sig_id || null,
          starts_at: toIso(f.starts),
          ends_at: toIso(f.ends),
        }),
      () => {
        onDone();
        onClose();
      },
      "Event added"
    );
  };

  return (
    <Modal title="Schedule Chapter Event" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Event Title">
          <Input
            required
            placeholder="e.g. AI SIG Paper Discussion or Cryptography Workshop"
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Event Type">
            <Select
              className="w-full text-xs"
              value={f.event_type}
              onChange={(e) => setF({ ...f, event_type: e.target.value })}
            >
              {["SESSION", "REVIEW", "EVENT", "OTHER"].map((t) => (
                <option key={t} value={t}>
                  {pretty(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Scope">
            <Select
              className="w-full text-xs"
              value={f.sig_id}
              onChange={(e) => setF({ ...f, sig_id: e.target.value })}
            >
              {officer && <option value="">Entire Chapter</option>}
              {sigs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Starts">
            <Input
              type="datetime-local"
              required
              value={f.starts}
              onChange={(e) => setF({ ...f, starts: e.target.value })}
            />
          </Field>
          <Field label="Ends (Optional)">
            <Input
              type="datetime-local"
              value={f.ends}
              onChange={(e) => setF({ ...f, ends: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Details &amp; Notes">
          <Textarea
            rows={3}
            placeholder="Room or meeting URL, prerequisites, materials..."
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Field>
        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Publish Event</Button>
        </div>
      </form>
    </Modal>
  );
}
