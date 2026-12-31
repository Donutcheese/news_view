import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Languages,
  RefreshCw,
  Send,
  Square,
  Trash2,
  BookOpenText,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  DeepSeekMessage,
  DeepSeekModel,
  EXPLAIN_PROMPT,
  TRANSLATE_PROMPT,
  buildArticleSystemPrompt,
  formatBalanceCurrency,
  streamDeepSeekChat,
} from '../services/deepseekService';
import { Article } from '../types/models';
import { RichMarkdown } from './RichMarkdown';

interface DeepSeekPanelProps {
  article: Article;
  sourceTitle: string;
  fullArticleMarkdown?: string | null;
}

export const DeepSeekPanel: React.FC<DeepSeekPanelProps> = ({
  article,
  sourceTitle,
  fullArticleMarkdown,
}) => {
  const {
    version,
    deepseekApiKey,
    setDeepseekApiKey,
    serverDeepseekReady,
    deepseekModel,
    setDeepseekModel,
    deepseekBalance,
    balanceLoading,
    refreshDeepSeekBalance,
    getDeepSeekHistory,
    setDeepSeekHistory,
    saveNote,
  } = useApp();

  const messages = useMemo(
    () => getDeepSeekHistory(article.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [article.id, version]
  );

  const [question, setQuestion] = useState('');
  const [keyDraft, setKeyDraft] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveContent, setLiveContent] = useState('');
  const [liveReasoning, setLiveReasoning] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedReasoning, setExpandedReasoning] = useState<Record<string, boolean>>({});
  const abortRef = useRef<AbortController | null>(null);

  const hasKey = deepseekApiKey.trim().length > 0 || serverDeepseekReady;

  const runPrompt = async (
    userText: string,
    kind: 'translate' | 'explain' | 'qa',
    displayText?: string
  ) => {
    if (streaming) return;
    setError(null);

    const userMsg: DeepSeekMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: displayText ?? userText,
      kind,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setDeepSeekHistory(article.id, nextHistory);
    setStreaming(true);
    setLiveContent('');
    setLiveReasoning('');

    const apiMessages: Array<{
      role: 'system' | 'user' | 'assistant';
      content: string;
    }> = [
      {
        role: 'system',
        content: buildArticleSystemPrompt(article, sourceTitle, fullArticleMarkdown),
      },
      ...messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: 'user', content: userText },
    ];

    const controller = new AbortController();
    abortRef.current = controller;
    let streamedContent = '';
    let streamedReasoning = '';

    try {
      const result = await streamDeepSeekChat({
        apiKey: deepseekApiKey,
        model: deepseekModel,
        messages: apiMessages,
        signal: controller.signal,
        onUpdate: ({ content, reasoning }) => {
          streamedContent = content;
          streamedReasoning = reasoning;
          setLiveContent(content);
          setLiveReasoning(reasoning);
        },
      });

      if (result.content.trim().length > 0) {
        const assistantMsg: DeepSeekMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: result.content,
          reasoning: result.reasoning || undefined,
          usage: result.usage,
          kind,
          createdAt: new Date().toISOString(),
        };
        setDeepSeekHistory(article.id, [...nextHistory, assistantMsg]);
      }
      // Refresh official account balance after each call
      void refreshDeepSeekBalance();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        if (streamedContent.trim().length > 0) {
          const partialMsg: DeepSeekMessage = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: streamedContent,
            reasoning: streamedReasoning || undefined,
            kind,
            createdAt: new Date().toISOString(),
          };
          setDeepSeekHistory(article.id, [...nextHistory, partialMsg]);
        }
      } else {
        setError(err instanceof Error ? err.message : '请求 DeepSeek 失败');
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
      setLiveContent('');
      setLiveReasoning('');
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || streaming) return;
    setQuestion('');
    void runPrompt(trimmed, 'qa');
  };

  const handleSaveInlineKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyDraft.trim();
    if (!trimmed) return;
    setDeepseekApiKey(trimmed);
    setKeyDraft('');
    setError(null);
  };

  const handleSaveToNotes = (msg: DeepSeekMessage) => {
    saveNote(article.id, msg.content);
    setSavedIds((prev) => ({ ...prev, [msg.id]: true }));
    window.setTimeout(() => {
      setSavedIds((prev) => ({ ...prev, [msg.id]: false }));
    }, 2000);
  };

  const handleCopy = async (msg: DeepSeekMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleClear = () => {
    if (streaming) abortRef.current?.abort();
    setDeepSeekHistory(article.id, []);
    setError(null);
  };

  return (
    <section
      aria-labelledby="deepseek-heading"
      className="glass-surface rounded-3xl p-6 sm:p-8 flex flex-col gap-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="deepseek-heading"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            DeepSeek 解读与翻译
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-x-2">
            <span>
              {fullArticleMarkdown
                ? '基于已提取原文正文'
                : '基于 RSS 摘要节选'}
            </span>
            {hasKey && deepseekBalance?.balance_infos?.[0] && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => void refreshDeepSeekBalance()}
                  disabled={balanceLoading}
                  title="刷新 DeepSeek 余额"
                  className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-sky-400 transition-colors"
                >
                  <span>
                    余额{' '}
                    {formatBalanceCurrency(deepseekBalance.balance_infos[0].currency)}
                    {deepseekBalance.balance_infos[0].total_balance}
                  </span>
                  <RefreshCw
                    className={`w-3 h-3 ${balanceLoading ? 'animate-spin' : ''}`}
                  />
                </button>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Model Segmented Selector */}
          <div
            role="group"
            aria-label="选择 DeepSeek 模型"
            className="glass-nav rounded-full p-0.5 inline-flex items-center h-8"
          >
            {(
              [
                { id: 'deepseek-chat', label: 'Chat' },
                { id: 'deepseek-reasoner', label: 'Reasoner' },
              ] as { id: DeepSeekModel; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setDeepseekModel(m.id)}
                className={`h-7 px-3 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                  deepseekModel === m.id
                    ? 'glass-lens text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              title="清空对话"
              aria-label="清空对话"
              className="glass-control w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline API Key Input if not configured */}
      {!hasKey ? (
        <div className="rounded-2xl border border-slate-900/[0.08] dark:border-white/[0.1] bg-white/45 dark:bg-slate-900/35 p-4 flex flex-col gap-3">
          <div className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200">
            <KeyRound className="w-4 h-4 mt-0.5 text-indigo-600 dark:text-sky-400 shrink-0" />
            <div className="leading-relaxed">
              填入你的 DeepSeek API Key 即可开始翻译、解释与提问。Key 仅保存在当前浏览器本地。
              <Link
                to="/settings"
                className="ml-1.5 text-indigo-600 dark:text-sky-400 underline underline-offset-2 text-xs"
              >
                前往设置管理
              </Link>
            </div>
          </div>
          <form onSubmit={handleSaveInlineKey} className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="sk-..."
              autoComplete="off"
              className="flex-1 px-3.5 py-2 text-sm bg-white/75 dark:bg-slate-900/60 border border-slate-900/10 dark:border-white/15 rounded-full text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <button
              type="submit"
              disabled={keyDraft.trim().length === 0}
              className="px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 rounded-full transition-colors whitespace-nowrap"
            >
              保存 Key
            </button>
          </form>
        </div>
      ) : (
        <>
          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={streaming}
              onClick={() => void runPrompt(TRANSLATE_PROMPT, 'translate', '请翻译这篇文章')}
              className="glass-control h-9 px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Languages className="w-3.5 h-3.5 text-indigo-600 dark:text-sky-400" />
              <span>翻译全文</span>
            </button>

            <button
              type="button"
              disabled={streaming}
              onClick={() => void runPrompt(EXPLAIN_PROMPT, 'explain', '请深度解释这篇文章')}
              className="glass-control h-9 px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              <BookOpenText className="w-3.5 h-3.5 text-indigo-600 dark:text-sky-400" />
              <span>解释与梳理</span>
            </button>
          </div>

          {/* Conversation History */}
          {(messages.length > 0 || streaming) && (
            <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.07] border-t border-slate-900/[0.06] dark:border-white/[0.07] pt-1">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="py-3.5 flex justify-end">
                      <div className="max-w-[88%] px-4 py-2.5 rounded-2xl bg-indigo-600/10 dark:bg-sky-400/15 text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const isOpen = Boolean(expandedReasoning[msg.id]);
                const isSaved = Boolean(savedIds[msg.id]);
                return (
                  <div key={msg.id} className="py-4 space-y-2.5">
                    {msg.reasoning && (
                      <div className="rounded-xl border border-slate-900/[0.07] dark:border-white/[0.08] bg-white/35 dark:bg-white/[0.03] px-3.5 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReasoning((prev) => ({
                              ...prev,
                              [msg.id]: !prev[msg.id],
                            }))
                          }
                          className="w-full flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400"
                        >
                          <span>思考过程</span>
                          {isOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="mt-2 text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed">
                            {msg.reasoning}
                          </div>
                        )}
                      </div>
                    )}

                    <RichMarkdown content={msg.content} className="text-[14.5px]" />

                    <div className="flex items-center gap-3 pt-1 text-xs text-slate-500 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={() => handleSaveToNotes(msg)}
                        className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-sky-400 transition-colors"
                      >
                        {isSaved ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>已存为批注</span>
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            <span>存为批注</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopy(msg)}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>已复制</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>复制 Markdown</span>
                          </>
                        )}
                      </button>

                      {msg.usage && (
                        <span className="ml-auto text-[11.5px] text-slate-400 dark:text-slate-500 tabular-nums">
                          {msg.usage.promptTokens} / {msg.usage.completionTokens} tokens
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Streaming Turn */}
              {streaming && (
                <div className="py-4 space-y-2.5">
                  {liveReasoning && (
                    <div className="rounded-xl border border-slate-900/[0.07] dark:border-white/[0.08] bg-white/35 dark:bg-white/[0.03] px-3.5 py-2 text-xs text-slate-500 dark:text-slate-400 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                      {liveReasoning}
                    </div>
                  )}
                  {liveContent ? (
                    <RichMarkdown content={liveContent} className="text-[14.5px]" />
                  ) : (
                    <div className="space-y-2">
                      <div className="h-3.5 w-2/3 rounded glass-shimmer" />
                      <div className="h-3.5 w-5/6 rounded glass-shimmer" />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="text-sm text-rose-700 dark:text-rose-400" role="alert">
              {error}
            </p>
          )}

          {/* Ask Input */}
          <form onSubmit={handleAskSubmit} className="flex items-end gap-2 pt-1">
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleAskSubmit(e);
                }
              }}
              rows={2}
              placeholder="围绕这篇文章向 DeepSeek 提问（Enter 发送，Shift+Enter 换行）"
              className="flex-1 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 bg-white/60 dark:bg-slate-900/45 border border-slate-900/8 dark:border-white/10 rounded-2xl placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 resize-none leading-relaxed"
            />
            {streaming ? (
              <button
                type="button"
                onClick={handleStop}
                aria-label="停止生成"
                className="h-10 px-4 rounded-full glass-control inline-flex items-center gap-1.5 text-sm font-medium text-rose-600 dark:text-rose-400 shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>停止</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={question.trim().length === 0}
                className="h-10 px-4 rounded-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white inline-flex items-center gap-1.5 text-sm font-medium transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                <Send className="w-3.5 h-3.5" />
                <span>发送</span>
              </button>
            )}
          </form>
        </>
      )}
    </section>
  );
};
