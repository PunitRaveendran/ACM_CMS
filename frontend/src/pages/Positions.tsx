import { FormEvent, useState } from "react";
import { Award } from "lucide-react";
import { del, get, post } from "../api/client";
import type { OpenPositions, PositionKind, PositionRequest } from "../api/types";
import { useAuth } from "../auth";
import { Badge, Button, Card, ConfirmModal, Empty, ErrorNote, Field, Loading, Select, Textarea } from "../components/ui";
import { act, fmtDate, useLoad } from "../lib";

const tone = { PENDING: "amber", APPROVED: "green", REJECTED: "red" } as const;

export default function Positions() {
  const { me, refresh } = useAuth();
  const { data: open, error } = useLoad(() => get<OpenPositions>("/positions/open"));
  const { data: mine, reload } = useLoad(() => get<PositionRequest[]>("/me/position-requests"));
  const [choice, setChoice] = useState("VICE_CHAIR");
  const [reason, setReason] = useState("");
  const [withdrawing, setWithdrawing] = useState<PositionRequest | null>(null);

  if (error) return <ErrorNote message={error} />;
  if (!open || !me) return <Loading />;

  const mySig = open.sigs.find((s) => s.is_my_sig);
  const options: { value: string; label: string; holders: string }[] = [];
  if (mySig) {
    options.push({ value: `SIG_LEAD|${mySig.sig_id}`, label: `SIG Lead · ${mySig.sig_name}`, holders: mySig.lead ?? "vacant" });
    options.push({ value: `SIG_CO_LEAD|${mySig.sig_id}`, label: `SIG Co-Lead · ${mySig.sig_name}`, holders: mySig.co_lead ?? "vacant" });
  }
  open.club.forEach((c) =>
    options.push({
      value: c.position,
      label: c.label,
      holders: c.holders.length ? c.holders.join(", ") : "vacant",
    })
  );
  const selected = options.find((o) => o.value === choice) ?? options[0];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const [position, sig_id] = (selected?.value ?? "").split("|");
    act(
      () => post("/position-requests", { position: position as PositionKind, sig_id: sig_id ?? null, reason }),
      async () => {
        setReason("");
        await reload();
        await refresh();
      },
      "Application sent to the Chairperson"
    );
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-bone">
          Chapter Leadership &amp; Positions
        </h1>
        <p className="mt-1 text-sm text-secondary">
          Apply to lead a SIG or serve as an executive chapter officer. All appointments are decided by the Chairperson.
        </p>
      </div>

      <Card className="rounded-2xl border border-hairline bg-surface p-6 shadow-xs">
        <h2 className="mb-4 text-base font-bold text-bone">
          Submit an Application
        </h2>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Target Position" hint="Club or SIG office">
            <Select className="w-full text-xs" value={selected?.value} onChange={(e) => setChoice(e.target.value)}>
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>

          {selected && (
            <div className="rounded-xl border border-hairline bg-raised p-3 text-xs text-secondary">
              <span>Current occupant(s): </span>
              <b className="text-bone">{selected.holders}</b>
            </div>
          )}

          <Field label="Statement of Interest" hint="Optional, max 1000 characters">
            <Textarea
              rows={3}
              maxLength={1000}
              placeholder="Describe your technical contributions, workshop experience, or initiatives you want to lead…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>

          <Button type="submit">Submit Application</Button>
        </form>
      </Card>

      <div>
        <h2 className="mb-3 text-base font-bold text-bone">My Applications</h2>
        {!mine?.length && (
          <Empty title="No active applications" icon={Award}>
            You have not applied for any leadership positions yet. Use the form above to submit an application.
          </Empty>
        )}
        <div className="space-y-3">
          {mine?.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface p-4 shadow-xs"
            >
              <div className="mr-auto">
                <p className="font-semibold text-bone">
                  {r.label}
                  {r.sig_name && (
                    <span className="font-normal text-secondary">
                      {" "}
                      · {r.sig_name}
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-secondary">
                  Applied {fmtDate(r.requested_at)}
                  {r.decision_note && ` · Chairperson note: "${r.decision_note}"`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Badge tone={tone[r.status]}>
                  {r.status === "PENDING"
                    ? "Pending Chairperson Decision"
                    : r.status === "APPROVED"
                    ? "Approved"
                    : "Declined"}
                </Badge>
                {r.status === "PENDING" && (
                  <Button variant="ghost" size="sm" onClick={() => setWithdrawing(r)}>
                    Withdraw
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <ConfirmModal
        isOpen={!!withdrawing}
        title="Withdraw Application"
        description={
          withdrawing
            ? `Are you sure you want to withdraw your application for ${withdrawing.label}?`
            : ""
        }
        confirmLabel="Withdraw Application"
        danger
        onConfirm={() => {
          if (withdrawing) {
            act(() => del(`/position-requests/${withdrawing.id}`), reload, "Application withdrawn");
          }
        }}
        onClose={() => setWithdrawing(null)}
      />
    </div>
  );
}
