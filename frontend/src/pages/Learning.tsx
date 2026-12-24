import { FormEvent, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { del, get, post, put } from "../api/client";
import type { Path, Sig, Topic, TopicState } from "../api/types";
import { useAuth } from "../auth";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorNote,
  Field,
  Input,
  Loading,
  Modal,
  Select,
  Textarea,
} from "../components/ui";
import { act, pretty, useLoad } from "../lib";

function TopicResourceVault({
  topic,
  canManage,
  onReload,
}: {
  topic: Topic;
  canManage: boolean;
  onReload: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{
    title: string;
    url: string;
    resource_type: "DOCS" | "VIDEO" | "REPO" | "GUIDE" | "TOOL";
    description: string;
  }>({
    title: "",
    url: "",
    resource_type: "DOCS",
    description: "",
  });

  const resources = topic.resources || [];

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    await act(
      () => post(`/topics/${topic.id}/resources`, form),
      () => {
        setAdding(false);
        setForm({ title: "", url: "", resource_type: "DOCS", description: "" });
        onReload();
      },
      "Resource added to Vault"
    );
  };

  const handleDelete = async (resId: string) => {
    await act(() => del(`/resources/${resId}`), onReload, "Resource removed");
  };

  return (
    <div className="mt-2 border-t border-hairline pt-2 pl-4 text-xs">
      <div className="flex items-center justify-between">
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-1.5 font-semibold text-secondary hover:text-bone cursor-pointer"
        >
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <span>Resource Vault</span>
          <span className="rounded-full bg-raised px-1.5 py-0.2 text-[10px] text-secondary">
            {resources.length}
          </span>
        </button>
        {canManage && (
          <button
            onClick={() => setAdding(true)}
            className="flex items-center gap-1 text-[11px] font-semibold text-[#0A84FF] hover:underline cursor-pointer"
          >
            <Plus size={12} /> Add Resource
          </button>
        )}
      </div>

      {expanded && (
        <div className="mt-2 space-y-1.5 pb-1">
          {!resources.length ? (
            <p className="italic text-dimmed py-1">
              No curated resources attached yet.
            </p>
          ) : (
            resources.map((r) => {
              return (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-hairline bg-raised/40 p-2.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                      {r.resource_type}
                    </span>
                    <div className="min-w-0">
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-bone hover:text-[#0A84FF] hover:underline flex items-center gap-1 truncate"
                      >
                        {r.title} <ExternalLink size={11} className="shrink-0 text-secondary" />
                      </a>
                      {r.description && (
                        <p className="text-[11px] text-secondary truncate max-w-sm">
                          {r.description}
                        </p>
                      )}
                    </div>
                  </div>
                  {canManage && (
                    <button
                      onClick={() => handleDelete(r.id)}
                      className="rounded p-1 text-dimmed hover:text-[#E5484D] cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {adding && (
        <Modal title={`Add Resource to "${topic.title}"`} onClose={() => setAdding(false)}>
          <form onSubmit={handleAdd} className="space-y-4">
            <Field label="Resource Title">
              <Input
                required
                placeholder="e.g. Official Documentation or Reference Repo"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </Field>
            <Field label="Target URL">
              <Input
                required
                type="url"
                placeholder="https://..."
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
              />
            </Field>
            <Field label="Resource Type">
              <Select
                value={form.resource_type}
                onChange={(e) => setForm({ ...form, resource_type: e.target.value as any })}
                className="w-full"
              >
                <option value="DOCS">Documentation / Guide</option>
                <option value="REPO">GitHub Repository / Code Template</option>
                <option value="VIDEO">Video Tutorial / Lecture</option>
                <option value="GUIDE">Cheatsheet / Notes</option>
                <option value="TOOL">Interactive Tool / Playground</option>
              </Select>
            </Field>
            <Field label="Description (Optional)">
              <Textarea
                rows={2}
                placeholder="What will members learn from this resource?"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-3 border-t border-hairline">
              <Button variant="ghost" type="button" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit">Add to Vault</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function SigPaths({ sig, canManage }: { sig: Sig; canManage: boolean }) {
  const { data: paths, reload: reloadPaths } = useLoad(() => get<Path[]>(`/sigs/${sig.id}/paths`), [sig.id]);
  const { data: progress, reload: reloadProgress } = useLoad(() => get<{ topic_id: string; state: TopicState }[]>("/me/topic-progress"));

  const state = (id: string): TopicState => progress?.find((p) => p.topic_id === id)?.state ?? "NOT_STARTED";

  return (
    <Card className="rounded-2xl border border-hairline bg-surface p-5">
      <div className="mb-4 flex items-center justify-between border-b border-hairline pb-3">
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#0A84FF]" />
          <h3 className="font-bold text-bone">{sig.name}</h3>
        </div>
        <Badge tone="blue">{pretty(sig.my_role ?? "MEMBER")}</Badge>
      </div>

      {!paths?.length && (
        <p className="text-sm text-secondary py-3">
          No learning paths yet. Your SIG Lead will publish topics soon.
        </p>
      )}

      {paths?.map((p) => {
        const done = p.topics.filter((t) => state(t.id) === "DONE").length;
        const total = p.topics.length;
        return (
          <div key={p.id} className="mb-4 last:mb-0">
            <div className="mb-2 flex items-center justify-between text-sm">
              <p className="font-semibold text-bone">{p.name}</p>
              <span className="text-xs text-secondary font-medium">
                {done}/{total} done
              </span>
            </div>
            <div className="space-y-2 rounded-xl bg-raised/50 p-3">
              {p.topics.map((t, i) => {
                const s = state(t.id);
                const isComplete = s === "DONE";
                return (
                  <div key={t.id} className="rounded-xl border border-hairline bg-surface p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs text-secondary w-5 shrink-0">
                          {i + 1}.
                        </span>
                        <span className={`text-sm truncate ${isComplete ? "text-dimmed line-through" : "text-bone font-medium"}`}>
                          {t.title}
                        </span>
                      </div>
                      <Select
                        className="py-1 text-xs"
                        value={s}
                        onChange={(e) => act(() => put(`/me/topics/${t.id}`, { state: e.target.value }), reloadProgress)}
                      >
                        <option value="NOT_STARTED">Not started</option>
                        <option value="IN_PROGRESS">In progress</option>
                        <option value="DONE">Done</option>
                      </Select>
                    </div>
                    <TopicResourceVault topic={t} canManage={canManage} onReload={reloadPaths} />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </Card>
  );
}

export default function Learning() {
  const { me, refresh } = useAuth();
  const { data: sigs, error, loading, reload } = useLoad(() => get<Sig[]>("/sigs"));

  if (loading) return <Loading />;
  if (error || !sigs || !me) return <ErrorNote message={error ?? "Could not load SIGs"} />;

  const mine = sigs.filter((s) => s.my_status === "APPROVED");
  const active = sigs.find((s) => s.my_status === "APPROVED" || s.my_status === "PENDING");

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-bone">
          Learning Roadmaps &amp; SIGs
        </h1>
        <p className="mt-1 text-sm text-secondary">
          Follow your domain roadmap, update topic completion states, or apply to join a Special Interest Group.
        </p>
      </div>

      {/* Member's Active Roadmap */}
      <div className="grid gap-4 lg:grid-cols-2">
        {mine.length ? (
          mine.map((s) => <SigPaths key={s.id} sig={s} canManage={me.is_officer || me.led_sig_ids.includes(s.id)} />)
        ) : (
          <div className="lg:col-span-2">
            <Empty title="Not in a SIG yet" icon={BookOpen}>
              Choose one of the specialized groups below and send a join request to get started on learning roadmaps.
            </Empty>
          </div>
        )}
      </div>

      {!active && (
        <div className="flex items-start gap-3 rounded-2xl border border-hairline bg-surface p-4 text-sm text-secondary">
          <Sparkles size={20} className="shrink-0 text-[#0A84FF] mt-0.5" />
          <div>
            <p className="font-semibold text-bone">Ready to join a group?</p>
            <p className="mt-1 text-xs text-secondary leading-relaxed">
              A member belongs to <b>one</b> SIG at a time. Pick the domain matching your interests below. The SIG Lead will review and approve your join request.
            </p>
          </div>
        </div>
      )}

      {/* Directory of all SIGs */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-bone">
            All Special Interest Groups
          </h2>
          <span className="text-xs text-secondary">One SIG membership per student</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {sigs.map((s) => {
            return (
              <div
                key={s.id}
                className="rounded-2xl border border-hairline bg-surface p-5 transition duration-150 hover:border-border-hover shadow-xs"
              >
                <div className="flex items-start justify-between gap-2 border-b border-hairline pb-3">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0A84FF]" />
                    <h3 className="font-bold text-bone">{s.name}</h3>
                  </div>
                  <span className="rounded-full bg-[#0A84FF]/10 px-2.5 py-0.5 text-xs font-semibold text-[#0A84FF]">
                    {s.domain}
                  </span>
                </div>

                <p className="mt-3 text-sm text-secondary leading-relaxed min-h-[44px]">
                  {s.description}
                </p>

                <div className="mt-4 flex items-center justify-between border-t border-hairline pt-3 text-xs text-secondary">
                  <span>{s.member_count} members</span>
                  <span>Lead: <b className="text-bone">{s.lead_name ?? "Vacant"}</b></span>
                </div>

                <div className="mt-3 pt-1">
                  {s.my_status === "APPROVED" ? (
                    <Badge tone="green" className="w-full justify-center py-1.5">
                      Active Member
                    </Badge>
                  ) : s.my_status === "PENDING" ? (
                    <Badge tone="amber" className="w-full justify-center py-1.5">
                      Request Pending Approval
                    </Badge>
                  ) : active ? (
                    <Badge tone="slate" className="w-full justify-center py-1.5">
                      Already in {active.name}
                    </Badge>
                  ) : (
                    <Button
                      variant="soft"
                      className="w-full"
                      onClick={() =>
                        act(
                          () => post(`/sigs/${s.id}/join`),
                          async () => {
                            await reload();
                            await refresh();
                          },
                          "Request sent to the SIG Lead"
                        )
                      }
                    >
                      {s.my_status === "REJECTED" ? "Request Again" : "Request to Join"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
