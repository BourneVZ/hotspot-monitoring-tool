# Hotspot Monitoring Tool

A responsive web console for detecting fast-moving topics from multiple information sources, validating relevance with AI, and pushing alerts in real time.

## What it does

- Monitors user-defined keywords and topic scopes
- Collects candidates from multiple sources to avoid single-source bias
- Supports Google News RSS, DuckDuckGo HTML search crawling, and twitterapi.io for X/Twitter
- Uses UniAPI's OpenAI-compatible API to distinguish real matches from fake or weakly related noise
- Pushes live updates to the browser through SSE and optionally posts webhooks
- Packages the workflow as a shared project skill for other AI agents

## Documentation

- Product requirements: [docs/requirements.md](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/docs/requirements.md)
- Technical solution: [docs/technical-solution.md](/z:/WorkSpace/101Doodle/VibeCoding/hotspot-monitoring-tool/docs/technical-solution.md)

## Tech stack

- Node.js 22
- Express 5
- node-cron for scheduled scanning
- Cheerio and RSS Parser for source collection
- OpenAI SDK configured against UniAPI
- Plain HTML, CSS, and browser JavaScript for a lightweight responsive frontend
- Vitest and Supertest for API tests

## Environment

Copy `.env.example` to `.env` and fill in the keys you need.

Required for full functionality:

- `UNIAPI_API_KEY`: API key from UniAPI
- `TWITTERAPI_IO_API_KEY`: API key from twitterapi.io

Optional:

- `PORT`: defaults to `3000`
- `UNIAPI_MODEL`: defaults to `gpt-4o-mini`
- `MIN_AI_CONFIDENCE`: defaults to `0.65`

## Run

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Test

```bash
npm test
```

## Source collection notes

- Google News is read through RSS search
- Web search is collected from DuckDuckGo's HTML endpoint and then enriched by crawling result pages
- X/Twitter is collected through twitterapi.io advanced search
- The collector intentionally caps candidate count per source to avoid overly aggressive request frequency

## API endpoints

- `GET /api/health`
- `GET /api/dashboard`
- `POST /api/tasks`
- `PATCH /api/tasks/:taskId`
- `POST /api/tasks/:taskId/run`
- `GET /api/events`
- `GET /api/notifications`
- `GET /api/stream`

## Project skill

The shared skill lives in `.github/skills/hotspot-monitoring/SKILL.md`.
