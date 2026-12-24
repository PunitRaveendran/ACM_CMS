import { useEffect, useState } from "react";
import { ExternalLink, GitBranch, GitCommit, GitFork, GitPullRequest } from "lucide-react";
import { get } from "../api/client";
import type { GitHubMetadata } from "../api/types";

const cache = new Map<string, GitHubMetadata>();

export default function GitHubPreview({
  url,
  compact = false,
}: {
  url: string;
  compact?: boolean;
}) {
  const [meta, setMeta] = useState<GitHubMetadata | null>(() => cache.get(url) || null);
  const [loading, setLoading] = useState(!cache.has(url));

  useEffect(() => {
    if (!url || !url.includes("github.com")) {
      setMeta(null);
      return;
    }
    if (cache.has(url)) {
      setMeta(cache.get(url)!);
      return;
    }
    let active = true;
    setLoading(true);
    get<GitHubMetadata>(`/github/preview?url=${encodeURIComponent(url)}`)
      .then((res) => {
        if (active) {
          cache.set(url, res);
          setMeta(res);
        }
      })
      .catch(() => {
        if (active) {
          const match = url.match(/github\.com\/([^/]+)\/([^/]+)(?:\/(pull|issues|commit)\/([^/]+))?/);
          if (match) {
            const fallback: GitHubMetadata = {
              valid: true,
              url,
              owner: match[1],
              repo: match[2],
              full_name: `${match[1]}/${match[2]}`,
              kind: (match[3] === "pull" ? "pull_request" : match[3] === "issues" ? "issue" : match[3] === "commit" ? "commit" : "repo"),
              number_or_sha: match[4] || null,
            };
            setMeta(fallback);
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [url]);

  if (!url || !url.includes("github.com") || (!loading && (!meta || !meta.valid))) {
    return null;
  }

  if (compact) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2 py-0.5 text-xs text-secondary hover:text-bone hover:border-border-hover transition duration-150"
      >
        <GitPullRequest size={12} className="text-[#0A84FF]" />
        <span className="truncate max-w-[140px] text-bone font-medium">{meta?.repo || "GitHub"}</span>
        {meta?.number_or_sha && (
          <span className="text-secondary font-mono text-[11px]">#{meta.number_or_sha}</span>
        )}
      </a>
    );
  }

  const KindIcon =
    meta?.kind === "pull_request" ? GitPullRequest :
    meta?.kind === "commit" ? GitCommit :
    meta?.kind === "branch" ? GitBranch :
    GitFork;

  return (
    <div className="rounded-xl border border-hairline bg-surface p-3 text-xs text-secondary space-y-1.5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 truncate">
          <KindIcon size={14} className="text-[#0A84FF] shrink-0" />
          <span className="font-semibold text-bone truncate">{meta?.full_name}</span>
          {meta?.kind === "pull_request" && meta.number_or_sha && (
            <span className="text-secondary font-mono">PR#{meta.number_or_sha}</span>
          )}
          {meta?.status && (
            <span className="rounded-full bg-raised px-2 py-0.2 text-[10px] font-bold uppercase text-bone">
              {meta.status}
            </span>
          )}
        </div>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-[11px] font-medium text-[#0A84FF] hover:underline shrink-0"
        >
          <span>View</span>
          <ExternalLink size={11} />
        </a>
      </div>

      {meta?.title && (
        <p className="text-xs text-secondary line-clamp-1">
          {meta.title}
        </p>
      )}
    </div>
  );
}
