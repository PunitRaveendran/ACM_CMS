import { FormEvent, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FolderOpen,
  Plus,
} from "lucide-react";
import { get, patch, post } from "../api/client";
import type { Task } from "../api/types";
import { useAuth } from "../auth";
import TaskCard from "../components/TaskCard";
import TaskModal from "../components/TaskModal";
import {
  Button,
  Empty,
  ErrorNote,
  Field,
  Input,
  Loading,
  Modal,
  Select,
  Textarea,
} from "../components/ui";
import { act, isOverdue, toIso, useLoad } from "../lib";

export default function MyWork() {
  const { me } = useAuth();
  const { data: tasks, error, loading, reload } = useLoad(() => get<Task[]>("/tasks?mine=true"));
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

  const approved = me?.memberships.filter((m) => m.status === "APPROVED") ?? [];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === "n" || e.key === "N") &&
        !adding &&
        !open &&
        approved.length > 0
      ) {
        const target = e.target as HTMLElement;
        if (
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        setAdding(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [adding, open, approved.length]);

  if (loading) return <Loading />;
  if (error || !tasks || !me) return <ErrorNote message={error ?? "Could not load tasks"} />;

  const active = tasks.filter((t) => t.status === "TODO" || t.status === "IN_PROGRESS");
  const waiting = tasks.filter((t) => t.status === "SUBMITTED");
  const finished = tasks.filter((t) => t.status === "DONE");
  const overdueCount = tasks.filter((t) => isOverdue(t.due_at, t.status)).length;

  const handleDropOnColumn = async (columnKey: "active" | "waiting" | "finished", e: React.DragEvent) => {
    e.preventDefault();
    setDragOverColumn(null);
    const taskId = e.dataTransfer.getData("text/plain");
    if (!taskId) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    if (columnKey === "active") {
      if (task.status !== "TODO" && task.status !== "IN_PROGRESS") {
        await act(() => patch(`/tasks/${taskId}`, { status: "IN_PROGRESS" }), reload, "Moved to In Progress");
      }
    } else if (columnKey === "waiting") {
      if (task.status !== "SUBMITTED") {
        setOpen(taskId);
      }
    } else if (columnKey === "finished") {
      if (task.status !== "DONE") {
        const isPersonal = !task.deliverable_id && task.assignee_id === me.id;
        if (isPersonal) {
          await act(() => patch(`/tasks/${taskId}`, { status: "DONE", progress: 100 }), reload, "Completed personal task");
        } else {
          setOpen(taskId);
        }
      }
    }
  };

  const statCards = [
    {
      label: "In Progress",
      count: active.length,
      icon: Clock,
      color: "text-[#0A84FF]",
      bg: "bg-[#0A84FF]/15",
    },
    {
      label: "Awaiting Review",
      count: waiting.length,
      icon: Eye,
      color: "text-amber-500",
      bg: "bg-amber-500/15",
    },
    {
      label: "Completed",
      count: finished.length,
      icon: CheckCircle2,
      color: "text-emerald-500",
      bg: "bg-emerald-500/15",
    },
    {
      label: "Overdue",
      count: overdueCount,
      icon: AlertTriangle,
      color: "text-[#E5484D]",
      bg: "bg-[#E5484D]/15",
    },
  ];

  const Column = ({
    columnKey,
    title,
    count,
    badgeColor,
    emptyMessage,
    items,
  }: {
    columnKey: "active" | "waiting" | "finished";
    title: string;
    count: number;
    badgeColor: string;
    emptyMessage: string;
    items: Task[];
  }) => {
    const isOver = dragOverColumn === columnKey;
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverColumn(columnKey);
        }}
        onDragLeave={() => setDragOverColumn(null)}
        onDrop={(e) => handleDropOnColumn(columnKey, e)}
        className={`flex flex-col rounded-2xl border p-4 transition-colors duration-150 min-h-[420px] ${
          isOver
            ? "border-[#0A84FF] bg-raised"
            : "border-hairline bg-surface/50"
        }`}
      >
        <div className="mb-3.5 flex items-center justify-between">
          <h2 className="text-sm font-bold text-bone">{title}</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${badgeColor}`}>
            {count}
          </span>
        </div>
        <div className="space-y-3 flex-1">
          {items.length ? (
            items.map((t) => <TaskCard key={t.id} task={t} onOpen={() => setOpen(t.id)} />)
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
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-bone">
            My Work
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Assigned deliverables, proof of work submissions, and personal learning tasks.
          </p>
        </div>
        <Button
          onClick={() => setAdding(true)}
          disabled={!approved.length}
        >
          <Plus size={16} />
          <span>New Personal Task</span>
        </Button>
      </div>

      {!approved.length && (
        <div className="rounded-xl border border-hairline bg-surface p-4 text-sm text-secondary space-y-1">
          <p className="font-semibold text-bone">No active SIG membership</p>
          <p>
            Navigate to Learning &amp; SIGs in the sidebar to submit a join request.
          </p>
        </div>
      )}

      {/* Four Stat Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="flex items-center gap-3.5 rounded-2xl border border-hairline bg-surface p-4 shadow-xs"
            >
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${c.bg} ${c.color}`}
              >
                <Icon size={20} />
              </div>
              <div>
                <p className={`text-2xl font-bold ${c.label === "Overdue" && c.count > 0 ? "text-[#E5484D]" : "text-bone"}`}>
                  {c.count}
                </p>
                <p className="text-xs text-secondary font-medium">{c.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3 Kanban Columns */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Column
          columnKey="active"
          title="In Progress"
          count={active.length}
          badgeColor="bg-[#0A84FF]/15 text-[#0A84FF]"
          emptyMessage="Nothing in progress. Create a personal task or ask your Lead for work."
          items={active}
        />
        <Column
          columnKey="waiting"
          title="Awaiting Review"
          count={waiting.length}
          badgeColor="bg-amber-500/15 text-amber-500"
          emptyMessage="No submissions currently pending review by your SIG Lead."
          items={waiting}
        />
        <Column
          columnKey="finished"
          title="Completed"
          count={finished.length}
          badgeColor="bg-emerald-500/15 text-emerald-500"
          emptyMessage="No completed tasks yet. Submit verified proof of work to get reviewed."
          items={finished}
        />
      </div>

      {open && <TaskModal taskId={open} onClose={() => setOpen(null)} onChanged={reload} />}
      {adding && (
        <NewTask
          onClose={() => setAdding(false)}
          onCreated={reload}
          sigs={approved.map((m) => ({ id: m.sig_id, name: m.sig_name }))}
        />
      )}
    </div>
  );
}

function NewTask({
  sigs,
  onClose,
  onCreated,
}: {
  sigs: { id: string; name: string }[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [f, setF] = useState({
    title: "",
    description: "",
    due: "",
    priority: "MEDIUM",
    sig_id: sigs[0]?.id ?? "",
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    act(
      () =>
        post("/tasks", {
          title: f.title,
          description: f.description,
          due_at: toIso(f.due),
          priority: f.priority,
          sig_id: f.sig_id,
        }),
      () => {
        onCreated();
        onClose();
      },
      "Task added"
    );
  };

  return (
    <Modal title="Create Personal Task" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Task Title">
          <Input
            required
            placeholder="e.g. Implement Transformer Attention mechanism"
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })}
          />
        </Field>
        <Field label="Description &amp; Notes">
          <Textarea
            rows={3}
            placeholder="Key learning goals, resources, or code references…"
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
          <Field label="SIG">
            <Select
              className="w-full"
              value={f.sig_id}
              onChange={(e) => setF({ ...f, sig_id: e.target.value })}
            >
              {sigs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Create Task</Button>
        </div>
      </form>
    </Modal>
  );
}
