import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { scoreState } from '../score';
import { ScoreBadge } from './ScoreBadge';

describe('score states', () => {
  it('tells not scored from rejected by a knockout', () => {
    expect(scoreState(false, null)).toEqual({ kind: 'unscored' });
    expect(scoreState(true, null)).toEqual({ kind: 'rejected' });
  });

  it.each([
    [100, 'good'],
    [70, 'good'],
    [69, 'mid'],
    [40, 'mid'],
    [39, 'low'],
    [0, 'low'],
  ] as const)('score %i is %s', (value, level) => {
    expect(scoreState(true, value)).toEqual({ kind: 'scored', value, level });
  });
});

describe('ScoreBadge', () => {
  it('shows the number of a scored job, coloured by level', () => {
    const { container } = render(<ScoreBadge scored score={85} />);
    expect(screen.getByText('85')).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('badge-good');
  });

  it('shows – for a job that was not scored', () => {
    render(<ScoreBadge scored={false} score={null} />);
    expect(screen.getByText('–')).toBeInTheDocument();
  });

  it('shows ✗ for a job rejected by a knockout', () => {
    render(<ScoreBadge scored score={null} />);
    expect(screen.getByText('✗')).toBeInTheDocument();
  });
});
