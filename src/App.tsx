import { useCallback, useEffect, useState } from 'react';
import { JobDetailPane } from './components/JobDetailPane';
import { JobList } from './components/JobList';
import type { HostApi } from './host';
import { useJobDetail } from './hooks/useJobDetail';
import { useJobList } from './hooks/useJobList';
import { useSizeReporting } from './hooks/useSizeReporting';
import { strings } from './strings';
import { applyHostContext } from './theme';

/** How long the host may take to answer `ui/initialize` before we say how to open the view. */
export const NO_HOST_DELAY_MS = 2000;

type Connection = 'connecting' | 'ready' | 'no-host';

export function App({ host }: { host: HostApi }) {
  const [connection, setConnection] = useState<Connection>('connecting');
  const list = useJobList(host);
  const detail = useJobDetail(host, list.updateRow);
  useSizeReporting(host);

  const { applyToolInput, applyToolResult } = list;
  useEffect(() => {
    // Subscribe before initializing so that no early notification is missed.
    const unsubscribe = [
      host.onToolInput(applyToolInput),
      host.onToolResult(applyToolResult),
      host.onHostContextChanged(applyHostContext),
    ];
    const timer = setTimeout(() => {
      setConnection((c) => (c === 'connecting' ? 'no-host' : c));
    }, NO_HOST_DELAY_MS);
    host
      .initialize()
      .then((context) => {
        if (context) applyHostContext(context);
        setConnection('ready');
      })
      .catch(() => {
        setConnection('no-host');
      })
      .finally(() => {
        clearTimeout(timer);
      });
    return () => {
      clearTimeout(timer);
      unsubscribe.forEach((off) => {
        off();
      });
    };
  }, [host, applyToolInput, applyToolResult]);

  const openLink = useCallback(
    (url: string) => {
      // The host opens links; if it cannot, fall back to the browser (it may be blocked).
      host.openLink(url).catch(() => {
        window.open(url, '_blank', 'noopener,noreferrer');
      });
    },
    [host],
  );

  if (connection === 'no-host') {
    return (
      <p className="notice" role="status">
        {strings.noHost}
      </p>
    );
  }

  const selectedUid =
    detail.state.status === 'ready'
      ? detail.state.detail.uid
      : detail.state.status === 'idle'
        ? null
        : detail.state.uid;

  return (
    <main className="app">
      <JobList
        filters={list.filters}
        jobs={list.jobs}
        total={list.total}
        loading={list.loading}
        loadingMore={list.loadingMore}
        error={list.error}
        selectedUid={selectedUid}
        onQueryChange={list.setQuery}
        onModeChange={list.setMode}
        onSortChange={list.setSort}
        onClearUids={list.clearUids}
        onSelect={(uid) => void detail.select(uid)}
        onMore={() => void list.loadMore()}
      />
      <JobDetailPane
        state={detail.state}
        onToggleLiked={() => void detail.toggleLiked()}
        onToggleApplied={() => void detail.toggleApplied()}
        onOpenLink={openLink}
      />
    </main>
  );
}
