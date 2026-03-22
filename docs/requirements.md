# Hotspot Monitoring Tool Requirements

## Background

The product is built for a video creator who needs to discover breaking topics as early as possible, especially in fast-moving domains such as AI model releases and macroeconomic events. The workflow cannot depend on manual searching. The system must automatically discover, verify, and notify.

## Product Goal

Build a monitoring system that continuously watches topic-specific signals, filters out fake or weakly related content with AI, and delivers meaningful hotspot updates in time for content planning and production.

## Core User

- Video creator
- Content researcher
- Trend watcher who needs early, actionable signals instead of raw search results

## Primary Use Cases

### 1. Keyword Monitoring

The user manually enters a keyword or phrase to monitor.

Examples:

- OpenAI model update
- GPT release
- Claude update
- 美联储降息

Expected behavior:

- The system continuously watches for new related content.
- AI decides whether the content is truly relevant.
- Fake relevance, engagement bait, and weak matches should be filtered.
- Once a valid signal appears, the system should notify the user quickly.

### 2. Topic Discovery

The user enters a topic range or monitoring scope rather than a single strict keyword.

Examples:

- AI large model updates
- 美联储降息
- 全球芯片政策变化

Expected behavior:

- The system periodically gathers possible hotspots within the requested scope.
- The user can review recent discovered items on the web dashboard.
- AI helps group and summarize whether the discovery is worth attention.

## Functional Requirements

### Monitoring

- Support user-created monitoring tasks.
- Support at least two task types:
  - `keyword`
  - `discovery`
- Each task must support configurable polling interval.
- Each task must support enabling or pausing monitoring.

### Source Collection

- The system must aggregate from multiple information sources.
- It must avoid relying on a single source.
- First-class sources currently include:
  - official AI newsroom pages
  - Google News RSS
  - web search crawling
  - X/Twitter through `twitterapi.io`

### AI Filtering

- The system must use AI to judge whether a candidate is truly relevant.
- The system must reject:
  - clickbait
  - fake relevance
  - commentary without substance
  - keyword stuffing
  - weakly related results
- The system should provide a confidence score and a reason.

### Notification

- The system must support browser realtime push.
- The system must support webhook notification.
- Notifications should happen when a valid hotspot is confirmed.

### Dashboard

- The product must provide a responsive web page.
- The UI should feel distinctive rather than generic.
- The dashboard must show:
  - monitoring tasks
  - hotspot results
  - AI-reviewed candidates
  - notification history

### Agent Skill Packaging

- After the web workflow is available, the project must also be packaged as an Agent Skill.
- The skill should allow other AI agents to create, run, and summarize hotspot monitoring tasks.

## Non-Functional Requirements

- Responsive on desktop and mobile.
- Prefer low-friction setup for MVP.
- Favor explainable AI filtering over opaque scoring.
- Keep the system extensible for future data sources and notification channels.

## Constraints

- The web app must be completed before Agent Skill packaging work is considered complete.
- AI service integration must use `uniapi.ai`.
- X/Twitter integration must use `twitterapi.io`.
- The system should be careful with crawl frequency and avoid aggressive scraping behavior.

## MVP Success Criteria

- A user can create a monitoring task from the web UI.
- The task can run on a schedule or manually.
- The system can fetch from multiple sources.
- The system can use AI to filter candidate items.
- The dashboard can show accepted and rejected items with reasons.
- The system can send realtime browser notifications and webhook callbacks.

## Future Expansion Directions

- More official vendor sources and newsroom pages
- Better clustering and deduplication across sources
- Trend scoring over time
- More notification channels such as email, Feishu, Telegram, or WeCom
- Durable database-backed storage instead of file-backed MVP storage