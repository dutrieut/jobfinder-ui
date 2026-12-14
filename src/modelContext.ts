import type { JobDetail } from './api/types';
import { scoreState } from './score';

/** What the model is told about the job the user is looking at, so "this job" means something. */
export function describeJobForModel(job: JobDetail): string {
  const state = scoreState(job.score_details !== null, job.score);
  const score =
    state.kind === 'scored'
      ? `score ${state.value}/100`
      : state.kind === 'rejected'
        ? 'rejected by a knockout'
        : 'not scored';
  const marks = [
    job.liked_at ? 'liked' : null,
    job.applied_at ? 'applied' : null,
    job.expired_at ? 'expired' : null,
  ].filter((m) => m !== null);
  return [
    `The user is looking at the job ${job.uid}:`,
    `"${job.title ?? '(untitled)'}" at ${job.company}`,
    job.location ? `(${job.location})` : null,
    `— ${score}`,
    marks.length > 0 ? `— ${marks.join(', ')}` : null,
  ]
    .filter((part) => part !== null)
    .join(' ');
}
