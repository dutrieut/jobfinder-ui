import type { ReactNode } from 'react';
import { parseMarkdown, type Block, type Inline } from './parse';

interface MarkdownProps {
  source: string;
  /** Called when the user activates a link; the link is always http(s). */
  onOpenLink: (url: string) => void;
}

/** Renders Markdown as React elements: text is escaped by React, never injected as HTML. */
export function Markdown({ source, onOpenLink }: MarkdownProps) {
  const renderInline = (nodes: Inline[]): ReactNode =>
    nodes.map((node, i) => {
      switch (node.type) {
        case 'text':
          return node.text;
        case 'code':
          return <code key={i}>{node.text}</code>;
        case 'strong':
          return <strong key={i}>{renderInline(node.children)}</strong>;
        case 'em':
          return <em key={i}>{renderInline(node.children)}</em>;
        case 'link':
          return (
            <a
              key={i}
              href={node.href}
              rel="noopener noreferrer"
              onClick={(event) => {
                event.preventDefault();
                onOpenLink(node.href);
              }}
            >
              {renderInline(node.children)}
            </a>
          );
      }
    });

  const renderBlock = (block: Block, i: number): ReactNode => {
    switch (block.type) {
      case 'heading': {
        // The job title is the h2 of the pane: description headings start below it.
        const Tag = `h${Math.min(block.level + 2, 6)}` as 'h3' | 'h4' | 'h5' | 'h6';
        return <Tag key={i}>{renderInline(block.children)}</Tag>;
      }
      case 'paragraph':
        return <p key={i}>{renderInline(block.children)}</p>;
      case 'list': {
        const Tag = block.ordered ? 'ol' : 'ul';
        return (
          <Tag key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{renderInline(item)}</li>
            ))}
          </Tag>
        );
      }
      case 'code':
        return (
          <pre key={i}>
            <code>{block.text}</code>
          </pre>
        );
      case 'quote':
        return <blockquote key={i}>{renderInline(block.children)}</blockquote>;
      case 'rule':
        return <hr key={i} />;
    }
  };

  return <div className="markdown">{parseMarkdown(source).map(renderBlock)}</div>;
}
