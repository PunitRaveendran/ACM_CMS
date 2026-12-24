import re
from typing import Any
from urllib.parse import urlparse
import httpx
from fastapi import APIRouter, Depends, Query

from ..deps import get_current_user
from ..models import User

router = APIRouter(prefix="/github", tags=["github"])

# Pattern matching github.com/owner/repo/pull/123, /issues/123, /commit/sha, etc.
GITHUB_RE = re.compile(
    r"^https?://(?:www\.)?github\.com/(?P<owner>[a-zA-Z0-9_\-\.]+)/(?P<repo>[a-zA-Z0-9_\-\.]+)(?:/(?P<type>pull|issues|commit|tree|blob)/(?P<ref>[a-zA-Z0-9_\-\./]+))?/?$"
)


@router.get("/preview")
def get_github_preview(
    url: str = Query(min_length=10, max_length=500),
    _me: User = Depends(get_current_user),
) -> dict[str, Any]:
    match = GITHUB_RE.match(url.strip())
    if not match:
        return {"valid": False, "url": url}

    owner = match.group("owner")
    repo = match.group("repo").rstrip("/")
    if repo.endswith(".git"):
        repo = repo[:-4]

    item_type = match.group("type")
    ref = match.group("ref")

    kind = "repo"
    number_or_sha = None
    if item_type == "pull":
        kind = "pull_request"
        number_or_sha = ref.split("/")[0] if ref else None
    elif item_type == "issues":
        kind = "issue"
        number_or_sha = ref.split("/")[0] if ref else None
    elif item_type == "commit":
        kind = "commit"
        number_or_sha = ref[:7] if ref else None
    elif item_type in ("tree", "blob"):
        kind = "branch"
        number_or_sha = ref.split("/")[0] if ref else None

    result: dict[str, Any] = {
        "valid": True,
        "url": url,
        "owner": owner,
        "repo": repo,
        "full_name": f"{owner}/{repo}",
        "kind": kind,
        "number_or_sha": number_or_sha,
        "title": None,
        "status": None,
    }

    # Best-effort public GitHub API lookup with quick timeout
    api_url = None
    if kind == "pull_request" and number_or_sha:
        api_url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{number_or_sha}"
    elif kind == "issue" and number_or_sha:
        api_url = f"https://api.github.com/repos/{owner}/{repo}/issues/{number_or_sha}"
    elif kind == "repo":
        api_url = f"https://api.github.com/repos/{owner}/{repo}"

    if api_url:
        try:
            with httpx.Client(timeout=1.5, headers={"User-Agent": "ACM-Student-Tracker"}) as client:
                resp = client.get(api_url)
                if resp.status_code == 200:
                    data = resp.json()
                    result["title"] = data.get("title") or data.get("description")
                    if kind == "pull_request":
                        result["status"] = "merged" if data.get("merged") else data.get("state")
                    elif kind == "issue":
                        result["status"] = data.get("state")
                    elif kind == "repo":
                        result["stars"] = data.get("stargazers_count")
                        result["language"] = data.get("language")
        except Exception:
            # Fall back to structural preview if GitHub rate limits or is offline
            pass

    return result

