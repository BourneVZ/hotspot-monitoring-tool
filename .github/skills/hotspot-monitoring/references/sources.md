# Source Catalog

Complete catalog of 23+ information sources with URL templates, parsing rules, and quality filters. All strategies are extracted from the production HotPulse backend.

## Table of contents

- [Free sources (no API key)](#free-sources-no-api-key)
  - [Google News RSS](#google-news-rss)
  - [DuckDuckGo Search](#duckduckgo-search)
  - [Hacker News](#hacker-news)
  - [Reddit](#reddit)
  - [GitHub Trending](#github-trending)
  - [Product Hunt](#product-hunt)
  - [Official AI Newsrooms](#official-ai-newsrooms)
  - [Baidu](#baidu)
  - [Bing (Chinese)](#bing-chinese)
  - [Sogou](#sogou)
  - [WeChat (via Sogou)](#wechat-via-sogou)
  - [Bilibili](#bilibili)
  - [36Kr](#36kr)
  - [东方财富 Eastmoney](#eastmoney)
  - [华尔街见闻 Wallstreetcn](#wallstreetcn)
  - [V2EX](#v2ex)
  - [掘金 Juejin](#juejin)
  - [Gitee](#gitee)
  - [开源中国 OSChina](#oschina)
- [Optional sources (API key required)](#optional-sources-api-key-required)
  - [X/Twitter (twitterapi.io)](#xtwitter)
  - [Brave Search](#brave-search)
- [Standard candidate format](#standard-candidate-format)
- [General fetching guidelines](#general-fetching-guidelines)

---

## Free sources (no API key)

### Google News RSS

**Type:** RSS feed — parse as XML
**Best for:** English news, global coverage, breaking news

```
URL: https://news.google.com/rss/search?q={query}&hl=en-US&gl=US&ceid=US:en
```

**Parsing:**
- Parse RSS XML; each `<item>` is a result
- Fields: `<title>`, `<link>`, `<pubDate>`, `<description>` or `<content:encoded>`
- After getting each item URL, optionally fetch the linked page to extract a content snippet (first 3 `<p>` tags, max 700 chars)

**Chinese variant:**
```
URL: https://news.google.com/rss/search?q={query}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans
```

**Result limit:** 5 items

---

### DuckDuckGo Search

**Type:** HTML scrape
**Best for:** Privacy-respecting web search, broad coverage

```
URL: https://html.duckduckgo.com/html/?q={query}
```

**Headers required:**
```
User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36
Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8
Accept-Language: en-US,en;q=0.9
Referer: https://html.duckduckgo.com/
```

**HTML parsing:**
- Each result is in `.result` container
- Title: `.result__title` text
- Snippet: `.result__snippet` text
- URL: `.result__title a` href attribute

**Result limit:** 5 items

---

### Hacker News

**Type:** JSON API (Algolia search)
**Best for:** Tech news, startup ecosystem, developer community

```
URL: https://hn.algolia.com/api/v1/search?query={query}&tags=story&hitsPerPage=5
```

**JSON parsing:**
- Response: `{ hits: [...] }`
- Each hit: `title`, `url`, `author`, `created_at`, `story_text`, `objectID`
- If `url` is empty, construct: `https://news.ycombinator.com/item?id={objectID}`

**Result limit:** 5 items

---

### Reddit

**Type:** JSON API (public, no auth)
**Best for:** Community discussion, early signal detection, sentiment

```
URL: https://www.reddit.com/search.json?q={query}&sort=new&limit=5&t=week
```

**Headers required:**
```
User-Agent: Mozilla/5.0 ... HotspotMonitorBot/1.0
```

**JSON parsing:**
- Response: `{ data: { children: [...] } }`
- Each child: `child.data` contains `title`, `selftext`, `url_overridden_by_dest`, `permalink`, `author`, `created_utc`
- URL: prefer `url_overridden_by_dest`, fallback to `https://www.reddit.com{permalink}`
- `created_utc` is Unix timestamp in seconds

**Result limit:** 5 items

---

### GitHub Trending

**Type:** HTML scrape
**Best for:** Open source trends, developer tools, AI projects

```
URL: https://github.com/trending?since=daily
```

**HTML parsing:**
- Each repo is in `article.Box-row`
- Name: `h2 a` text (trim whitespace, collapse)
- URL: `https://github.com` + `h2 a` href
- Description: first `<p>` text
- Language: `[itemprop="programmingLanguage"]` text
- Stars today: `.Link--muted.d-inline-block.mr-3` text

**Post-filter:** If the user's query specifies a technology (e.g., "Rust"), filter results by checking if query tokens appear in repo name + description. If no match, return top trending results as general discovery.

**Result limit:** 5 items

---

### Product Hunt

**Type:** HTML scrape + embedded JSON
**Best for:** New product launches, startup ecosystem

```
URL: https://www.producthunt.com/search?q={query}
```

**HTML parsing (primary):**
- Look for product cards: `[data-test="post-item"]`, `.styles_item__lrWJ3`, or `a[href^="/posts/"]`
- Title: `h3` or `[data-test="post-name"]` text
- Tagline: `p` or `[data-test="tagline"]` text
- URL: `href` attribute, prepend `https://www.producthunt.com` if relative

**JSON fallback (if HTML parsing yields nothing):**
- Look for `<script type="application/json">` or `<script id="__NEXT_DATA__">`
- Parse JSON; find posts at `props.pageProps.posts` or `props.pageProps.results`
- Each post: `name`, `slug` (→ URL: `https://www.producthunt.com/posts/{slug}`), `tagline`, `makers[0].name`

**Result limit:** 5 items

---

### Official AI Newsrooms

**Type:** HTML scrape (link extraction)
**Best for:** First-party official announcements from major AI companies

Three newsroom pages are scraped:

| Publisher | URL | Link filter |
|-----------|-----|-------------|
| OpenAI | `https://openai.com/news/product-releases/` | href contains `/news/` |
| Anthropic | `https://www.anthropic.com/news` | href contains `/news/` or `/research/` |
| Google DeepMind | `https://deepmind.google/blog/` | href contains `/blog/` |

**HTML parsing:**
- Find all `<a href="...">` links
- Keep only links where: title text length > 18 chars AND href includes the filter fragment
- Resolve relative URLs against the base page URL
- Optionally fetch each link to extract page title and content snippet

**Post-filter:** Score results by keyword overlap with the user query. Return the top matches (up to 3-4 per publisher).

**Result limit:** ~7 items total (across all three newsrooms)

---

### Baidu

**Type:** HTML scrape
**Best for:** Chinese web search, mainland China coverage

```
URL: https://www.baidu.com/s?wd={query}&ie=utf-8
```

**Headers required:**
```
User-Agent: (standard Chrome UA)
Accept-Language: zh-CN,zh;q=0.9,en;q=0.8
```

**HTML parsing:**
- Title links: `h3.t a` or `.c-container h3 a`
- Fields: title (text), URL (href — note: Baidu uses redirect URLs)

**Note:** Baidu links are typically redirects through Baidu's domain. The href values may not be the final destination URL.

**Result limit:** 5 items

---

### Bing (Chinese)

**Type:** HTML scrape
**Best for:** Chinese + English bilingual search

```
URL: https://www.bing.com/search?q={query}&setlang=zh-Hans
```

**Headers required:**
```
User-Agent: (standard Chrome UA)
Accept-Language: zh-CN,zh;q=0.9,en;q=0.8
```

**HTML parsing:**
- Each result is in `li.b_algo`
- Title: `h2 a` text
- URL: `h2 a` href
- Snippet: `.b_caption p` or `.b_algoSlug` text

**Result limit:** 5 items

---

### Sogou

**Type:** HTML scrape
**Best for:** Chinese web search, alternative to Baidu

```
URL: https://www.sogou.com/web?query={query}
```

**Headers required:**
```
Accept-Language: zh-CN,zh;q=0.9
```

**HTML parsing:**
- Title links: `div.vrwrap h3 a` or `div.rb h3 a`
- Fields: title (text), URL (href — prepend `https://www.sogou.com` if relative)

**Result limit:** 5 items

---

### WeChat (via Sogou)

**Type:** HTML scrape
**Best for:** WeChat public account articles, Chinese social media content

```
URL: https://weixin.sogou.com/weixin?type=2&query={query}
```

**Headers required:**
```
Accept-Language: zh-CN,zh;q=0.9
```

**HTML parsing:**
- Results: `ul.news-list li .txt-box`
- Title: `h3 a` text
- URL: `h3 a` href (prepend `https://weixin.sogou.com` if relative)
- Snippet: `p.txt-info` text
- Author (WeChat account name): `.s-p .account` text

**Result limit:** 5 items

---

### Bilibili

**Type:** JSON API
**Best for:** Chinese video content, tech explainers, AI discussion

```
URL: https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword={query}&page=1&pagesize=5&order=pubdate
```

**Headers required:**
```
Referer: https://search.bilibili.com
```

**JSON parsing:**
- Response: `{ code: 0, data: { result: [...] } }`
- Check `code === 0`; non-zero means error
- Each item: `title` (strip HTML tags), `description`, `arcurl` or `https://www.bilibili.com/video/{bvid}`, `author`, `pubdate` (Unix timestamp in seconds)

**Result limit:** 5 items

---

### 36Kr

**Type:** RSS feed
**Best for:** Chinese tech/startup news, business analysis

```
URL: https://36kr.com/feed
```

**Parsing:**
- Parse as RSS XML
- Each `<item>`: `title` (strip HTML), `contentSnippet`, `link`, `creator`, `pubDate`

**Post-filter:** If query tokens exist, filter items by checking if any token appears in title + snippet. If no matches, return top items as general tech/business news.

**Result limit:** 5 items

---

### Eastmoney

**Type:** HTML scrape (listing pages)
**Best for:** Chinese stock market, securities news, financial data

Since eastmoney's search is client-rendered (SPA), scrape the server-rendered listing pages instead:

```
Page 1: https://finance.eastmoney.com/a/czqyw.html    (证券要闻)
Page 2: https://finance.eastmoney.com/a/ccjxw.html    (财经新闻)
```

**HTML parsing:**
- Article links: `div.repeatList li a`, `ul.newsList li a`, `.text a`, `.title a`
- Keep only links where: title length > 8 chars AND href contains `eastmoney.com`
- Deduplicate by URL

**Post-filter:** Tokenize the user query; filter articles whose title contains any query token. If no matches, return top articles as general finance news.

**Result limit:** 5 items

---

### Wallstreetcn

**Type:** JSON API
**Best for:** Financial markets, macro-economic analysis, investment news

```
URL: https://api-one.wallstcn.com/apiv1/search/article?query={query}&limit=5
```

**JSON parsing:**
- Response: `{ data: { items: [...] } }`
- Each item: `title` or `highlight_title` (strip HTML), `content` or `content_short`, `uri` or `https://wallstreetcn.com/articles/{id}`, `author.display_name`, `display_time` (Unix timestamp in seconds)

**Result limit:** 5 items

---

### V2EX

**Type:** JSON API (SOV2EX) with HTML fallback
**Best for:** Chinese developer community, tech discussion

**Primary (SOV2EX search):**
```
URL: https://www.sov2ex.com/api/search?q={query}&sort=created&size=5
```

JSON parsing:
- Response: `{ hits: [...] }`
- Each hit: `_source.title`, `_source.content`, `_source.id` (→ URL: `https://www.v2ex.com/t/{id}`), `_source.member`, `_source.created`

**Fallback (if SOV2EX returns error):**
```
URL: https://www.v2ex.com/?tab=all
```

HTML parsing:
- Topic links: `span.item_title a`
- Prepend `https://www.v2ex.com` to relative hrefs
- Filter by query keywords; if no matches, return top topics

**Result limit:** 5 items

---

### Juejin

**Type:** JSON POST API
**Best for:** Chinese tech articles, programming tutorials, front-end development

```
URL: https://api.juejin.cn/search_api/v1/search
Method: POST
Content-Type: application/json
Body: { "search_type": 2, "keyword": "{query}", "limit": 5, "sort_type": 0 }
```

**JSON parsing:**
- Response: `{ err_no: 0, data: [...] }`
- Check `err_no === 0`
- Each item: `result_model.article_info.title` (strip HTML), `result_model.article_info.brief_content`, `result_model.article_info.article_id` (→ URL: `https://juejin.cn/post/{article_id}`), `result_model.author_user_info.user_name`, `result_model.article_info.ctime` (Unix timestamp in seconds)
- Engagement: `digg_count` (likes), `view_count`, `comment_count`

**Result limit:** 5 items

---

### Gitee

**Type:** JSON REST API
**Best for:** Chinese open source projects, code repositories

```
URL: https://gitee.com/api/v5/search/repositories?q={query}&page=1&per_page=5&order=desc&sort=updated
```

**JSON parsing:**
- Response: array of repository objects
- Each repo: `full_name` or `name`, `description`, `language`, `stargazers_count`, `html_url`, `owner.login`, `updated_at` or `pushed_at`

**Result limit:** 5 items

---

### OSChina

**Type:** HTML scrape
**Best for:** Chinese open source community, enterprise tech

```
URL: https://www.oschina.net/search?scope=all&q={query}
```

**HTML parsing:**
- Results: `.search-list .item`, `.search-list .search-item`, `.items .item`
- Title: `h3 a`, `.header a`, or `a.title` (first match) — strip HTML tags
- Description: `.description`, `.content`, `.body`, or `p` (first match)
- URL: href attribute, prepend `https://www.oschina.net` if relative
- Date: `time`, `.time`, `.date`, or `.timeago` text

**Result limit:** 5 items

---

## Optional sources (API key required)

### X/Twitter

**Type:** JSON API (twitterapi.io)
**Requires:** `TWITTERAPI_IO_API_KEY`
**Best for:** Real-time discussion, breaking news, expert opinions, social signals

**Search strategy:**
The production system generates 3 query variants to maximize signal quality:

1. **Domain handles query** — Searches posts from domain-specific official accounts:
   - AI domain: `OpenAI`, `OpenAIDevs`, `sama`, `AnthropicAI`, `GoogleDeepMind`, `demishassabis`
   - Finance: `federalreserve`, `SEC_Enforcement`, `business`, `markets`, `FT`
   - Programming: `github`, `rustlang`, `golang`, `typescript`, `nodejs`, `chromiumdev`
   - Pattern: `(from:handle1 OR from:handle2) ({keywords}) -is:retweet -is:reply`

2. **Trusted media query** — Searches from verified news outlets:
   - Handles: `TechCrunch`, `verge`, `TheInformation`, `VentureBeat`, `WSJ`, `Reuters`, `Bloomberg`, `CNBC`, `hackaborade`
   - Pattern: `(from:media1 OR from:media2) ({keywords}) (release OR launch OR announcement OR news OR update OR breaking) -is:retweet -is:reply`

3. **Broad query** — General keyword search:
   - Pattern: `({keywords}) (release OR launch OR announcement OR news OR update OR breaking) -is:retweet -is:reply`

**API call:**
```
GET https://api.twitterapi.io/twitter/tweet/advanced_search?query={variant}&queryType=Latest
Headers: X-API-Key: {TWITTERAPI_IO_API_KEY}
```

**JSON parsing:**
- Response may contain tweets at: `tweets`, `data.tweets`, `data`, `results`, or `items`
- Each tweet: `text` (first 160 chars as title), `url` or `https://x.com/i/web/status/{id}`, `author.userName`, `createdAt`, engagement metrics

**Quality pre-filtering (critical — apply before evaluation):**
- **Always filter out replies** (`isReply === true`)
- **Whitelisted accounts bypass all thresholds** — the trusted media + domain handles listed above
- **Verified accounts (Blue) get relaxed thresholds** (50% of normal)
- **Normal accounts must meet ALL of:**
  - Minimum 100 followers
  - At least ONE of: 10+ likes, 5+ retweets, 500+ views

Tweets failing these filters are discarded before AI evaluation.

**Result limit:** 5 items (after dedup across all 3 query variants)

---

### Brave Search

**Type:** JSON API
**Requires:** `BRAVE_API_KEY`
**Best for:** Web search with freshness filtering, no tracking

```
URL: https://api.search.brave.com/res/v1/web/search?q={query}&count=5&freshness=pd
Headers:
  Accept: application/json
  Accept-Encoding: gzip
  X-Subscription-Token: {BRAVE_API_KEY}
```

**JSON parsing:**
- Response: `{ web: { results: [...] } }`
- Each result: `title`, `description`, `url`, `meta_url.hostname` (as author), `page_age` (as publishedAt)

**Result limit:** 5 items

---

## Standard candidate format

Normalize every result from every source into this consistent structure:

```json
{
  "title": "Article or post title",
  "summary": "Brief description or snippet (max 500 chars)",
  "url": "https://example.com/article",
  "source": "source-id (e.g., google-news-rss, hackernews, bilibili)",
  "author": "Author name if available",
  "publishedAt": "ISO 8601 date string",
  "contentSnippet": "Extended content excerpt (max 700 chars)",
  "likeCount": 0,
  "retweetCount": 0,
  "viewCount": 0,
  "commentCount": 0,
  "followerCount": 0,
  "isVerified": false
}
```

The engagement fields (`likeCount`, etc.) are primarily relevant for Twitter results. For other sources, they can be omitted or set to 0.

---

## General fetching guidelines

1. **User-Agent**: Use a standard Chrome browser User-Agent for all HTML scraping: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36`
2. **Timeout**: Allow up to 12 seconds per request. If a source times out, skip it and continue with others.
3. **Parallel execution**: Fetch all selected sources concurrently. Use partial results — if 2 out of 6 sources fail, you still have 4 sources of data.
4. **URL normalization**: Decode URL-encoded characters. Prepend `https:` to protocol-relative URLs (`//example.com`).
5. **One request per source**: Don't retry failed sources in the same run. Move on.
6. **Content snippet extraction**: When a source only returns titles (no summary), optionally fetch the article page and extract the first 3 `<p>` tags (max 700 chars combined) for richer AI evaluation context.
