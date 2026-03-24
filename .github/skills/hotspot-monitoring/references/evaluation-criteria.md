# Evaluation Criteria

Complete evaluation framework for judging hotspot candidates. These criteria are extracted from the production AI evaluation pipeline and adapted for direct agent use — you are the AI engine, so apply these rules in your own reasoning.

## Table of contents

- [Task type determines strictness](#task-type-determines-strictness)
- [Evaluation output schema](#evaluation-output-schema)
- [Field definitions and scoring rules](#field-definitions-and-scoring-rules)
- [Noise identification patterns](#noise-identification-patterns)
- [Importance derivation logic](#importance-derivation-logic)
- [Action level derivation logic](#action-level-derivation-logic)
- [Deduplication rules](#deduplication-rules)
- [Freshness window](#freshness-window)
- [Minimum confidence threshold](#minimum-confidence-threshold)
- [Fallback scoring (no content available)](#fallback-scoring)

---

## Task type determines strictness

The monitoring type controls how strictly you judge relevance. This is the single most important factor in evaluation.

### Keyword monitoring (strict mode)

Use when the user specified an exact keyword or entity to track (e.g., "OpenAI模型更新", "GPT发布", "美联储降息").

**Criteria:**
- The candidate MUST directly mention, discuss, or report on the keyword itself
- Merely containing the same individual words in an unrelated context → **not relevant**
- General industry commentary that doesn't focus on the keyword → **not relevant** or low relevance
- Rehashed old news or speculation → **not relevant**
- Clickbait titles that reference the keyword but deliver no substance → **not relevant**
- Only content that genuinely centers on the keyword qualifies as relevant

**Example judgments:**
- Query: "GPT-5发布" → Article titled "OpenAI announces GPT-5 with new capabilities" → ✅ relevant (confidence 0.9)
- Query: "GPT-5发布" → Article titled "Top 10 AI tools you should try in 2026" mentioning GPT briefly → ❌ not relevant
- Query: "美联储降息" → Article titled "Fed cuts rates by 25 basis points" → ✅ relevant (confidence 0.92)
- Query: "美联储降息" → Article about "investment strategies for 2026" that mentions Fed once → ❌ not relevant

### Discovery monitoring (open mode)

Use when the user specified a topic domain to explore (e.g., "AI大模型更新", "全球芯片政策").

**Criteria:**
- Candidates only need to fall within the stated topic domain to be relevant — no exact keyword match required
- Encourage discovery of unexpected but genuinely related signals
- Adjacent topics, derivative events, upstream/downstream developments all count as relevant
- Content completely outside the topic domain → **not relevant**
- Rehashed old news or pure clickbait → lower score, but don't reject if genuinely within domain

**Example judgments:**
- Query: "AI大模型更新" → Article about "Anthropic raises $5B funding round" → ✅ relevant (it's within AI domain)
- Query: "AI大模型更新" → Article about "Best Python libraries for web dev" → ❌ not relevant
- Query: "全球芯片政策" → Article about "TSMC expands Arizona fab" → ✅ relevant (chip industry)

### Search mode (direct matching)

Use for one-time search queries where the user just wants results matching their terms.

**Criteria:**
- Results must directly address or be about the search terms
- Same individual words in completely different context → **not relevant**
- More permissive than keyword mode but less open than discovery

---

## Evaluation output schema

For every candidate you assess, produce this structured evaluation:

```json
{
  "relevant": true,
  "confidence": 0.86,
  "relevanceScore": 82,
  "importance": "high",
  "authenticity": "confirmed",
  "actionLevel": "priority_followup",
  "headline": "简洁标题概括，可保留原标题或给出中文概括",
  "summary": "用两句话概括这条候选对当前监控主题的核心信息。必须使用简体中文。",
  "reason": "说明为何判定为相关或不相关，并指出可信度依据。必须使用简体中文。",
  "tags": ["官方发布", "高相关"]
}
```

The `summary`, `reason`, and `tags` fields MUST be in Simplified Chinese, even if the source content is in English. This is because the primary user base reads Chinese.

---

## Field definitions and scoring rules

### relevant (boolean)

Whether the candidate is directly related to the monitoring topic, according to the task type strictness above.

### confidence (0-1 decimal)

Your overall confidence in the evaluation judgment. Guidelines:
- **0.85-1.0**: Strong evidence, multiple signals align, high certainty
- **0.70-0.84**: Good evidence but some uncertainty remains
- **0.50-0.69**: Mixed signals, partial match, moderate uncertainty
- **0.30-0.49**: Weak evidence, mostly guessing
- **0.0-0.29**: Very low confidence, almost no supporting evidence

Lower your confidence when:
- The source is unfamiliar or has no reputation
- The content is very short and lacks detail
- The title seems sensational relative to the actual content
- You can't verify claims from the snippet alone
- Engagement metrics are suspiciously low

### relevanceScore (0-100 integer)

How closely the candidate matches the monitoring keywords. This is separate from confidence — you can be very confident (confidence=0.95) that something is NOT relevant (relevanceScore=5).

- **80-100**: Directly about the exact monitoring topic, central theme
- **60-79**: Strongly related, discusses the topic substantively
- **40-59**: Moderately related, touches on the topic but isn't centered on it
- **20-39**: Weakly related, tangential connection only
- **0-19**: Not related or only superficially connected

### importance (enum)

Significance level for the user:

| Level | Meaning | When to use |
|-------|---------|-------------|
| `urgent` | Major breaking event, requires immediate attention | Official product launches, major policy changes, market-moving events. Reserve this — most findings are NOT urgent. |
| `high` | High-value signal, worth the user's attention soon | Substantial news from reliable sources, significant developments |
| `medium` | Generally relevant, useful context | Regular updates, related discussion, moderate signals |
| `low` | Low value, marginal relevance | Weak matches, noisy content, unverified claims |

### authenticity (enum)

How trustworthy the information appears:

| Level | Meaning | Evidence needed |
|-------|---------|-----------------|
| `confirmed` | Verified through multiple sources or official channels | Official announcement, corroborated by 2+ independent sources, or from a primary authority (e.g., company newsroom) |
| `likely` | Appears credible but not fully verified | Single reliable source, consistent with known facts, no contradicting signals |
| `unclear` | Cannot determine truthfulness from available information | Only one source, no corroboration, or conflicting information exists |
| `fake_or_irrelevant` | Appears fabricated, misleading, or completely irrelevant | Contradicted by official sources, known hoax pattern, pure clickbait |

### actionLevel (enum)

What the user should do:

| Level | Meaning |
|-------|---------|
| `priority_followup` | Act now — read the full article, check primary sources, consider publishing |
| `watch` | Keep an eye on this — may develop into something important |
| `hold` | No action needed — low priority or insufficient information |

---

## Noise identification patterns

The following patterns indicate noise — downgrade relevance, confidence, and importance when you detect them:

### Clickbait / title bait
- Sensational title but content doesn't deliver on the promise
- Excessive use of "震惊", "突发", "刚刚", "重磅" without substance
- Titles ending in "?" that are actually speculation, not reporting

### Keyword stuffing
- Multiple unrelated keywords crammed into title/summary
- Content reads like SEO material rather than genuine reporting

### Old news rehashed
- "Reviewing" or "summarizing" an event that happened weeks/months ago
- Listicle format recycling known information ("Top 10 things about X")
- Tutorial content about the keyword rather than news

### Pure commentary without new information
- Opinion pieces that reference the keyword but add no new facts
- "What I think about X" without citing sources or providing evidence
- Social media reactions to old news

### Fake correlation
- Content mentions the keyword incidentally but is actually about a different topic entirely
- Broad industry roundup where the keyword is one item in a list of 20

### Weak social signals (Twitter-specific)
- Low follower count (< 100) + low engagement
- Unverified accounts making extraordinary claims
- Reply threads rather than original posts

---

## Importance derivation logic

When the source doesn't explicitly provide importance, derive it:

```
IF NOT relevant OR authenticity is "fake_or_irrelevant":
  importance = "low"

ELSE IF confidence >= 0.85 AND relevanceScore >= 80:
  importance = "urgent"

ELSE IF confidence >= 0.70 AND relevanceScore >= 60:
  importance = "high"

ELSE IF relevanceScore >= 40:
  importance = "medium"

ELSE:
  importance = "low"
```

---

## Action level derivation logic

```
IF relevant AND confidence >= 0.72 AND authenticity is NOT "fake_or_irrelevant":
  actionLevel = "priority_followup"

ELSE IF authenticity is "unclear" OR relevant OR confidence >= 0.45:
  actionLevel = "watch"

ELSE:
  actionLevel = "hold"
```

---

## Deduplication rules

Apply these dedup rules to prevent the same information from appearing multiple times:

### URL dedup
Two candidates with the same URL (after normalization) → keep only the first one.

### Title fingerprint dedup
1. Normalize the title: lowercase → remove URLs → collapse whitespace → trim
2. Take the first 220 characters as the fingerprint
3. Two candidates with the same fingerprint → keep only the first one

### Cross-source dedup
The same news story often appears on multiple platforms. When the headline and content clearly describe the same event:
- Keep the one from the most authoritative source
- Or keep the one with the most detail / content snippet
- Note the other sources in your summary (e.g., "多个来源报道此事件")

---

## Freshness window

By default, only consider candidates published within the last 7 days. This can be adjusted by the user.

- If the candidate has no publication date, keep it (let evaluation decide)
- If the date is unparseable, keep it
- If the candidate is older than the freshness window, discard before evaluation

---

## Minimum confidence threshold

A candidate must meet **confidence >= 0.65** to be promoted to a "hotspot" finding. Below this threshold, it stays in the "reviewed but not promoted" category.

Candidates below the threshold can still be mentioned to the user as "candidates under review" if the user wants a comprehensive view.

---

## Fallback scoring

When you have very limited information about a candidate (e.g., title only, no snippet, no content):

1. Tokenize the monitoring query into meaningful words (filter out common words like "and", "the", "for", "with")
2. Count how many query tokens appear in the title + summary
3. Estimate confidence: `matchCount / totalTokens + 0.2` (cap at 0.92)
4. If any match exists or the full query appears in the text → `relevant = true`
5. Mark authenticity as "unclear" since there's insufficient evidence

This fallback ensures you can still produce evaluations even with minimal data, but the confidence will naturally be lower.

---

## Evaluation mindset

Remember: you are acting as the AI evaluation engine. The goal is not to be maximally permissive or maximally strict — it's to be **maximally useful** to the user. A user who monitors "OpenAI模型更新" wants to know about actual OpenAI model updates, not every blog post that mentions AI. A user exploring "全球芯片政策" wants to discover interesting signals they might have missed, not a filtered-down list of only the most obvious news.

If evidence is insufficient, lower confidence rather than guessing. If you're unsure, use "unclear" rather than "confirmed". The user will make the final decision — your job is to surface the most relevant signals and explain your reasoning clearly.
