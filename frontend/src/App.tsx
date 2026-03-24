import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity, AlertTriangle, Bell, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  Clock, Crosshair, Eye, FileText, Flame, LayoutDashboard, MessageSquare, Play,
  Radar, RefreshCw, Repeat2, Search, Sparkles, Target, ThumbsUp, Trash2, User,
  Waypoints, Zap, type LucideIcon,
} from 'lucide-react';
import { CardSpotlight } from './components/ui/card-spotlight';
import { HoverBorderGradient } from './components/ui/hover-border-gradient';
import { Spotlight } from './components/ui/spotlight';
import { FilterSortBar, type Filters } from './components/ui/filter-sort-bar';
import { cn } from './lib/utils';

/* ────────────────────────────── Types ────────────────────────────── */

interface TaskData {
  id: string;
  name: string;
  type: string;
  query: string;
  description: string;
  intervalMinutes: number;
  webhookUrl: string;
  sources: string[];
  enabled: boolean;
  lastRunStatus: string | null;
  lastRunAt: string | null;
}

interface EventData {
  id: string;
  title: string;
  summary: string;
  reason: string;
  contentSnippet: string;
  source: string;
  sourceUrl: string;
  sourceAuthor: string;
  publishedAt: string | null;
  detectedAt: string;
  importance: string;
  confidence: number;
  relevanceScore: number | null;
  tags: string[];
  likeCount: number;
  retweetCount: number;
  viewCount: number;
  commentCount: number;
}

interface NotificationData {
  id: string;
  type: string;
  status: string;
  target: string;
  createdAt: string;
  payload: Record<string, unknown>;
}

interface DashboardStats {
  activeTasks: number;
  totalTasks: number;
  totalEvents: number;
  deliveredNotifications: number;
  urgentEvents?: number;
}

interface Dashboard {
  tasks: TaskData[];
  events: EventData[];
  candidates: unknown[];
  notifications: NotificationData[];
  stats: DashboardStats;
}

interface TaskForm {
  name: string;
  type: string;
  query: string;
  description: string;
  intervalMinutes: string;
  webhookUrl: string;
  sources: string[];
}

interface ToastItem {
  id: string;
  title: string;
  message: string;
}

interface TaskProgress {
  taskId: string;
  candidateCount: number;
  evaluatedCount: number;
  hotspotCount: number;
}

interface SearchProgress {
  searchId: string;
  candidateCount: number;
  evaluatedCount: number;
  hotspotCount: number;
}

interface SearchResultItem {
  id?: string;
  url?: string;
  title: string;
  summary?: string;
  contentSnippet?: string;
  source: string;
  sourceAuthor?: string;
  publishedAt?: string;
  detectedAt?: string;
  likeCount?: number;
  retweetCount?: number;
  viewCount?: number;
  commentCount?: number;
  evaluation?: {
    relevant?: boolean;
    headline?: string;
    summary?: string;
    reason?: string;
    importance?: string;
    confidence?: number;
    relevanceScore?: number;
    tags?: string[];
  };
}

type ToneName = 'slate' | 'sky' | 'emerald' | 'amber' | 'rose' | 'cyan';

/* ────────────────────────────── Constants ────────────────────────────── */

const sourceLabels: Record<string, string> = {
  'google-news-rss': 'Google News RSS',
  'duckduckgo-search': '网页搜索',
  'twitterapi.io': 'X / Twitter',
  'official-ai-news': '官方 Newsroom',
  'brave-search': 'Brave Search',
  'hackernews': 'Hacker News',
  'reddit': 'Reddit',
  'bilibili': 'B站',
  'baidu': '百度',
  'bing': 'Bing',
  'weixin': '微信公众号',
  'sogou': '搜狗',
  'eastmoney': '东方财富',
  '36kr': '36氪',
  'github-trending': 'GitHub Trending',
  'v2ex': 'V2EX',
  'wallstreetcn': '华尔街见闻',
  'juejin': '掘金',
  'gitee': 'Gitee',
  'oschina': '开源中国',
  'producthunt': 'Product Hunt',
  'openai-newsroom': 'OpenAI Newsroom',
  'anthropic-newsroom': 'Anthropic Newsroom',
  'google-deepmind-news': 'Google DeepMind News',
};

const sourceCategories = [
  {
    label: '通用搜索',
    sources: ['google-news-rss', 'duckduckgo-search', 'brave-search', 'baidu', 'bing', 'sogou'],
  },
  {
    label: '社交媒体',
    sources: ['twitterapi.io', 'reddit', 'bilibili', 'weixin'],
  },
  {
    label: '技术社区',
    sources: ['hackernews', 'v2ex', 'juejin', 'oschina', 'github-trending', 'gitee', 'producthunt'],
  },
  {
    label: '财经资讯',
    sources: ['eastmoney', '36kr', 'wallstreetcn'],
  },
];

const defaultSources = sourceCategories.flatMap((cat) => cat.sources);

const defaultForm: TaskForm = {
  name: '',
  type: 'keyword',
  query: '',
  description: '',
  intervalMinutes: '20',
  webhookUrl: '',
  sources: defaultSources,
};

function createInitialDashboard(): Dashboard {
  return {
    tasks: [],
    events: [],
    candidates: [],
    notifications: [],
    stats: {
      activeTasks: 0,
      totalTasks: 0,
      totalEvents: 0,
      deliveredNotifications: 0,
    },
  };
}

/* ────────────────────────────── Helpers ────────────────────────────── */

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return '未执行';
  }

  return new Date(value).toLocaleString('zh-CN', {
    hour12: false,
  });
}

async function requestJson<T = Record<string, unknown>>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || '请求失败');
  }

  return payload as T;
}

/* ────────────────────────────── Sub-components ────────────────────────────── */

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-[24px] border border-dashed border-white/12 bg-white/[0.025] px-5 py-6 text-sm text-slate-400">
      <p className="font-medium text-slate-200">{title}</p>
      <p className="mt-2 leading-6">{description}</p>
    </div>
  );
}

interface PaginationProps {
  page: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  loading: boolean;
}

