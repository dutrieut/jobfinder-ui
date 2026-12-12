import { useCallback, useEffect, useRef, useState } from 'react';
import type { JobSummary, ListJobsArgs, SortOrder, ToolInput } from '../api/types';
import type { HostApi, JobPageResult } from '../host';

export type FilterMode = 'all' | 'liked' | 'applied' | 'unscored';

export interface Filters {
  q: string;
  mode: FilterMode;
  sort: SortOrder;
  /** The jobs picked by the agent; null shows everything. */
  uids: string[] | null;
}

export interface ListState {
  jobs: JobSummary[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
}

export const PAGE_SIZE = 50;
export const SEARCH_DEBOUNCE_MS = 300;

const INITIAL_FILTERS: Filters = { q: '', mode: 'all', sort: 'score', uids: null };
const INITIAL_STATE: ListState = {
  jobs: [],
  total: 0,
  loading: false,
  loadingMore: false,
  error: null,
};

export function toListArgs(filters: Filters, offset: number): ListJobsArgs {
  const args: ListJobsArgs = { sort: filters.sort, limit: PAGE_SIZE, offset };
  const q = filters.q.trim();
  if (q) args.q = q;
  if (filters.mode === 'liked') args.liked = true;
  if (filters.mode === 'applied') args.applied = true;
  if (filters.mode === 'unscored') args.scored = false;
  if (filters.uids) args.uids = filters.uids;
  return args;
}

function filtersFromToolInput(input: ToolInput): Filters {
  let mode: FilterMode = 'all';
  if (input.liked === true) mode = 'liked';
  else if (input.applied === true) mode = 'applied';
  else if (input.scored === false) mode = 'unscored';
  return {
    q: input.q ?? '',
    mode,
    sort: input.sort ?? 'score',
    uids: input.uids ?? null,
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useJobList(host: Pick<HostApi, 'listJobs'>, debounceMs = SEARCH_DEBOUNCE_MS) {
  const [filters, setFilters] = useState<Filters>(INITIAL_FILTERS);
  const [state, setState] = useState<ListState>(INITIAL_STATE);
  // Every request takes a number; only the latest one may write its result.
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cancelDebounce = useCallback(() => {
    clearTimeout(timer.current);
  }, []);
  useEffect(() => cancelDebounce, [cancelDebounce]);

  const fetchPage = useCallback(
    async (next: Filters, offset: number) => {
      const id = ++latest.current;
      setState((s) =>
        offset === 0
          ? { ...s, loading: true, loadingMore: false, error: null }
          : { ...s, loadingMore: true, error: null },
      );
      try {
        const page = await host.listJobs(toListArgs(next, offset));
        if (id !== latest.current) return;
        setState((s) => {
          const known = new Set(offset === 0 ? [] : s.jobs.map((j) => j.uid));
          const added = page.jobs.filter((j) => !known.has(j.uid));
          return {
            jobs: offset === 0 ? added : [...s.jobs, ...added],
            total: page.total,
            loading: false,
            loadingMore: false,
            error: null,
          };
        });
      } catch (error) {
        if (id !== latest.current) return;
        setState((s) => ({ ...s, loading: false, loadingMore: false, error: messageOf(error) }));
      }
    },
    [host],
  );

  const reload = useCallback(
    (next: Filters) => {
      cancelDebounce();
      setFilters(next);
      void fetchPage(next, 0);
    },
    [cancelDebounce, fetchPage],
  );

  const setQuery = useCallback(
    (q: string) => {
      const next = { ...filters, q };
      setFilters(next);
      cancelDebounce();
      timer.current = setTimeout(() => void fetchPage(next, 0), debounceMs);
    },
    [filters, cancelDebounce, fetchPage, debounceMs],
  );

  const setMode = useCallback(
    (mode: FilterMode) => {
      reload({ ...filters, mode });
    },
    [filters, reload],
  );
  const setSort = useCallback(
    (sort: SortOrder) => {
      reload({ ...filters, sort });
    },
    [filters, reload],
  );
  const clearUids = useCallback(() => {
    reload({ ...filters, uids: null });
  }, [filters, reload]);

  const loadMore = useCallback(
    () => fetchPage(filters, state.jobs.length),
    [fetchPage, filters, state.jobs.length],
  );

  /** `show_jobs` arguments: prefill the controls. The first page comes with `tool-result`. */
  const applyToolInput = useCallback(
    (input: ToolInput) => {
      cancelDebounce();
      setFilters(filtersFromToolInput(input));
    },
    [cancelDebounce],
  );

  /** The first page, sent by the host: replaces the list and invalidates requests in flight. */
  const applyToolResult = useCallback(
    (result: JobPageResult) => {
      cancelDebounce();
      latest.current++;
      setState(
        result.ok
          ? {
              jobs: result.page.jobs,
              total: result.page.total,
              loading: false,
              loadingMore: false,
              error: null,
            }
          : { ...INITIAL_STATE, error: result.message },
      );
    },
    [cancelDebounce],
  );

  /** A mark was changed: update the row from the server's answer. */
  const updateRow = useCallback((job: JobSummary) => {
    setState((s) => ({ ...s, jobs: s.jobs.map((j) => (j.uid === job.uid ? job : j)) }));
  }, []);

  return {
    filters,
    ...state,
    setQuery,
    setMode,
    setSort,
    clearUids,
    loadMore,
    applyToolInput,
    applyToolResult,
    updateRow,
  };
}
