---
name: hotspot-monitoring
description: "Use when the user wants an AI agent to monitor breaking topics, detect trending updates, watch specific keywords, discover fresh hotspots across web search, RSS, and X/Twitter, or validate whether a news item is truly relevant before notifying. Trigger this skill for requests about hotspot tracking, trend discovery, keyword monitoring, realtime alerts, webhook notifications, or AI filtering of noisy news."
---

# Hotspot Monitoring

Use this skill to operate the Hotspot Monitoring Tool from this repository.

## When to use it

Use this skill when the user asks to:

- monitor a specific keyword or topic
- discover latest hotspots inside a defined scope
- scan multiple information sources instead of a single feed
- filter fake relevance, clickbait, or weak matches with AI
- push notifications to the browser or a webhook target

## Workflow

1. Confirm whether the user wants `keyword` monitoring or `discovery` monitoring.
2. Collect the main query, interval, notes about what counts as a true match, and whether webhook delivery is needed.
3. Create or update a task through the local API.
4. Trigger a manual run if the user wants immediate results.
5. Summarize the returned hotspots with title, source, confidence, and reason.

## API operations

Use the local server endpoints:

- `POST /api/tasks`
- `PATCH /api/tasks/:taskId`
- `POST /api/tasks/:taskId/run`
- `GET /api/dashboard`

## Task payload template

```json
{
  "name": "AI model release radar",
  "type": "keyword",
  "query": "OpenAI GPT release OR Anthropic model release OR Google Gemini update",
  "description": "Only count official announcements, trusted reporters, or strong corroboration from multiple sources.",
  "intervalMinutes": 20,
  "webhookUrl": "",
  "sources": ["google-news-rss", "duckduckgo-search", "twitterapi.io", "brave-search", "hackernews", "reddit", "bilibili", "baidu", "bing", "weixin", "sogou", "eastmoney", "36kr", "github-trending", "v2ex", "wallstreetcn", "juejin", "gitee", "oschina", "producthunt"]
}
```

## Response handling

When hotspots are returned, present them in this structure:

1. Event title
2. Source and link
3. AI confidence
4. Authenticity judgment
5. Why it matters to the user

## Guardrails

- Prefer at least two sources in every task.
- If UniAPI credentials are missing, say that the system is using keyword fallback scoring instead of full AI verification.
- If twitterapi.io credentials are missing, say that X/Twitter coverage is currently disabled.
- Avoid claiming a hotspot is confirmed when the authenticity is `unclear`.