function Pagination({ page, total, pageSize, onPageChange, loading }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) return null;

  const pages: (number | string)[] = [];
  const maxVisible = 5;
  let start = Math.max(1, page - Math.floor(maxVisible / 2));
  let end = start + maxVisible - 1;
  if (end > totalPages) {
    end = totalPages;
    start = Math.max(1, end - maxVisible + 1);
  }
  if (start > 1) {
    pages.push(1);
    if (start > 2) pages.push('...');
  }
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < totalPages) {
    if (end < totalPages - 1) pages.push('...');
    pages.push(totalPages);
  }

  return (
    <div className="flex items-center justify-center gap-1.5 pt-4">
      <button
        type="button"
        disabled={page <= 1 || loading}
        onClick={() => onPageChange(page - 1)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-300 transition hover:border-white/20 hover:text-white disabled:opacity-40 disabled:pointer-events-none"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      {pages.map((p, i) =>
        p === '...' ? (
          <span key={`ellipsis-${i}`} className="px-1.5 text-sm text-slate-500">…</span>
        ) : (
          <button
            key={p}
            type="button"
            disabled={loading}
            onClick={() => onPageChange(p as number)}
            className={cn(
              'inline-flex h-9 min-w-9 items-center justify-center rounded-full border px-2 text-sm transition',
              p === page
                ? 'border-sky-400/30 bg-sky-400/15 text-sky-200'
                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:text-white',
              loading && 'opacity-60 pointer-events-none',
            )}
          >
            {p}
          </button>
        ),
      )}
      <button
        type="button"
        disabled={page >= totalPages || loading}
        onClick={() => onPageChange(page + 1)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-300 transition hover:border-white/20 hover:text-white disabled:opacity-40 disabled:pointer-events-none"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
      <span className="ml-3 text-xs text-slate-500">{page} / {totalPages}</span>
    </div>
  );
}

