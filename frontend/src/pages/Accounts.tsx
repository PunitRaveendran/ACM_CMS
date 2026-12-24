import { FormEvent, useState } from "react";
import { KeyRound, UserPlus } from "lucide-react";
import { get, post } from "../api/client";
import type { GlobalRole } from "../api/types";
import { useAuth } from "../auth";
import { Badge, Button, Card, ErrorNote, Field, Input, Loading, Modal, Select } from "../components/ui";
import { act, fmtDate, pretty, useLoad } from "../lib";

interface Account {
  id: string;
  full_name: string;
  email: string;
  global_role: GlobalRole;
  status: string;
  last_login_at: string | null;
}
const ROLES: GlobalRole[] = ["MEMBER", "TREASURER", "WEBMASTER", "SECRETARY", "VICE_CHAIR"];

export default function Accounts() {
  const { me } = useAuth();
  const { data, error, loading, reload } = useLoad(() => get<Account[]>("/admin/accounts"));
  const [reset, setReset] = useState<Account | null>(null);
  const [pw, setPw] = useState("");
  const [f, setF] = useState({
    full_name: "",
    email: "",
    password: "",
    roll_number: "",
    global_role: "MEMBER" as GlobalRole,
  });

  if (loading) return <Loading />;
  if (error || !data || !me) return <ErrorNote message={error ?? "Could not load accounts"} />;

  const create = (e: FormEvent) => {
    e.preventDefault();
    act(
      () => post("/admin/users", { ...f, roll_number: f.roll_number || null }),
      async () => {
        setF({ full_name: "", email: "", password: "", roll_number: "", global_role: "MEMBER" });
        await reload();
      },
      "Account created"
    );
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-bone">
          Account Administration
        </h1>
        <p className="mt-1 text-sm text-secondary">
          Provision user accounts, assign technical privileges, and reset passwords.
          {me.global_role === "WEBMASTER" && " Webmaster access is restricted to account management only."}
        </p>
      </div>

      <Card className="rounded-2xl border border-hairline bg-surface p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <UserPlus size={18} className="text-[#0A84FF]" />
          <h2 className="text-base font-bold text-bone">
            Provision New Member Account
          </h2>
        </div>
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-3">
          <Field label="Full Name">
            <Input
              required
              placeholder="e.g. Grace Hopper"
              value={f.full_name}
              onChange={(e) => setF({ ...f, full_name: e.target.value })}
            />
          </Field>
          <Field label="Email Address">
            <Input
              type="email"
              required
              placeholder="name@university.edu"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
          </Field>
          <Field label="Temporary Password">
            <Input
              required
              minLength={8}
              placeholder="Min 8 characters"
              value={f.password}
              onChange={(e) => setF({ ...f, password: e.target.value })}
            />
          </Field>
          <Field label="Roll Number (Optional)">
            <Input
              placeholder="e.g. 21BCS012"
              value={f.roll_number}
              onChange={(e) => setF({ ...f, roll_number: e.target.value })}
            />
          </Field>
          {me.is_officer && (
            <Field label="Club Privilege Level">
              <Select
                className="w-full text-xs"
                value={f.global_role}
                onChange={(e) => setF({ ...f, global_role: e.target.value as GlobalRole })}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {pretty(r)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="flex items-end">
            <Button type="submit" className="w-full">
              Create Account
            </Button>
          </div>
        </form>
      </Card>

      <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="bg-raised/60 text-xs font-semibold text-secondary">
            <tr>
              <th className="p-3.5">Name</th>
              <th>Email</th>
              <th>Club Role</th>
              <th>Status</th>
              <th>Last Sign-In</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {data.map((a) => (
              <tr key={a.id} className="hover:bg-raised/40 transition-colors">
                <td className="p-3.5 font-semibold text-bone">{a.full_name}</td>
                <td className="text-secondary text-xs">{a.email}</td>
                <td>
                  <Badge tone={a.global_role === "MEMBER" ? "slate" : "blue"}>{pretty(a.global_role)}</Badge>
                </td>
                <td>
                  <Badge tone={a.status === "ACTIVE" ? "green" : a.status === "REMOVED" ? "red" : "slate"}>
                    {pretty(a.status)}
                  </Badge>
                </td>
                <td className="text-secondary text-xs">{a.last_login_at ? fmtDate(a.last_login_at) : "Never"}</td>
                <td className="pr-3 text-right">
                  {a.status !== "REMOVED" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setReset(a);
                        setPw("");
                      }}
                    >
                      <KeyRound size={14} /> Reset Password
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {reset && (
        <Modal title={`Reset Password · ${reset.full_name}`} onClose={() => setReset(null)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              act(
                () => post(`/admin/users/${reset.id}/reset-password`, { password: pw }),
                () => setReset(null),
                "Password reset. User will be prompted to change it at next login."
              );
            }}
          >
            <Field label="New Temporary Password (min 8 characters)">
              <Input
                required
                minLength={8}
                placeholder="Choose temporary password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2 border-t border-hairline pt-3">
              <Button type="button" variant="ghost" onClick={() => setReset(null)}>
                Cancel
              </Button>
              <Button type="submit">Set Password</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
