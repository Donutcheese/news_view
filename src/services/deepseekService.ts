import { Article } from '../types/models';

export type DeepSeekModel = 'deepseek-chat' | 'deepseek-reasoner';

export interface DeepSeekUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface DeepSeekBalanceInfo {
  currency: string;
  total_balance: string;
  granted_balance: string;
  topped_up_balance: string;
}

export interface DeepSeekBalanceResponse {
  is_available: boolean;
  balance_infos: DeepSeekBalanceInfo[];
}

export interface DeepSeekMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  usage?: DeepSeekUsage;
  kind?: 'translate' | 'explain' | 'qa';
  createdAt: string;
}

interface StreamDelta {
  content?: string;
  reasoning_content?: string;
}

interface StreamChunk {
  choices?: Array<{ delta?: StreamDelta }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: { message?: string };
}

const MAX_CONTEXT_CHARS = 12000;

export function buildArticleSystemPrompt(
  article: Article,
  sourceTitle: string,
  fullContentMarkdown?: string | null
): string {
  const hasFull = Boolean(fullContentMarkdown && fullContentMarkdown.trim().length > 0);
  const bodyText = hasFull
    ? fullContentMarkdown!.trim().slice(0, MAX_CONTEXT_CHARS)
    : article.summary || '（RSS 未提供正文摘要，请结合标题与背景客观说明）';
  const truncatedNote =
    hasFull && fullContentMarkdown!.length > MAX_CONTEXT_CHARS
      ? '\n（注：原文较长，以上为前段正文节选）'
      : '';

  return [
    '你是一位严谨、简洁的技术与资讯阅读助手，服务于中文读者。',
    '排版要求：',
    '1. 使用清晰的 Markdown 结构回答，避免空洞寒暄和模板化套话。',
    '2. 凡涉及数学公式、物理量关系或推导，统一使用 LaTeX 语法（行内 `$...$`，独立公式 `$$...$$`）。',
    '3. 凡涉及代码、命令或伪代码，使用带语言标识的代码块（如 ```python、```ts、```bash）。',
    '',
    '当前文章上下文：',
    `- 标题：${article.title}`,
    `- 来源：${sourceTitle}`,
    `- 原文链接：${article.link || '无'}`,
    `- 内容来源：${hasFull ? '已提取原文正文' : 'RSS 摘要节选'}`,
    '',
    bodyText + truncatedNote,
  ].join('\n');
}

export const TRANSLATE_PROMPT =
  '请将上述文章的标题与正文/摘要准确、自然地翻译为简体中文。保留专有名词、缩略语、公式与代码原意，排版清晰易读。';

export const EXPLAIN_PROMPT =
  '请结合这篇文章进行深度梳理与解释：1) 一句话概括核心结论；2) 分点拆解关键背景、术语或工程/逻辑含义（如有数学公式请用 LaTeX 表达，如有技术实现或代码逻辑请用简洁代码块辅助说明）；3) 这篇文章对读者有哪些实际启发或值得继续关注的问题。';

export function formatBalanceCurrency(currency: string): string {
  if (currency === 'CNY') return '¥';
  if (currency === 'USD') return '$';
  return `${currency} `;
}

export async function fetchDeepSeekBalance(
  apiKey: string
): Promise<DeepSeekBalanceResponse> {
  const headers: Record<string, string> = {};
  if (apiKey.trim()) {
    headers['x-deepseek-api-key'] = apiKey.trim();
  }

  const response = await fetch('/api/deepseek/balance', { headers });
  if (!response.ok) {
    let errorMsg = `查询余额失败 (HTTP ${response.status})`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) errorMsg = data.error;
    } catch {
      // Keep fallback message
    }
    throw new Error(errorMsg);
  }

  return (await response.json()) as DeepSeekBalanceResponse;
}

export async function streamDeepSeekChat(params: {
  apiKey: string;
  model: DeepSeekModel;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  signal: AbortSignal;
  onUpdate: (partial: { content: string; reasoning: string }) => void;
}): Promise<{ content: string; reasoning: string; usage?: DeepSeekUsage }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.apiKey.trim()) {
    headers['x-deepseek-api-key'] = params.apiKey.trim();
  }

  const response = await fetch('/api/deepseek', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      stream: true,
    }),
  });

  if (!response.ok) {
    let errorMsg = `请求失败 (HTTP ${response.status})`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) errorMsg = data.error;
    } catch {
      // Keep HTTP error fallback
    }
    throw new Error(errorMsg);
  }

  if (!response.body) {
    throw new Error('未收到流式响应内容');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let reasoning = '';
  let usage: DeepSeekUsage | undefined;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;

      try {
        const parsed = JSON.parse(dataStr) as StreamChunk;
        if (parsed.error?.message) {
          throw new Error(parsed.error.message);
        }
        const delta = parsed.choices?.[0]?.delta;
        if (delta?.reasoning_content) {
          reasoning += delta.reasoning_content;
        }
        if (delta?.content) {
          content += delta.content;
        }
        if (parsed.usage && typeof parsed.usage.total_tokens === 'number') {
          usage = {
            promptTokens: parsed.usage.prompt_tokens ?? 0,
            completionTokens: parsed.usage.completion_tokens ?? 0,
            totalTokens: parsed.usage.total_tokens,
          };
        }
        params.onUpdate({ content, reasoning });
      } catch (err) {
        if (err instanceof SyntaxError) continue;
        throw err;
      }
    }
  }

  return { content, reasoning, usage };
}

export async function checkServerDeepSeekStatus(): Promise<boolean> {
  try {
    const r = await fetch('/api/deepseek/status');
    if (!r.ok) return false;
    const data = (await r.json()) as { serverKeyConfigured?: boolean };
    return Boolean(data.serverKeyConfigured);
  } catch {
    return false;
  }
}
