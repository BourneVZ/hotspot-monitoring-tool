import { cn } from '../../lib/utils';
import { AlertTriangle, ChevronDown, Clock, CalendarClock, Crosshair, Filter, ArrowUpDown, RotateCcw, Zap } from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import type { LucideIcon } from 'lucide-react';

interface SelectOption {
  value: string;
  label: string;
  tone?: string;
  icon?: LucideIcon;
}

const sourceOptions: SelectOption[] = [
  { value: '', label: '全部来源' },
  { value: 'twitterapi.io', label: 'Twitter' },
  { value: 'bing', label: 'Bing' },
  { value: 'hackernews', label: 'Hacker News' },
  { value: 'sogou', label: '搜狗' },
  { value: 'bilibili', label: 'B站' },
  { value: 'google-news-rss', label: 'Google News' },
  { value: 'duckduckgo-search', label: '网页搜索' },
  { value: 'brave-search', label: 'Brave' },
  { value: 'reddit', label: 'Reddit' },
  { value: 'baidu', label: '百度' },
  { value: 'weixin', label: '微信' },
  { value: 'eastmoney', label: '东方财富' },
  { value: '36kr', label: '36氪' },
  { value: 'github-trending', label: 'GitHub' },
  { value: 'v2ex', label: 'V2EX' },
  { value: 'wallstreetcn', label: '华尔街见闻' },
];

const importanceOptions: SelectOption[] = [
  { value: '', label: '全部重要性' },
  { value: 'urgent', label: '紧急', tone: 'rose' },
  { value: 'high', label: '高', tone: 'amber' },
  { value: 'medium', label: '中', tone: 'sky' },
  { value: 'low', label: '低', tone: 'slate' },
];

const timeRangeOptions: SelectOption[] = [
  { value: '', label: '全部时间' },
  { value: '1h', label: '最近 1 小时' },
  { value: '6h', label: '最近 6 小时' },
  { value: '24h', label: '最近 24 小时' },
  { value: '7d', label: '最近 7 天' },
];

const sortOptions: SelectOption[] = [
  { value: 'discovered', label: '最新发现', icon: Clock },
  { value: 'newest', label: '最新发布', icon: CalendarClock },
  { value: 'importance', label: '重要程度', icon: AlertTriangle },
  { value: 'relevance', label: '相关性', icon: Crosshair },
  { value: 'hot', label: '热度综合', icon: Zap },
];

interface DropdownProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  icon?: LucideIcon;
}

function Dropdown({ value, options, onChange, icon: Icon }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const selected = options.find((o) => o.value === value) || options[0];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn(
          'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition',
          value
            ? 'border-sky-400/30 bg-sky-400/10 text-sky-100'
            : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:text-white',
        )}
      >
        {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
        <span>{selected.label}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 transition', open ? 'rotate-180' : '')} />
      </button>

      {open ? (
        <div className="absolute left-0 top-full z-50 mt-2 min-w-[10rem] rounded-2xl border border-white/10 bg-slate-950/95 p-1.5 shadow-[0_20px_60px_rgba(2,6,23,0.5)] backdrop-blur-xl">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => { onChange(option.value); setOpen(false); }}
              className={cn(
                'flex w-full items-center rounded-xl px-3 py-2 text-left text-sm transition',
                value === option.value
                  ? 'bg-sky-400/10 text-sky-100'
                  : 'text-slate-300 hover:bg-white/[0.06] hover:text-white',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

interface SortTabsProps {
  value: string;
  onChange: (value: string) => void;
}

function SortTabs({ value, onChange }: SortTabsProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {sortOptions.map((option) => {
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition',
              value === option.value
                ? 'border-sky-400/30 bg-sky-400/10 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.12)]'
                : 'border-white/8 bg-white/[0.03] text-slate-400 hover:border-white/15 hover:text-white',
            )}
          >
            {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export interface Filters {
  source: string;
  importance: string;
  keyword: string;
  timeRange: string;
  sort: string;
}

interface KeywordOption {
  value: string;
  label: string;
}

interface FilterSortBarProps {
  filters: Filters;
  onFilterChange: (key: string, value: string) => void;
  keywordOptions?: KeywordOption[];
  showKeyword?: boolean;
}

export function FilterSortBar({ filters, onFilterChange, keywordOptions = [], showKeyword = false }: FilterSortBarProps) {
  const activeFilterCount = [filters.source, filters.importance, filters.keyword, filters.timeRange].filter(Boolean).length;
  const hasActiveFilter = activeFilterCount > 0;

  function handleReset() {
    onFilterChange('source', '');
    onFilterChange('importance', '');
    onFilterChange('keyword', '');
    onFilterChange('timeRange', '');
    onFilterChange('sort', 'discovered');
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ArrowUpDown className="h-4 w-4 shrink-0 text-slate-500" />
      <SortTabs value={filters.sort || 'discovered'} onChange={(v) => onFilterChange('sort', v)} />

      <span className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />

      <span className="inline-flex items-center gap-1.5 text-sm text-slate-500">
        <Filter className="h-4 w-4 shrink-0" />
        {activeFilterCount > 0 ? (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-400/20 px-1 text-xs font-medium text-sky-200">{activeFilterCount}</span>
        ) : null}
      </span>
      <Dropdown
        value={filters.source || ''}
        options={sourceOptions}
        onChange={(v) => onFilterChange('source', v)}
      />
      <Dropdown
        value={filters.importance || ''}
        options={importanceOptions}
        onChange={(v) => onFilterChange('importance', v)}
      />
      <Dropdown
        value={filters.timeRange || ''}
        options={timeRangeOptions}
        onChange={(v) => onFilterChange('timeRange', v)}
      />
      {showKeyword && keywordOptions.length ? (
        <Dropdown
          value={filters.keyword || ''}
          options={[{ value: '', label: '全部关键词' }, ...keywordOptions]}
          onChange={(v) => onFilterChange('keyword', v)}
        />
      ) : null}
      {hasActiveFilter ? (
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-400 transition hover:border-white/20 hover:text-white"
        >
          <RotateCcw className="h-3 w-3" />
          重置
        </button>
      ) : null}
    </div>
  );
}