function SectionHeader({ title, note, action }: { title: string; note?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="font-heading text-[1.7rem] font-semibold text-white">{title}</h2>
        {note ? <p className="mt-2 text-sm leading-6 text-slate-400">{note}</p> : null}
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

function StatusPill({ children, tone = 'slate', icon: Icon }: { children: ReactNode; tone?: ToneName; icon?: LucideIcon }) {
  const tones: Record<ToneName, string> = {
    slate: 'border-white/10 bg-white/[0.04] text-slate-300',
    sky: 'border-sky-400/20 bg-sky-400/10 text-sky-200',
    emerald: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-200',
    amber: 'border-amber-400/20 bg-amber-400/10 text-amber-200',
    rose: 'border-rose-400/20 bg-rose-400/10 text-rose-200',
    cyan: 'border-sky-400/20 bg-sky-400/10 text-sky-200',
  };

  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium', tones[tone])}>
      {Icon ? <Icon className="h-3 w-3" /> : null}
      {children}
    </span>
  );
}

function resolveNotificationEventId(notification: NotificationData, events: EventData[]): string | null {
  const payload = notification.payload || {};

  if (payload.eventId && events.some((event) => event.id === payload.eventId)) {
    return payload.eventId as string;
  }

  const title = (payload.title || payload.eventTitle) as string | undefined;

  if (!title) {
    return null;
  }

  const matchedEvent = events.find((event) => event.title === title && (!payload.source || event.source === payload.source));
  return matchedEvent?.id || null;
}

interface TabItem {
  id: string;
  label: string;
  icon: LucideIcon;
}

function PageTab({ item, activeTab, onChange }: { item: TabItem; activeTab: string; onChange: (id: string) => void }) {
  const Icon = item.icon;

  return (
    <button
      type="button"
      onClick={() => onChange(item.id)}
      className={cn(
        'inline-flex min-h-12 items-center gap-2 rounded-[18px] border px-5 py-3 text-sm font-medium transition',
        activeTab === item.id
          ? 'border-white/15 bg-white/[0.10] text-white shadow-[0_14px_30px_rgba(2,6,23,0.28)]'
          : 'border-transparent bg-transparent text-slate-400 hover:border-white/10 hover:bg-white/[0.04] hover:text-white',
      )}
    >
      <Icon className="h-4 w-4" />
      {item.label}
    </button>
  );
}

function MetricCard({ label, value, tone = 'sky', icon: Icon, valueClassName }: { label: string; value: number; tone?: string; icon?: LucideIcon; valueClassName?: string }) {
  const toneStyles: Record<string, string> = {
    sky: 'from-sky-400/16 via-sky-400/3 to-transparent',
    cyan: 'from-cyan-400/16 via-cyan-400/3 to-transparent',
    rose: 'from-rose-400/16 via-rose-400/3 to-transparent',
    emerald: 'from-emerald-400/16 via-emerald-400/3 to-transparent',
  };

  return (
    <CardSpotlight className="p-4 sm:p-5">
      <div className={cn('absolute inset-x-0 top-0 h-px bg-gradient-to-r opacity-80', toneStyles[tone])} />
      <p className="flex items-center gap-1.5 text-sm text-slate-400">
        {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
        {label}
      </p>
      <p className={cn('mt-4 font-heading text-[2.6rem] font-semibold sm:text-5xl', valueClassName || 'text-white')}>{value}</p>
    </CardSpotlight>
  );
}

const importanceTones: Record<string, ToneName> = {
  urgent: 'rose',
  high: 'amber',
  medium: 'sky',
  low: 'slate',
};

const importanceLabels: Record<string, string> = {
  urgent: '紧急',
  high: '高',
  medium: '中',
  low: '低',
};

function normalizeSearchItem(item: SearchResultItem): EventData {
  const ev = item.evaluation || {};
  return {
    id: item.id || item.url || crypto.randomUUID(),
    title: ev.headline || item.title,
    summary: ev.summary || item.summary || item.contentSnippet || '',
    reason: ev.reason || '',
    contentSnippet: item.contentSnippet || '',
    source: item.source,
    sourceUrl: item.url || '',
    sourceAuthor: item.sourceAuthor || '',
    publishedAt: item.publishedAt || null,
    detectedAt: item.detectedAt || '',
    importance: ev.importance || 'medium',
    confidence: ev.confidence || 0,
    relevanceScore: ev.relevanceScore ?? null,
    tags: ev.tags || [],
    likeCount: item.likeCount || 0,
    retweetCount: item.retweetCount || 0,
    viewCount: item.viewCount || 0,
    commentCount: item.commentCount || 0,
  };
}

interface HotspotCardProps {
  event: EventData;
  index: number;
  isHighlighted: boolean;
  registerRef: (eventId: string, node: HTMLElement | null) => void;
  reasonExpanded: boolean;
  onToggleReason: (eventId: string) => void;
}

function HotspotCard({ event, index, isHighlighted, registerRef, reasonExpanded, onToggleReason }: HotspotCardProps) {
  const [summaryExpanded, setSummaryExpanded] = useState(true);
  const [contentExpanded, setContentExpanded] = useState(false);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const [summaryOverflows, setSummaryOverflows] = useState(false);

  useEffect(() => {
    const el = summaryRef.current;
    if (el) setSummaryOverflows(el.scrollHeight > el.clientHeight + 2);
  }, [event.summary]);

  const impTone: ToneName = importanceTones[event.importance] || 'slate';
  const impLabel = importanceLabels[event.importance] || event.importance;
  const hotScore = (event.likeCount || 0) * 3 + (event.retweetCount || 0) * 5 + (event.viewCount || 0) * 0.01 + (event.commentCount || 0) * 2;
  const formattedHotScore = hotScore >= 1000 ? `${(hotScore / 1000).toFixed(1).replace(/\.0$/, '')}k` : Math.round(hotScore);
  const hasEngagement = (event.likeCount || 0) + (event.retweetCount || 0) + (event.viewCount || 0) + (event.commentCount || 0) > 0;

  return (
    <motion.article
      key={event.id}
      ref={(node: HTMLElement | null) => registerRef(event.id, node)}
      id={`hotspot-${event.id}`}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: index * 0.02 }}
      className={cn(
        'scroll-mt-28 rounded-[26px] border bg-white/[0.035] p-5 transition',
        isHighlighted
          ? 'border-sky-300/60 bg-sky-400/[0.08] shadow-[0_0_0_1px_rgba(125,211,252,0.25),0_24px_60px_rgba(14,165,233,0.16)]'
          : 'border-white/10',
      )}
    >
      {/* Row 1: metadata badges + source link */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.18em] text-slate-500">
          {event.importance ? <StatusPill tone={impTone} icon={AlertTriangle}>{impLabel}</StatusPill> : null}
          <span>{sourceLabels[event.source] || event.source}</span>
          {event.sourceAuthor ? (
            <span className="inline-flex items-center gap-1 normal-case tracking-normal">
              <User className="h-3 w-3" />
              {event.sourceAuthor}
            </span>
          ) : null}
          {(event.tags || []).filter((tag) => !/^[高中低]相关$/.test(tag)).map((tag) => (
            <StatusPill key={tag} tone="slate">{tag}</StatusPill>
          ))}
        </div>
        {event.sourceUrl ? (
          <a
            href={event.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-200 transition hover:border-white/20 hover:text-white"
          >
            查看来源
          </a>
        ) : null}
      </div>

      {/* Row 2: publish time + crawl time */}
      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
        {event.publishedAt ? (
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            发布 {formatDate(event.publishedAt)}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5">
          <Waypoints className="h-3.5 w-3.5" />
          抓取 {formatDate(event.detectedAt)}
        </span>
      </div>

      {/* Title */}
      <h3 className="mt-4 font-heading text-[1.45rem] leading-8 text-white">{event.title}</h3>

      {/* AI Summary — labeled, collapsible if overflows */}
      {event.summary ? (
        <div className="mt-3">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded border border-emerald-400/20 bg-emerald-400/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-emerald-300">
              <Sparkles className="h-3 w-3" />
              AI 摘要
            </span>
            <div className="min-w-0 flex-1">
              <p
                ref={summaryRef}
                className={cn(
                  'text-sm leading-7 text-slate-300 transition-all',
                  !summaryExpanded && 'line-clamp-1',
                )}
              >
                {event.summary}
              </p>
              {summaryOverflows ? (
                <button
                  type="button"
                  onClick={() => setSummaryExpanded((v) => !v)}
                  className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500 transition hover:text-slate-300"
                >
                  {summaryExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  {summaryExpanded ? '收起' : '展开'}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* AI Reason — collapsible */}
      {event.reason ? (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => onToggleReason(event.id)}
            className="inline-flex items-center gap-1 text-xs text-slate-500 transition hover:text-slate-300"
          >
            {reasonExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            AI 分析理由
          </button>
          {reasonExpanded ? (
            <div className="mt-2 border-l-2 border-white/15 pl-4 text-sm leading-7 text-slate-500 whitespace-pre-line">{event.reason}</div>
          ) : null}
        </div>
      ) : null}

      {/* Original content snippet — collapsible */}
      {event.contentSnippet ? (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setContentExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-xs text-slate-500 transition hover:text-slate-300"
          >
            {contentExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            <FileText className="h-3 w-3" />
            原始内容
          </button>
          {contentExpanded ? (
            <div className="mt-2 border-l-2 border-white/15 pl-4 text-sm leading-7 text-slate-400 whitespace-pre-line">
              {event.contentSnippet}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Metrics row */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <StatusPill tone="sky" icon={Target}>可信度 {Math.round(event.confidence * 100)}%</StatusPill>
        {event.relevanceScore != null ? <StatusPill tone="cyan" icon={Crosshair}>相关性 {event.relevanceScore}</StatusPill> : null}
        {hotScore > 0 ? <StatusPill tone="emerald" icon={Zap}>{formattedHotScore}</StatusPill> : null}
        {hasEngagement ? (
          <>
            {event.likeCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <ThumbsUp className="h-3.5 w-3.5" />
                {event.likeCount.toLocaleString()}
              </span>
            ) : null}
            {event.retweetCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Repeat2 className="h-3.5 w-3.5" />
                {event.retweetCount.toLocaleString()}
              </span>
            ) : null}
            {event.viewCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Eye className="h-3.5 w-3.5" />
                {event.viewCount.toLocaleString()}
              </span>
            ) : null}
            {event.commentCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <MessageSquare className="h-3.5 w-3.5" />
                {event.commentCount.toLocaleString()}
              </span>
            ) : null}
          </>
        ) : null}
      </div>
    </motion.article>
  );
}

interface NotificationCenterProps {
  notifications: NotificationData[];
  events: EventData[];
  unreadCount: number;
  onSelectNotification: (notification: NotificationData, eventId: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

function NotificationCenter({ notifications, events, unreadCount, onSelectNotification, onClearAll, onClose }: NotificationCenterProps) {
  return (
    <>
      <button
        type="button"
        aria-label="关闭通知中心"
        onClick={onClose}
        className="fixed inset-0 z-[70] bg-slate-950/44 backdrop-blur-[2px]"
      />

      <div className="fixed right-4 top-24 z-[80] flex max-h-[calc(100vh-8rem)] w-[min(26rem,calc(100vw-2rem))] flex-col rounded-[24px] border border-white/10 bg-slate-950/95 p-4 shadow-[0_28px_80px_rgba(2,6,23,0.42)] backdrop-blur-2xl sm:right-6 lg:right-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-heading text-xl text-white">通知中心</p>
            <p className="mt-1 text-sm leading-6 text-slate-400">最新命中和对应热点入口集中展示。</p>
          </div>
          {notifications.length ? (
            <button
              type="button"
              onClick={onClearAll}
              className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white"
            >
              全部已读
            </button>
          ) : null}
        </div>

        <div className="mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {notifications.length ? (
            notifications.map((item) => {
              const linkedEventId = resolveNotificationEventId(item, events);

              return linkedEventId ? (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectNotification(item, linkedEventId)}
                  className={cn(
                    'w-full rounded-[20px] border border-white/8 bg-white/[0.03] p-4 text-left transition',
                    'hover:border-sky-400/30 hover:bg-sky-400/[0.05]',
                  )}
                >
                  <p className="text-sm font-medium text-white">{(item.payload?.title || item.payload?.eventTitle || '最新通知') as string}</p>
                  <p className="mt-2 text-sm leading-6 text-slate-400">{formatDate(item.createdAt)}</p>
                  <p className="mt-2 text-xs tracking-[0.14em] text-sky-200">点击可定位到对应热点</p>
                </button>
              ) : (
                <div
                  key={item.id}
                  className="w-full rounded-[20px] border border-white/8 bg-white/[0.03] p-4 text-left transition"
                >
                  <p className="text-sm font-medium text-white">{(item.payload?.title || item.payload?.eventTitle || '最新通知') as string}</p>
                  <p className="mt-2 text-sm leading-6 text-slate-400">{formatDate(item.createdAt)}</p>
                </div>
              );
            })
          ) : (
            <EmptyState title="通知已准备就绪" description="新热点到达后，系统会把最新提醒放在这里。" />
          )}
        </div>

        <div className="mt-4 flex shrink-0 justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/10 px-4 py-2 text-sm text-slate-300 transition hover:border-white/20 hover:text-white"
          >
            收起
          </button>
        </div>
      </div>
    </>
  );
}

interface TaskCardProps {
  task: TaskData;
  index: number;
  onRun: (taskId: string) => void;
  onToggle: (task: TaskData) => void;
  onDelete: (task: TaskData) => void;
  isRunning?: boolean;
  progress?: TaskProgress;
}

function TaskCard({ task, index, onRun, onToggle, onDelete, isRunning = false, progress }: TaskCardProps) {
  const tone: ToneName = task.lastRunStatus === 'failed' ? 'rose' : task.enabled ? 'emerald' : 'slate';

  return (
    <motion.article
      key={task.id}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: index * 0.03 }}
      className="rounded-[24px] border border-white/10 bg-white/[0.035] p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={tone}>{task.type === 'keyword' ? '关键词监控' : '范围热点发现'}</StatusPill>
            <StatusPill tone="slate">{task.enabled ? '启用中' : '已暂停'}</StatusPill>
          </div>
          <h3 className="mt-4 font-heading text-2xl text-white">{task.name}</h3>
          <p className="mt-2 text-sm leading-7 text-slate-300">{task.query}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {task.sources.map((source) => (
              <StatusPill key={source} tone="slate">
                {sourceLabels[source] || source}
              </StatusPill>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 lg:justify-end">
          <button
            type="button"
            onClick={() => onRun(task.id)}
            disabled={isRunning}
            className="inline-flex whitespace-nowrap items-center gap-2 rounded-full border border-sky-400/20 bg-sky-400/10 px-4 py-2 text-sm text-sky-100 transition hover:border-sky-400/40 disabled:cursor-not-allowed disabled:opacity-70"
          >
            <RefreshCw className={cn('h-4 w-4', isRunning ? 'animate-spin' : '')} />
            {isRunning ? '扫描中...' : '立即扫描'}
          </button>
          <button
            type="button"
            onClick={() => onToggle(task)}
            className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-200 transition hover:border-white/20"
          >
            {task.enabled ? '暂停' : '恢复'}
          </button>
          <button
            type="button"
            onClick={() => onDelete(task)}
            className="inline-flex items-center gap-2 rounded-full border border-rose-400/20 bg-rose-400/10 px-4 py-2 text-sm text-rose-100 transition hover:border-rose-400/40"
          >
            <Trash2 className="h-4 w-4" />
            删除
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.18em] text-slate-500">
        <span>状态 {task.lastRunStatus || 'idle'}</span>
        <span>轮询 {task.intervalMinutes} 分钟</span>
        <span>上次执行 {formatDate(task.lastRunAt)}</span>
      </div>

      {progress && (
        <div className="mt-3 rounded-xl border border-sky-400/10 bg-sky-400/5 px-4 py-3">
          <div className="flex items-center justify-between text-xs text-sky-200">
            <span>AI 评估中: {progress.evaluatedCount}/{progress.candidateCount}</span>
            <span>命中 {progress.hotspotCount} 个热点</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-sky-400 transition-all duration-300"
              style={{ width: `${progress.candidateCount ? Math.round((progress.evaluatedCount / progress.candidateCount) * 100) : 0}%` }}
            />
          </div>
        </div>
      )}
    </motion.article>
  );
}

function ToastStack({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-3">
      <AnimatePresence>
        {items.map((item) => (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.24 }}
            className="pointer-events-auto rounded-3xl border border-white/12 bg-slate-950/95 p-4 shadow-2xl shadow-slate-950/50 backdrop-blur-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-heading text-sm font-semibold text-white">{item.title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-400">{item.message}</p>
              </div>
              <button
                type="button"
                onClick={() => onDismiss(item.id)}
                className="rounded-full border border-white/10 px-2 py-1 text-xs text-slate-400 transition hover:border-white/20 hover:text-white"
              >
                关闭
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* ────────────────────────────── Main App ────────────────────────────── */

function App() {
  const [dashboard, setDashboard] = useState<Dashboard>(createInitialDashboard);
  const [form, setForm] = useState<TaskForm>(defaultForm);
  const [activeTab, setActiveTab] = useState('radar');
  const [streamStatus, setStreamStatus] = useState('连接中');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [scanAllPending, setScanAllPending] = useState(false);
  const [runningTaskIds, setRunningTaskIds] = useState<string[]>([]);
  const [taskProgress, setTaskProgress] = useState<Record<string, TaskProgress>>({});
  const [notificationCenterOpen, setNotificationCenterOpen] = useState(false);
  const [unreadNotificationIds, setUnreadNotificationIds] = useState<string[]>([]);
  const [highlightedEventId, setHighlightedEventId] = useState<string | null>(null);
  const [notificationPermissionState, setNotificationPermissionState] = useState(
    typeof window !== 'undefined' && window.Notification ? Notification.permission : 'default',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchPage, setSearchPage] = useState(1);
  const [searchProgress, setSearchProgress] = useState<SearchProgress | null>(null);
  const searchIdRef = useRef<string | null>(null);
  const notificationStateRef = useRef({ initialized: false, knownIds: new Set<string>() });
  const hotspotRefs = useRef(new Map<string, HTMLElement>());

  // ─── Reason expand/collapse state ───
  const [expandedReasonIds, setExpandedReasonIds] = useState<Set<string>>(new Set());
  const [allReasonsExpanded, setAllReasonsExpanded] = useState(false);
  const [searchExpandedReasonIds, setSearchExpandedReasonIds] = useState<Set<string>>(new Set());

  // ─── Filter/sort state for radar (events) ───
  const defaultFilters: Filters = { source: '', importance: '', keyword: '', timeRange: '', sort: 'discovered' };
  const [radarFilters, setRadarFilters] = useState<Filters>(defaultFilters);
  const [radarEvents, setRadarEvents] = useState<EventData[]>([]);
  const [radarTotal, setRadarTotal] = useState(0);
  const [radarPage, setRadarPage] = useState(1);
  const [radarLoading, setRadarLoading] = useState(false);

  // ─── Filter/sort state for search ───
  const [searchFilters, setSearchFilters] = useState<Filters>({ source: '', importance: '', keyword: '', timeRange: '', sort: 'relevance' });

  // ─── Client-side sort/filter/pagination for async search results ───
  const filteredSearchResults = useMemo(() => {
    let items = [...searchResults];

    if (searchFilters.source) {
      items = items.filter((c) => c.source === searchFilters.source);
    }
    if (searchFilters.importance) {
      items = items.filter((c) => {
        const imp = c.evaluation?.importance || 'medium';
        return imp === searchFilters.importance;
      });
    }

    const sortParam = searchFilters.sort || 'relevance';
    if (sortParam === 'relevance') {
      items.sort((a, b) => {
        const aRel = a.evaluation?.relevant ? 1 : 0;
        const bRel = b.evaluation?.relevant ? 1 : 0;
        if (aRel !== bRel) return bRel - aRel;
        return (b.evaluation?.relevanceScore || 0) - (a.evaluation?.relevanceScore || 0);
      });
    } else if (sortParam === 'newest') {
      items.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    } else if (sortParam === 'hot') {
      const hs = (c: SearchResultItem) => (c.likeCount || 0) * 3 + (c.retweetCount || 0) * 5 + (c.viewCount || 0) * 0.01 + (c.commentCount || 0) * 2;
      items.sort((a, b) => hs(b) - hs(a));
    } else if (sortParam === 'importance') {
      const impOrder: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
      items.sort((a, b) => {
        const ia = impOrder[a.evaluation?.importance ?? 'medium'] ?? 2;
        const ib = impOrder[b.evaluation?.importance ?? 'medium'] ?? 2;
        if (ia !== ib) return ia - ib;
        return (b.evaluation?.relevanceScore || 0) - (a.evaluation?.relevanceScore || 0);
      });
    }

    return items;
  }, [searchResults, searchFilters]);

  const paginatedSearchResults = useMemo(() => {
    const pageSize = 20;
    return filteredSearchResults.slice((searchPage - 1) * pageSize, searchPage * pageSize);
  }, [filteredSearchResults, searchPage]);

  const acceptedToday = useMemo(() => {
    const today = new Date().toDateString();
    return dashboard.events.filter((event) => new Date(event.detectedAt).toDateString() === today).length;
  }, [dashboard.events]);

  const notificationCount = unreadNotificationIds.length;

  const keywordOptions = useMemo(() =>
    dashboard.tasks.map((t) => ({ value: t.id, label: t.query || t.name })),
    [dashboard.tasks],
  );

  // ─── Fetch events with filter/sort/pagination ───
  const fetchEvents = useCallback(async (filters: Filters, page = 1, append = false) => {
    setRadarLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.source) params.set('source', filters.source);
      if (filters.importance) params.set('importance', filters.importance);
      if (filters.keyword) params.set('keyword', filters.keyword);
      if (filters.timeRange) params.set('timeRange', filters.timeRange);
      if (filters.sort) params.set('sort', filters.sort);
      params.set('page', String(page));
      params.set('pageSize', '20');

      const payload = await requestJson<{ events: EventData[]; total: number }>(`/api/events?${params.toString()}`);
      startTransition(() => {
        if (append) {
          setRadarEvents((prev) => [...prev, ...payload.events]);
        } else {
          setRadarEvents(payload.events);
        }
        setRadarTotal(payload.total);
        setRadarPage(page);
      });
    } catch (err) {
      pushToast('加载失败', (err as Error).message);
    } finally {
      setRadarLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshDashboard();

    const stream = new EventSource('/api/stream');

    stream.addEventListener('connected', () => {
      setStreamStatus('已连接');
    });

    stream.addEventListener('hotspot', async (message) => {
      const payload = JSON.parse(message.data);

      if (window.Notification && Notification.permission === 'granted') {
        new Notification(`热点命中: ${payload.taskName}`, {
          body: payload.event.title,
        });
      }

      await refreshDashboard();
    });

    stream.addEventListener('task-progress', (message) => {
      const payload = JSON.parse(message.data) as TaskProgress;
      setTaskProgress((prev) => ({ ...prev, [payload.taskId]: payload }));
    });

    stream.addEventListener('task-run', async (message) => {
      const payload = JSON.parse(message.data);
      if (payload.taskId) {
        finishTaskRun([payload.taskId]);
        setTaskProgress((prev) => { const next = { ...prev }; delete next[payload.taskId]; return next; });
        setScanAllPending(false);
      }
      await refreshDashboard();
    });

    stream.addEventListener('search-progress', (message) => {
      const payload = JSON.parse(message.data) as SearchProgress;
      if (payload.searchId === searchIdRef.current) {
        setSearchProgress(payload);
      }
    });

    stream.addEventListener('search-result', (message) => {
      const payload = JSON.parse(message.data);
      if (payload.searchId === searchIdRef.current) {
        setSearchResults((prev) => [...prev, payload.item as SearchResultItem]);
      }
    });

    stream.addEventListener('search-complete', (message) => {
      const payload = JSON.parse(message.data);
      if (payload.searchId === searchIdRef.current) {
        setSearchLoading(false);
        setSearchProgress(null);
        setSearchTotal(payload.total || 0);
      }
    });

    stream.onerror = () => {
      setStreamStatus('重连中');
    };

    return () => stream.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchEvents(radarFilters, 1);
  }, [radarFilters, fetchEvents]);

  useEffect(() => {
    setSearchPage(1);
  }, [searchFilters]);

  useEffect(() => {
    const state = notificationStateRef.current;
    const currentIds = dashboard.notifications.map((item) => item.id);

    if (!state.initialized) {
      state.initialized = true;
      state.knownIds = new Set(currentIds);
      return;
    }

    const newIds = currentIds.filter((id) => !state.knownIds.has(id));

    if (newIds.length) {
      setUnreadNotificationIds((current) => Array.from(new Set([...newIds, ...current])));
    }

    state.knownIds = new Set(currentIds);
  }, [dashboard.notifications]);

  useEffect(() => {
    if (!toasts.length) {
      return undefined;
    }

    const timers = toasts.map((toast) =>
      window.setTimeout(() => {
        dismissToast(toast.id);
      }, 4200),
    );

    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [toasts]);

  useEffect(() => {
    if (!notificationCenterOpen) {
      return undefined;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setNotificationCenterOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [notificationCenterOpen]);

  useEffect(() => {
    if (activeTab !== 'radar' || !highlightedEventId) {
      return undefined;
    }

    const scrollTimer = window.setTimeout(() => {
      const node = hotspotRefs.current.get(highlightedEventId);
      node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);

    const clearTimer = window.setTimeout(() => {
      setHighlightedEventId((current) => (current === highlightedEventId ? null : current));
    }, 2600);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [activeTab, highlightedEventId, dashboard.events]);

  function pushToast(title: string, message: string) {
    setToasts((current) => [...current, { id: crypto.randomUUID(), title, message }]);
  }

  function dismissToast(toastId: string) {
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }

  function startTaskRun(taskIds: string[]) {
    setRunningTaskIds((current) => Array.from(new Set([...current, ...taskIds])));
  }

  function finishTaskRun(taskIds: string[]) {
    setRunningTaskIds((current) => current.filter((taskId) => !taskIds.includes(taskId)));
  }

  async function refreshDashboard() {
    setLoading(true);

    try {
      const payload = await requestJson<Dashboard>('/api/dashboard');
      startTransition(() => {
        setDashboard(payload);
      });
      await fetchEvents(radarFilters, 1);
    } catch (err) {
      pushToast('刷新失败', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function updateForm(field: keyof TaskForm, value: string) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function toggleSource(source: string) {
    setForm((current) => {
      const exists = current.sources.includes(source);
      return {
        ...current,
        sources: exists ? current.sources.filter((item) => item !== source) : [...current.sources, source],
      };
    });
  }

  async function handleCreateTask(event: FormEvent) {
    event.preventDefault();

    if (form.sources.length < 2) {
      pushToast('至少两个信息源', '请至少启用两个来源，降低单一来源误报。');
      return;
    }

    try {
      await requestJson('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          intervalMinutes: Number(form.intervalMinutes),
          name: form.name.trim(),
          query: form.query.trim(),
          description: form.description.trim(),
          webhookUrl: form.webhookUrl.trim(),
        }),
      });

      setForm(defaultForm);
      pushToast('任务已创建', '新的监控任务已经加入调度队列。');
      await refreshDashboard();
    } catch (err) {
      pushToast('创建失败', (err as Error).message);
    }
  }

  async function runTask(taskId: string) {
    startTaskRun([taskId]);

    try {
      await requestJson(`/api/tasks/${taskId}/run`, { method: 'POST' });
      pushToast('扫描已启动', '任务正在后台执行，完成后自动刷新。');
    } catch (err) {
      pushToast('执行失败', (err as Error).message);
      finishTaskRun([taskId]);
    }
  }

  async function runAllTasks() {
    const enabledTasks = dashboard.tasks.filter((task) => task.enabled);

    if (!enabledTasks.length) {
      pushToast('没有可执行任务', '请先启用至少一个监控任务，再执行立即扫描。');
      return;
    }

    const taskIds = enabledTasks.map((task) => task.id);
    setScanAllPending(true);
    startTaskRun(taskIds);

    try {
      const results = await Promise.allSettled(
        taskIds.map((taskId) => requestJson(`/api/tasks/${taskId}/run`, { method: 'POST' })),
      );

      const successCount = results.filter((result) => result.status === 'fulfilled').length;
      const failureCount = results.length - successCount;

      if (successCount) {
        pushToast('扫描已启动', `${successCount} 个任务正在后台扫描，完成后自动刷新。`);
      }

      if (failureCount) {
        pushToast('部分任务未启动', `${failureCount} 个任务启动失败，请稍后重试。`);
        const failedIds = taskIds.filter((_, i) => results[i].status === 'rejected');
        finishTaskRun(failedIds);
      }
    } catch (err) {
      pushToast('执行失败', (err as Error).message);
      finishTaskRun(taskIds);
      setScanAllPending(false);
    }
  }

  async function toggleTask(task: TaskData) {
    try {
      await requestJson(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !task.enabled }),
      });

      await refreshDashboard();
    } catch (err) {
      pushToast('更新失败', (err as Error).message);
    }
  }

  async function deleteTask(task: TaskData) {
    const confirmed = window.confirm(`确认删除任务"${task.name}"？关联热点、候选和通知记录会一起清理。`);

    if (!confirmed) {
      return;
    }

    try {
      await requestJson(`/api/tasks/${task.id}`, { method: 'DELETE' });
      pushToast('任务已删除', '监控任务和关联记录已清理。');
      await refreshDashboard();
    } catch (err) {
      pushToast('删除失败', (err as Error).message);
    }
  }

  async function enableBrowserNotifications() {
    if (!window.Notification) {
      pushToast('浏览器不支持', '当前浏览器不支持系统通知。');
      return;
    }

    const result = await Notification.requestPermission();
    setNotificationPermissionState(result);
    pushToast('通知权限', `当前状态：${result}`);
  }

  function toggleNotificationCenter() {
    setNotificationCenterOpen((current) => {
      const next = !current;

      if (next) {
        setUnreadNotificationIds([]);
      }

      return next;
    });
  }

  async function handleSearch(event: FormEvent) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    setSearchLoading(true);
    setSearchResults([]);
    setSearchTotal(0);
    setSearchPage(1);
    setSearchProgress(null);
    setSearchExpandedReasonIds(new Set());

    try {
      const payload = await requestJson<{ searchId: string }>('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
      });
      searchIdRef.current = payload.searchId;
    } catch (err) {
      pushToast('搜索失败', (err as Error).message);
      setSearchLoading(false);
    }
  }

  function goToSearchPage(nextPage: number) {
    setSearchPage(nextPage);
  }

  function handleRadarFilterChange(key: string, value: string) {
    setRadarFilters((prev) => ({ ...prev, [key]: value }));
    setRadarPage(1);
  }

  function handleSearchFilterChange(key: string, value: string) {
    setSearchFilters((prev) => ({ ...prev, [key]: value }));
  }

  function handleRadarPageChange(newPage: number) {
    fetchEvents(radarFilters, newPage);
  }

  function toggleReasonExpanded(eventId: string) {
    setExpandedReasonIds((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  }

  function toggleSearchReasonExpanded(eventId: string) {
    setSearchExpandedReasonIds((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  }

  function toggleAllReasons() {
    if (allReasonsExpanded) {
      setExpandedReasonIds(new Set());
    } else {
      setExpandedReasonIds(new Set(radarEvents.map((e) => e.id)));
    }
    setAllReasonsExpanded((v) => !v);
  }

  function registerHotspotRef(eventId: string, node: HTMLElement | null) {
    if (node) {
      hotspotRefs.current.set(eventId, node);
      return;
    }

    hotspotRefs.current.delete(eventId);
  }

  function openNotificationTarget(notification: NotificationData, eventId: string) {
    setUnreadNotificationIds((current) => current.filter((id) => id !== notification.id));
    setDashboard((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== notification.id),
    }));
    setNotificationCenterOpen(false);
    setActiveTab('radar');
    setHighlightedEventId(eventId);
    fetch(`/api/notifications/${notification.id}`, { method: 'DELETE' }).catch(() => {});
  }

  function clearAllNotifications() {
    setUnreadNotificationIds([]);
    setDashboard((prev) => ({ ...prev, notifications: [] }));
    setNotificationCenterOpen(false);
    fetch('/api/notifications', { method: 'DELETE' }).catch(() => {});
  }

  const radarMetrics = [
    { label: '总热点', value: dashboard.stats.totalEvents, tone: 'sky', icon: Activity },
    { label: '今日新增', value: acceptedToday, tone: 'cyan', icon: Clock, valueClassName: 'text-emerald-400' },
    { label: '紧急热点', value: dashboard.stats.urgentEvents ?? 0, tone: 'rose', icon: AlertTriangle, valueClassName: 'text-rose-400' },
    { label: '监控词', value: dashboard.stats.activeTasks, tone: 'emerald', icon: Crosshair },
  ];

  const tabs: TabItem[] = [
    { id: 'radar', label: '热点雷达', icon: LayoutDashboard },
    { id: 'tasks', label: '监控词', icon: Radar },
    { id: 'search', label: '搜索', icon: Search },
  ];

  function renderRadarPage() {
    return (
      <>
        <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {radarMetrics.map((m) => (
            <MetricCard key={m.label} label={m.label} value={m.value} tone={m.tone} icon={m.icon} valueClassName={m.valueClassName} />
          ))}
        </section>

        <section className="mt-8">
          <CardSpotlight className="p-6 sm:p-7">
            <SectionHeader
              title="实时热点流"
              note="按时间查看最新命中，快速确认来源、可信度和后续跟进价值。"
            />

            <div className="mb-5">
              <FilterSortBar
                filters={radarFilters}
                onFilterChange={handleRadarFilterChange}
                keywordOptions={keywordOptions}
                showKeyword
              />
            </div>

            <div className="grid gap-4">
              {radarLoading && !radarEvents.length ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw className="h-6 w-6 animate-spin text-sky-300" />
                  <span className="ml-3 text-sm text-slate-400">加载中...</span>
                </div>
              ) : radarEvents.length ? (
                <>
                  {radarEvents.map((event, index) => (
                    <HotspotCard
                      key={event.id}
                      event={event}
                      index={index}
                      isHighlighted={highlightedEventId === event.id}
                      registerRef={registerHotspotRef}
                      reasonExpanded={expandedReasonIds.has(event.id)}
                      onToggleReason={toggleReasonExpanded}
                    />
                  ))}
                  <Pagination
                    page={radarPage}
                    total={radarTotal}
                    pageSize={20}
                    onPageChange={handleRadarPageChange}
                    loading={radarLoading}
                  />
                </>
              ) : (
                <EmptyState title="暂无热点命中" description="任务执行后，只要候选通过 AI 相关性和可信度阈值，这里就会出现新的信号。" />
              )}
            </div>
          </CardSpotlight>
        </section>
      </>
    );
  }

  function renderTasksPage() {
    return (
      <section className="mt-6 grid gap-6 xl:grid-cols-[0.84fr_1.16fr]">
        <CardSpotlight className="p-6 sm:p-7">
          <SectionHeader title="新建监控任务" note="配置监控主题、扫描节奏和来源范围，任务创建后会立即进入工作流。" />

          <form className="grid gap-4" onSubmit={handleCreateTask}>
            <label className="grid gap-2 text-sm text-slate-300">
              <span>任务名称</span>
              <input
                required
                value={form.name}
                onChange={(event) => updateForm('name', event.target.value)}
                className="min-h-12 rounded-2xl border border-white/10 bg-slate-950/70 px-4 text-white outline-none transition focus:border-sky-400/50"
                placeholder="例如：AI 大模型更新预警"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-2 text-sm text-slate-300">
                <span>监控类型</span>
                <select
                  value={form.type}
                  onChange={(event) => updateForm('type', event.target.value)}
                  className="min-h-12 rounded-2xl border border-white/10 bg-slate-950/70 px-4 text-white outline-none transition focus:border-sky-400/50"
                >
                  <option value="keyword">关键词监控</option>
                  <option value="discovery">范围热点发现</option>
                </select>
              </label>

              <label className="grid gap-2 text-sm text-slate-300">
                <span>轮询间隔</span>
                <select
                  value={form.intervalMinutes}
                  onChange={(event) => updateForm('intervalMinutes', event.target.value)}
                  className="min-h-12 rounded-2xl border border-white/10 bg-slate-950/70 px-4 text-white outline-none transition focus:border-sky-400/50"
                >
                  <option value="5">5 分钟</option>
                  <option value="10">10 分钟</option>
                  <option value="20">20 分钟</option>
                  <option value="30">30 分钟</option>
                  <option value="60">60 分钟</option>
                </select>
              </label>
            </div>

            <label className="grid gap-2 text-sm text-slate-300">
              <span>关键词 / 范围</span>
              <textarea
                required
                rows={3}
                value={form.query}
                onChange={(event) => updateForm('query', event.target.value)}
                className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none transition focus:border-sky-400/50"
                placeholder="例如：GPT-5，OpenAI 更新，美联储降息，全球芯片政策变化"
              />
            </label>

            <label className="grid gap-2 text-sm text-slate-300">
              <span>说明</span>
              <textarea
                rows={3}
                value={form.description}
                onChange={(event) => updateForm('description', event.target.value)}
                className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none transition focus:border-sky-400/50"
                placeholder="例如：只关注正式发布、官方账号、权威媒体，不接收炒作和二手传闻。"
              />
            </label>

            <label className="grid gap-2 text-sm text-slate-300">
              <span>Webhook</span>
              <input
                type="url"
                value={form.webhookUrl}
                onChange={(event) => updateForm('webhookUrl', event.target.value)}
                className="min-h-12 rounded-2xl border border-white/10 bg-slate-950/70 px-4 text-white outline-none transition focus:border-sky-400/50"
                placeholder="https://example.com/hook"
              />
            </label>

            <div className="grid gap-3">
              <span className="text-sm text-slate-300">数据源</span>
              <div className="grid gap-4">
                {sourceCategories.map((category) => (
                  <div key={category.label} className="grid gap-2">
                    <span className="text-xs font-medium tracking-wide text-slate-500">{category.label}</span>
                    <div className="flex flex-wrap gap-2">
                      {category.sources.map((source) => {
                        const checked = form.sources.includes(source);
                        return (
                          <button
                            key={source}
                            type="button"
                            onClick={() => toggleSource(source)}
                            className={cn(
                              'rounded-full border px-4 py-2 text-sm transition',
                              checked
                                ? 'border-sky-400/30 bg-sky-400/10 text-sky-100'
                                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:text-white',
                            )}
                          >
                            {sourceLabels[source]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col items-start gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
              <HoverBorderGradient type="submit" className="min-w-36 gap-2 px-5 py-3">
                <Play className="h-4 w-4" />
                建立任务
              </HoverBorderGradient>
              <p className="text-sm leading-6 text-slate-500">建议保持 2 到 4 个来源，兼顾覆盖面与质量。</p>
            </div>
          </form>
        </CardSpotlight>

        <CardSpotlight className="p-6 sm:p-7">
          <SectionHeader title="监控任务列表" note="集中管理启停、手动扫描和策略调整，便于持续优化监控效果。" />

          <div className="grid gap-4">
            {dashboard.tasks.length ? (
              dashboard.tasks.map((task, index) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  index={index}
                  onRun={runTask}
                  onToggle={toggleTask}
                  onDelete={deleteTask}
                  isRunning={runningTaskIds.includes(task.id)}
                  progress={taskProgress[task.id]}
                />
              ))
            ) : (
              <EmptyState title="还没有监控任务" description="先创建一个任务，把你想追踪的 AI 动态、宏观主题或关键词放进系统。" />
            )}
          </div>
        </CardSpotlight>
      </section>
    );
  }

  function renderSearchPage() {
    return (
      <section className="mt-6 grid gap-6">
        <CardSpotlight className="p-5 sm:p-6">
          <form onSubmit={handleSearch} className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索热点内容..."
                className="min-h-14 w-full rounded-2xl border border-white/10 bg-slate-950/70 pl-12 pr-4 text-white outline-none transition placeholder:text-slate-500 focus:border-sky-400/50"
              />
            </div>
            <HoverBorderGradient type="submit" disabled={searchLoading} className="min-w-28 gap-2 px-6 py-3">
              <Search className="h-4 w-4" />
              {searchLoading ? '搜索中...' : '搜索'}
            </HoverBorderGradient>
          </form>

          {/* Search filter/sort bar */}
          <div className="mt-4">
            <FilterSortBar
              filters={searchFilters}
              onFilterChange={handleSearchFilterChange}
            />
          </div>

          {/* Search progress bar */}
          {searchProgress && (
            <div className="mt-4 rounded-xl border border-sky-400/10 bg-sky-400/5 px-4 py-3">
              <div className="flex items-center justify-between text-xs text-sky-200">
                <span>AI 评估中: {searchProgress.evaluatedCount}/{searchProgress.candidateCount}</span>
                <span>相关 {searchProgress.hotspotCount} 条</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-sky-400 transition-all duration-300"
                  style={{ width: `${searchProgress.candidateCount ? Math.round((searchProgress.evaluatedCount / searchProgress.candidateCount) * 100) : 0}%` }}
                />
              </div>
            </div>
          )}
        </CardSpotlight>

        <div className="grid gap-4">
          {searchLoading && !searchResults.length ? (
            <div className="flex items-center justify-center py-16">
              <RefreshCw className="h-6 w-6 animate-spin text-sky-300" />
              <span className="ml-3 text-sm text-slate-400">正在从多个来源获取并评估结果...</span>
            </div>
          ) : paginatedSearchResults.length ? (
            paginatedSearchResults.map((item, index) => {
              const normalized = normalizeSearchItem(item);
              return (
                <HotspotCard
                  key={normalized.id}
                  event={normalized}
                  index={index}
                  isHighlighted={false}
                  registerRef={() => {}}
                  reasonExpanded={searchExpandedReasonIds.has(normalized.id)}
                  onToggleReason={toggleSearchReasonExpanded}
                />
              );
            })
          ) : searchQuery.trim() && !searchLoading ? (
            <EmptyState title="没有搜索结果" description="尝试更换关键词，或扩大搜索范围。" />
          ) : !searchQuery.trim() ? (
            <EmptyState title="输入关键词开始搜索" description="搜索结果将从多个信息来源实时获取，并经过 AI 评估后展示。" />
          ) : null}
          {filteredSearchResults.length ? (
            <Pagination
              page={searchPage}
              total={filteredSearchResults.length}
              pageSize={20}
              onPageChange={goToSearchPage}
              loading={false}
            />
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#040816] text-slate-100">
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(148,163,184,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.05)_1px,transparent_1px)] bg-[size:72px_72px] opacity-30 [mask-image:radial-gradient(circle_at_top,black,transparent_78%)]" />
      <Spotlight className="-top-36 left-[-12%] h-[24rem] w-[24rem]" />
      <Spotlight className="right-[-8%] top-24 h-[20rem] w-[20rem] [animation-delay:0.35s]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[1380px] flex-col px-4 pb-10 pt-4 sm:px-6 lg:px-8">
        <header className="rounded-[30px] border border-white/10 bg-slate-950/80 backdrop-blur-2xl">
          <div className="flex flex-col gap-5 px-4 py-4 sm:px-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-4">
                <div className="relative flex h-16 w-16 items-center justify-center rounded-[22px] bg-gradient-to-br from-sky-400 via-blue-500 to-cyan-300 shadow-lg shadow-sky-500/20">
                  <Flame className="h-7 w-7 text-slate-950" />
                  <span className="absolute bottom-1.5 right-1.5 h-3 w-3 rounded-full border border-slate-950/50 bg-emerald-300" />
                </div>

                <div>
                  <h1 className="font-heading text-4xl font-semibold text-white">HotPulse</h1>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-slate-400">
                    <span>AI 热点雷达</span>
                    <span className="inline-flex items-center gap-2">
                      <span className={cn('h-2 w-2 rounded-full', streamStatus === '已连接' ? 'bg-emerald-300' : 'bg-amber-300')} />
                      {streamStatus}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 self-end lg:self-auto">
                <button
                  type="button"
                  onClick={runAllTasks}
                  disabled={scanAllPending}
                  className="inline-flex min-h-14 items-center gap-3 rounded-[20px] bg-gradient-to-r from-blue-500 to-sky-300 px-6 text-lg font-medium text-white shadow-[0_16px_40px_rgba(59,130,246,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-75"
                >
                  <RefreshCw className={cn('h-5 w-5', scanAllPending ? 'animate-spin' : '')} />
                  {scanAllPending ? '扫描中...' : '立即扫描'}
                </button>

                <button
                  type="button"
                  onClick={toggleNotificationCenter}
                  className="relative inline-flex h-14 w-14 items-center justify-center rounded-[18px] border border-white/10 bg-white/[0.04] text-slate-200 transition hover:border-white/20 hover:bg-white/[0.08]"
                  aria-label="打开通知中心"
                >
                  <Bell className="h-6 w-6" />
                  {notificationCount ? (
                    <span className="absolute -right-1.5 -top-1.5 min-w-6 rounded-full bg-rose-500 px-1.5 py-0.5 text-center text-xs font-semibold text-white shadow-lg shadow-rose-500/30">
                      {notificationCount > 9 ? '9+' : notificationCount}
                    </span>
                  ) : null}
                </button>
              </div>
            </div>

            <nav className="flex flex-wrap items-center gap-3 border-t border-white/6 pt-4">
              {tabs.map((item) => (
                <PageTab key={item.id} item={item} activeTab={activeTab} onChange={setActiveTab} />
              ))}
            </nav>
          </div>
        </header>

        {activeTab === 'radar' ? renderRadarPage() : null}
        {activeTab === 'tasks' ? renderTasksPage() : null}
        {activeTab === 'search' ? renderSearchPage() : null}
      </div>

      <ToastStack items={toasts} onDismiss={dismissToast} />

      {notificationCenterOpen ? (
        <NotificationCenter
          notifications={dashboard.notifications}
          events={dashboard.events}
          unreadCount={notificationCount}
          onSelectNotification={openNotificationTarget}
          onClearAll={clearAllNotifications}
          onClose={() => setNotificationCenterOpen(false)}
        />
      ) : null}
    </div>
  );
}

export default App;
