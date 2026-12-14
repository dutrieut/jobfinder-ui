import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Markdown } from './Markdown';
import { parseMarkdown } from './parse';

function renderMd(source: string, onOpenLink = vi.fn()) {
  const view = render(<Markdown source={source} onOpenLink={onOpenLink} />);
  return { ...view, onOpenLink };
}

describe('Markdown rendering', () => {
  it('keeps a <script> tag as text', () => {
    const { container } = renderMd('<script>alert(1)</script>');
    expect(container.querySelector('script')).toBeNull();
    expect(container).toHaveTextContent('<script>alert(1)</script>');
  });

  it('keeps an onerror= attribute as text', () => {
    const { container } = renderMd('<img src=x onerror=alert(1)>');
    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('<img src=x onerror=alert(1)>');
  });

  it('keeps HTML inside emphasis and code as text', () => {
    const { container } = renderMd('**<b onclick=x()>bold</b>** and `<i>`');
    expect(container.querySelector('b, i')).toBeNull();
  });

  it.each([
    '[click](javascript:alert(1))',
    '[click](JaVaScRiPt:alert(1))',
    '[click](data:text/html,<script>alert(1)</script>)',
    '[click](vbscript:x)',
    '[click](//evil.example/path)',
    '[click](/relative)',
  ])('does not make a link of %s', (source) => {
    const { container } = renderMd(source);
    expect(container.querySelector('a')).toBeNull();
    expect(container).toHaveTextContent('click');
  });

  it('makes a link of an http(s) URL and opens it through the host', async () => {
    const { onOpenLink } = renderMd('See [the site](https://example.com/a_(b)).');
    const link = screen.getByRole('link', { name: 'the site' });
    expect(link).toHaveAttribute('href', 'https://example.com/a_(b)');
    await userEvent.click(link);
    expect(onOpenLink).toHaveBeenCalledWith('https://example.com/a_(b)');
  });

  it('renders headings, lists, emphasis and code', () => {
    renderMd(
      '# Title\n\n- one\n- two\n\n1. first\n2. second\n\n**b** *i* `c`\n\n```\ncode <x>\n```',
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Title' })).toBeInTheDocument();
    expect(screen.getAllByRole('list')).toHaveLength(2);
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByText('b').tagName).toBe('STRONG');
    expect(screen.getByText('i').tagName).toBe('EM');
    expect(screen.getByText('code <x>').closest('pre')).not.toBeNull();
  });

  it('does not treat snake_case as emphasis', () => {
    const { container } = renderMd('use my_variable_name here');
    expect(container.querySelector('em')).toBeNull();
    expect(container).toHaveTextContent('my_variable_name');
  });

  it('survives unbalanced and hostile input without throwing', () => {
    const nasty = ['[', '[a](', '[a](b', '**', '*', '`', '```', '\\', '[[[[[[', '((((('];
    for (const source of nasty) expect(() => parseMarkdown(source)).not.toThrow();
  });
});
