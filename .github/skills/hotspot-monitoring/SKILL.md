---
name: hotspot-monitoring
description: "Self-contained hotspot monitoring and trend discovery skill. Use when the user wants to monitor breaking topics, detect trending updates, watch specific keywords, discover fresh hotspots, search for latest news across 23+ web sources, validate whether a news item is truly relevant, or get a multi-source intelligence briefing on any topic. Trigger this skill for any request about hotspot tracking, trend discovery, keyword monitoring, news search, multi-source aggregation, real-time alerts, or AI-powered filtering of noisy news — even if the user just says 'what is happening with X right now' or 'find me the latest on Y'. No backend server, database, or API key is required. The agent using this skill IS the AI engine."
---

# Hotspot Monitoring Skill

A self-contained hotspot monitoring engine that turns any AI agent into a multi-source intelligence analyst. No backend services, no databases, no third-party AI gateways required — you (the agent) are the core AI engine.

## Design philosophy

This skill embeds the battle-tested crawling strategies, quality filters, dedup logic, and evaluation criteria from the HotPulse monitoring system directly into agent instructions. Instead of calling an external AI service for relevance scoring, **you perform the evaluation yourself** using the structured criteria in the references. This means:

- **Zero API keys needed** for 21+ sources (Twitter & Brave are optional enhancements)
- **No server deployment** — works anywhere the agent has web access tools
- **You are the AI judge** — authenticity, relevance, and importance assessment happens in your reasoning

## When to use

Activate this skill when the user wants to:

- Monitor a keyword, topic, or entity for breaking developments
- Discover fresh hotspots within a subject domain
- Search and aggregate results from multiple web sources simultaneously
- Validate whether a piece of news is real, significant, or just noise
- Get a structured intelligence briefing on any topic
- Track AI model releases, financial events, tech trends, or any other domain
- Compare coverage of a story across different platforms and languages

## Prerequisites

**Required:** The agent must have access to a web fetching tool — one of:
- `fetch_webpage` (built-in)
- `mcp_firecrawl_fir_firecrawl_scrape` / `mcp_firecrawl_fir_firecrawl_search` (Firecrawl MCP)
- Any tool that can HTTP GET a URL and return HTML/JSON content

**Optional (enhance coverage):**
- `TWITTERAPI_IO_API_KEY` — enables X/Twitter source via twitterapi.io
- `BRAVE_API_KEY` — enables Brave Search source

Without these optional keys, the skill still covers 21+ sources effectively.

## Workflow

### Step 1 — Clarify intent

Confirm the monitoring parameters with the user:

| Parameter | Description | Default |
|-----------|-------------|---------|
| **type** | `keyword` (strict match), `discovery` (open exploration), or `search` (one-time lookup) | Infer from user phrasing |
| **query** | The main topic, keyword, or entity to monitor | Required |
| **scope notes** | What counts as a true match — e.g., "only official announcements" | Optional |
| **sources** | Which sources to query (see source list in references) | All free sources |
| **freshness** | How old is acceptable — typically 1-7 days | 7 days |

If the user's request is clear enough (e.g., "what's the latest on GPT-5?"), skip the interview and proceed directly.

### Step 2 — Expand the query

Before searching, generate 5-15 query variants to maximize recall across sources. Read `references/query-expansion.md` for the full expansion strategy. In brief:

1. Keep the original query
2. Add common abbreviations (GPT-4 → GPT4)
3. Add Chinese/English pairs (美联储 → Fed, Federal Reserve)
4. Split compound terms (OpenAI模型发布 → OpenAI, 模型发布)
5. Add related expressions (降息 → 利率下调, rate cut)

Use these variants when constructing search URLs — join with `OR` for sources that support boolean syntax, or run the top 2-3 most distinct variants in separate requests.

### Step 3 — Collect from multiple sources

Read `references/sources.md` for the complete source catalog with URL templates and parsing instructions.

**Execution strategy:**
1. Select sources appropriate to the query domain and language
2. For each source, construct the URL using the query (or expanded variants)
3. Fetch the page content using your web access tool
4. Parse results according to the source-specific instructions
5. Normalize each result into the standard candidate format

