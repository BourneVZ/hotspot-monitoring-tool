# Query Expansion Strategy

Strategies for expanding a user's monitoring query into multiple search variants. Better query expansion means higher recall — you catch more relevant results across sources that may use different terminology.

## Why expand queries

A user who monitors "GPT-5发布" would miss:
- English articles titled "OpenAI releases GPT-5"
- Articles using "GPT5" (without hyphen)
- Articles saying "ChatGPT 5.0 launch"
- Chinese articles using "GPT-5 上线" or "GPT-5 正式推出"

By expanding "GPT-5发布" into 8-12 variants, you search for all these phrasings across multiple sources.

## Expansion rules

Generate **5-15 variants** for every query. Always include the original query as the first variant. Apply these expansion types in order:

### 1. Original query (always first)

Keep the exact user input as variant #1. It may contain deliberate phrasing.

### 2. Common abbreviations and format variants

| Pattern | Example |
|---------|---------|
| With/without hyphen | GPT-5 → GPT5, GPT-5 |
| With/without space | ChatGPT → Chat GPT |
| Version number formats | v4 → 4.0, v4.0 |
| Acronym expansion | LLM → Large Language Model |
| Full name ↔ short name | OpenAI → OAI (only well-known ones) |

### 3. Split compound terms

Break multi-word queries into meaningful sub-components:

| Original | Split variants |
|----------|----------------|
| OpenAI模型发布 | "OpenAI", "模型发布" |
| Claude API更新 | "Claude", "API更新", "Claude API" |
| 美联储降息决议 | "美联储", "降息", "降息决议" |

### 4. Chinese/English equivalent pairs

This is critical for bilingual coverage. The user may query in Chinese but relevant sources may be in English, or vice versa.

| Chinese | English variants |
|---------|-----------------|
| 美联储 | Federal Reserve, Fed, the Fed |
| 降息 | rate cut, interest rate cut, 利率下调 |
| 大模型 | large language model, LLM, foundation model |
| 人工智能 | AI, artificial intelligence |
| 开源 | open source, open-source |
| 芯片 | chip, semiconductor |
| 量化交易 | quantitative trading, quant |

### 5. Related expressions and synonyms

| Original | Related variants |
|----------|-----------------|
| 发布 | 上线, 推出, release, launch, announce |
| 更新 | 升级, 迭代, update, upgrade |
| 降息 | 利率下调, 货币宽松, rate cut, easing |
| 收购 | 并购, 合并, acquisition, merger |

### 6. Domain-specific term inference

If the query relates to a detectable domain, add core domain terms to improve source matching:

**AI domain** (triggered by: openai, chatgpt, gpt, anthropic, claude, gemini, deepmind, llm, 大模型, ai):
- Add: "OpenAI", "ChatGPT", "GPT", "Anthropic", "Claude", "Gemini", "DeepMind" (only the ones directly relevant)

**Finance domain** (triggered by: stock, 金融, 股票, 基金, crypto, bitcoin, etf, fed, 利率, 央行, debt, bond):
- Add: "stock", "finance", "market", "trading"

**Programming domain** (triggered by: 编程, programming, rust, golang, python, javascript, github, 开源, open source):
- Add: "programming", "developer", "open source"

Only add domain terms that are genuinely related to the query — don't add AI terms for a finance query.

## How to use expanded variants

### For sources supporting boolean OR syntax

Join the top 3-5 most distinct variants with `OR`:

```
"GPT-5" OR "GPT5" OR "GPT-5发布" OR "OpenAI GPT-5 release"
```

Sources that accept this: Google News RSS, DuckDuckGo, Bing, Brave Search.

### For API-based sources with single keyword input

Use the most language-appropriate variant:
- Chinese sources (Baidu, Bilibili, Sogou, 36kr, etc.) → Use Chinese variant
- English sources (HackerNews, Reddit, GitHub) → Use English variant
- Bilingual sources (Bing, Google News) → Use the combined OR query

### For Twitter query construction

The Twitter search already builds 3 specialized query variants internally (domain handles, trusted media, broad search). Feed the expanded keywords into the keyword clause of each variant.

## Expansion examples

### Example 1: "ChatGPT发布"

```
Variants:
1. "ChatGPT发布"          (original)
2. "ChatGPT"               (core entity)
3. "GPT"                   (abbreviation)
4. "ChatGPT release"       (English equivalent)
5. "ChatGPT launch"        (synonym)
6. "OpenAI"                (parent entity)
7. "ChatGPT 上线"          (Chinese synonym)
8. "GPT发布"               (abbreviated Chinese)
```

### Example 2: "美联储降息"

```
Variants:
1. "美联储降息"             (original)
2. "美联储"                (core entity)
3. "降息"                  (core action)
4. "Fed rate cut"          (English equivalent)
5. "Federal Reserve"       (full English name)
6. "利率下调"              (Chinese synonym)
7. "Fed interest rate"     (English variant)
8. "货币政策"              (broader domain term)
```

### Example 3: "Rust language update"

```
Variants:
1. "Rust language update"  (original)
2. "Rust"                  (core term)
3. "Rust release"          (variant)
4. "Rust programming"      (domain context)
5. "rustlang"              (community name)
6. "Rust 更新"             (Chinese equivalent)
7. "Rust 新版本"           (Chinese variant)
```

## Capping and quality

- Always produce **at least 5** variants (supplement with basic splits if AI expansion yields fewer)
- Cap at **15 variants** — beyond that, diminishing returns
- Remove duplicates (case-insensitive comparison)
- Every variant should be a plausible search term — no nonsense fragments
- If the query is already very specific (e.g., a product name), fewer variants are fine
