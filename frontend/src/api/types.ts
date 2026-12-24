export type GlobalRole = "CHAIRPERSON" | "VICE_CHAIR" | "SECRETARY" | "TREASURER" | "WEBMASTER" | "MEMBER";
export type AccountStatus = "ACTIVE" | "INACTIVE" | "ALUMNI" | "REMOVED";
export type SigRole = "LEAD" | "CO_LEAD" | "MEMBER";
export type MembershipStatus = "PENDING" | "APPROVED" | "REJECTED";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "SUBMITTED" | "DONE";
export type Priority = "LOW" | "MEDIUM" | "HIGH";
export type ReviewStatus = "PENDING" | "APPROVED" | "CHANGES_REQUESTED";
export type TopicState = "NOT_STARTED" | "IN_PROGRESS" | "DONE";

export interface Membership { id: string; sig_id: string; sig_name: string; role: SigRole; status: MembershipStatus }
export interface User {
  id: string; full_name: string; email: string; roll_number: string | null; global_role: GlobalRole;
  status: AccountStatus; semester: number | null; created_at: string; last_login_at: string | null;
  memberships: Membership[];
}
export interface Me extends User { must_change_password: boolean; is_officer: boolean; can_administer_accounts: boolean; led_sig_ids: string[] }
export interface Sig {
  id: string; name: string; domain: string; description: string; color: string | null; member_count: number;
  lead_name: string | null; co_lead_name: string | null; my_status: MembershipStatus | null; my_role: SigRole | null;
}
export interface ChecklistItem { id: string; title: string; is_completed: boolean }
export interface Submission {
  id: string; task_id: string; note: string; proof_url: string | null; created_at: string;
  review_status: ReviewStatus; review_comment: string | null;
  task_title?: string; assignee_name?: string; sig_name?: string;
}
export interface Task {
  id: string; sig_id: string; sig_name: string; deliverable_id?: string | null; assignee_id: string; assignee_name: string; created_by: string;
  creator_name: string; title: string; description: string; priority: Priority; status: TaskStatus;
  progress: number; progress_mode: "MANUAL" | "CHECKLIST"; due_at: string | null; category: string; tags: string[];
  checklist: ChecklistItem[]; submissions: Submission[]; topic_id: string | null;
}
export interface TaskDetail extends Task {
  comments: { id: string; author_name: string; body: string; created_at: string }[];
  can_manage: boolean; can_work: boolean; can_review: boolean;
}
export interface TopicResource {
  id: string; topic_id: string; title: string; url: string;
  resource_type: "DOCS" | "VIDEO" | "REPO" | "GUIDE" | "TOOL";
  description: string; created_by: string | null; creator_name: string | null; created_at: string;
}
export interface Topic { id: string; title: string; position: number; resources?: TopicResource[] }
export interface Path { id: string; sig_id: string; name: string; topics: Topic[] }
export interface CalItem {
  kind: "task" | "event"; id: string; title: string; start: string; end: string | null; sig_id: string | null;
  sig_name?: string; status?: TaskStatus; priority?: Priority; assignee_name?: string; mine?: boolean;
  event_type?: string; description?: string; can_edit?: boolean;
}
export interface Notification { id: string; kind: string; body: string; task_id: string | null; created_at: string; read_at: string | null }
export interface MemberRow extends User {
  membership_id: string; sig_role: SigRole; tasks_total: number; tasks_done: number; tasks_overdue: number; avg_progress: number;
}
export interface JoinRequest { id: string; user_id: string; full_name: string; email: string; roll_number: string | null; semester: number | null; sig_id: string; sig_name: string; requested_at: string }
export interface SigStats { sig_id: string; sig_name: string; members: number; pending_requests: number; tasks_total: number; tasks_done: number; tasks_overdue: number; awaiting_review: number }
export interface AuditEntry { id: number; actor_name: string | null; action: string; target_type: string; detail: Record<string, unknown>; created_at: string }

export interface Announcement {
  id: string; title: string; content: string;
  urgency: "INFO" | "WARNING" | "EVENT" | "SUCCESS";
  pinned: boolean; author_id: string | null; author_name: string; created_at: string;
}

export interface BadgeDefinition {
  id: string; title: string; icon: string; description: string;
}

export interface LeaderboardEntry {
  user_id: string; full_name: string; avatar_url: string | null; global_role: GlobalRole;
  sig_names: string[]; tasks_completed: number; on_time_tasks: number;
  topics_completed: number; points: number; rank: number;
  badges: BadgeDefinition[];
}

