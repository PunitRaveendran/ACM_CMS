import { FormEvent, useState } from "react";
import { Calendar, CheckSquare, ExternalLink, MessageSquare, Trash2, User } from "lucide-react";
import { del, get, patch, post } from "../api/client";
import type { TaskDetail, TaskStatus } from "../api/types";
import { useAuth } from "../auth";
import { act, fmtDate, fmtDateTime, isOverdue, pretty, useLoad } from "../lib";
import GitHubPreview from "./GitHubPreview";
import {
  Badge,
  Button,
  ConfirmModal,
  Input,
  Loading,
  Modal,
  Progress,
  Select,
  Textarea,
  priorityTone,
  statusTone,
} from "./ui";

const reviewTone = { PENDING: "amber", APPROVED: "green", CHANGES_REQUESTED: "red" } as const;

export default function TaskModal({
  taskId,
  onClose,
  onChanged,
}: {
  taskId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { me } = useAuth();
  const { data: t, reload } = useLoad(() => get<TaskDetail>(`/tasks/${taskId}`), [taskId]);
  const [item, setItem] = useState("");
  const [comment, setComment] = useState("");
  const [sub, setSub] = useState({ note: "", proof_url: "" });
  const [review, setReview] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!t || !me) {
    return (
      <Modal title="Task Details" onClose={onClose}>
        <Loading />
      </Modal>
    );
  }

  const done = async () => {
    await reload();
    onChanged();
    window.dispatchEvent(new Event("notifications-changed"));
  };

  const isAssignee = t.assignee_id === me.id;
  const pendingSub = t.submissions.find((s) => s.review_status === "PENDING");
  const statusOptions: TaskStatus[] = t.can_manage
    ? ["TODO", "IN_PROGRESS", "SUBMITTED", "DONE"]
    : ["TODO", "IN_PROGRESS"];
  const checklistDriven = t.progress_mode === "CHECKLIST" && t.checklist.length > 0;
  const late = isOverdue(t.due_at, t.status);

  const submitProof = (e: FormEvent) => {
    e.preventDefault();
    act(
      () => post(`/tasks/${t.id}/submissions`, { note: sub.note, proof_url: sub.proof_url || null }),
      () => {
        setSub({ note: "", proof_url: "" });
        return done();
      },
      "Submitted for review"
    );
  };

  return (
    <Modal title={t.title} onClose={onClose} wide>
      <div className="space-y-6">
        {/* Header Metadata Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs border-b border-hairline pb-4">
          <Badge tone={statusTone(t.status) as any}>{pretty(t.status)}</Badge>
          <Badge tone={priorityTone(t.priority) as any}>{pretty(t.priority)}</Badge>
          <span className="rounded-full bg-raised px-2.5 py-0.5 text-xs font-semibold text-secondary">
            {t.sig_name}
          </span>
          <span className={`flex items-center gap-1 font-medium ${late ? "text-[#E5484D]" : "text-secondary"}`}>
            <Calendar size={13} />
            Due {fmtDate(t.due_at)}
          </span>
          <span className="flex items-center gap-1 text-secondary">
            <User size={13} />
            {t.assignee_name}
            {t.created_by !== t.assignee_id && ` (assigned by ${t.creator_name})`}
          </span>
        </div>

        {/* Task Description */}
        {t.description && (
          <p className="text-sm text-bone whitespace-pre-wrap leading-relaxed">
            {t.description}
          </p>
        )}

        {/* Progress & Status Controls */}
        <div className="grid gap-4 sm:grid-cols-2 rounded-2xl border border-hairline bg-raised/40 p-4">
          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-secondary">
              <span>Progress</span>
              <span className="font-bold text-bone">
                {t.progress}%{checklistDriven && " (from checklist)"}
              </span>
            </div>
            <Progress value={t.progress} />
            {t.can_work && !checklistDriven && t.status !== "DONE" && (
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                defaultValue={t.progress}
                className="mt-3 w-full accent-[#0A84FF] cursor-pointer"
                onMouseUp={(e) =>
                  act(() => patch(`/tasks/${t.id}`, { progress: Number((e.target as HTMLInputElement).value) }), done)
                }
                onTouchEnd={(e) =>
                  act(() => patch(`/tasks/${t.id}`, { progress: Number((e.target as HTMLInputElement).value) }), done)
                }
              />
            )}
          </div>

          {t.can_work && t.status !== "DONE" && (
            <div>
              <div className="mb-2 text-xs font-medium text-secondary">
                <span>Status</span>
              </div>
              <Select
                value={t.status}
                onChange={(e) => act(() => patch(`/tasks/${t.id}`, { status: e.target.value }), done)}
                className="w-full text-xs"
              >
                {statusOptions.map((s) => (
                  <option key={s} value={s}>
                    {pretty(s)}
                  </option>
                ))}
                {!statusOptions.includes(t.status) && (
                  <option value={t.status}>{pretty(t.status)}</option>
                )}
              </Select>
            </div>
          )}
        </div>

        {/* Checklist */}
        <div>
          <div className="mb-2.5 flex items-center justify-between border-b border-hairline pb-2">
            <h3 className="text-sm font-bold text-bone flex items-center gap-2">
              <CheckSquare size={16} className="text-[#0A84FF]" />
              Checklist
            </h3>
            <span className="text-xs text-secondary">
              {t.checklist.filter((c) => c.is_completed).length}/{t.checklist.length} completed
            </span>
          </div>
          <ul className="space-y-2 mb-3">
            {t.checklist.map((c) => (
              <li
                key={c.id}
                className="flex items-center gap-2.5 rounded-xl border border-hairline bg-surface p-2.5 text-sm"
              >
                <input
                  type="checkbox"
                  checked={c.is_completed}
                  disabled={!t.can_work}
                  className="rounded-md accent-[#0A84FF] cursor-pointer h-4 w-4"
                  onChange={(e) =>
                    act(() => patch(`/checklist/${c.id}`, { is_completed: e.target.checked }), done)
                  }
                />
                <span className={c.is_completed ? "text-dimmed line-through" : "text-bone"}>
                  {c.title}
                </span>
                {t.can_manage && (
                  <button
                    aria-label="Remove item"
                    className="ml-auto text-secondary hover:text-[#E5484D] cursor-pointer p-1"
                    onClick={() => act(() => del(`/checklist/${c.id}`), done)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            ))}
            {!t.checklist.length && (
              <li className="text-xs text-secondary italic py-1">
                No checklist items defined.
              </li>
            )}
          </ul>
          {t.can_work && t.status !== "DONE" && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (item.trim()) {
                  act(
                    () => post(`/tasks/${t.id}/checklist`, { title: item }),
                    () => {
                      setItem("");
                      return done();
                    }
                  );
                }
              }}
            >
              <Input
                placeholder="Add a checklist requirement..."
                value={item}
                onChange={(e) => setItem(e.target.value)}
              />
              <Button type="submit" variant="soft">
                Add
              </Button>
            </form>
          )}
        </div>

        {/* Proof of Work Submissions */}
        <div>
          <div className="mb-2.5 flex items-center justify-between border-b border-hairline pb-2">
            <h3 className="text-sm font-bold text-bone">Proof of Work Log</h3>
            <span className="text-xs text-secondary">{t.submissions.length} submitted</span>
          </div>
          <ul className="space-y-3 mb-4">
            {t.submissions.map((s) => (
              <li
                key={s.id}
                className="rounded-xl border border-hairline bg-surface p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Badge tone={reviewTone[s.review_status]}>
                      {pretty(s.review_status)}
                    </Badge>
                    <span className="text-secondary text-[11px]">
                      {fmtDateTime(s.created_at)}
                    </span>
                  </div>
                  {s.proof_url && (
                    <a
                      href={s.proof_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#0A84FF] hover:underline text-xs"
                    >
                      <ExternalLink size={12} /> View Proof
                    </a>
                  )}
                </div>
                {s.note && (
                  <p className="text-sm text-bone whitespace-pre-wrap leading-relaxed">
                    {s.note}
                  </p>
                )}
                {s.proof_url && s.proof_url.includes("github.com") && (
                  <div className="mt-2">
                    <GitHubPreview url={s.proof_url} />
                  </div>
                )}
                {s.review_comment && (
                  <div className="mt-2 rounded-lg border border-hairline bg-raised p-2.5 text-xs text-secondary">
                    <span className="font-semibold text-bone">Reviewer Feedback: </span>
                    <span>{s.review_comment}</span>
                  </div>
                )}
              </li>
            ))}
            {!t.submissions.length && (
              <li className="text-xs text-secondary italic py-1">
                Nothing submitted for review yet.
              </li>
            )}
          </ul>

          {/* Assignee Submission Form */}
          {isAssignee && t.status !== "DONE" && t.status !== "SUBMITTED" && (
            <form
              onSubmit={submitProof}
              className="space-y-3 rounded-2xl border border-hairline bg-surface p-4"
            >
              <h4 className="text-sm font-semibold text-bone">
                Submit Deliverable for Review
              </h4>
              <Input
                placeholder="Proof URL (GitHub commit / PR, Colab, doc)..."
                value={sub.proof_url}
                onChange={(e) => setSub({ ...sub, proof_url: e.target.value })}
              />
              {sub.proof_url.includes("github.com") && (
                <div className="mt-2">
                  <GitHubPreview url={sub.proof_url} />
                </div>
              )}
              <Textarea
                rows={2}
                placeholder="What did you implement or accomplish?"
                value={sub.note}
                onChange={(e) => setSub({ ...sub, note: e.target.value })}
              />
              <Button
                type="submit"
                disabled={!sub.note.trim() && !sub.proof_url.trim()}
              >
                Submit for Review
              </Button>
            </form>
          )}

          {/* Lead Review Panel */}
          {t.can_review && pendingSub && (
            <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
              <h4 className="text-sm font-semibold text-bone">
                Review Pending Submission
              </h4>
              {pendingSub.proof_url && pendingSub.proof_url.includes("github.com") && (
                <GitHubPreview url={pendingSub.proof_url} />
              )}
              <Input
                placeholder="Review feedback or requested changes..."
                value={review}
                onChange={(e) => setReview(e.target.value)}
              />
              <div className="flex gap-2 pt-1">
                <Button
                  onClick={() =>
                    act(
                      () =>
                        post(`/submissions/${pendingSub.id}/review`, {
                          decision: "APPROVED",
                          comment: review,
                        }),
                      done,
                      "Approved"
                    )
                  }
                >
                  Approve
                </Button>
                <Button
                  variant="ghost"
                  onClick={() =>
                    act(
                      () =>
                        post(`/submissions/${pendingSub.id}/review`, {
                          decision: "CHANGES_REQUESTED",
                          comment: review,
                        }),
                      done,
                      "Changes requested"
                    )
                  }
                >
                  Request Changes
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Discussion Comments */}
        <div>
          <div className="mb-2.5 flex items-center justify-between border-b border-hairline pb-2">
            <h3 className="text-sm font-bold text-bone flex items-center gap-2">
              <MessageSquare size={16} className="text-[#0A84FF]" />
              Discussion
            </h3>
            <span className="text-xs text-secondary">{t.comments.length} comments</span>
          </div>
          <ul className="space-y-2 mb-3 text-sm">
            {t.comments.map((c) => (
              <li
                key={c.id}
                className="rounded-xl border border-hairline bg-surface p-3"
              >
                <div className="flex items-center justify-between text-xs text-secondary mb-1">
                  <span className="font-semibold text-bone">{c.author_name}</span>
                  <span className="text-[11px]">{fmtDateTime(c.created_at)}</span>
                </div>
                <p className="text-bone leading-relaxed">{c.body}</p>
              </li>
            ))}
            {!t.comments.length && (
              <li className="text-xs text-secondary italic py-1">
                No comments logged on this task.
              </li>
            )}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (comment.trim()) {
                act(
                  () => post(`/tasks/${t.id}/comments`, { body: comment }),
                  () => {
                    setComment("");
                    return done();
                  }
                );
              }
            }}
          >
            <Input
              placeholder="Leave a comment..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            <Button type="submit" variant="soft">
              Post
            </Button>
          </form>
        </div>

        {/* Delete Task */}
        {t.can_manage && (
          <div className="border-t border-hairline pt-4 flex justify-between items-center">
            <span className="text-xs text-secondary">
              Danger zone
            </span>
            <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
              Delete Task
            </Button>
            <ConfirmModal
              isOpen={confirmDelete}
              title="Delete Task"
              description={`Are you sure you want to permanently delete "${t.title}"? This cannot be undone.`}
              confirmLabel="Delete Task"
              danger
              onConfirm={() =>
                act(
                  () => del(`/tasks/${t.id}`),
                  () => {
                    onChanged();
                    onClose();
                  },
                  "Task deleted"
                )
              }
              onClose={() => setConfirmDelete(false)}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
