import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, CheckCircle2, Clock3, Flame, LayoutDashboard, Play, Radar, RefreshCw, Search, Trash2 } from 'lucide-react';
import { CardSpotlight } from './components/ui/card-spotlight.jsx';
import { HoverBorderGradient } from './components/ui/hover-border-gradient.jsx';
import { Spotlight } from './components/ui/spotlight.jsx';
import { cn } from './lib/utils.js';

const sourceLabels = {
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
  'openai-newsroom': 'OpenAI Newsroom',
  'anthropic-newsroom': 'Anthropic Newsroom',
  'google-deepmind-news': 'Google DeepMind News',
};

const defaultSources = ['google-news-rss', 'duckduckgo-search', 'twitterapi.io', 'official-ai-news', 'hackernews', 'brave-search', 'bilibili', 'bing', 'weixin'];

const defaultForm = {
  name: '',
  type: 'keyword',
  query: '',
  description: '',
  intervalMinutes: '20',
  webhookUrl: '',
  sources: defaultSources,
};

function createInitialDashboard() {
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

function formatDate(value) {
  if (!value) {
    return '未执行';
  }

  return new Date(value).toLocaleString('zh-CN', {
    hour12: false,
  });
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || '请求失败');
  }

  return payload;
}

function EmptyState({ title, description }) {
  return (
    <div className="rounded-[24px] border border-dashed border-white/12 bg-white/[0.025] px-5 py-6 text-sm text-slate-400">
      <p className="font-medium text-slate-200">{title}</p>
      <p className="mt-2 leading-6">{description}</p>
    </div>
  );
}

