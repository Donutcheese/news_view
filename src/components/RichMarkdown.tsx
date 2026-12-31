import React, { memo, useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import { Check, Copy } from 'lucide-react';
import { safeExternalUrl } from '../core/htmlSummary';

/**
 * Convert \[...\] and \(...\) delimiters (commonly emitted by DeepSeek) to $$...$$ and $...$
 * while preserving fenced and inline code blocks untouched.
 */
function normalizeMathDelimiters(markdown: string): string {
  const codePattern = /(```[\s\S]*?```|`[^`\n]+`)/g;
  return markdown
    .split(codePattern)
    .map((segment, idx) => {
      if (idx % 2 === 1) return segment;
      return segment
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, expr: string) => `\n$$\n${expr.trim()}\n$$\n`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_m, expr: string) => `$${expr.trim()}$`);
    })
    .join('');
}

function extractText(node: React.ReactNode): string {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

const CodeBlock: React.FC<{
  language: string;
  rawCode: string;
  children: React.ReactNode;
}> = ({ language, rawCode, children }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode.replace(/\n$/, ''));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="code-block-shell my-4 rounded-2xl overflow-hidden border border-slate-900/10 dark:border-white/10">
      <div className="code-block-header flex items-center justify-between px-4 py-2 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-900/[0.06] dark:border-white/[0.08]">
        <span className="font-mono lowercase select-none">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-slate-900/5 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>已复制</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>复制</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto p-4 text-[13.5px] leading-relaxed">
        {children}
      </div>
    </div>
  );
};

interface ResilientImageProps {
  src?: string;
  fallbackSrc?: string;
  fallbackClassName?: string;
  fallbackNode?: React.ReactNode;
  alt?: string;
  className?: string;
  eager?: boolean;
  showCaption?: boolean;
  plateFrame?: boolean;
  onImageClick?: (info: { src: string; alt: string }) => void;
}

function isLocalAssetUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  return (
    raw.startsWith('/') ||
    raw.startsWith('data:image/') ||
    raw.startsWith('blob:')
  );
}

/**
 * Resilient native thumbnail loader:
 * 1) Loads direct RSS/paper CDN URL first
 * 2) If hotlink/Referer blocked (onError), retries via /api/image proxy once
 * 3) If absent or still failing, renders fallbackNode (Windows Phone × Liquid Glass tile) or nothing
 */
export const ResilientImage: React.FC<ResilientImageProps> = memo(
  ({
    src,
    fallbackSrc,
    fallbackClassName,
    fallbackNode,
    alt,
    className = '',
    eager = false,
    showCaption = false,
    plateFrame = false,
    onImageClick,
  }) => {
    const isDirectLocal = isLocalAssetUrl(src);
    const validRemote = !isDirectLocal ? safeExternalUrl(src) : null;
    const validLocalFallback = isLocalAssetUrl(fallbackSrc) ? fallbackSrc! : null;
    const hasPrimary = Boolean(isDirectLocal || validRemote);

    const [stage, setStage] = useState<'direct' | 'proxy' | 'fallback' | 'failed'>(() => {
      if (hasPrimary) return 'direct';
      if (validLocalFallback) return 'fallback';
      return 'failed';
    });

    useEffect(() => {
      if (hasPrimary) {
        setStage('direct');
      } else if (validLocalFallback) {
        setStage('fallback');
      } else {
        setStage('failed');
      }
    }, [src, fallbackSrc, hasPrimary, validLocalFallback]);

    if (stage === 'failed') {
      return fallbackNode ? <>{fallbackNode}</> : null;
    }

    let currentSrc: string;
    if (stage === 'direct' && isDirectLocal && src) {
      currentSrc = src;
    } else if (stage === 'direct' && validRemote) {
      currentSrc = validRemote;
    } else if (stage === 'proxy' && validRemote) {
      currentSrc = `/api/image?url=${encodeURIComponent(validRemote)}`;
    } else if (validLocalFallback) {
      currentSrc = validLocalFallback;
    } else {
      return fallbackNode ? <>{fallbackNode}</> : null;
    }

    const handleError = () => {
      if (stage === 'direct' && validRemote) {
        setStage('proxy');
      } else if (stage !== 'fallback' && validLocalFallback) {
        setStage('fallback');
      } else {
        setStage('failed');
      }
    };

    const handleClick = onImageClick
      ? () => onImageClick({ src: currentSrc, alt: (alt ?? '').trim() })
      : undefined;

    const effectiveClass = stage === 'fallback' && fallbackClassName ? fallbackClassName : className;
    const frameClass = plateFrame && stage !== 'fallback' ? 'broadsheet-plate-img' : '';
    const zoomClass = onImageClick && stage !== 'fallback'
      ? 'cursor-zoom-in transition-transform duration-200 hover:scale-[1.006]'
      : '';

    if (!showCaption) {
      return (
        <img
          src={currentSrc}
          alt={alt ?? ''}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy={stage === 'fallback' || isDirectLocal ? undefined : 'no-referrer'}
          onError={handleError}
          onClick={stage !== 'fallback' ? handleClick : undefined}
          className={`${effectiveClass} ${frameClass} ${zoomClass}`.trim()}
        />
      );
    }

    return (
      <figure className="block my-6 break-inside-avoid">
        <img
          src={currentSrc}
          alt={alt ?? ''}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy={stage === 'fallback' || isDirectLocal ? undefined : 'no-referrer'}
          onError={handleError}
          onClick={handleClick}
          className={`${
            className ||
            'w-full max-h-[540px] object-contain rounded-xl bg-slate-900/[0.03] dark:bg-white/[0.04]'
          } ${frameClass} ${zoomClass}`.trim()}
        />
        {alt && alt.trim().length > 0 && (
          <figcaption className="mt-2 pb-2 border-b border-slate-900/[0.07] dark:border-white/[0.08] text-center text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {alt}
          </figcaption>
        )}
      </figure>
    );
  }
);

ResilientImage.displayName = 'ResilientImage';

interface RichMarkdownProps {
  content: string;
  className?: string;
  plateImages?: boolean;
  onImageClick?: (info: { src: string; alt: string }) => void;
}

const BASE_COMPONENTS = {
  a: ({
    href,
    children,
  }: {
    href?: string;
    children?: React.ReactNode;
  }) => {
    const valid = safeExternalUrl(href);
    if (!valid) return <span>{children}</span>;
    return (
      <a href={valid} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
  pre: ({ children }: { children?: React.ReactNode }) => {
    const child = Array.isArray(children) ? children[0] : children;
    let language = '';
    let rawCode = '';
    if (
      React.isValidElement<{ className?: string; children?: React.ReactNode }>(
        child
      )
    ) {
      const match = /language-([\w+-]+)/.exec(child.props.className ?? '');
      if (match) language = match[1];
      rawCode = extractText(child.props.children);
    } else {
      rawCode = extractText(children);
    }
    return (
      <CodeBlock language={language} rawCode={rawCode}>
        <pre className="!m-0 !p-0 !bg-transparent !overflow-visible">
          {children}
        </pre>
      </CodeBlock>
    );
  },
  table: ({ children }: { children?: React.ReactNode }) => (
    <div className="overflow-x-auto my-5">
      <table>{children}</table>
    </div>
  ),
};

const MARKDOWN_COMPONENTS = {
  ...BASE_COMPONENTS,
  img: ({ src, alt }: { src?: string; alt?: string }) => (
    <ResilientImage src={src} alt={alt} showCaption />
  ),
};

const REMARK_PLUGINS = [remarkGfm, remarkMath];
const REHYPE_PLUGINS = [
  [rehypeKatex, { throwOnError: false, strict: false }] as const,
  rehypeHighlight,
];

export const RichMarkdown: React.FC<RichMarkdownProps> = memo(
  ({ content, className = '', plateImages = false, onImageClick }) => {
    const normalized = useMemo(() => normalizeMathDelimiters(content), [content]);

    const components = useMemo(() => {
      if (!plateImages && !onImageClick) return MARKDOWN_COMPONENTS;
      return {
        ...BASE_COMPONENTS,
        img: ({ src, alt }: { src?: string; alt?: string }) => (
          <ResilientImage
            src={src}
            alt={alt}
            showCaption
            plateFrame={plateImages}
            onImageClick={onImageClick}
          />
        ),
      };
    }, [plateImages, onImageClick]);

    return (
      <div className={`markdown-note ${className}`}>
        <ReactMarkdown
          remarkPlugins={REMARK_PLUGINS}
          rehypePlugins={REHYPE_PLUGINS as never}
          components={components}
        >
          {normalized}
        </ReactMarkdown>
      </div>
    );
  }
);

RichMarkdown.displayName = 'RichMarkdown';
