/**
 * Rule-based HTML stripping and truncation (no LLM), matching lib/core/html_summary.dart.
 */
export function stripHtmlToSummary(raw: string | null | undefined, maxLen = 280): string {
  if (!raw || raw.trim().length === 0) return '';
  let text = '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    text = (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
  } else {
    text = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen)}…`;
}

/**
 * Ensure external article links only allow safe http/https protocols.
 */
export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
