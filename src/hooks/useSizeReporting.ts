import { useEffect, useRef } from 'react';
import type { HostApi } from '../host';

/** Reports the size of the view to the host after each render and whenever the body resizes. */
export function useSizeReporting(host: Pick<HostApi, 'reportSize'>): void {
  const last = useRef('');

  const report = () => {
    const { width, height } = document.body.getBoundingClientRect();
    const key = `${Math.ceil(width)}x${Math.ceil(height)}`;
    if (key === last.current) return;
    last.current = key;
    host.reportSize(Math.ceil(width), Math.ceil(height));
  };

  // After every render.
  useEffect(report);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(report);
    observer.observe(document.body);
    return () => {
      observer.disconnect();
    };
    // `report` only reads refs and the stable host: observing once is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host]);
}
