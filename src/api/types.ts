// Contract of the jobfinder MCP server. Keep in sync with the server: if it changes, the change
// is made in jobfinder first. Dates are ISO 8601 strings, null when missing.

export type SortOrder = 'score' | 'published';

export interface JobSummary {
  /** "ats:slug:id", the key of a job. */
  uid: string;
  title: string | null;
  company: string;
  location: string | null;
  /** The offer; open it only if it is http(s). */
  url: string | null;
  published_at: string | null;
  /** When jobfinder first stored it. */
  found_at: string | null;
  scored: boolean;
  /** 0-100; null when not scored OR rejected by a knockout (told apart by `scored`). */
  score: number | null;
  liked: boolean;
  applied: boolean;
  /** No longer listed by its company. */
  expired: boolean;
  /** Passage of the description around the first `text` word found. */
  excerpt: string | null;
}

/** `total` counts every page. */
export interface JobPage {
  total: number;
  offset: number;
  jobs: JobSummary[];
}

export interface CriterionScore {
  score: number | null;
  justification: string | null;
}

export interface KnockoutResult {
  triggered: boolean;
  justification: string | null;
}

/** The stored score without its `meta` and `value`. Loosely typed: any key may be missing. */
export interface ScoreDetails {
  criteria: Record<string, CriterionScore>;
  knockouts: Record<string, KnockoutResult>;
}

export interface JobDetail {
  uid: string;
  ats: string;
  company: string;
  company_slug: string;
  title: string | null;
  location: string | null;
  url: string | null;
  published_at: string | null;
  updated_at: string | null;
  /** Markdown, untrusted. */
  description_md: string | null;
  /** What the job board sent with no field of its own. Untrusted; not shown by the view. */
  extra: Record<string, unknown>;
  found_at: string | null;
  /** A date means the mark is set. */
  liked_at: string | null;
  applied_at: string | null;
  expired_at: string | null;
  score: number | null;
  /** null when not scored. */
  score_details: ScoreDetails | null;
  /** "agent", else the LLM asked. */
  scored_by: string | null;
  model_used: string | null;
}

/** Arguments of `list_jobs` that the view uses. A filter left out does not filter. */
export interface ListJobsArgs {
  uids?: string[];
  q?: string;
  liked?: boolean;
  applied?: boolean;
  scored?: boolean;
  sort?: SortOrder;
  limit?: number;
  offset?: number;
}

/** What the agent passed to `show_jobs`, as far as the view prefills from it. */
export interface ToolInput {
  q?: string;
  sort?: SortOrder;
  liked?: boolean;
  applied?: boolean;
  /** Only `false` is meaningful: "not scored". */
  scored?: boolean;
  uids?: string[];
}
