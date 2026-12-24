import { useEffect, useState } from "react";
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ListTodo,
  Plus,
  Rocket,
  Tag,
  Trash2,
  Zap,
} from "lucide-react";
import { del, get, patch, post } from "../api/client";
import { PersonalTodo } from "../api/types";
import { Button, Card, ErrorNote, Input, Loading, Select } from "../components/ui";

const TAGS = ["Personal", "Learning", "Project", "Club", "Study", "Bug"];

export default function TodoPage() {
  const [todos, setTodos] = useState<PersonalTodo[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [tag, setTag] = useState("Personal");
  const [priority, setPriority] = useState<"LOW" | "MEDIUM" | "HIGH">("MEDIUM");
  const [dueDate, setDueDate] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "completed">("active");
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const loadTodos = async () => {
    try {
      const data = await get<PersonalTodo[]>("/todos");
      setTodos(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTodos();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const newTodo = await post<PersonalTodo>("/todos", {
        title: title.trim(),
        tag,
        priority,
        due_date: dueDate || null,
      });
      setTodos([newTodo, ...todos]);
      setTitle("");
      setDueDate("");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to create todo item.");
    }
  };

  const handleToggle = async (t: PersonalTodo) => {
    setErrorMsg(null);
    try {
      const updated = await patch<PersonalTodo>(`/todos/${t.id}`, {
        completed: !t.completed,
      });
      setTodos(todos.map((item) => (item.id === t.id ? updated : item)));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to update todo item.");
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    try {
      await del(`/todos/${id}`);
      setTodos(todos.filter((t) => t.id !== id));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to delete todo item.");
    }
  };

  const handlePromote = async (id: string) => {
    setPromotingId(id);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await post<{ todo: PersonalTodo; task_id: string; message: string }>(
        `/todos/${id}/promote`
      );
      setTodos(todos.map((t) => (t.id === id ? res.todo : t)));
      setNoticeMsg("Promoted! Added as an official personal task on your My Work board.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to promote todo to task.");
    } finally {
      setPromotingId(null);
    }
  };

  if (loading) return <Loading />;

  const filteredTodos = todos.filter((t) => {
    if (filter === "active") return !t.completed;
    if (filter === "completed") return t.completed;
    return true;
  });

  const activeCount = todos.filter((t) => !t.completed).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-bone">
            Personal TODO Pad
          </h1>
          <p className="text-sm text-secondary">
            Keep track of your private goals, learning milestones, and promote tasks to the club Kanban board anytime.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-hairline bg-surface px-3 py-1 text-xs text-secondary font-medium">
            {activeCount} active items
          </span>
        </div>
      </div>

      {/* Quick Add Form */}
      {errorMsg && <ErrorNote message={errorMsg} />}
      {noticeMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-400">
          {noticeMsg}
        </div>
      )}

      <Card className="border border-hairline bg-surface p-4">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What do you need to do? (e.g. Read Attention is All You Need, debug backend tests...)"
              className="flex-1 text-sm"
            />
            <Button type="submit" size="sm" className="flex items-center gap-1.5 shrink-0">
              <Plus size={15} />
              <span>Add TODO</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-secondary">
            <div className="flex items-center gap-1.5">
              <Tag size={13} />
              <Select value={tag} onChange={(e) => setTag(e.target.value)} className="py-1 text-xs">
                {TAGS.map((tg) => (
                  <option key={tg} value={tg}>
                    {tg}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex items-center gap-1.5">
              <Zap size={13} />
              <Select
                value={priority}
                onChange={(e) => setPriority(e.target.value as any)}
                className="py-1 text-xs"
              >
                <option value="LOW">Low Priority</option>
                <option value="MEDIUM">Medium Priority</option>
                <option value="HIGH">High Priority</option>
              </Select>
            </div>

            <div className="flex items-center gap-1.5">
              <Calendar size={13} />
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="py-1 text-xs"
              />
            </div>
          </div>
        </form>
      </Card>

      {/* Filter Tabs */}
      <div className="flex items-center justify-between border-b border-hairline pb-2">
        <div className="flex items-center gap-2">
          {(["active", "all", "completed"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setFilter(mode)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize transition cursor-pointer ${
                filter === mode
                  ? "bg-[#0A84FF] text-white"
                  : "bg-surface border border-hairline text-secondary hover:text-bone"
              }`}
            >
              {mode} ({todos.filter((t) => (mode === "active" ? !t.completed : mode === "completed" ? t.completed : true)).length})
            </button>
          ))}
        </div>
      </div>

      {/* TODO Items List */}
      <div className="space-y-2">
        {filteredTodos.map((t) => (
          <div
            key={t.id}
            className={`group flex items-center justify-between rounded-xl border border-hairline bg-surface p-3 transition hover:border-[#0A84FF]/40 ${
              t.completed ? "opacity-60 bg-surface/60" : ""
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              {/* Checkbox button */}
              <button
                type="button"
                onClick={() => handleToggle(t)}
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition cursor-pointer ${
                  t.completed
                    ? "border-emerald-500 bg-emerald-500 text-white"
                    : "border-hairline bg-raised hover:border-[#0A84FF]"
                }`}
              >
                {t.completed && <Check size={12} strokeWidth={3} />}
              </button>

              <div className="min-w-0">
                <p
                  className={`text-sm font-medium truncate ${
                    t.completed ? "line-through text-secondary" : "text-bone"
                  }`}
                >
                  {t.title}
                </p>
                <div className="flex items-center gap-2 text-[11px] text-secondary mt-0.5">
                  <span className="rounded bg-raised px-1.5 py-0.2 border border-hairline">
                    {t.tag}
                  </span>
                  <span
                    className={`font-semibold ${
                      t.priority === "HIGH"
                        ? "text-rose-400"
                        : t.priority === "MEDIUM"
                        ? "text-sky-400"
                        : "text-slate-400"
                    }`}
                  >
                    {t.priority}
                  </span>
                  {t.due_date && (
                    <span className="flex items-center gap-1">
                      <Clock size={11} />
                      <span>{t.due_date}</span>
                    </span>
                  )}
                  {t.task_id && (
                    <span className="text-emerald-400 font-medium">✓ Promoted to task</span>
                  )}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1.5 opacity-80 group-hover:opacity-100">
              {!t.task_id && !t.completed && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handlePromote(t.id)}
                  disabled={promotingId === t.id}
                  className="flex items-center gap-1 text-[11px] py-1 px-2 text-[#0A84FF] hover:border-[#0A84FF]"
                  title="Promote into an official ACM Task for XP and review"
                >
                  <Rocket size={12} />
                  <span>Promote to Task</span>
                </Button>
              )}

              <button
                onClick={() => handleDelete(t.id)}
                className="rounded-lg p-1.5 text-secondary transition hover:text-rose-400 cursor-pointer"
                title="Delete todo"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}

        {filteredTodos.length === 0 && (
          <div className="rounded-xl border border-dashed border-hairline p-8 text-center text-sm text-secondary">
            {filter === "completed"
              ? "No completed TODOs yet."
              : "No active TODOs. Add your next goal above!"}
          </div>
        )}
      </div>
    </div>
  );
}

