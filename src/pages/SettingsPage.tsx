import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Eye, EyeOff, Moon, RefreshCw, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EN_FONT_OPTIONS, ZH_FONT_OPTIONS } from '../core/fonts';
import { formatFullDateTime } from '../core/formatTime';
import { ALL_NEWS_CATEGORIES, categoryLabelZh } from '../core/newsCategory';
import {
  DeepSeekModel,
  formatBalanceCurrency,
} from '../services/deepseekService';

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    version,
    theme,
    toggleTheme,
    zhFont,
    setZhFont,
    enFont,
    setEnFont,
    deepseekApiKey,
    setDeepseekApiKey,
    serverDeepseekReady,
    deepseekModel,
    setDeepseekModel,
    deepseekBalance,
    balanceLoading,
    balanceError,
    refreshDeepSeekBalance,
    refreshing,
    lastRefreshAt,
    lastRefreshResult,
    triggerRefresh,
    getDomainWeight,
    setDomainWeight,
    getAllSources,
    isSourceHidden,
    hideSource,
    unhideSource,
  } = useApp();

  const [keyInput, setKeyInput] = useState(deepseekApiKey);
  const [showKey, setShowKey] = useState(false);
  const [keySavedNotice, setKeySavedNotice] = useState(false);

  const allSources = useMemo(
    () => getAllSources(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version]
  );

  const groupedSources = useMemo(
    () =>
      ALL_NEWS_CATEGORIES.map((cat) => ({
        category: cat,
        label: categoryLabelZh(cat),
        sources: allSources.filter((s) => s.category === cat),
      })),
    [allSources]
  );

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    setDeepseekApiKey(keyInput);
    setKeySavedNotice(true);
    window.setTimeout(() => setKeySavedNotice(false), 2000);
  };

  const handleClearKey = () => {
    setKeyInput('');
    setDeepseekApiKey('');
    setKeySavedNotice(false);
  };

  return (
    <div className="ambient-canvas min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 pt-3 px-4 sm:px-6 pointer-events-none">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="pointer-events-auto glass-nav h-11 px-4 rounded-full inline-flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100 transition-transform duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>返回</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? '切换为浅色模式' : '切换为深色模式'}
            className="pointer-events-auto glass-nav w-11 h-11 rounded-full inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-transform duration-150 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            {theme === 'dark' ? (
              <Sun className="w-[17px] h-[17px]" />
            ) : (
              <Moon className="w-[17px] h-[17px]" />
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 pt-6 pb-16 animate-glass-enter flex flex-col gap-5">
        <h1 className="font-serif-editorial text-2xl sm:text-[30px] font-semibold tracking-tight text-slate-900 dark:text-slate-50 px-1">
          设置
        </h1>

        {/* Section 1: DeepSeek API Configuration */}
        <section
          aria-labelledby="deepseek-config-heading"
          className="glass-surface rounded-3xl p-6 sm:p-7 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2
                id="deepseek-config-heading"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                DeepSeek API
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                用于文章翻译、深度解释与追问对话。Key 仅保存在当前浏览器本地，通过服务端转发请求，不会在服务端落盘。
                {serverDeepseekReady && !deepseekApiKey && (
                  <span className="ml-1 text-emerald-700 dark:text-emerald-400">
                    （检测到服务端默认 Key 可用）
                  </span>
                )}
              </p>
            </div>

            <div
              role="group"
              aria-label="默认模型"
              className="glass-nav rounded-full p-0.5 inline-flex items-center h-8 shrink-0"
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
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSaveKey} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="输入你的 DeepSeek API Key（sk-...）"
                aria-label="DeepSeek API Key"
                autoComplete="off"
                className="w-full pl-4 pr-11 py-2.5 text-sm bg-white/70 dark:bg-slate-900/50 border border-slate-900/10 dark:border-white/12 rounded-full text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? '隐藏 Key' : '显示 Key'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-full"
              >
                {showKey ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-full transition-colors whitespace-nowrap inline-flex items-center gap-1.5"
              >
                {keySavedNotice ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>已保存</span>
                  </>
                ) : (
                  <span>保存</span>
                )}
              </button>

              {(deepseekApiKey || keyInput) && (
                <button
                  type="button"
                  onClick={handleClearKey}
                  className="glass-control px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 rounded-full whitespace-nowrap"
                >
                  清除
                </button>
              )}
            </div>
          </form>

          {/* Official DeepSeek Account Balance */}
          {(deepseekApiKey.trim().length > 0 || serverDeepseekReady) && (
            <div className="pt-4 border-t border-slate-900/[0.06] dark:border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-sm tabular-nums">
                {balanceLoading && !deepseekBalance ? (
                  <span className="text-slate-500 dark:text-slate-400">正在查询账户余额…</span>
                ) : balanceError ? (
                  <span className="text-rose-600 dark:text-rose-400 text-xs">
                    {balanceError}
                  </span>
                ) : deepseekBalance?.balance_infos?.length ? (
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    {deepseekBalance.balance_infos.map((info) => {
                      const sym = formatBalanceCurrency(info.currency);
                      return (
                        <div key={info.currency} className="flex flex-wrap items-baseline gap-x-2.5">
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            总余额
                          </span>
                          <span className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                            {sym}
                            {info.total_balance}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            赠金 {sym}
                            {info.granted_balance} · 充值 {sym}
                            {info.topped_up_balance}
                          </span>
                        </div>
                      );
                    })}
                    {!deepseekBalance.is_available && (
                      <span className="text-xs text-rose-600 dark:text-rose-400">
                        余额不足
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    点击右侧刷新实时余额
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => void refreshDeepSeekBalance()}
                disabled={balanceLoading}
                className="self-start sm:self-auto glass-control h-8 px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${balanceLoading ? 'animate-spin' : ''}`} />
                <span>刷新余额</span>
              </button>
            </div>
          )}
        </section>

        {/* Section 2: Open-Source Font Preferences */}
        <section
          aria-labelledby="fonts-heading"
          className="glass-surface rounded-3xl p-6 sm:p-7 flex flex-col gap-6"
        >
          <div>
            <h2
              id="fonts-heading"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              阅读与代码字体
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              内置开源字体，切换后实时应用到全文阅读与编程代码块。
            </p>
          </div>

          {/* Chinese Font Options */}
          <div>
            <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2.5">
              中文字体
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ZH_FONT_OPTIONS.map((font) => {
                const active = zhFont === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => setZhFont(font.id)}
                    aria-pressed={active}
                    className={`text-left p-4 rounded-2xl border transition-all duration-180 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                      active
                        ? 'bg-indigo-600/10 dark:bg-sky-400/15 border-indigo-600/45 dark:border-sky-400/45'
                        : 'bg-white/45 dark:bg-white/[0.03] border-slate-900/[0.07] dark:border-white/[0.08] hover:bg-white/75 dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                        style={{ fontFamily: font.cssFamily }}
                      >
                        {font.label}
                      </span>
                      {active && (
                        <Check className="w-4 h-4 text-indigo-600 dark:text-sky-400 shrink-0" />
                      )}
                    </div>
                    <p
                      className="mt-1.5 text-[13.5px] text-slate-700 dark:text-slate-300 truncate"
                      style={{ fontFamily: font.cssFamily }}
                    >
                      {font.sample}
                    </p>
                    <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
                      {font.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* English & Programming Font Options */}
          <div>
            <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2.5">
              英文与编程字体
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {EN_FONT_OPTIONS.map((font) => {
                const active = enFont === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => setEnFont(font.id)}
                    aria-pressed={active}
                    className={`text-left p-4 rounded-2xl border transition-all duration-180 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                      active
                        ? 'bg-indigo-600/10 dark:bg-sky-400/15 border-indigo-600/45 dark:border-sky-400/45'
                        : 'bg-white/45 dark:bg-white/[0.03] border-slate-900/[0.07] dark:border-white/[0.08] hover:bg-white/75 dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                        style={{ fontFamily: font.cssFamily }}
                      >
                        {font.label}
                      </span>
                      {active && (
                        <Check className="w-4 h-4 text-indigo-600 dark:text-sky-400 shrink-0" />
                      )}
                    </div>
                    <p
                      className="mt-1.5 text-[12.5px] text-slate-700 dark:text-slate-300 truncate"
                      style={{ fontFamily: font.cssFamily }}
                    >
                      {font.sample}
                    </p>
                    <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
                      {font.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section 3: Data & Refresh */}
        <section
          aria-labelledby="refresh-heading"
          className="glass-surface rounded-3xl p-6 sm:p-7"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2
                id="refresh-heading"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                数据与刷新
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {lastRefreshAt
                  ? `上次同步：${formatFullDateTime(lastRefreshAt)}`
                  : '尚未同步订阅源'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                void triggerRefresh(true);
              }}
              disabled={refreshing}
              className="self-start sm:self-auto inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 rounded-full transition-colors whitespace-nowrap shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? '正在同步…' : '立即刷新订阅'}</span>
            </button>
          </div>

          {lastRefreshResult && (
            <div className="mt-4 pt-4 border-t border-slate-900/[0.06] dark:border-white/[0.07] text-sm text-slate-700 dark:text-slate-300 tabular-nums space-y-1.5">
              <p>
                成功 {lastRefreshResult.sourcesOk}/{lastRefreshResult.sourcesTried}{' '}
                源，新增 {lastRefreshResult.articlesInserted} 条资讯
              </p>
              {lastRefreshResult.errors.length > 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
                  部分源暂不可用：{lastRefreshResult.errors.slice(0, 4).join('；')}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Section 4: Domain Weights */}
        <section
          aria-labelledby="weights-heading"
          className="glass-surface rounded-3xl p-6 sm:p-7"
        >
          <h2
            id="weights-heading"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            领域权重（可解释排序）
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            实时调整各领域在「推荐时间线」中的基础分值（0.5 – 3.0）。
          </p>

          <div className="mt-4 divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]">
            {ALL_NEWS_CATEGORIES.map((category) => {
              const weight = getDomainWeight(category);
              const clamped = Math.min(3, Math.max(0.5, weight));
              return (
                <div key={category} className="py-4 first:pt-2 last:pb-0">
                  <div className="flex items-center justify-between gap-4 mb-2.5">
                    <label
                      htmlFor={`weight-${category}`}
                      className="text-sm font-medium text-slate-900 dark:text-slate-100"
                    >
                      {categoryLabelZh(category)}
                    </label>
                    <span className="text-sm font-medium text-indigo-600 dark:text-sky-400 tabular-nums">
                      {clamped.toFixed(1)}
                    </span>
                  </div>
                  <input
                    id={`weight-${category}`}
                    type="range"
                    min={0.5}
                    max={3}
                    step={0.25}
                    value={clamped}
                    onChange={(e) =>
                      setDomainWeight(category, Number.parseFloat(e.target.value))
                    }
                    className="w-full glass-range"
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 5: Curated Feed Sources Management */}
        <section
          aria-labelledby="sources-heading"
          className="glass-surface rounded-3xl p-6 sm:p-7"
        >
          <h2
            id="sources-heading"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            订阅源管理
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            共 {allSources.length} 个精选订阅源（简体中文与英文），可随时隐藏或恢复。
          </p>

          <div className="mt-5 space-y-6">
            {groupedSources.map((group) => (
              <div key={group.category}>
                <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  {group.label}
                </h3>
                <ul className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]">
                  {group.sources.map((source) => {
                    const hidden = isSourceHidden(source.id);
                    return (
                      <li
                        key={source.id}
                        className="py-3 flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium truncate ${
                              hidden
                                ? 'text-slate-400 dark:text-slate-500 line-through'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {source.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                            {source.domain}
                            <span aria-hidden="true"> · </span>
                            <span>{source.language === 'zh' ? '简体中文' : 'English'}</span>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            hidden ? unhideSource(source.id) : hideSource(source.id)
                          }
                          className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                            hidden
                              ? 'text-indigo-600 dark:text-sky-400 bg-indigo-600/10 dark:bg-sky-400/15 hover:bg-indigo-600/18'
                              : 'glass-control text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {hidden ? '恢复' : '隐藏'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};
