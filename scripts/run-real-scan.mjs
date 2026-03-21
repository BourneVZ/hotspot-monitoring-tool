const base = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3001}`;
const payload = {
  name: 'AI filter verification',
  type: 'discovery',
  query: 'OpenAI model update',
  description:
    'Only keep genuinely important AI model updates, official releases, trusted reporting, or strong corroboration. Reject commentary, generic AI chatter, growth-hack bait, and weak mentions.',
  intervalMinutes: 20,
  webhookUrl: '',
  sources: ['official-ai-news', 'google-news-rss', 'duckduckgo-search', 'twitterapi.io'],
};

const truncate = (text, len = 140) => String(text || '').replace(/\s+/g, ' ').slice(0, len);

async function main() {
  const create = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const task = await create.json();

  if (!create.ok) {
    throw new Error(JSON.stringify(task, null, 2));
  }

  const run = await fetch(`${base}/api/tasks/${task.id}/run`, { method: 'POST' });
  const result = await run.json();

  if (!run.ok) {
    throw new Error(JSON.stringify(result, null, 2));
  }

  const summary = {
    taskId: task.id,
    candidateCount: result.candidates.length,
    eventCount: result.events.length,
    events: result.events.map((event) => ({
      source: event.source,
      confidence: event.confidence,
      authenticity: event.authenticity,
      title: truncate(event.title),
      reason: truncate(event.reason, 220),
    })),
    candidates: result.candidates.map((candidate) => ({
      source: candidate.source,
      title: truncate(candidate.title),
      relevant: candidate.evaluation?.relevant,
      confidence: candidate.evaluation?.confidence,
      authenticity: candidate.evaluation?.authenticity,
      reason: truncate(candidate.evaluation?.reason, 220),
      tags: candidate.evaluation?.tags || [],
    })),
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