function SectionHeader({ title, note, action }) {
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

function StatusPill({ children, tone = 'slate' }) {
  const tones = {
    slate: 'border-white/10 bg-white/[0.04] text-slate-300',
    sky: 'border-sky-400/20 bg-sky-400/10 text-sky-200',
    emerald: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-200',
    amber: 'border-amber-400/20 bg-amber-400/10 text-amber-200',
    rose: 'border-rose-400/20 bg-rose-400/10 text-rose-200',
  };

  return (
    <span className={cn('inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium', tones[tone])}>
      {children}
    </span>
  );
}

function formatCandidateReason(candidate) {
  const evaluation = candidate.evaluation || {};
  const tags = evaluation.tags || [];

  if (tags.includes('AI服务降级')) {
    return evaluation.reason || 'AI 服务已自动降级，当前结果由规则补充判断生成。';
  }

  return evaluation.reason || '系统已生成候选判断，可直接用于后续筛选。';
}

function formatCandidateTags(candidate) {
  const evaluation = candidate.evaluation || {};
  const tags = Array.isArray(evaluation.tags) ? evaluation.tags : [];

  return tags.slice(0, 3).map((tag) => {
    if (tag === 'AI服务降级') {
      return 'AI降级';
    }

    if (tag === '规则补充判断') {
      return '规则判断';
    }

    if (tag === '相关性偏弱') {
      return '相关性偏弱';
    }

    return tag;
  });
}

function getCandidateLane(candidate) {
  const evaluation = candidate.evaluation || {};
  const confidence = Number(evaluation.confidence || 0);

  if (evaluation.actionLevel === 'priority_followup') {
    return 'priority';
  }

  if (evaluation.actionLevel === 'watch') {
    return 'watch';
  }

  if (evaluation.actionLevel === 'hold') {
    return 'hold';
  }

  if (evaluation.relevant && confidence >= 0.72 && evaluation.authenticity !== 'fake_or_irrelevant') {
    return 'priority';
  }

  if (evaluation.authenticity === 'unclear' || evaluation.relevant || confidence >= 0.45) {
    return 'watch';
  }

  return 'hold';
}

function resolveNotificationEventId(notification, events) {
  const payload = notification.payload || {};

  if (payload.eventId && events.some((event) => event.id === payload.eventId)) {
    return payload.eventId;
  }

  const title = payload.title || payload.eventTitle;

  if (!title) {
    return null;
  }

  const matchedEvent = events.find((event) => event.title === title && (!payload.source || event.source === payload.source));
  return matchedEvent?.id || null;
}

function PageTab({ item, activeTab, onChange }) {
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

function MetricCard({ label, value, tone = 'sky' }) {
  const toneStyles = {
    sky: 'from-sky-400/16 via-sky-400/3 to-transparent',
    cyan: 'from-cyan-400/16 via-cyan-400/3 to-transparent',
    rose: 'from-rose-400/16 via-rose-400/3 to-transparent',
    emerald: 'from-emerald-400/16 via-emerald-400/3 to-transparent',
  };

  return (
    <CardSpotlight className="p-4 sm:p-5">
      <div className={cn('absolute inset-x-0 top-0 h-px bg-gradient-to-r opacity-80', toneStyles[tone])} />
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-4 font-heading text-[2.6rem] font-semibold text-white sm:text-5xl">{value}</p>
    </CardSpotlight>
  );
}

function OverviewStatCard({ label, value, note, tone = 'sky' }) {
  const toneStyles = {
    sky: 'border-sky-400/18 bg-sky-400/8 text-sky-100',
    cyan: 'border-cyan-400/18 bg-cyan-400/8 text-cyan-100',
    emerald: 'border-emerald-400/18 bg-emerald-400/8 text-emerald-100',
    amber: 'border-amber-400/18 bg-amber-400/8 text-amber-100',
  };

  return (
    <div className="rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-400">{label}</p>
          <p className="mt-3 font-heading text-3xl text-white">{value}</p>
        </div>
        <span className={cn('rounded-full border px-3 py-1 text-xs font-medium', toneStyles[tone])}>{note}</span>
      </div>
    </div>
  );
}

function HotspotCard({ event, index, isHighlighted, registerRef }) {
  return (
    <motion.article
      key={event.id}
      ref={(node) => registerRef(event.id, node)}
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
      <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.18em] text-slate-500">
        <span>{sourceLabels[event.source] || event.source}</span>
        <span>{formatDate(event.detectedAt)}</span>
      </div>
      <h3 className="mt-4 font-heading text-[1.45rem] leading-8 text-white">{event.title}</h3>
      <p className="mt-3 text-sm leading-7 text-slate-300">{event.summary}</p>
      <p className="mt-3 text-sm leading-7 text-slate-500">{event.reason}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <StatusPill tone="sky">可信度 {Math.round(event.confidence * 100)}%</StatusPill>
        <StatusPill tone="slate">{event.authenticity}</StatusPill>
        {(event.tags || []).slice(0, 3).map((tag) => (
          <StatusPill key={tag} tone="slate">
            {tag}
          </StatusPill>
        ))}
      </div>
      <div className="mt-5">
        <a
          href={event.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-200 transition hover:border-white/20 hover:text-white"
        >
          查看来源
        </a>
      </div>
    </motion.article>
  );
}

function CandidateCard({ candidate, index, compact = false, showLink = false }) {
  const evaluation = candidate.evaluation || {};
  const tone = evaluation.relevant ? 'emerald' : evaluation.authenticity === 'unclear' ? 'amber' : 'rose';
  const resultLabel = evaluation.relevant ? '通过' : evaluation.authenticity === 'unclear' ? '待人工' : '已拒绝';

  return (
    <motion.article
      key={candidate.id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: index * 0.02 }}
      className="rounded-[24px] border border-white/10 bg-white/[0.035] p-5"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.18em] text-slate-500">
        <span>{sourceLabels[candidate.source] || candidate.source}</span>
        <span>{formatDate(candidate.detectedAt)}</span>
      </div>
      <h3 className="mt-3 font-heading text-lg leading-7 text-white">{candidate.title}</h3>
      <p className="mt-3 text-sm leading-7 text-slate-300">{candidate.summary || candidate.contentSnippet || '暂无摘要'}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <StatusPill tone={tone}>{resultLabel}</StatusPill>
        <StatusPill tone="slate">可信度 {Math.round((evaluation.confidence || 0) * 100)}%</StatusPill>
        <StatusPill tone="slate">{evaluation.authenticity || '未评估'}</StatusPill>
        {formatCandidateTags(candidate).map((tag) => (
          <StatusPill key={tag} tone={tag === 'AI降级' ? 'amber' : 'slate'}>
            {tag}
          </StatusPill>
        ))}
      </div>
      <p className="mt-3 text-sm leading-7 text-slate-500">{formatCandidateReason(candidate)}</p>
      {!compact && showLink && candidate.url ? (
        <div className="mt-4">
          <a
            href={candidate.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-200 transition hover:border-white/20 hover:text-white"
          >
            查看原文
          </a>
        </div>
      ) : null}
    </motion.article>
  );
}

function IntelligenceCandidateCard({ candidate, index }) {
  const evaluation = candidate.evaluation || {};
  const confidence = Math.round((evaluation.confidence || 0) * 100);
  const tone = evaluation.relevant ? 'emerald' : evaluation.authenticity === 'unclear' ? 'amber' : 'slate';
  const statusLabel = evaluation.relevant ? '优先跟进' : evaluation.authenticity === 'unclear' ? '继续观察' : '暂缓处理';

  return (
    <motion.article
      key={candidate.id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: index * 0.02 }}
      className="min-w-0 rounded-[26px] border border-white/10 bg-white/[0.035] p-5"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.16em] text-slate-500">
          <span>{sourceLabels[candidate.source] || candidate.source}</span>
          <span>{formatDate(candidate.detectedAt)}</span>
        </div>

        <h3 className="max-w-[28ch] break-words font-heading text-[1.55rem] leading-9 text-white">{candidate.title}</h3>

        <p className="max-w-none break-words text-sm leading-7 text-slate-300">
          {candidate.summary || candidate.contentSnippet || '系统已收录该候选，等待进一步判断。'}
        </p>

        <p className="break-words rounded-2xl border border-white/8 bg-slate-950/60 px-4 py-3 text-sm leading-7 text-slate-400">
          {formatCandidateReason(candidate)}
        </p>

        <div className="rounded-[22px] border border-white/8 bg-slate-950/55 p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-3">
              <StatusPill tone={tone}>{statusLabel}</StatusPill>
              <div>
                <p className="text-sm text-slate-500">可信度</p>
                <p className="mt-2 font-heading text-3xl text-white">{confidence}%</p>
              </div>
            </div>

            {candidate.url ? (
              <a
                href={candidate.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] px-5 py-2 text-sm text-slate-200 transition hover:border-white/20 hover:text-white"
              >
                查看原文
              </a>
            ) : null}
          </div>

          <div className="mt-4 flex flex-wrap gap-2 border-t border-white/8 pt-4">
            <StatusPill tone="slate">{evaluation.authenticity || '未评估'}</StatusPill>
            {formatCandidateTags(candidate).map((tag) => (
              <StatusPill key={tag} tone={tag === 'AI降级' ? 'amber' : 'slate'}>
                {tag}
              </StatusPill>
            ))}
          </div>
        </div>
      </div>
    </motion.article>
  );
}