**Source selection guidance:**
- **English tech/AI topics**: Google News RSS + HackerNews + Reddit + GitHub Trending + Product Hunt + official newsrooms
- **Chinese topics**: Baidu + Bing(zh) + Sogou + WeChat + Bilibili + 36kr + Juejin + V2EX + 东方财富 + 华尔街见闻
- **Finance/macro**: 东方财富 + 华尔街见闻 + Google News + Reddit + Twitter (if available)
- **Broad coverage**: Use 5-8 sources from different categories for cross-validation

**Always use at least 3 sources** to enable cross-verification. Single-source results are unreliable.

### Step 4 — Deduplicate and filter

Before evaluation, clean the candidate pool:

1. **URL dedup**: Remove candidates with identical URLs
2. **Title fingerprint dedup**: Normalize titles (lowercase, strip URLs, collapse whitespace) and remove near-duplicates
3. **Freshness filter**: Discard candidates older than the freshness window (default 7 days)
4. **Basic quality filter**: Skip candidates with no title or extremely short content (< 20 chars)

### Step 5 — Evaluate each candidate

This is where you shine as the AI engine. Read `references/evaluation-criteria.md` for the complete evaluation framework. For each candidate, assess:

1. **Relevance** — Does this directly relate to the monitoring query?
2. **Authenticity** — Is this confirmed, likely, unclear, or fake?
3. **Importance** — Is this urgent, high, medium, or low value?
4. **Action level** — Should the user follow up immediately, watch, or hold?

Produce a structured evaluation for each candidate:

```json
{
  "relevant": true,
  "confidence": 0.86,
  "relevanceScore": 82,
  "importance": "high",
  "authenticity": "confirmed",
  "actionLevel": "priority_followup",
  "headline": "Concise title",
  "summary": "Two-sentence Chinese summary of what happened and why it matters.",
  "reason": "Why this was judged relevant/irrelevant, with credibility evidence.",
  "tags": ["官方发布", "高相关"]
}
```

### Step 6 — Present results

Organize results by importance tier and present in this structure:

**For each hotspot (relevant candidates that passed evaluation):**

1. **Headline** — Clear title summarizing the finding
2. **Source & Link** — Platform name and URL
3. **Importance** — urgent / high / medium / low, with visual distinction
4. **Authenticity** — confirmed ✅ / likely 🟡 / unclear ⚠️
5. **Summary** — 1-2 sentence Chinese explanation
6. **Why it matters** — Relevance to the user's monitoring goal
7. **Action recommendation** — What the user should do next

**Summary statistics at the end:**
- Total sources queried
- Total candidates found
- Candidates that passed evaluation
- Breakdown by importance level

## Guardrails

- **Never claim "confirmed" without strong evidence.** Multiple independent sources or an official announcement are needed. When in doubt, use "likely" or "unclear".
- **Prefer at least 3 sources** for every monitoring run. Single-source intelligence is unreliable.
- **Be conservative with "urgent"** — reserve it for genuinely breaking, high-impact events with strong corroboration.
- **Disclose source limitations** — if Twitter/Brave are unavailable due to missing API keys, mention that social media / premium search coverage is reduced.
- **Respect rate limits** — don't fetch the same source URL multiple times in a single run. One request per source per query is the norm.
- **Flag noise honestly** — if most candidates are clickbait or weakly related, say so rather than inflating the results.
- **Language matching** — use Chinese sources for Chinese queries, English sources for English queries, and both for bilingual topics.

## Reference files

These contain the detailed knowledge extracted from the production system. Read them as needed:

| File | When to read | Content |
|------|-------------|---------|
| `references/sources.md` | Every monitoring run | Complete catalog of 23+ sources with URL templates, parsing rules, quality filters |
| `references/evaluation-criteria.md` | Every monitoring run | Evaluation framework for relevance, authenticity, importance scoring |
| `references/query-expansion.md` | When expanding queries | Expansion strategies for Chinese/English, abbreviations, domain terms |
