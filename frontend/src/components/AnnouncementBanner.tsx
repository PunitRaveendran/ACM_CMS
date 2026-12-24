import { FormEvent, useState } from "react";
import { AlertCircle, Calendar, CheckCircle, Megaphone, Plus, Trash2, X } from "lucide-react";
import { del, get, post } from "../api/client";
import type { Announcement } from "../api/types";
import { useAuth } from "../auth";
import { act, fmtDateTime, useLoad } from "../lib";
import { Button, Card, Empty, Field, Input, Modal, Select, Textarea } from "./ui";

export default function AnnouncementBanner() {
  const { me } = useAuth();
  const { data: list, reload } = useLoad(() => get<Announcement[]>("/announcements"));
  const [modalOpen, setModalOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dismissedId, setDismissedId] = useState<string | null>(() => {
    return sessionStorage.getItem("acm-dismissed-announcement");
  });

  const [form, setForm] = useState<{
    title: string;
    content: string;
    urgency: "INFO" | "WARNING" | "EVENT" | "SUCCESS";
    pinned: boolean;
  }>({
    title: "",
    content: "",
    urgency: "INFO",
    pinned: true,
  });

  const latestPinned = list?.find((a) => a.pinned && a.id !== dismissedId);

  const handleDismiss = () => {
    if (latestPinned) {
      sessionStorage.setItem("acm-dismissed-announcement", latestPinned.id);
      setDismissedId(latestPinned.id);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    await act(
      () => post("/announcements", form),
      async () => {
        setForm({ title: "", content: "", urgency: "INFO", pinned: true });
        setAdding(false);
        await reload();
      },
      "Broadcast published"
    );
  };

  const handleDelete = async (id: string) => {
    await act(() => del(`/announcements/${id}`), reload, "Announcement removed");
  };

  const getUrgencyIcon = (urgency: string) => {
    switch (urgency) {
      case "WARNING":
        return <AlertCircle size={15} className="text-[#E5484D] shrink-0" />;
      case "EVENT":
        return <Calendar size={15} className="text-purple-400 shrink-0" />;
      case "SUCCESS":
        return <CheckCircle size={15} className="text-emerald-400 shrink-0" />;
      default:
        return <Megaphone size={15} className="text-[#0A84FF] shrink-0" />;
    }
  };

  return (
    <>
      {latestPinned && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-4 py-2.5 text-xs transition duration-150 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {getUrgencyIcon(latestPinned.urgency)}
            <div className="flex items-baseline gap-2 min-w-0 truncate">
              <span className="font-semibold text-bone truncate">{latestPinned.title}</span>
              <span className="hidden sm:inline text-secondary truncate">
                — {latestPinned.content}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 text-xs">
            <button
              onClick={() => setModalOpen(true)}
              className="font-medium text-[#0A84FF] hover:underline cursor-pointer"
            >
              Details
            </button>
            <button
              onClick={handleDismiss}
              className="text-secondary hover:text-bone cursor-pointer p-0.5"
              title="Dismiss banner"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {modalOpen && (
        <Modal title="Chapter Announcements & Broadcasts" onClose={() => setModalOpen(false)} wide>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-secondary">
                Official notifications, workshop schedules, and chapter updates from executive officers.
              </p>
              {me?.is_officer && !adding && (
                <Button size="sm" onClick={() => setAdding(true)}>
                  <Plus size={14} /> New Broadcast
                </Button>
              )}
            </div>

            {adding && (
              <form onSubmit={handleCreate} className="space-y-3.5 rounded-2xl border border-hairline bg-raised/40 p-4">
                <Field label="Announcement Title">
                  <Input
                    required
                    placeholder="e.g. Hackathon Registration Open"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </Field>
                <Field label="Content Details">
                  <Textarea
                    rows={2}
                    required
                    placeholder="Meeting rooms, deadlines, prerequisite links..."
                    value={form.content}
                    onChange={(e) => setForm({ ...form, content: e.target.value })}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Category / Urgency">
                    <Select
                      className="w-full text-xs"
                      value={form.urgency}
                      onChange={(e) => setForm({ ...form, urgency: e.target.value as any })}
                    >
                      <option value="INFO">Information</option>
                      <option value="EVENT">Workshop / Event</option>
                      <option value="WARNING">Important Deadline</option>
                      <option value="SUCCESS">Achievement</option>
                    </Select>
                  </Field>
                  <div className="flex items-center pt-5">
                    <label className="flex items-center gap-2 text-xs text-secondary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.pinned}
                        onChange={(e) => setForm({ ...form, pinned: e.target.checked })}
                        className="rounded accent-[#0A84FF]"
                      />
                      Pin banner across dashboard
                    </label>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
                  <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Publish</Button>
                </div>
              </form>
            )}

            <div className="space-y-2.5 max-h-96 overflow-y-auto">
              {!list?.length && (
                <Empty title="No broadcasts logged" icon={Megaphone}>
                  All past announcements will be cataloged here.
                </Empty>
              )}
              {list?.map((a) => (
                <div
                  key={a.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-hairline bg-surface p-3.5 text-xs shadow-xs"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5">{getUrgencyIcon(a.urgency)}</div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-bone">{a.title}</span>
                        {a.pinned && (
                          <span className="rounded-full bg-[#0A84FF]/10 px-2 py-0.2 text-[10px] font-bold text-[#0A84FF]">
                            Pinned
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-secondary leading-relaxed">{a.content}</p>
                      <p className="mt-2 text-[11px] text-dimmed">
                        By {a.author_name} · {fmtDateTime(a.created_at)}
                      </p>
                    </div>
                  </div>
                  {me?.is_officer && (
                    <button
                      onClick={() => handleDelete(a.id)}
                      className="text-secondary hover:text-[#E5484D] p-1 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
