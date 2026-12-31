import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRelativeTime } from '../core/formatTime';
import { RichMarkdown } from '../components/RichMarkdown';

export const NotesPage: React.FC = () => {
  const { version, searchNotes, deleteNote } = useApp();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');

  const rows = useMemo(
    () => searchNotes(query),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, version]
  );

  const handleClear = () => {
    setInput('');
    setQuery('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setQuery(input);
  };

  return (
    <section className="animate-glass-enter flex flex-col gap-5">
      <div className="px-1">
        <h1 className="font-serif-editorial text-2xl sm:text-[32px] font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
          笔记库
        </h1>
        <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400 tabular-nums">
          {rows.length} 张批注卡片
        </p>
      </div>

      {/* Floating Glass Search */}
      <form onSubmit={handleSubmit} className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setQuery(e.target.value);
          }}
          placeholder="全文检索 Markdown 批注"
          aria-label="全文检索笔记"
          className="glass-surface w-full pl-11 pr-11 py-3 rounded-full text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600"
        />
        {input.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="清空检索"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </form>

      {rows.length === 0 ? (
        <div className="glass-surface rounded-3xl py-20 px-6 text-center">
          <p className="text-base text-slate-600 dark:text-slate-300">
            {query.trim()
              ? '未找到匹配的笔记。'
              : '暂无笔记，可在文章详情中添加批注或保存 DeepSeek 解读。'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rows.map(({ note, articleTitle, articleExists }) => (
            <article
              key={note.id}
              className="glass-card rounded-[24px] p-5 flex flex-col justify-between gap-3.5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  {articleExists ? (
                    <Link
                      to={`/article/${note.articleId}`}
                      className="inline-flex items-start gap-1.5 font-serif-editorial text-[15.5px] font-semibold text-slate-900 dark:text-slate-50 hover:text-indigo-600 dark:hover:text-sky-400 leading-snug transition-colors"
                    >
                      <span>{articleTitle}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 mt-1 shrink-0 opacity-60" />
                    </Link>
                  ) : (
                    <h2 className="font-serif-editorial text-[15.5px] font-semibold text-slate-500 dark:text-slate-400 leading-snug">
                      {articleTitle}
                    </h2>
                  )}

                  <button
                    type="button"
                    onClick={() => deleteNote(note.id)}
                    aria-label="删除笔记"
                    className="w-9 h-9 -mr-2 -mt-2 inline-flex items-center justify-center rounded-full text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/8 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-900/[0.06] dark:border-white/[0.07]">
                  <RichMarkdown content={note.bodyMarkdown} className="text-sm" />
                </div>
              </div>

              <p className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                {formatRelativeTime(note.updatedAt)}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
