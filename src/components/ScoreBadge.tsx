import { scoreState } from '../score';
import { strings } from '../strings';

interface ScoreBadgeProps {
  scored: boolean;
  score: number | null;
}

/** Three states: scored (coloured number), not scored (–), rejected by a knockout (✗). */
export function ScoreBadge({ scored, score }: ScoreBadgeProps) {
  const state = scoreState(scored, score);
  switch (state.kind) {
    case 'scored':
      return (
        <span className={`badge badge-${state.level}`} title={strings.scoreOutOf(state.value)}>
          {state.value}
        </span>
      );
    case 'rejected':
      return (
        <span className="badge badge-rejected" title={strings.rejected}>
          {strings.scoreBadgeRejected}
        </span>
      );
    case 'unscored':
      return (
        <span className="badge badge-none" title={strings.notScored}>
          {strings.scoreBadgeUnscored}
        </span>
      );
  }
}
