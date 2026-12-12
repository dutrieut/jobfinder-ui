import { useCallback, useRef, useState } from 'react';
import type { JobDetail, JobSummary } from '../api/types';
import type { HostApi } from '../host';
import { describeJobForModel } from '../modelContext';

export type DetailState =
  | { status: 'idle' }
  | { status: 'loading'; uid: string }
  | { status: 'error'; uid: string; message: string }
  | {
      status: 'ready';
      detail: JobDetail;
      liked: boolean;
      applied: boolean;
      busy: boolean;
      actionError: string | null;
    };

type DetailHost = Pick<HostApi, 'getJob' | 'setLiked' | 'setApplied' | 'updateModelContext'>;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useJobDetail(host: DetailHost, onJobUpdated: (job: JobSummary) => void) {
  const [state, setState] = useState<DetailState>({ status: 'idle' });
  // The job the user picked last: an answer for another one is ignored.
  const selected = useRef<string | null>(null);

  const select = useCallback(
    async (uid: string) => {
      selected.current = uid;
      setState({ status: 'loading', uid });
      try {
        const detail = await host.getJob(uid);
        if (selected.current !== uid) return;
        setState({
          status: 'ready',
          detail,
          liked: detail.liked_at !== null,
          applied: detail.applied_at !== null,
          busy: false,
          actionError: null,
        });
        void host.updateModelContext(describeJobForModel(detail));
      } catch (error) {
        if (selected.current !== uid) return;
        setState({ status: 'error', uid, message: messageOf(error) });
      }
    },
    [host],
  );

  const toggle = useCallback(
    async (mark: 'liked' | 'applied') => {
      if (state.status !== 'ready' || state.busy) return;
      const uid = state.detail.uid;
      setState({ ...state, busy: true, actionError: null });
      try {
        const job =
          mark === 'liked'
            ? await host.setLiked(uid, !state.liked)
            : await host.setApplied(uid, !state.applied);
        onJobUpdated(job);
        setState((s) =>
          s.status === 'ready' && s.detail.uid === uid
            ? { ...s, liked: job.liked, applied: job.applied, busy: false }
            : s,
        );
      } catch (error) {
        setState((s) =>
          s.status === 'ready' && s.detail.uid === uid
            ? { ...s, busy: false, actionError: messageOf(error) }
            : s,
        );
      }
    },
    [host, onJobUpdated, state],
  );

  return {
    state,
    select,
    toggleLiked: () => toggle('liked'),
    toggleApplied: () => toggle('applied'),
  };
}
