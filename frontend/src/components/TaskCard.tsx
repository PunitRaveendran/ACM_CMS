import { AlertTriangle, Calendar, CheckSquare } from "lucide-react";
import type { Task } from "../api/types";
import { fmtDate, isOverdue, pretty } from "../lib";
import GitHubPreview from "./GitHubPreview";

export default function TaskCard({
  task,
  onOpen,
  showAssignee,
}: {
  task: Task;
  onOpen: () => void;
  showAssignee?: boolean;
}) {
  const late = isOverdue(task.due_at, task.status);
  const checklistDone = task.checklist?.filter((c) => c.is_completed).length ?? 0;
  const checklistTotal = task.checklist?.length ?? 0;

  // Extract any GitHub submission link
  const ghSub = task.submissions?.find((s) => s.proof_url && s.proof_url.includes("github.com"));
  const githubUrl = ghSub?.proof_url;

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData("text/plain", task.id);
    e.dataTransfer.setData(
      "application/json",
      JSON.stringify({ id: task.id, status: task.status, title: task.title })
    );
    e.dataTransfer.effectAllowed = "move";
  };

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      onClick={onOpen}
      className="group relative w-full rounded-xl border border-hairline bg-surface p-3.5 text-left transition duration-150 hover:border-border-hover hover:bg-raised/40 cursor-grab active:cursor-grabbing select-none shadow-xs"
    >
      {/* Top Header Row: SIG & Priority tag */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 truncate">
          <span className="flex items-center gap-1.5 rounded-full border border-hairline bg-raised/80 px-2 py-0.5 text-[11px] font-medium text-bone truncate">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0A84FF]" />
            {task.sig_name.replace("Special Interest Group", "").trim()}
          </span>
          {showAssignee && (
            <span className="text-secondary text-xs truncate">
              {task.assignee_name.split(" ")[0]}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {task.priority === "HIGH" ? (
            <span className="rounded-full bg-[#E5484D]/15 px-2 py-0.5 text-[10px] font-semibold text-[#E5484D]">
              High
            </span>
          ) : task.priority === "MEDIUM" ? (
            <span className="rounded-full bg-[#0A84FF]/15 px-2 py-0.5 text-[10px] font-semibold text-[#0A84FF]">
              Medium
            </span>
          ) : null}
        </div>
      </div>

      {/* Task Title */}
      <h4 className="mt-2 text-sm font-semibold text-bone leading-snug group-hover:text-[#0A84FF] transition-colors">
        {task.title}
      </h4>

      {/* GitHub deliverable preview if attached */}
      {githubUrl && (
        <div className="mt-2">
          <GitHubPreview compact url={githubUrl} />
        </div>
      )}

      {/* Progress Bar */}
      <div className="mt-3">
        <div className="h-1.5 w-full bg-raised rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-200 rounded-full ${
              late ? "bg-[#E5484D]" : task.status === "DONE" ? "bg-emerald-500" : "bg-[#0A84FF]"
            }`}
            style={{ width: `${task.progress}%` }}
          />
        </div>
      </div>

      {/* Metadata Bottom Row */}
      <div className="mt-3 flex items-center justify-between border-t border-hairline pt-2 text-xs text-secondary">
        <div className="flex items-center gap-2">
          <span className="font-medium text-bone">{pretty(task.status)}</span>
          {checklistTotal > 0 && (
            <span className="flex items-center gap-1 text-dimmed text-[11px]">
              <CheckSquare size={12} />
              {checklistDone}/{checklistTotal}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {late ? (
            <span className="flex items-center gap-1 font-semibold text-[#E5484D] text-[11px]">
              <AlertTriangle size={12} />
              Overdue {fmtDate(task.due_at)}
            </span>
          ) : task.due_at ? (
            <span className="flex items-center gap-1 text-[11px]">
              <Calendar size={12} className="text-secondary" />
              {fmtDate(task.due_at)}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
