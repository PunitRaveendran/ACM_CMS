import { FormEvent, useState } from "react";
import { post } from "../api/client";
import { useAuth } from "../auth";
import Logo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import { Button, Card, Field, Input } from "../components/ui";
import { act } from "../lib";

/** Shown instead of the app while someone is still on a temporary password. */
export default function ChangePassword() {
  const { me, refresh, logout } = useAuth();
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const mismatch = f.again !== "" && f.next !== f.again;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (f.next !== f.again) return;
    act(() => post("/me/password", { current: f.current, new: f.next }), refresh, "Password updated");
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-base text-bone">
      <ThemeToggle className="fixed right-4 top-4" />
      <Card className="w-full max-w-md p-6 space-y-4 shadow-md">
        <Logo className="mx-auto mb-4 w-44" />
        <h1 className="text-xl font-bold text-bone">Choose your new password</h1>
        <p className="text-sm text-secondary leading-relaxed">
          Hi {me?.full_name}. You signed in with a temporary password, so please choose a permanent password before continuing.
        </p>
        <form onSubmit={submit} className="space-y-4 pt-2">
          <Field label="Temporary Password">
            <Input
              type="password"
              required
              autoComplete="current-password"
              value={f.current}
              onChange={(e) => setF({ ...f, current: e.target.value })}
            />
          </Field>
          <Field label="New Password (at least 8 characters)">
            <Input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={f.next}
              onChange={(e) => setF({ ...f, next: e.target.value })}
            />
          </Field>
          <Field label="Confirm New Password">
            <Input
              type="password"
              required
              autoComplete="new-password"
              value={f.again}
              onChange={(e) => setF({ ...f, again: e.target.value })}
            />
          </Field>
          {mismatch && <p className="text-xs text-[#E5484D]">The two passwords do not match.</p>}
          <Button type="submit" className="w-full" disabled={mismatch || f.next.length < 8}>
            Save and Continue
          </Button>
        </form>
        <div className="pt-2 text-center border-t border-hairline">
          <button
            className="text-xs text-secondary hover:underline cursor-pointer"
            onClick={logout}
          >
            Sign out
          </button>
        </div>
      </Card>
    </div>
  );
}
