import type { JobDetail } from '../api/types';
import { formatDate } from '../format';
import type { DetailState } from '../hooks/useJobDetail';
import { Markdown } from '../markdown/Markdown';
import { scoreState } from '../score';
import { strings } from '../strings';
import { isHttpUrl } from '../url';
import { ScoreBadge } from './ScoreBadge';

interface JobDetailPaneProps {
  state: DetailState;
  onToggleLiked: () => void;
  onToggleApplied: () => void;
  onOpenLink: (url: string) => void;
}

const NOT_STORED = /no stored job/i;

export function JobDetailPane({
  state,
  onToggleLiked,
  onToggleApplied,
  onOpenLink,
}: JobDetailPaneProps) {
  return (
    <section className="pane detail-pane" aria-label={strings.jobDetail}>
      <div className="scroll">{renderBody()}</div>
    </section>
  );

  function renderBody() {
    switch (state.status) {
      case 'idle':
        return <p className="empty">{strings.selectJob}</p>;
      case 'loading':
        return <p className="empty">{strings.loading}</p>;
      case 'error':
        return (
          <p className="error" role="alert">
            {NOT_STORED.test(state.message)
              ? strings.jobGone
              : `${strings.detailError}: ${state.message}`}
          </p>
        );
      case 'ready':
        return (
          <Detail
            detail={state.detail}
            liked={state.liked}
            applied={state.applied}
            busy={state.busy}
            actionError={state.actionError}
            onToggleLiked={onToggleLiked}
            onToggleApplied={onToggleApplied}
            onOpenLink={onOpenLink}
          />
        );
    }
  }
}

interface DetailProps {
  detail: JobDetail;
  liked: boolean;
  applied: boolean;
  busy: boolean;
  actionError: string | null;
  onToggleLiked: () => void;
  onToggleApplied: () => void;
  onOpenLink: (url: string) => void;
}

function Detail({
  detail,
  liked,
  applied,
  busy,
  actionError,
  onToggleLiked,
  onToggleApplied,
  onOpenLink,
}: DetailProps) {
  const scored = detail.score_details !== null;
  const state = scoreState(scored, detail.score);
  const published = formatDate(detail.published_at);
  const found = formatDate(detail.found_at);
  const offer = isHttpUrl(detail.url) ? detail.url : null;
  const dates = [
    published && `${strings.published} ${published}`,
    found && `${strings.found} ${found}`,
  ].filter((part) => part);

  return (
    <article>
      <h2>{detail.title ?? strings.untitled}</h2>
      <p className="meta">
        {[detail.company, detail.location, ...dates].filter((part) => part).join(' · ')}
      </p>

      <div className="actions">
        <button type="button" aria-pressed={liked} disabled={busy} onClick={onToggleLiked}>
          {strings.like}
        </button>
        <button type="button" aria-pressed={applied} disabled={busy} onClick={onToggleApplied}>
          {strings.applyMark}
        </button>
        {offer && (
          <button
            type="button"
            onClick={() => {
              onOpenLink(offer);
            }}
          >
            {strings.openOffer}
          </button>
        )}
      </div>
      {actionError !== null && (
        <p className="error" role="alert">
          {strings.actionError}: {actionError}
        </p>
      )}

      <p className="score">
        <ScoreBadge scored={scored} score={detail.score} />
        <span>
          {strings.scoreLabel}:{' '}
          {state.kind === 'scored'
            ? strings.scoreOutOf(state.value)
            : state.kind === 'rejected'
              ? strings.rejected
              : strings.notScored}
        </span>
      </p>

      {detail.description_md ? (
        <Markdown source={detail.description_md} onOpenLink={onOpenLink} />
      ) : (
        <p className="empty">{strings.noDescription}</p>
      )}

      <p className="uid">{detail.uid}</p>
    </article>
  );
}