function IntelligenceLane({ title, note, tone, items }) {
  const toneClass = {
    emerald: 'border-emerald-400/18 bg-emerald-400/8 text-emerald-100',
    amber: 'border-amber-400/18 bg-amber-400/8 text-amber-100',
    slate: 'border-white/10 bg-white/[0.04] text-slate-200',
  };

  return (
    <div className="min-w-0 rounded-[26px] border border-white/10 bg-white/[0.03] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-heading text-xl text-white">{title}</h3>
          <p className="mt-2 text-sm leading-6 text-slate-400">{note}</p>
        </div>
        <span className={cn('rounded-full border px-3 py-1 text-xs font-medium', toneClass[tone])}>{items.length} 条</span>
      </div>

      <div className="mt-4 grid gap-4">
        {items.length ? (
          items.map((candidate, index) => <IntelligenceCandidateCard key={candidate.id} candidate={candidate} index={index} />)
        ) : (
          <EmptyState title="当前分组为空" description="新候选进入后，系统会根据相关性、可信度和跟进优先级自动归类。" />
        )}
      </div>
    </div>
  );
}

function NotificationCenter({ notifications, events, unreadCount, permissionState, onRequestPermission, onSelectNotification, onClose }) {
  const recentNotifications = notifications.slice(0, 6);

  return (
    <>
      <button
        type="button"
        aria-label="关闭通知中心"
        onClick={onClose}
        className="fixed inset-0 z-[70] bg-slate-950/44 backdrop-blur-[2px]"
      />

      <div className="fixed right-4 top-24 z-[80] w-[min(26rem,calc(100vw-2rem))] rounded-[24px] border border-white/10 bg-slate-950/95 p-4 shadow-[0_28px_80px_rgba(2,6,23,0.42)] backdrop-blur-2xl sm:right-6 lg:right-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-heading text-xl text-white">通知中心</p>
            <p className="mt-1 text-sm leading-6 text-slate-400">最新命中、投递状态和对应热点入口集中展示。</p>
          </div>
          <StatusPill tone={unreadCount ? 'rose' : 'slate'}>{unreadCount ? `${unreadCount} 条未读` : '已读'}</StatusPill>
        </div>

        <div className="mt-4 rounded-[20px] border border-white/8 bg-white/[0.03] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm text-slate-300">浏览器提醒</p>
              <p className="mt-1 text-sm text-slate-500">授权后，新热点会在系统层直接弹出提醒。</p>
            </div>
            <button
              type="button"
              onClick={onRequestPermission}
              className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-200 transition hover:border-white/20 hover:text-white"
            >
              {permissionState === 'granted' ? '已启用' : '启用提醒'}
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {recentNotifications.length ? (
            recentNotifications.map((item) => {
              const linkedEventId = resolveNotificationEventId(item, events);
              const Component = linkedEventId ? 'button' : 'div';

              return (
                <Component
                  key={item.id}
                  type={linkedEventId ? 'button' : undefined}
                  onClick={linkedEventId ? () => onSelectNotification(item, linkedEventId) : undefined}
                  className={cn(
                    'w-full rounded-[20px] border border-white/8 bg-white/[0.03] p-4 text-left transition',
                    linkedEventId ? 'hover:border-sky-400/30 hover:bg-sky-400/[0.05]' : '',
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-white">{item.payload?.title || item.payload?.eventTitle || '最新通知'}</p>
                    <StatusPill tone={item.status === 'delivered' ? 'emerald' : 'amber'}>
                      {item.status === 'delivered' ? '已送达' : '待处理'}
                    </StatusPill>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-400">{formatDate(item.createdAt)}</p>
                  <p className="mt-2 text-sm leading-6 text-slate-500">{item.target}</p>
                  {linkedEventId ? <p className="mt-2 text-xs tracking-[0.14em] text-sky-200">点击可定位到对应热点</p> : null}
                </Component>
              );
            })
          ) : (
            <EmptyState title="通知已准备就绪" description="新热点到达后，系统会把最新提醒放在这里。" />
          )}
        </div>

        <div className="mt-4 flex justify-end">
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

function NotificationCard({ item, index }) {
  return (
    <motion.article
      key={item.id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: index * 0.02 }}
      className="rounded-[24px] border border-white/10 bg-white/[0.035] p-5"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.18em] text-slate-500">
        <span>{item.type}</span>
        <span>{formatDate(item.createdAt)}</span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <h3 className="font-heading text-lg text-white">{item.status === 'delivered' ? '发送成功' : '发送失败'}</h3>
        <StatusPill tone={item.status === 'delivered' ? 'emerald' : 'rose'}>{item.status}</StatusPill>
      </div>
      <p className="mt-3 break-all text-sm leading-7 text-slate-300">{item.target}</p>
      <pre className="mt-4 overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/70 p-4 font-mono text-xs leading-6 text-slate-400">
        {JSON.stringify(item.payload, null, 2)}
      </pre>
    </motion.article>
  );
}

function TaskCard({ task, index, onRun, onToggle, onDelete, isRunning = false }) {
  const tone = task.lastRunStatus === 'failed' ? 'rose' : task.enabled ? 'emerald' : 'slate';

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
            className="inline-flex items-center gap-2 rounded-full border border-sky-400/20 bg-sky-400/10 px-4 py-2 text-sm text-sky-100 transition hover:border-sky-400/40 disabled:cursor-not-allowed disabled:opacity-70"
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
    </motion.article>
  );
}

function ToastStack({ items, onDismiss }) {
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

function App() {
  const [dashboard, setDashboard] = useState(createInitialDashboard);
  const [form, setForm] = useState(defaultForm);
  const [activeTab, setActiveTab] = useState('radar');
  const [streamStatus, setStreamStatus] = useState('连接中');
  const [toasts, setToasts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [scanAllPending, setScanAllPending] = useState(false);
  const [runningTaskIds, setRunningTaskIds] = useState([]);
  const [notificationCenterOpen, setNotificationCenterOpen] = useState(false);
  const [unreadNotificationIds, setUnreadNotificationIds] = useState([]);
  const [highlightedEventId, setHighlightedEventId] = useState(null);
  const [notificationPermissionState, setNotificationPermissionState] = useState(
    typeof window !== 'undefined' && window.Notification ? Notification.permission : 'default',
  );
  const notificationStateRef = useRef({ initialized: false, knownIds: new Set() });
  const hotspotRefs = useRef(new Map());

  const acceptedToday = useMemo(() => {
    const today = new Date().toDateString();
    return dashboard.events.filter((event) => new Date(event.detectedAt).toDateString() === today).length;
  }, [dashboard.events]);

  const pendingReviewCount = useMemo(() => {
    return dashboard.candidates.filter((candidate) => candidate.evaluation?.authenticity === 'unclear').length;
  }, [dashboard.candidates]);

  const candidateLanes = useMemo(() => {
    return dashboard.candidates.reduce(
      (groups, candidate) => {
        groups[getCandidateLane(candidate)].push(candidate);
        return groups;
      },
      { priority: [], watch: [], hold: [] },
    );
  }, [dashboard.candidates]);

  const notificationCount = unreadNotificationIds.length;

  useEffect(() => {
    refreshDashboard();

    const stream = new EventSource('/api/stream');

    stream.addEventListener('connected', () => {
      setStreamStatus('已连接');
    });

    stream.addEventListener('hotspot', async (message) => {
      const payload = JSON.parse(message.data);
      pushToast('发现新热点', `${payload.taskName}: ${payload.event.title}`);

      if (window.Notification && Notification.permission === 'granted') {
        new Notification(`热点命中: ${payload.taskName}`, {
          body: payload.event.title,
        });
      }

      await refreshDashboard();
    });

    stream.addEventListener('task-run', async (message) => {
      const payload = JSON.parse(message.data);
      pushToast(`任务${payload.status === 'success' ? '完成' : '失败'}`, payload.taskName || '监控任务');
      await refreshDashboard();
    });

    stream.onerror = () => {
      setStreamStatus('重连中');
    };

    return () => stream.close();
  }, []);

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

    function handleKeyDown(event) {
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

  function pushToast(title, message) {
    setToasts((current) => [...current, { id: crypto.randomUUID(), title, message }]);
  }

  function dismissToast(toastId) {
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }

  function startTaskRun(taskIds) {
    setRunningTaskIds((current) => Array.from(new Set([...current, ...taskIds])));
  }

  function finishTaskRun(taskIds) {
    setRunningTaskIds((current) => current.filter((taskId) => !taskIds.includes(taskId)));
  }

  async function refreshDashboard() {
    setLoading(true);

    try {
      const payload = await requestJson('/api/dashboard');
      startTransition(() => {
        setDashboard(payload);
      });
    } catch (error) {
      pushToast('刷新失败', error.message);
    } finally {
      setLoading(false);
    }
  }

  function updateForm(field, value) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function toggleSource(source) {
    setForm((current) => {
      const exists = current.sources.includes(source);
      return {
        ...current,
        sources: exists ? current.sources.filter((item) => item !== source) : [...current.sources, source],
      };
    });
  }

  async function handleCreateTask(event) {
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
    } catch (error) {
      pushToast('创建失败', error.message);
    }
  }

  async function runTask(taskId) {
    startTaskRun([taskId]);

    try {
      await requestJson(`/api/tasks/${taskId}/run`, { method: 'POST' });
      pushToast('扫描已启动', '任务已经立即执行，结果会自动刷新。');
      await refreshDashboard();
    } catch (error) {
      pushToast('执行失败', error.message);
    } finally {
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
        pushToast('扫描已启动', `${successCount} 个任务正在扫描，结果会自动回写到面板。`);
      }

      if (failureCount) {
        pushToast('部分任务未启动', `${failureCount} 个任务启动失败，请稍后重试。`);
      }

      await refreshDashboard();
    } catch (error) {
      pushToast('执行失败', error.message);
    } finally {
      finishTaskRun(taskIds);
      setScanAllPending(false);
    }
  }

  async function toggleTask(task) {
    try {
      await requestJson(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !task.enabled }),
      });

      await refreshDashboard();
    } catch (error) {
      pushToast('更新失败', error.message);
    }
  }

  async function deleteTask(task) {
    const confirmed = window.confirm(`确认删除任务“${task.name}”？关联热点、候选和通知记录会一起清理。`);

    if (!confirmed) {
      return;
    }

    try {
      await requestJson(`/api/tasks/${task.id}`, { method: 'DELETE' });
      pushToast('任务已删除', '监控任务和关联记录已清理。');
      await refreshDashboard();
    } catch (error) {
      pushToast('删除失败', error.message);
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

  function registerHotspotRef(eventId, node) {
    if (node) {
      hotspotRefs.current.set(eventId, node);
      return;
    }

    hotspotRefs.current.delete(eventId);
  }

  function openNotificationTarget(notification, eventId) {
    setUnreadNotificationIds((current) => current.filter((id) => id !== notification.id));
    setNotificationCenterOpen(false);
    setActiveTab('radar');
    setHighlightedEventId(eventId);
  }

  const radarMetrics = [
    ['总热点点位', dashboard.stats.totalEvents, 'sky'],
    ['今日新增', acceptedToday, 'cyan'],
    ['紧急热点', dashboard.events.filter((event) => event.confidence >= 0.9).length, 'rose'],
    ['监控词', dashboard.stats.activeTasks, 'emerald'],
  ];

  const tabs = [
    { id: 'radar', label: '热点雷达', icon: LayoutDashboard },
    { id: 'tasks', label: '监控词', icon: Radar },
    { id: 'search', label: '搜索流', icon: Search },
  ];

  function renderRadarPage() {
    return (
      <>
        <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {radarMetrics.map(([label, value, tone]) => (
            <MetricCard key={label} label={label} value={value} tone={tone} />
          ))}
        </section>

        <section className="mt-8">
          <CardSpotlight className="p-6 sm:p-7">
            <SectionHeader
              title="实时热点流"
              note="按时间查看最新命中，快速确认来源、可信度和后续跟进价值。"
              action={<p className="text-sm text-slate-500">新命中会自动进入列表</p>}
            />

            <div className="grid gap-4">
              {dashboard.events.length ? (
                dashboard.events.map((event, index) => (
                  <HotspotCard
                    key={event.id}
                    event={event}
                    index={index}
                    isHighlighted={highlightedEventId === event.id}
                    registerRef={registerHotspotRef}
                  />
                ))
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
                rows="3"
                value={form.query}
                onChange={(event) => updateForm('query', event.target.value)}
                className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none transition focus:border-sky-400/50"
                placeholder="例如：GPT-5，OpenAI 更新，美联储降息，全球芯片政策变化"
              />
            </label>

            <label className="grid gap-2 text-sm text-slate-300">
              <span>说明</span>
              <textarea
                rows="3"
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
              <div className="flex flex-wrap gap-3">
                {defaultSources.map((source) => {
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
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h2 className="font-heading text-[1.7rem] font-semibold text-white">候选情报概览</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">先看优先级分布，再直接进入对应分组处理。</p>
            </div>

            <div className="grid flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <OverviewStatCard label="优先跟进" value={candidateLanes.priority.length} note="立即处理" tone="emerald" />
              <OverviewStatCard label="继续观察" value={candidateLanes.watch.length} note="等待补强" tone="amber" />
              <OverviewStatCard label="暂缓处理" value={candidateLanes.hold.length} note="先放入池" tone="sky" />
              <OverviewStatCard label="待人工核验" value={pendingReviewCount} note="人工判断" tone="cyan" />
            </div>
          </div>

          <div className="mt-4 grid gap-3 xl:grid-cols-[1.2fr_0.8fr]">
            <div className="rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
              <p className="text-sm text-slate-400">来源覆盖</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {defaultSources.map((source) => {
                  const count = dashboard.candidates.filter((item) => item.source === source).length;

                  return (
                    <div key={source} className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-slate-950/50 px-4 py-3 text-sm text-slate-300">
                      <span>{sourceLabels[source]}</span>
                      <span className="font-heading text-lg text-white">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
              <p className="text-sm text-slate-400">处理节奏</p>
              <div className="mt-4 space-y-3 text-sm leading-6 text-slate-300">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-300" />
                  <p>优先跟进先看高相关、高可信度候选，适合直接进入选题或脚本准备。</p>
                </div>
                <div className="flex items-start gap-3">
                  <Clock3 className="mt-0.5 h-4 w-4 text-amber-300" />
                  <p>继续观察适合等待更多来源补强，避免被单一信号带偏。</p>
                </div>
              </div>
            </div>
          </div>
        </CardSpotlight>

        <CardSpotlight className="p-6 sm:p-7">
          <SectionHeader
            title="候选情报台"
            note="按处理优先级分组查看候选，直接决定下一步跟进动作。"
            action={<p className="text-sm text-slate-500">共 {dashboard.candidates.length} 条候选</p>}
          />

          <div className="grid gap-4 xl:grid-cols-2 2xl:grid-cols-3">
            <IntelligenceLane title="优先跟进" note="适合直接进入内容跟进、评论研判或选题发散。" tone="emerald" items={candidateLanes.priority} />
            <IntelligenceLane title="继续观察" note="已有信号但还不够扎实，建议等待更多来源或二次验证。" tone="amber" items={candidateLanes.watch} />
            <IntelligenceLane title="暂缓处理" note="当前相关性或可信度偏弱，先留在情报池即可。" tone="slate" items={candidateLanes.hold} />
          </div>
        </CardSpotlight>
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
          permissionState={notificationPermissionState}
          onRequestPermission={enableBrowserNotifications}
          onSelectNotification={openNotificationTarget}
          onClose={() => setNotificationCenterOpen(false)}
        />
      ) : null}
    </div>
  );
}

export default App;