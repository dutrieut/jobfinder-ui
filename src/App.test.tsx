import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { ToolError } from './host';
import { createFakeHost, defer, makeDetail, makeJob, makePage } from './test/fakeHost';

const A = makeJob({ uid: 'a:1', title: 'Job A', score: 90 });
const B = makeJob({ uid: 'b:2', title: 'Job B', score: null, scored: false });
const C = makeJob({ uid: 'c:3', title: 'Job C', score: null, scored: true });

function setup(context = null as Parameters<typeof createFakeHost>[0]) {
  const fake = createFakeHost(context);
  render(<App host={fake.host} />);
  return fake;
}

/** Let promises settle (initialize, requests) without running timers. */
const flush = () => act(() => Promise.resolve());

async function showPage(
  fake: ReturnType<typeof createFakeHost>,
  jobs = [A, B, C],
  total = jobs.length,
) {
  await flush();
  act(() => {
    fake.sendToolResult({ ok: true, page: makePage(jobs, total) });
  });
}

describe('App', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('connection', () => {
    it('asks to open the view from an MCP client when the host does not answer', async () => {
      const fake = createFakeHost();
      fake.host.initialize.mockReturnValue(new Promise(() => undefined));
      render(<App host={fake.host} />);
      expect(screen.queryByText(/Open this view from an MCP client/)).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(2000));
      expect(screen.getByText('Open this view from an MCP client (show_jobs)')).toBeInTheDocument();
    });

    it('works with no hostContext at all', async () => {
      const fake = setup(null);
      await showPage(fake);
      expect(screen.getByRole('button', { name: /Job A/ })).toBeInTheDocument();
      expect(document.documentElement.style.colorScheme).toBe('');
    });

    it('applies the theme and the CSS variables of the host, and their changes', async () => {
      const fake = setup({
        theme: 'dark',
        variables: { '--color-text-primary': 'rgb(1, 2, 3)' },
        fontsCss: '@font-face { font-family: Test; }',
      });
      await flush();
      expect(document.documentElement.style.colorScheme).toBe('dark');
      expect(document.documentElement.style.getPropertyValue('--color-text-primary')).toBe(
        'rgb(1, 2, 3)',
      );
      expect(document.getElementById('host-fonts')).toHaveTextContent('font-family: Test');

      act(() => {
        fake.sendContext({ theme: 'light', variables: {}, fontsCss: null });
      });
      expect(document.documentElement.style.colorScheme).toBe('light');
    });

    it('reports its size after rendering', async () => {
      const fake = setup();
      await showPage(fake);
      expect(fake.host.reportSize).toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('shows the jobs of tool-result with the count', async () => {
      const fake = setup();
      await showPage(fake, [A, B, C], 120);
      expect(screen.getAllByRole('listitem')).toHaveLength(3);
      expect(screen.getByText('3 of 120 jobs')).toBeInTheDocument();
    });

    it('shows the three score states', async () => {
      const fake = setup();
      await showPage(fake);
      expect(within(screen.getByRole('button', { name: /Job A/ })).getByText('90')).toBeVisible();
      expect(within(screen.getByRole('button', { name: /Job B/ })).getByText('–')).toBeVisible();
      expect(within(screen.getByRole('button', { name: /Job C/ })).getByText('✗')).toBeVisible();
    });

    it('shows the marks of a job', async () => {
      const fake = setup();
      await showPage(fake, [makeJob({ liked: true, applied: true, expired: true })]);
      const row = screen.getByRole('button', { name: /Frontend Engineer/ });
      expect(within(row).getByText('Liked')).toBeVisible();
      expect(within(row).getByText('Applied')).toBeVisible();
      expect(within(row).getByText('Expired')).toBeVisible();
    });

    it('shows an error of tool-result in the list header, not an empty screen', async () => {
      const fake = setup();
      await flush();
      act(() => {
        fake.sendToolResult({ ok: false, message: 'database is locked' });
      });
      expect(screen.getByRole('alert')).toHaveTextContent('database is locked');
    });

    it('prefills the controls from tool-input', async () => {
      const fake = setup();
      await flush();
      act(() => {
        fake.sendToolInput({ q: 'rust', sort: 'published', scored: false });
      });
      expect(screen.getByRole('searchbox', { name: 'Search jobs' })).toHaveValue('rust');
      expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('published');
      expect(screen.getByRole('combobox', { name: 'Show' })).toHaveValue('unscored');
      expect(fake.host.listJobs).not.toHaveBeenCalled();
    });

    it('asks the server again when the selector or the sort changes', async () => {
      const fake = setup();
      await showPage(fake);
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'liked');
      expect(fake.host.listJobs).toHaveBeenLastCalledWith(
        expect.objectContaining({ liked: true, offset: 0 }),
      );
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'applied');
      expect(fake.host.listJobs).toHaveBeenLastCalledWith(
        expect.objectContaining({ applied: true }),
      );
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'unscored');
      expect(fake.host.listJobs).toHaveBeenLastCalledWith(
        expect.objectContaining({ scored: false }),
      );
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'published');
      expect(fake.host.listJobs).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'published', scored: false }),
      );
    });

    it('appends the next page with More, using the number of jobs shown as offset', async () => {
      const fake = setup();
      fake.host.listJobs.mockResolvedValue(
        makePage([makeJob({ uid: 'd:4', title: 'Job D' })], 4, 3),
      );
      await showPage(fake, [A, B, C], 4);
      await userEvent.click(screen.getByRole('button', { name: 'More' }));
      expect(fake.host.listJobs).toHaveBeenCalledWith(expect.objectContaining({ offset: 3 }));
      expect(await screen.findByRole('button', { name: /Job D/ })).toBeInTheDocument();
      expect(screen.getAllByRole('listitem')).toHaveLength(4);
      expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
    });
  });

  describe('search', () => {
    it('reloads from offset 0 once, 300 ms after the last keystroke', async () => {
      // The clock must only move when the test moves it: the 299 ms / 1 ms check is exact.
      vi.useFakeTimers({ shouldAdvanceTime: false });
      const fake = setup();
      await showPage(fake);
      const box = screen.getByRole('searchbox', { name: 'Search jobs' });

      fireEvent.change(box, { target: { value: 'r' } });
      await act(() => vi.advanceTimersByTimeAsync(200));
      fireEvent.change(box, { target: { value: 'rust' } });
      await act(() => vi.advanceTimersByTimeAsync(299));
      expect(fake.host.listJobs).not.toHaveBeenCalled();

      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(fake.host.listJobs).toHaveBeenCalledTimes(1);
      expect(fake.host.listJobs).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'rust', offset: 0 }),
      );
    });

    it('keeps only the answer of the latest request', async () => {
      const fake = setup();
      await showPage(fake);
      const slow = defer<ReturnType<typeof makePage>>();
      const fast = defer<ReturnType<typeof makePage>>();
      fake.host.listJobs.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);

      const box = screen.getByRole('searchbox', { name: 'Search jobs' });
      fireEvent.change(box, { target: { value: 'old' } });
      await act(() => vi.advanceTimersByTimeAsync(300));
      fireEvent.change(box, { target: { value: 'new' } });
      await act(() => vi.advanceTimersByTimeAsync(300));
      expect(fake.host.listJobs).toHaveBeenCalledTimes(2);

      // The newest answer arrives first, then the stale one: it must not win.
      await act(async () => {
        fast.resolve(makePage([makeJob({ uid: 'n:1', title: 'Newest result' })]));
        await Promise.resolve();
      });
      await act(async () => {
        slow.resolve(makePage([makeJob({ uid: 'o:1', title: 'Stale result' })]));
        await Promise.resolve();
      });
      expect(screen.getByRole('button', { name: /Newest result/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Stale result/ })).not.toBeInTheDocument();
    });

    it('ignores a stale answer after the host sent a new first page', async () => {
      const fake = setup();
      await showPage(fake);
      const slow = defer<ReturnType<typeof makePage>>();
      fake.host.listJobs.mockReturnValueOnce(slow.promise);
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'liked');
      act(() => {
        fake.sendToolResult({
          ok: true,
          page: makePage([makeJob({ uid: 'f:1', title: 'Fresh' })]),
        });
      });
      await act(async () => {
        slow.resolve(makePage([makeJob({ uid: 'o:1', title: 'Stale result' })]));
        await Promise.resolve();
      });
      expect(screen.getByRole('button', { name: /Fresh/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Stale result/ })).not.toBeInTheDocument();
    });

    it('shows the error of a failed search in the list header', async () => {
      const fake = setup();
      await showPage(fake);
      fake.host.listJobs.mockRejectedValueOnce(new ToolError('storage problem'));
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'liked');
      expect(await screen.findByRole('alert')).toHaveTextContent('storage problem');
    });
  });

  describe('uids mode', () => {
    it('says the jobs were picked by the agent and lets the user show everything', async () => {
      const fake = setup();
      await flush();
      act(() => {
        fake.sendToolInput({ uids: ['a:1', 'b:2'] });
      });
      await showPage(fake, [A, B]);
      expect(screen.getByText('Picked by the agent (2)')).toBeInTheDocument();

      fake.host.listJobs.mockResolvedValueOnce(makePage([A, B, C]));
      await userEvent.click(screen.getByRole('button', { name: 'Show everything' }));
      expect(fake.host.listJobs).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ uids: expect.anything() as unknown }),
      );
      expect(await screen.findByRole('button', { name: /Job C/ })).toBeInTheDocument();
      expect(screen.queryByText(/Picked by the agent/)).not.toBeInTheDocument();
    });

    it('keeps the uids in later searches while the mode is on', async () => {
      const fake = setup();
      await flush();
      act(() => {
        fake.sendToolInput({ uids: ['a:1'] });
      });
      await showPage(fake, [A]);
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'liked');
      expect(fake.host.listJobs).toHaveBeenLastCalledWith(
        expect.objectContaining({ uids: ['a:1'], liked: true }),
      );
    });
  });

  describe('detail', () => {
    it('loads the job on selection and tells the model', async () => {
      const fake = setup();
      fake.host.getJob.mockResolvedValue(makeDetail({ uid: 'a:1', title: 'Job A' }));
      await showPage(fake);

      const row = screen.getByRole('button', { name: /Job A/ });
      await userEvent.click(row);
      expect(await screen.findByRole('heading', { level: 2, name: 'Job A' })).toBeInTheDocument();
      expect(fake.host.getJob).toHaveBeenCalledWith('a:1');
      expect(row).toHaveAttribute('aria-current', 'true');
      expect(screen.getByRole('button', { name: /Job B/ })).not.toHaveAttribute('aria-current');
      expect(fake.host.updateModelContext).toHaveBeenCalledWith(expect.stringContaining('a:1'));
      expect(screen.getByText('a:1', { selector: '.uid' })).toBeInTheDocument();
      expect(screen.getByText('Score: 80/100')).toBeInTheDocument();
      expect(screen.getByText('things').tagName).toBe('STRONG');
    });

    it('shows the status of an unscored and of a rejected job', async () => {
      const fake = setup();
      await showPage(fake);
      fake.host.getJob.mockResolvedValueOnce(
        makeDetail({ uid: 'b:2', score: null, score_details: null }),
      );
      await userEvent.click(screen.getByRole('button', { name: /Job B/ }));
      expect(await screen.findByText('Score: Not scored')).toBeInTheDocument();

      fake.host.getJob.mockResolvedValueOnce(makeDetail({ uid: 'c:3', score: null }));
      await userEvent.click(screen.getByRole('button', { name: /Job C/ }));
      expect(await screen.findByText('Score: Rejected by a knockout')).toBeInTheDocument();
    });

    it('works when the host has no ui/update-model-context', async () => {
      const fake = setup();
      fake.host.updateModelContext.mockResolvedValue(undefined);
      fake.host.getJob.mockResolvedValue(makeDetail({ uid: 'a:1', title: 'Job A' }));
      await showPage(fake);
      await userEvent.click(screen.getByRole('button', { name: /Job A/ }));
      expect(await screen.findByRole('heading', { name: 'Job A' })).toBeInTheDocument();
    });

    it('shows "no stored job" where the detail would be', async () => {
      const fake = setup();
      await showPage(fake);
      fake.host.getJob.mockRejectedValueOnce(new ToolError('no stored job has the uid a:1'));
      await userEvent.click(screen.getByRole('button', { name: /Job A/ }));
      expect(await screen.findByRole('alert')).toHaveTextContent('This job is no longer stored.');
    });

    it('shows any other error of get_job', async () => {
      const fake = setup();
      await showPage(fake);
      fake.host.getJob.mockRejectedValueOnce(new ToolError('storage problem'));
      await userEvent.click(screen.getByRole('button', { name: /Job A/ }));
      expect(await screen.findByRole('alert')).toHaveTextContent('storage problem');
    });

    it('ignores the answer of a job that is no longer the selected one', async () => {
      const fake = setup();
      await showPage(fake);
      const first = defer<ReturnType<typeof makeDetail>>();
      fake.host.getJob
        .mockReturnValueOnce(first.promise)
        .mockResolvedValueOnce(makeDetail({ uid: 'b:2', title: 'Job B detail' }));
      await userEvent.click(screen.getByRole('button', { name: /Job A/ }));
      await userEvent.click(screen.getByRole('button', { name: /Job B/ }));
      expect(await screen.findByRole('heading', { name: 'Job B detail' })).toBeInTheDocument();
      await act(async () => {
        first.resolve(makeDetail({ uid: 'a:1', title: 'Job A detail' }));
        await Promise.resolve();
      });
      expect(screen.getByRole('heading', { name: 'Job B detail' })).toBeInTheDocument();
    });

    it('does not open an offer that is not http(s)', async () => {
      const fake = setup();
      fake.host.getJob.mockResolvedValue(makeDetail({ url: 'javascript:alert(1)' }));
      await showPage(fake);
      await userEvent.click(screen.getByRole('button', { name: /Job A/ }));
      await screen.findByRole('heading', { level: 2 });
      expect(screen.queryByRole('button', { name: 'Open the offer' })).not.toBeInTheDocument();
    });

    it('does not run hostile strings of a job', async () => {
      const fake = setup();
      fake.host.getJob.mockResolvedValue(
        makeDetail({
          title: '<img src=x onerror=alert(1)>',
          description_md: '<script>alert(2)</script> [x](javascript:alert(3))',
        }),
      );
      await showPage(fake);
      await userEvent.click(screen.getByRole('button', { name: /Job A/ }));
      const title = await screen.findByRole('heading', { level: 2 });
      expect(title).toHaveTextContent('<img src=x onerror=alert(1)>');
      expect(document.querySelector('img, script, a')).toBeNull();
    });
  });

  describe('links', () => {
    async function openDetail(fake: ReturnType<typeof createFakeHost>) {
      await showPage(fake);
      await userEvent.click(screen.getByRole('button', { name: /Job A/ }));
      return screen.findByRole('button', { name: 'Open the offer' });
    }

    it('opens the offer through the host', async () => {
      const fake = setup();
      fake.host.getJob.mockResolvedValue(makeDetail({ url: 'https://example.com/offer' }));
      await userEvent.click(await openDetail(fake));
      expect(fake.host.openLink).toHaveBeenCalledWith('https://example.com/offer');
    });

    it('falls back to the browser when the host has no ui/open-link', async () => {
      const fake = setup();
      fake.host.openLink.mockRejectedValue(new Error('Method not found'));
      fake.host.getJob.mockResolvedValue(makeDetail({ url: 'https://example.com/offer' }));
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      await userEvent.click(await openDetail(fake));
      await vi.waitFor(() => {
        expect(open).toHaveBeenCalledWith(
          'https://example.com/offer',
          '_blank',
          'noopener,noreferrer',
        );
      });
      open.mockRestore();
    });
  });

  describe('marks', () => {
    async function openDetail(fake: ReturnType<typeof createFakeHost>) {
      fake.host.getJob.mockResolvedValue(makeDetail({ uid: 'a:1', title: 'Job A' }));
      // The server answers with the job as it is stored, with the mark changed.
      fake.host.setLiked.mockImplementation((_uid, liked) => Promise.resolve({ ...A, liked }));
      fake.host.setApplied.mockImplementation((_uid, applied) =>
        Promise.resolve({ ...A, applied }),
      );
      await showPage(fake);
      await userEvent.click(screen.getByRole('button', { name: /Job A/ }));
      await screen.findByRole('heading', { level: 2, name: 'Job A' });
    }

    it('toggles Like and updates the row and the detail from the answer', async () => {
      const fake = setup();
      await openDetail(fake);
      const like = screen.getByRole('button', { name: 'Like' });
      expect(like).toHaveAttribute('aria-pressed', 'false');

      await userEvent.click(like);
      expect(fake.host.setLiked).toHaveBeenCalledWith('a:1', true);
      await vi.waitFor(() => {
        expect(screen.getByRole('button', { name: 'Like' })).toHaveAttribute(
          'aria-pressed',
          'true',
        );
      });
      expect(
        within(screen.getByRole('button', { name: /Job A/ })).getByText('Liked'),
      ).toBeVisible();

      await userEvent.click(screen.getByRole('button', { name: 'Like' }));
      expect(fake.host.setLiked).toHaveBeenLastCalledWith('a:1', false);
      await vi.waitFor(() => {
        expect(screen.getByRole('button', { name: 'Like' })).toHaveAttribute(
          'aria-pressed',
          'false',
        );
      });
      expect(
        within(screen.getByRole('button', { name: /Job A/ })).queryByText('Liked'),
      ).not.toBeInTheDocument();
    });

    it('toggles Applied', async () => {
      const fake = setup();
      await openDetail(fake);
      await userEvent.click(screen.getByRole('button', { name: 'Applied', pressed: false }));
      expect(fake.host.setApplied).toHaveBeenCalledWith('a:1', true);
      expect(await screen.findByRole('button', { name: 'Applied', pressed: true })).toBeVisible();
    });

    it('starts pressed when the job already carries the mark', async () => {
      const fake = setup();
      fake.host.getJob.mockResolvedValue(
        makeDetail({ uid: 'a:1', title: 'Job A', liked_at: '2026-12-01T10:00:00Z' }),
      );
      await showPage(fake);
      await userEvent.click(screen.getByRole('button', { name: /Job A/ }));
      expect(await screen.findByRole('button', { name: 'Like', pressed: true })).toBeVisible();
    });

    it('shows the error of a failed toggle and keeps the mark', async () => {
      const fake = setup();
      await openDetail(fake);
      fake.host.setLiked.mockRejectedValueOnce(new ToolError('storage problem'));
      await userEvent.click(screen.getByRole('button', { name: 'Like' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('storage problem');
      expect(screen.getByRole('button', { name: 'Like' })).toHaveAttribute('aria-pressed', 'false');
    });
  });
});
