// Narrowing of untrusted data (from the host) into the contract types. Strict on the keys that
// identify a job, lenient on everything else: a missing key must not break the view.
import type {
  CriterionScore,
  JobDetail,
  JobPage,
  JobSummary,
  KnockoutResult,
  ScoreDetails,
  SortOrder,
  ToolInput,
} from './types';

export class ParseError extends Error {}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function requireRecord(value: unknown, what: string): Record<string, unknown> {
  if (!isRecord(value)) throw new ParseError(`Unexpected ${what} from the server`);
  return value;
}

function requireString(value: unknown, what: string): string {
  if (typeof value !== 'string' || value === '') throw new ParseError(`Missing ${what}`);
  return value;
}

export function parseJobSummary(value: unknown): JobSummary {
  const o = requireRecord(value, 'job');
  return {
    uid: requireString(o.uid, 'job uid'),
    title: str(o.title),
    company: str(o.company) ?? '',
    location: str(o.location),
    url: str(o.url),
    published_at: str(o.published_at),
    found_at: str(o.found_at),
    scored: o.scored === true,
    score: num(o.score),
    liked: o.liked === true,
    applied: o.applied === true,
    expired: o.expired === true,
    excerpt: str(o.excerpt),
  };
}

export function parseJobPage(value: unknown): JobPage {
  const o = requireRecord(value, 'job page');
  if (!Array.isArray(o.jobs)) throw new ParseError('Unexpected job page from the server');
  const jobs = (o.jobs as unknown[]).map(parseJobSummary);
  return { total: num(o.total) ?? jobs.length, offset: num(o.offset) ?? 0, jobs };
}

function parseRecordOf<T>(value: unknown, parseItem: (v: unknown) => T): Record<string, T> {
  const out: Record<string, T> = {};
  if (!isRecord(value)) return out;
  for (const [key, item] of Object.entries(value)) out[key] = parseItem(item);
  return out;
}

function parseCriterion(value: unknown): CriterionScore {
  const o = isRecord(value) ? value : {};
  return { score: num(o.score), justification: str(o.justification) };
}

function parseKnockout(value: unknown): KnockoutResult {
  const o = isRecord(value) ? value : {};
  return { triggered: o.triggered === true, justification: str(o.justification) };
}

function parseScoreDetails(value: unknown): ScoreDetails | null {
  if (!isRecord(value)) return null;
  return {
    criteria: parseRecordOf(value.criteria, parseCriterion),
    knockouts: parseRecordOf(value.knockouts, parseKnockout),
  };
}

export function parseJobDetail(value: unknown): JobDetail {
  const o = requireRecord(value, 'job');
  return {
    uid: requireString(o.uid, 'job uid'),
    ats: str(o.ats) ?? '',
    company: str(o.company) ?? '',
    company_slug: str(o.company_slug) ?? '',
    title: str(o.title),
    location: str(o.location),
    url: str(o.url),
    published_at: str(o.published_at),
    updated_at: str(o.updated_at),
    description_md: str(o.description_md),
    extra: isRecord(o.extra) ? o.extra : {},
    found_at: str(o.found_at),
    liked_at: str(o.liked_at),
    applied_at: str(o.applied_at),
    expired_at: str(o.expired_at),
    score: num(o.score),
    score_details: parseScoreDetails(o.score_details),
    scored_by: str(o.scored_by),
    model_used: str(o.model_used),
  };
}

export function parseToolInput(value: unknown): ToolInput {
  const o = isRecord(value) ? value : {};
  const input: ToolInput = {};
  if (typeof o.q === 'string') input.q = o.q;
  if (o.sort === 'score' || o.sort === 'published') input.sort = o.sort satisfies SortOrder;
  if (typeof o.liked === 'boolean') input.liked = o.liked;
  if (typeof o.applied === 'boolean') input.applied = o.applied;
  if (typeof o.scored === 'boolean') input.scored = o.scored;
  if (Array.isArray(o.uids)) {
    input.uids = (o.uids as unknown[]).filter((u): u is string => typeof u === 'string');
  }
  return input;
}
