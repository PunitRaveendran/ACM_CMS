import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ClipboardList,
  MessageSquare,
} from "lucide-react";
import { get, post } from "../api/client";
import type { Notification } from "../api/types";
import { Button, Empty, ErrorNote, Loading } from "../components/ui";
import { act, fmtDateTime, useLoad } from "../lib";

export default function Notifications() {
  const nav = useNavigate();
  const { data, error, loading, reload } = useLoad(() =>
    get<{ unread: number; items: Notification[] }>("/notifications")
  );

  if (loading) return <Loading />;
  if (error || !data) return <ErrorNote message={error ?? "Could not load notifications"} />;

  const markAll = () =>
    act(
      () => post("/notifications/read", { all: true }),
      async () => {
        await reload();
        window.dispatchEvent(new Event("notifications-changed"));
      },
      "All marked as read"
    );

  const getIcon = (kind: string) => {
    switch (kind) {
      case "assign":
        return <ClipboardList size={18} className="text-[#0A84FF]" />;
      case "review":
        return <CheckCircle2 size={18} className="text-emerald-500" />;
      case "comment":
        return <MessageSquare size={18} className="text-purple-400" />;
      case "overdue":
      case "reminder":
        return <AlertTriangle size={18} className="text-[#E5484D]" />;
      default:
        return <Bell size={18} className="text-[#0A84FF]" />;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-bone">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Assignment updates, submission reviews, deadlines, and discussion comments.
          </p>
        </div>
        {data.unread > 0 && (
          <Button variant="outline" size="sm" onClick={markAll}>
            Mark all read ({data.unread})
          </Button>
        )}
      </div>

      {!data.items.length && (
        <Empty title="Inbox zero" icon={Bell}>
          You are all caught up! Work assignments, review feedback, and club announcements will appear here.
        </Empty>
      )}

      <div className="space-y-3">
        {data.items.map((n) => {
          const isUnread = !n.read_at;
          return (
            <div
              key={n.id}
              className={`flex items-start gap-3.5 rounded-2xl border p-4 transition ${
                isUnread
                  ? "border-[#0A84FF]/40 bg-surface shadow-xs"
                  : "border-hairline bg-surface/60"
              }`}
            >
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  isUnread
                    ? "bg-[#0A84FF]/15"
                    : "bg-raised"
                }`}
              >
                {getIcon(n.kind)}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-bone">{n.body}</p>
                  {isUnread && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#0A84FF]" title="Unread" />
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-secondary">
                  <span>{fmtDateTime(n.created_at)}</span>
                  {n.task_id && (
                    <button
                      className="flex items-center gap-1 font-semibold text-[#0A84FF] hover:underline cursor-pointer"
                      onClick={() => nav("/work")}
                    >
                      View task <ArrowRight size={12} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
