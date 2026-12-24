import { FormEvent, useState } from "react";
import { Navigate } from "react-router-dom";
import { post } from "../api/client";
import type { Me } from "../api/types";
import { homePath, useAuth } from "../auth";
import Logo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import { Button, Card, Field, Input } from "../components/ui";
import { act } from "../lib";

export default function Login() {
  const { me, setMe } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [f, setF] = useState({
    full_name: "",
    email: "",
    password: "",
    roll_number: "",
    semester: "",
  });
  const [busy, setBusy] = useState(false);

  if (me) return <Navigate to={homePath(me)} replace />;
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const body =
      mode === "login"
        ? { email: f.email, password: f.password }
        : {
            full_name: f.full_name,
            email: f.email,
            password: f.password,
            roll_number: f.roll_number || null,
            semester: f.semester ? Number(f.semester) : null,
          };
    await act(
      () => post<Me>(mode === "login" ? "/auth/login" : "/auth/signup", body),
      (m) => setMe(m)
    );
    setBusy(false);
  };

  const sigs = [
    { name: "Artificial Intelligence", domain: "AI / ML" },
    { name: "Cyber Security", domain: "SecOps & Forensics" },
    { name: "Web & App Development", domain: "Full-Stack Systems" },
    { name: "Game Dev (Glitch)", domain: "Interactive Simulation" },
  ];

  return (
    <div className="flex min-h-screen flex-col lg:flex-row bg-base text-bone">
      <ThemeToggle className="fixed right-4 top-4 z-20" />

      {/* Left Column: Chapter Showcase */}
      <div className="flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-hairline p-8 lg:w-1/2 lg:p-14">
        <div>
          <Logo />
          <div className="mt-10">
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-bone leading-tight">
              Track Progress.
              <br />
              Ship Proof of Work.
            </h1>
            <p className="mt-4 text-sm text-secondary leading-relaxed max-w-md">
              Operations, deliverable verification, and domain roadmaps for student developers and chapter leadership.
            </p>
          </div>

          {/* Directory of SIG Domains */}
          <div className="mt-10 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-secondary">
              Active Special Interest Groups
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {sigs.map((s) => (
                <div
                  key={s.name}
                  className="rounded-xl border border-hairline bg-surface p-3"
                >
                  <p className="font-semibold text-bone text-xs">{s.name}</p>
                  <p className="text-[11px] text-secondary mt-0.5">{s.domain}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-10 pt-4 border-t border-hairline text-xs text-secondary flex items-center justify-between">
          <span>ACM Student Chapter Tracker</span>
          <span>Internal Portal</span>
        </div>
      </div>

      {/* Right Column: Authentication Card */}
      <div className="flex flex-1 items-center justify-center p-6 lg:p-14">
        <div className="w-full max-w-md space-y-5">
          {/* Mode Switcher */}
          <div className="flex rounded-xl border border-hairline bg-surface p-1 text-xs">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`flex-1 py-2 rounded-lg font-medium transition cursor-pointer ${
                mode === "login"
                  ? "bg-[#0A84FF] text-white shadow-xs"
                  : "text-secondary hover:text-bone"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode("signup")}
              className={`flex-1 py-2 rounded-lg font-medium transition cursor-pointer ${
                mode === "signup"
                  ? "bg-[#0A84FF] text-white shadow-xs"
                  : "text-secondary hover:text-bone"
              }`}
            >
              Register
            </button>
          </div>

          <Card className="p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-bone">
                {mode === "login" ? "Sign in to your account" : "Create a student account"}
              </h2>
              <p className="mt-1 text-xs text-secondary">
                {mode === "login"
                  ? "Enter your credentials to access your deliverables and roadmaps."
                  : "New member accounts start as general members pending SIG enrollment."}
              </p>
            </div>

            <form onSubmit={submit} className="space-y-4 pt-1">
              {mode === "signup" && (
                <Field label="Full Name">
                  <Input
                    required
                    minLength={2}
                    placeholder="Ada Lovelace"
                    value={f.full_name}
                    onChange={set("full_name")}
                  />
                </Field>
              )}

              <Field label="Email Address">
                <Input
                  type="email"
                  required
                  placeholder="user@university.edu"
                  value={f.email}
                  onChange={set("email")}
                  autoComplete="email"
                />
              </Field>

              <Field label="Password">
                <Input
                  type="password"
                  required
                  minLength={mode === "signup" ? 8 : 1}
                  placeholder="••••••••"
                  value={f.password}
                  onChange={set("password")}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                />
              </Field>

              {mode === "signup" && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Roll Number">
                    <Input
                      placeholder="21BCS042"
                      value={f.roll_number}
                      onChange={set("roll_number")}
                    />
                  </Field>
                  <Field label="Semester">
                    <Input
                      type="number"
                      min={1}
                      max={8}
                      placeholder="1-8"
                      value={f.semester}
                      onChange={set("semester")}
                    />
                  </Field>
                </div>
              )}

              <div className="pt-2">
                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? "Working..." : mode === "login" ? "Sign In" : "Create Account"}
                </Button>
              </div>
            </form>

            <div className="pt-2 border-t border-hairline text-center">
              <button
                type="button"
                className="text-xs text-secondary hover:text-bone hover:underline cursor-pointer"
                onClick={() => setMode(mode === "login" ? "signup" : "login")}
              >
                {mode === "login"
                  ? "Don't have an account? Register"
                  : "Already registered? Sign in"}
              </button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
