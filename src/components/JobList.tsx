import type { JobSummary, SortOrder } from '../api/types';
import { formatDate } from '../format';
import type { FilterMode, Filters } from '../hooks/useJobList';
import { strings } from '../strings';
import { ScoreBadge } from './ScoreBadge';

interface JobListProps {
  filters: Filters;
  jobs: JobSummary[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  selectedUid: string | null;
  onQueryChange: (q: string) => void;
  onModeChange: (mode: FilterMode) => void;
  onSortChange: (sort: SortOrder) => void;
  onClearUids: () => void;
  onSelect: (uid: string) => void;
  onMore: () => void;
}

export function JobList({
  filters,
  jobs,
  total,
  loading,
  loadingMore,
  error,
  selectedUid,
  onQueryChange,
  onModeChange,
  onSortChange,
  onClearUids,
  onSelect,
  onMore,
}: JobListProps) {
  return (
    <section className="pane list-pane" aria-label={strings.jobList}>
      <div className="controls">
        <input
          type="search"
          aria-label={strings.searchLabel}
          placeholder={strings.searchPlaceholder}
          value={filters.q}
          onChange={(e) => {
            onQueryChange(e.target.value);
          }}
        />
        <div className="control-row">
          <select
            aria-label={strings.filterLabel}
            value={filters.mode}
            onChange={(e) => {
              onModeChange(e.target.value as FilterMode);
            }}
          >
            <option value="all">{strings.filterAll}</option>
            <option value="liked">{strings.filterLiked}</option>
            <option value="applied">{strings.filterApplied}</option>
            <option value="unscored">{strings.filterUnscored}</option>
          </select>
          <select
            aria-label={strings.sortLabel}
            value={filters.sort}
            onChange={(e) => {
              onSortChange(e.target.value as SortOrder);
            }}
          >
            <option value="score">{strings.sortScore}</option>
            <option value="published">{strings.sortPublished}</option>
          </select>
        </div>
        {filters.uids && (
          <div className="picked">
            <span>{strings.pickedByAgent(filters.uids.length)}</span>
            <button type="button" onClick={onClearUids}>
              {strings.showEverything}
            </button>
          </div>
        )}
        <p className="count" role="status">
          {loading ? strings.loading : strings.count(jobs.length, total)}
        </p>
        {error !== null && (
          <p className="error" role="alert">
            {strings.listError}: {error}
          </p>
        )}
      </div>

      <div className="scroll">
        {jobs.length === 0 && !loading && error === null && (
          <p className="empty">{strings.noJobs}</p>
        )}
        <ul className="jobs">
          {jobs.map((job) => (
            <li key={job.uid}>
              <JobRow
                job={job}
                selected={job.uid === selectedUid}
                onSelect={() => {
                  onSelect(job.uid);
                }}
              />
            </li>
          ))}
        </ul>
        {jobs.length < total && (
          <button type="button" className="more" disabled={loadingMore} onClick={onMore}>
            {loadingMore ? strings.loading : strings.more}
          </button>
        )}
      </div>
    </section>
  );
}

interface JobRowProps {
  job: JobSummary;
  selected: boolean;
  onSelect: () => void;
}

function JobRow({ job, selected, onSelect }: JobRowProps) {
  const date = formatDate(job.published_at ?? job.found_at);
  const meta = [job.company, job.location, date].filter((part) => part).join(' · ');
  return (
    <button
      type="button"
      className={selected ? 'row selected' : 'row'}
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
    >
      <ScoreBadge scored={job.scored} score={job.score} />
      <span className="row-body">
        <span className="row-title">{job.title ?? strings.untitled}</span>
        <span className="row-meta">{meta}</span>
        {job.excerpt && <span className="row-excerpt">{job.excerpt}</span>}
      </span>
      <span className="marks">
        {job.liked && <span className="mark">{strings.liked}</span>}
        {job.applied && <span className="mark">{strings.applied}</span>}
        {job.expired && <span className="mark mark-expired">{strings.expired}</span>}
      </span>
    </button>
  );
}