export interface LeaderboardResponse {
  leaderboard: LeaderboardEntry[];
  my_stats: LeaderboardEntry | null;
  available_badges: BadgeDefinition[];
}

export interface GitHubMetadata {
  valid: boolean; url: string; owner?: string; repo?: string;
  full_name?: string; kind?: "pull_request" | "issue" | "commit" | "branch" | "repo";
  number_or_sha?: string | null; title?: string | null; status?: string | null;
  stars?: number; language?: string;
}

export type PositionKind = "SIG_LEAD" | "SIG_CO_LEAD" | "VICE_CHAIR" | "SECRETARY" | "TREASURER" | "WEBMASTER";
export interface PositionRequest {
  id: string; user_id: string; full_name: string; email: string; roll_number: string | null; position: PositionKind; label: string;
  sig_id: string | null; sig_name: string | null; reason: string; status: MembershipStatus; requested_at: string;
  decision_note: string | null; current_holders?: string[]; seat_full?: boolean;
}
export interface OpenPositions {
  club: { position: PositionKind; label: string; capacity: number | null; holders: string[] }[];
  sigs: { sig_id: string; sig_name: string; lead: string | null; co_lead: string | null; is_my_sig: boolean }[];
}

export interface DailyStandup {
  id: string;
  user_id: string;
  user_name?: string | null;
  user_email?: string | null;
  avatar_url?: string | null;
  standup_date: string;
  tasks_summary: string;
  is_blocked: boolean;
  blockers?: string | null;
  hours_spent?: number | null;
  created_at: string;
  updated_at: string;
}

export interface StandupTodayResponse {
  today: string;
  is_club_active: boolean;
  inactive_reason?: string | null;
  standup: DailyStandup | null;
  streak: number;
  total_standups: number;
}

export interface StandupsFeedResponse {
  date: string;
  is_club_active: boolean;
  inactive_reason?: string | null;
  total_members: number;
  submitted_count: number;
  pending_count: number;
  blocked_count: number;
  submissions: DailyStandup[];
  pending_members: { id: string; full_name: string; email: string; avatar_url?: string | null }[];
}

export interface ClubScheduleDay {
  id: string;
  date: string;
  is_active: boolean;
  reason?: string | null;
  created_by?: string | null;
  creator_name?: string | null;
  created_at: string;
}

export interface PersonalTodo {
  id: string;
  user_id: string;
  title: string;
  tag: string;
  priority: Priority;
  completed: boolean;
  due_date?: string | null;
  task_id?: string | null;
  created_at: string;
  completed_at?: string | null;
}

export interface MonthlyReport {
  month: string;
  scope_name: string;
  sig_id?: string | null;
  generated_at: string;
  period: { start: string; end: string; days_in_month: number };
  summary: {
    total_members: number;
    total_standups: number;
    avg_standups_per_member: number;
    total_hours_logged: number;
    tasks_completed: number;
    on_time_rate: number;
    submissions_count: number;
    approved_submissions: number;
    github_contributions: number;
    blockers_raised: number;
  };
  top_performers: {
    id: string;
    full_name: string;
    email: string;
    roll_number?: string | null;
    standups_count: number;
    tasks_completed: number;
    estimated_xp: number;
    active_blockers: number;
  }[];
  roster_breakdown: {
    id: string;
    full_name: string;
    email: string;
    roll_number?: string | null;
    standups_count: number;
    tasks_completed: number;
    estimated_xp: number;
    active_blockers: number;
  }[];
}

export interface PublicPortfolio {
  id: string;
  full_name: string;
  roll_number?: string | null;
  semester?: number | null;
  global_role: GlobalRole;
  avatar_url?: string | null;
  github_login?: string | null;
  bio?: string | null;
  linkedin_url?: string | null;
  skills: string[];
  sigs: { id: string; name: string; role: SigRole; domain: string }[];
  stats: {
    xp: number;
    rank?: number | null;
    tasks_completed: number;
    approved_submissions: number;
    total_standups: number;
  };
  badges: BadgeDefinition[];
  projects_and_tasks: {
    id: string;
    title: string;
    description: string;
    category: string;
    tags: string[];
    completed_at?: string | null;
    sig_name?: string | null;
  }[];
  verified_proofs: {
    id: string;
    proof_url: string;
    note: string;
    created_at: string;
  }[];
}

