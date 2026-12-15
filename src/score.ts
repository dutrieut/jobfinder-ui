export const GOOD_SCORE = 70;
export const MID_SCORE = 40;

export type ScoreLevel = 'good' | 'mid' | 'low';

/**
 * `score === null` means two different things: never scored, or rejected by a knockout.
 * The caller tells them apart (`scored` in the list, `score_details` in the detail).
 */
export type ScoreState =
  | { kind: 'unscored' }
  | { kind: 'rejected' }
  | { kind: 'scored'; value: number; level: ScoreLevel };

export function scoreLevel(score: number): ScoreLevel {
  if (score >= GOOD_SCORE) return 'good';
  if (score >= MID_SCORE) return 'mid';
  return 'low';
}

export function scoreState(scored: boolean, score: number | null): ScoreState {
  if (score !== null) return { kind: 'scored', value: Math.round(score), level: scoreLevel(score) };
  return scored ? { kind: 'rejected' } : { kind: 'unscored' };
}
