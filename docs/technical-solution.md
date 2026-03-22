# Hotspot Monitoring Tool Technical Solution

## Overview

This project is implemented as a lightweight Node.js monitoring platform with a responsive web dashboard and an Agent Skill wrapper. The MVP is optimized for fast iteration, low setup cost, and explainable AI filtering.

## Architecture Summary

### Runtime

- Node.js 22
- Express 5 server
- Plain HTML, CSS, and browser JavaScript frontend
- File-based persistence for MVP
- `node-cron` for scheduled execution

### External Services

- `uniapi.ai`
  - used through OpenAI-compatible chat completions
  - responsible for relevance and authenticity filtering
- `twitterapi.io`
  - used for X/Twitter advanced search
  - provides social discovery signals

### Internal Layers

- API layer
- monitor orchestration layer
- source collection layer
- AI evaluation layer
- notification layer
- file store persistence layer

## Current Project Structure

### Server and API

- [src/server.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/src/server.js)
- [src/app.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/src/app.js)

Responsibilities:

- boot the Express app
- serve static frontend assets
- expose REST endpoints
- expose SSE stream for realtime updates

### Core Services

- [src/services/monitorService.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/src/services/monitorService.js)
- [src/services/sourceCollectors.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/src/services/sourceCollectors.js)
- [src/services/aiService.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/src/services/aiService.js)
- [src/services/notificationService.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/src/services/notificationService.js)
- [src/services/scheduler.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/src/services/scheduler.js)
- [src/services/sseHub.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/src/services/sseHub.js)

### Storage

- [src/store/fileStore.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/src/store/fileStore.js)
- [data/app.json](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/data/app.json)

### Frontend

- [public/index.html](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/public/index.html)
- [public/app.js](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/public/app.js)
- [public/styles.css](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/public/styles.css)

### Skill Packaging

- [.github/skills/hotspot-monitoring/SKILL.md](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/.github/skills/hotspot-monitoring/SKILL.md)

## Data Flow

### 1. Task Creation

The user creates a task from the dashboard.

Task fields include:

- name
- type
- query
- description
- intervalMinutes
- webhookUrl
- sources
- enabled

### 2. Scheduled or Manual Execution

- Scheduler checks due tasks.
- Manual runs are triggered through `POST /api/tasks/:taskId/run`.
- Monitor service orchestrates execution.

### 3. Source Collection

The collector layer gathers candidates from multiple sources.

Current source families:

- `official-ai-news`
  - OpenAI newsroom pages
  - Anthropic news and research pages
  - Google DeepMind news pages
- `google-news-rss`
- `duckduckgo-search`
- `twitterapi.io`

The collection layer deduplicates by URL and sorts candidates by query relevance.

### 4. AI Evaluation

Each candidate is evaluated by `AiService`.

Output fields:

- `relevant`
- `confidence`
- `authenticity`
- `headline`
- `summary`
- `reason`
- `tags`

If AI is unavailable, the system falls back to keyword scoring. This is acceptable for resilience, but not ideal for final quality.

### 5. Event Persistence

Candidates, accepted events, and notifications are appended to the file store.

Current persisted collections:

- tasks
- candidates
- events
- notifications

### 6. Realtime Delivery

- SSE pushes accepted hotspot and task run updates to the browser
- Webhook notifications are posted when configured

## API Design

Current API endpoints:

- `GET /api/health`
- `GET /api/dashboard`
- `GET /api/tasks`
- `POST /api/tasks`
- `PATCH /api/tasks/:taskId`
- `DELETE /api/tasks/:taskId`
- `POST /api/tasks/:taskId/run`
- `GET /api/events`
- `GET /api/notifications`
- `GET /api/stream`

## Frontend Design Decisions

The MVP intentionally avoids a generic admin template.

Key design choices:

- distinctive radar-style visual identity
- dense but readable information layout
- dedicated task control area
- dedicated hotspot area
- dedicated AI review area for accepted and rejected candidates
- dedicated notification history area

This structure supports both operational monitoring and editorial review.

## AI Prompting Strategy

The AI prompt is structured to:

- assess whether the candidate is truly relevant to the task intent
- reject weak or fake relevance
- prefer official announcements and corroborated reporting
- force structured JSON output for predictable parsing

This is important because the product is not just a search aggregator. Its core value is trustworthy filtering.

## Source Strategy

The source strategy is intentionally layered:

### Official Sources First

Use official AI newsroom pages for high-confidence product and research announcements.

### Search and Media Second

Use Google News and web search for broader coverage.

### Social Discovery Third

Use X/Twitter for early detection, but treat it as noisy and AI-filtered.

### Twitter Query Refinement

Twitter queries are constructed from:

- inferred vendor terms
- release-related terms
- official AI handles
- trusted media handles

This reduces random social noise and improves early discovery quality.

## Persistence Choice

The MVP uses file-based JSON persistence because:

- setup is trivial
- local development is fast
- the product flow can be validated without database overhead

Tradeoff:

- file persistence is not ideal for concurrency, scale, or analytics

Recommended future upgrade:

- move to SQLite for local durability or PostgreSQL for production

## Notification Strategy

Current notification channels:

- browser realtime push through SSE plus Notification API
- outgoing webhook

Recommended future additions:

- email
- Feishu
- Telegram
- WeCom

## Known MVP Limitations

- File-backed storage is not production-grade.
- Some official sites do not expose stable RSS feeds, so newsroom crawling is used instead.
- Public search crawling remains structurally less stable than official APIs.
- Social discovery can still surface noisy candidates, so AI filtering remains essential.

## Long-Term Technical Directions

- stronger deduplication across source families
- event clustering and timeline building
- better source trust weighting
- reviewer workflow for manually promoting `unclear` candidates
- historical trend scoring and dashboard analytics
- database-backed storage and migration tooling
- job queue separation for high-volume monitoring

## Operational Notes

- `.env` holds local secrets and is ignored by git
- `.vscode/` and `data/` are ignored for local-only usage
- tests are implemented with Vitest and Supertest
- a real scan utility exists in [scripts/run-real-scan.mjs](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/scripts/run-real-scan.mjs)