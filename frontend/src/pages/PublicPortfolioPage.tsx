import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Award,
  Calendar,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flame,
  Github,
  Globe,
  GraduationCap,
  Linkedin,
  Lock,
  Plus,
  Share2,
  ShieldCheck,
  Trophy,
  User,
  Zap,
} from "lucide-react";
import { get, patch } from "../api/client";
import { PublicPortfolio } from "../api/types";
import { useAuth } from "../auth";
import GitHubPreview from "../components/GitHubPreview";
import { Button, Card, ErrorNote, Input, Loading, Modal, Textarea } from "../components/ui";

export default function PublicPortfolioPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useAuth();
  const [portfolio, setPortfolio] = useState<PublicPortfolio | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Edit modal state
  const [editOpen, setEditOpen] = useState(false);
  const [bio, setBio] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [skillsStr, setSkillsStr] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);

  const targetId = id || me?.id;

  const loadPortfolio = async () => {
    if (!targetId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await get<PublicPortfolio>(`/portfolio/${targetId}`);
      setPortfolio(data);
      setBio(data.bio || "");
      setLinkedin(data.linkedin_url || "");
      setSkillsStr(data.skills.join(", "));
    } catch (err: any) {
      setError(err.message || "Failed to load member portfolio.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortfolio();
  }, [targetId]);

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const skillsArray = skillsStr
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await patch("/me/portfolio", {
        bio: bio.trim() || null,
        linkedin_url: linkedin.trim() || null,
        skills: skillsArray,
        is_portfolio_public: isPublic,
      });
      setEditOpen(false);
      await loadPortfolio();
    } catch (err: any) {
      setSaveError(err?.message || "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-12"><Loading /></div>;

  if (error || !portfolio) {
    return (
      <div className="mx-auto max-w-xl p-8 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/10 text-rose-500">
          <Lock size={28} />
        </div>
        <h2 className="text-xl font-bold text-bone">Portfolio Unavailable</h2>
        <p className="text-sm text-secondary">
          {error || "This portfolio is either private or does not exist."}
        </p>
        <Link to="/" className="inline-block">
          <Button variant="outline" size="sm">Back to Chapter Hub</Button>
        </Link>
      </div>
    );
  }

  const isOwner = me?.id === portfolio.id;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 pb-20">
      {/* Top Brand Bar */}
      <div className="flex items-center justify-between border-b border-hairline pb-4">
        <Link to="/" className="flex items-center gap-2">
          <span className="rounded bg-[#0A84FF] px-2 py-0.5 text-xs font-bold text-white tracking-wider">
            ACM
          </span>
          <span className="text-xs font-semibold uppercase tracking-wider text-secondary">
            Student Chapter • Showcase
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleShare}
            className="flex items-center gap-1.5 text-xs"
          >
            <Share2 size={13} />
            <span>{copied ? "Link Copied!" : "Share Showcase"}</span>
          </Button>

          {isOwner && (
            <Button size="sm" onClick={() => setEditOpen(true)} className="text-xs">
              Edit Showcase
            </Button>
          )}
        </div>
      </div>

      {/* Hero Header Card */}
      <Card className="border border-hairline bg-surface p-6 sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#0A84FF] text-2xl font-bold text-white shadow-lg">
              {portfolio.full_name[0]?.toUpperCase() || "M"}
            </div>
            <div className="space-y-1">
              <h1 className="text-2xl font-bold text-bone">{portfolio.full_name}</h1>
              <p className="text-xs font-medium text-secondary">
                {portfolio.global_role} • Semester {portfolio.semester || "N/A"}
                {portfolio.roll_number && ` • ${portfolio.roll_number}`}
              </p>

              {/* SIG Badges */}
              <div className="flex flex-wrap gap-1.5 pt-1.5">
                {portfolio.sigs.map((s) => (
                  <span
                    key={s.id}
                    className="rounded-full border border-hairline bg-raised px-2.5 py-0.5 text-[11px] font-semibold text-[#0A84FF]"
                  >
                    SIG {s.name} ({s.role})
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Social Links */}
          <div className="flex items-center gap-2">
            {portfolio.github_login && (
              <a
                href={`https://github.com/${portfolio.github_login}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-lg border border-hairline bg-raised/50 px-3 py-1.5 text-xs font-medium text-bone transition hover:border-[#0A84FF]"
              >
                <Github size={14} />
                <span>@{portfolio.github_login}</span>
              </a>
            )}
            {portfolio.linkedin_url && (
              <a
                href={portfolio.linkedin_url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-lg border border-hairline bg-raised/50 px-3 py-1.5 text-xs font-medium text-sky-400 transition hover:border-[#0A84FF]"
              >
                <Linkedin size={14} />
                <span>LinkedIn</span>
              </a>
            )}
          </div>
        </div>

        {/* Bio */}
        {portfolio.bio && (
          <p className="mt-5 text-sm text-bone/90 leading-relaxed border-t border-hairline pt-4">
            {portfolio.bio}
          </p>
        )}

        {/* Skills Tag Cloud */}
        {portfolio.skills && portfolio.skills.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5 pt-2">
            {portfolio.skills.map((sk) => (
              <span
                key={sk}
                className="rounded-md border border-hairline bg-raised/60 px-2.5 py-1 text-xs font-medium text-bone"
              >
                {sk}
              </span>
            ))}
          </div>
        )}
      </Card>

      {/* Stats KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="border border-hairline bg-surface p-4 text-center">
          <div className="flex items-center justify-center text-amber-400 mb-1">
            <Trophy size={20} />
          </div>
          <p className="text-2xl font-bold text-bone">{portfolio.stats.xp}</p>
          <p className="text-[11px] uppercase tracking-wider text-secondary">Chapter XP</p>
        </Card>

        <Card className="border border-hairline bg-surface p-4 text-center">
          <div className="flex items-center justify-center text-emerald-400 mb-1">
            <CheckCircle2 size={20} />
          </div>
          <p className="text-2xl font-bold text-bone">{portfolio.stats.tasks_completed}</p>
          <p className="text-[11px] uppercase tracking-wider text-secondary">Tasks Completed</p>
        </Card>

        <Card className="border border-hairline bg-surface p-4 text-center">
          <div className="flex items-center justify-center text-purple-400 mb-1">
            <ShieldCheck size={20} />
          </div>
          <p className="text-2xl font-bold text-bone">{portfolio.stats.approved_submissions}</p>
          <p className="text-[11px] uppercase tracking-wider text-secondary">Verified Proofs</p>
        </Card>

        <Card className="border border-hairline bg-surface p-4 text-center">
          <div className="flex items-center justify-center text-orange-400 mb-1">
            <Flame size={20} />
          </div>
          <p className="text-2xl font-bold text-bone">{portfolio.stats.total_standups}</p>
          <p className="text-[11px] uppercase tracking-wider text-secondary">Stand-ups Logged</p>
        </Card>
      </div>

      {/* Badges Earned Section */}
      {portfolio.badges.length > 0 && (
        <Card className="border border-hairline bg-surface p-6 space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-secondary flex items-center gap-2">
            <Award size={16} className="text-amber-400" />
            <span>Badges & Chapter Recognitions ({portfolio.badges.length})</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {portfolio.badges.map((b) => (
              <div
                key={b.id}
                className="flex items-start gap-3 rounded-xl border border-hairline bg-raised/40 p-3.5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400 font-bold">
                  ★
                </div>
                <div>
                  <p className="text-sm font-bold text-bone">{b.title}</p>
                  <p className="text-xs text-secondary">{b.description}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Verified Projects & Deliverables */}
      <Card className="border border-hairline bg-surface p-6 space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-secondary flex items-center gap-2">
          <Zap size={16} className="text-[#0A84FF]" />
          <span>Completed Projects & Deliverables</span>
        </h2>
        <div className="space-y-3">
          {portfolio.projects_and_tasks.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-hairline bg-raised/20 p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-bone">{p.title}</p>
                {p.sig_name && (
                  <span className="rounded bg-raised px-2 py-0.5 text-[10px] font-semibold text-secondary border border-hairline">
                    {p.sig_name}
                  </span>
                )}
              </div>
              {p.description && (
                <p className="text-xs text-secondary line-clamp-2">{p.description}</p>
              )}
            </div>
          ))}

          {portfolio.projects_and_tasks.length === 0 && (
            <p className="text-xs text-secondary text-center py-4">No completed tasks recorded yet.</p>
          )}
        </div>
      </Card>

      {/* Verified Proofs & Submissions */}
      {portfolio.verified_proofs.length > 0 && (
        <Card className="border border-hairline bg-surface p-6 space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-secondary flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-400" />
            <span>Verified Work Proofs</span>
          </h2>
          <div className="space-y-3">
            {portfolio.verified_proofs.map((sub) => (
              <div
                key={sub.id}
                className="rounded-xl border border-hairline bg-raised/20 p-4 space-y-2"
              >
                <p className="text-xs text-bone font-medium">{sub.note}</p>
                {sub.proof_url && (
                  <div>
                    <GitHubPreview url={sub.proof_url} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <Modal title="Edit Your Public Showcase" onClose={() => { setSaveError(null); setEditOpen(false); }}>
          <form onSubmit={handleSaveProfile} className="space-y-4 text-sm">
            {saveError && <ErrorNote message={saveError} />}
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">
                Headline / Bio
              </label>
              <Textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Passionate about systems engineering, AI research, and open-source..."
                className="w-full text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">
                LinkedIn Profile URL
              </label>
              <Input
                type="url"
                value={linkedin}
                onChange={(e) => setLinkedin(e.target.value)}
                placeholder="https://linkedin.com/in/username"
                className="w-full text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">
                Skills & Tech Stack (comma separated)
              </label>
              <Input
                value={skillsStr}
                onChange={(e) => setSkillsStr(e.target.value)}
                placeholder="Python, PyTorch, React, TypeScript, Docker"
                className="w-full text-sm"
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-hairline p-3">
              <div>
                <p className="text-sm font-semibold text-bone">Public Portfolio Link</p>
                <p className="text-xs text-secondary">
                  Allow external viewing without logging in (ideal for resumes).
                </p>
              </div>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="h-4 w-4 rounded accent-[#0A84FF]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Showcase"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

