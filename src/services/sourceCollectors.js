import * as cheerio from 'cheerio';
import Parser from 'rss-parser';
import { createLogger } from './logger.js';

const log = createLogger('sources');

const parser = new Parser();

// Twitter engagement thresholds for quality pre-filtering
const TWITTER_MIN_LIKES = 10;
const TWITTER_MIN_RETWEETS = 5;
const TWITTER_MIN_VIEWS = 500;
const TWITTER_MIN_FOLLOWERS = 100;

const OFFICIAL_NEWS_SOURCES = [
  {
    publisher: 'OpenAI',
    source: 'openai-newsroom',
    url: 'https://openai.com/news/product-releases/',
    hrefIncludes: ['/news/'],
  },
  {
    publisher: 'Anthropic',
    source: 'anthropic-newsroom',
    url: 'https://www.anthropic.com/news',
    hrefIncludes: ['/news/', '/research/'],
  },
  {
    publisher: 'Google DeepMind',
    source: 'google-deepmind-news',
    url: 'https://deepmind.google/blog/',
    hrefIncludes: ['/blog/'],
  },
];
const TRUSTED_MEDIA_HANDLES = ['TechCrunch', 'verge', 'TheInformation', 'VentureBeat', 'WSJ', 'Reuters', 'Bloomberg', 'CNBC', 'hackaborade'];
const DOMAIN_HANDLES = {
  ai: ['OpenAI', 'OpenAIDevs', 'sama', 'AnthropicAI', 'GoogleDeepMind', 'demishassabis'],
  finance: ['federalreserve', 'SEC_Enforcement', 'business', 'markets', 'FT'],
  programming: ['github', 'rustlang', 'golang', 'typescript', 'nodejs', 'chromiumdev'],
};
const ALL_DOMAIN_HANDLES = Object.values(DOMAIN_HANDLES).flat();
const WHITELISTED_HANDLES = new Set([...TRUSTED_MEDIA_HANDLES, ...ALL_DOMAIN_HANDLES].map((h) => h.toLowerCase()));

async function fetchText(url, options, fetchImpl) {
  const response = await fetchImpl(url, options);

  if (!response.ok) {
    throw new Error(`Request failed with ${response.status}`);
  }

  return response.text();
}

function tokenizeQuery(query) {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((part) => part.length > 2 && !['and', 'the', 'for', 'with', 'about'].includes(part));
}

function inferDomainTerms(query) {
  const lowerQuery = query.toLowerCase();
  const terms = new Set();

  // AI domain
  if (lowerQuery.includes('openai') || lowerQuery.includes('chatgpt') || lowerQuery.includes('gpt')) {
    ['OpenAI', 'ChatGPT', 'GPT'].forEach((term) => terms.add(term));
  }
  if (lowerQuery.includes('anthropic') || lowerQuery.includes('claude')) {
    ['Anthropic', 'Claude'].forEach((term) => terms.add(term));
  }
  if (lowerQuery.includes('gemini') || lowerQuery.includes('deepmind')) {
    ['Google', 'Gemini', 'DeepMind'].forEach((term) => terms.add(term));
  }

  // Finance domain
  if (/stock|金融|股票|基金|crypto|bitcoin|etf|fed|利率|央行|debt|bond/.test(lowerQuery)) {
    ['stock', 'finance', 'market', 'trading'].forEach((term) => terms.add(term));
  }

  // Programming domain
  if (/编程|programming|rust|golang|python|javascript|typescript|github|开源|open.?source/.test(lowerQuery)) {
    ['programming', 'developer', 'open source'].forEach((term) => terms.add(term));
  }

  // No fallback — if query doesn't match known domains, return empty so only
  // the user's actual query terms are used
  return [...terms];
}

function detectDomains(query) {
  const lowerQuery = query.toLowerCase();
  const domains = new Set();
  if (/openai|anthropic|claude|gpt|chatgpt|gemini|deepmind|llm|大模型|ai\b/.test(lowerQuery)) domains.add('ai');
  if (/stock|金融|股票|基金|crypto|bitcoin|etf|fed|利率|央行|debt|bond|finance|trading/.test(lowerQuery)) domains.add('finance');
  if (/编程|programming|rust|golang|python|javascript|typescript|github|开源|open.?source|compiler|framework/.test(lowerQuery)) domains.add('programming');
  return domains;
}

function buildTwitterQueries(query) {
  const domainTerms = inferDomainTerms(query);
  const queryTerms = tokenizeQuery(query);
  const topicTerms = [...new Set([...domainTerms, ...queryTerms])].slice(0, 8);
  const keywordClause = topicTerms.length ? `(${topicTerms.join(' OR ')})` : `(${encodeURIComponent(query)})`;
  const newsClause = '(release OR launch OR announcement OR news OR update OR breaking)';

  // Build domain-aware handle queries
  const domains = detectDomains(query);
  const domainHandles = domains.size > 0
    ? [...domains].flatMap((d) => DOMAIN_HANDLES[d] || [])
    : [];
  const queries = [];

  if (domainHandles.length > 0) {
    const handleClause = `(${domainHandles.map((handle) => `from:${handle}`).join(' OR ')}) ${keywordClause} -is:retweet -is:reply`;
    queries.push(handleClause);
  }

  const mediaClause = `(${TRUSTED_MEDIA_HANDLES.map((handle) => `from:${handle}`).join(' OR ')}) ${keywordClause} ${newsClause} -is:retweet -is:reply`;
  queries.push(mediaClause);

  const broadClause = `${keywordClause} ${newsClause} -is:retweet -is:reply`;
  queries.push(broadClause);

  return queries;
}

function resolveUrl(rawUrl, baseUrl) {
  try {
    return new URL(rawUrl, baseUrl).toString();
  } catch {
    return rawUrl;
  }
}

async function extractPageSnippet(url, config, fetchImpl) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
    const html = await fetchText(
      url,
      {
        headers: { 'User-Agent': config.userAgent },
        signal: controller.signal,
      },
      fetchImpl,
    );
    clearTimeout(timeout);

    const $ = cheerio.load(html);
    const title = $('title').first().text().trim();
    const paragraphs = $('p')
      .slice(0, 3)
      .map((_, element) => $(element).text().trim())
      .get()
      .filter(Boolean)
      .join(' ')
      .slice(0, 700);

    return {
      pageTitle: title,
      contentSnippet: paragraphs,
    };
  } catch {
    return {
      pageTitle: '',
      contentSnippet: '',
    };
  }
}

function normalizeUrl(rawUrl) {
  if (!rawUrl) {
    return '';
  }

  try {
    const decoded = decodeURIComponent(rawUrl);
    return decoded.startsWith('//') ? `https:${decoded}` : decoded;
  } catch {
    return rawUrl;
  }
}

function normalizeCandidate(candidate) {
  const base = {
    id: crypto.randomUUID(),
    title: candidate.title || 'Untitled',
    summary: candidate.summary || '',
    url: normalizeUrl(candidate.url),
    source: candidate.source,
    author: candidate.author || '',
    publishedAt: candidate.publishedAt || new Date().toISOString(),
    detectedAt: new Date().toISOString(),
    contentSnippet: candidate.contentSnippet || '',
  };

  // Preserve engagement metadata for Twitter candidates
  if (candidate.source === 'twitterapi.io') {
    base.likeCount = candidate.likeCount || 0;
    base.retweetCount = candidate.retweetCount || 0;
    base.viewCount = candidate.viewCount || 0;
    base.replyCount = candidate.replyCount || 0;
    base.followerCount = candidate.followerCount || 0;
    base.isVerified = Boolean(candidate.isVerified);
  }

  return base;
}

function textScore(candidate, query) {
  const haystack = `${candidate.title} ${candidate.summary || ''} ${candidate.url || ''}`.toLowerCase();
  const queryParts = tokenizeQuery(query);
  const matchCount = queryParts.filter((part) => haystack.includes(part)).length;
  return matchCount + (haystack.includes(query.toLowerCase()) ? 3 : 0);
}

function uniqueByUrl(candidates) {
  const seen = new Set();
  return candidates.filter((candidate) => {
    const key = candidate.url || `${candidate.source}:${candidate.title}`;
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

async function collectGoogleNews(query, config, fetchImpl) {
  const feedUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const feed = await parser.parseURL(feedUrl);

  const items = await Promise.all(
    (feed.items || []).slice(0, config.maxCandidatesPerSource).map(async (item) => {
      const pageData = await extractPageSnippet(item.link, config, fetchImpl);
      return normalizeCandidate({
        source: 'google-news-rss',
        title: item.title,
        summary: item.contentSnippet || item.content || '',
        url: item.link,
        author: item.creator || item.author || '',
        publishedAt: item.pubDate || item.isoDate,
        contentSnippet: pageData.contentSnippet,
      });
    }),
  );

  return items;
}

async function collectDuckDuckGo(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: 'https://html.duckduckgo.com/',
      },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const rawResults = $('.result')
    .slice(0, config.maxCandidatesPerSource)
    .map((_, element) => {
      const node = $(element);
      return {
        title: node.find('.result__title').text().trim(),
        summary: node.find('.result__snippet').text().trim(),
        url: node.find('.result__title a').attr('href') || '',
      };
    })
    .get()
    .filter((item) => item.title && item.url);

  const enriched = await Promise.all(
    rawResults.map(async (item) => {
      const pageData = await extractPageSnippet(item.url, config, fetchImpl);
      return normalizeCandidate({
        source: 'duckduckgo-search',
        ...item,
        contentSnippet: pageData.contentSnippet,
      });
    }),
  );

  return enriched;
}

async function collectOfficialListing(definition, query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    definition.url,
    {
      headers: { 'User-Agent': config.userAgent },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const anchors = $('a[href]')
    .map((_, element) => {
      const node = $(element);
      const href = node.attr('href') || '';
      const title = node.text().trim().replace(/\s+/g, ' ');
      return { href, title };
    })
    .get()
    .filter((item) => item.title.length > 18 && definition.hrefIncludes.some((fragment) => item.href.includes(fragment)));

  const deduped = uniqueByUrl(
    anchors.map((item) =>
      normalizeCandidate({
        source: definition.source,
        title: item.title,
        summary: `${definition.publisher} official newsroom listing`,
        url: resolveUrl(item.href, definition.url),
        author: definition.publisher,
      }),
    ),
  );

  const enriched = await Promise.all(
    deduped.slice(0, config.maxCandidatesPerSource).map(async (candidate) => {
      const pageData = await extractPageSnippet(candidate.url, config, fetchImpl);
      return {
        ...candidate,
        summary: pageData.pageTitle || candidate.summary,
        contentSnippet: pageData.contentSnippet,
      };
    }),
  );

  return enriched
    .sort((left, right) => textScore(right, query) - textScore(left, query))
    .slice(0, Math.max(2, Math.ceil(config.maxCandidatesPerSource / 2)));
}

async function collectOfficialAiNews(query, config, fetchImpl) {
  const settled = await Promise.allSettled(
    OFFICIAL_NEWS_SOURCES.map((definition) => collectOfficialListing(definition, query, config, fetchImpl)),
  );

  return uniqueByUrl(
    settled
      .flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
      .sort((left, right) => textScore(right, query) - textScore(left, query)),
  ).slice(0, config.maxCandidatesPerSource + 2);
}

function filterTweetByEngagement(tweet) {
  // Always filter out reply tweets
  if (tweet.isReply) {
    return false;
  }

  // Whitelisted accounts (official + trusted media) bypass engagement thresholds
  const userName = (tweet.author?.userName || tweet.user?.userName || '').toLowerCase();
  if (WHITELISTED_HANDLES.has(userName)) {
    return true;
  }

  // Verified accounts get relaxed thresholds (half of normal)
  const isVerified = Boolean(tweet.author?.isBlueVerified);
  const likeFactor = isVerified ? 0.5 : 1;
  const rtFactor = isVerified ? 0.5 : 1;
  const viewFactor = isVerified ? 0.5 : 1;

  const likes = tweet.likeCount || 0;
  const retweets = tweet.retweetCount || 0;
  const views = tweet.viewCount || 0;
  const followers = tweet.author?.followers || 0;

  // Must meet minimum follower count
  if (followers < TWITTER_MIN_FOLLOWERS) {
    return false;
  }

  // Must meet at least ONE of the engagement thresholds
  if (
    likes >= TWITTER_MIN_LIKES * likeFactor ||
    retweets >= TWITTER_MIN_RETWEETS * rtFactor ||
    views >= TWITTER_MIN_VIEWS * viewFactor
  ) {
    return true;
  }

  return false;
}

function findTweetArray(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }

  const candidates = [payload?.tweets, payload?.data?.tweets, payload?.data, payload?.results, payload?.items];
  return candidates.find(Array.isArray) || [];
}

async function collectTwitter(query, config, fetchImpl) {
  const key = config.blipbirdKey || config.twitterApiKey;
  if (!key) {
    return [];
  }

  const origin = config.blipbirdKey ? 'https://api.blipbird.com' : 'https://api.twitterapi.io';
  const queryVariants = buildTwitterQueries(query);
  const settled = await Promise.allSettled(
    queryVariants.map(async (variant) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
      let response;
      try {
        response = await fetchImpl(
          `${origin}/twitter/tweet/advanced_search?query=${encodeURIComponent(variant)}&queryType=Latest`,
          {
            headers: { 'X-API-Key': key },
            signal: controller.signal,
            redirect: 'error',
          },
        );
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        throw new Error(`Twitter API failed with ${response.status}`);
      }

      const payload = await response.json();
      return findTweetArray(payload)
        .filter((tweet) => filterTweetByEngagement(tweet))
        .map((tweet) =>
          normalizeCandidate({
            source: 'twitterapi.io',
            title: tweet.text ? tweet.text.slice(0, 160) : 'Tweet update',
            summary: tweet.text || '',
            url: tweet.url || (tweet.id ? `https://x.com/i/web/status/${tweet.id}` : ''),
            author: tweet.author?.userName || tweet.author?.name || tweet.user?.userName || '',
            publishedAt: tweet.createdAt || tweet.created_at || new Date().toISOString(),
            contentSnippet: tweet.text || '',
            likeCount: tweet.likeCount || 0,
            retweetCount: tweet.retweetCount || 0,
            viewCount: tweet.viewCount || 0,
            replyCount: tweet.replyCount || 0,
            followerCount: tweet.author?.followers || 0,
            isVerified: Boolean(tweet.author?.isBlueVerified),
          }),
        );
    }),
  );

  return uniqueByUrl(
    settled
      .flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
      .sort((left, right) => textScore(right, query) - textScore(left, query)),
  ).slice(0, config.maxCandidatesPerSource);
}

async function collectBraveSearch(query, config, fetchImpl) {
  if (!config.braveApiKey) {
    return [];
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const response = await fetchImpl(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${config.maxCandidatesPerSource}&freshness=pd`,
    {
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip',
        'X-Subscription-Token': config.braveApiKey,
      },
      signal: controller.signal,
    },
  );
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error(`Brave Search API failed with ${response.status}`);
  }

  const payload = await response.json();
  const results = payload?.web?.results || [];

  return results.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: 'brave-search',
      title: item.title || '',
      summary: item.description || '',
      url: item.url || '',
      author: item.meta_url?.hostname || '',
      publishedAt: item.page_age || new Date().toISOString(),
      contentSnippet: item.description || '',
    }),
  );
}

async function collectHackerNews(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const response = await fetchImpl(
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=${config.maxCandidatesPerSource}`,
    {
      headers: { 'User-Agent': config.userAgent },
      signal: controller.signal,
    },
  );
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error(`Hacker News API failed with ${response.status}`);
  }

  const payload = await response.json();
  const hits = payload?.hits || [];

  return hits.slice(0, config.maxCandidatesPerSource).map((hit) =>
    normalizeCandidate({
      source: 'hackernews',
      title: hit.title || '',
      summary: hit.story_text || hit.comment_text || '',
      url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
      author: hit.author || '',
      publishedAt: hit.created_at || new Date().toISOString(),
      contentSnippet: hit.story_text || '',
    }),
  );
}

async function collectReddit(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const response = await fetchImpl(
    `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=new&limit=${config.maxCandidatesPerSource}&t=week`,
    {
      headers: { 'User-Agent': config.userAgent },
      signal: controller.signal,
    },
  );
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error(`Reddit API failed with ${response.status}`);
  }

  const payload = await response.json();
  const posts = payload?.data?.children || [];

  return posts.slice(0, config.maxCandidatesPerSource).map((child) => {
    const post = child.data;
    return normalizeCandidate({
      source: 'reddit',
      title: post.title || '',
      summary: post.selftext ? post.selftext.slice(0, 500) : '',
      url: post.url_overridden_by_dest || `https://www.reddit.com${post.permalink}`,
      author: post.author || '',
      publishedAt: post.created_utc ? new Date(post.created_utc * 1000).toISOString() : new Date().toISOString(),
      contentSnippet: post.selftext ? post.selftext.slice(0, 500) : '',
    });
  });
}

async function collectBilibili(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const response = await fetchImpl(
    `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(query)}&page=1&pagesize=${config.maxCandidatesPerSource}&order=pubdate`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Referer: 'https://search.bilibili.com',
      },
      signal: controller.signal,
    },
  );
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error(`Bilibili API failed with ${response.status}`);
  }

  const payload = await response.json();
  if (payload.code !== 0) {
    throw new Error(`Bilibili API error: ${payload.message || payload.code}`);
  }

  const items = payload.data?.result || [];

  return items.slice(0, config.maxCandidatesPerSource).map((video) =>
    normalizeCandidate({
      source: 'bilibili',
      title: (video.title || '').replace(/<[^>]+>/g, ''),
      summary: (video.description || '').slice(0, 500),
      url: video.arcurl || `https://www.bilibili.com/video/${video.bvid || ''}`,
      author: video.author || '',
      publishedAt: video.pubdate ? new Date(video.pubdate * 1000).toISOString() : new Date().toISOString(),
      contentSnippet: (video.description || '').slice(0, 500),
    }),
  );
}

async function collectBaidu(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    `https://www.baidu.com/s?wd=${encodeURIComponent(query)}&ie=utf-8`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const rawResults = [];

  $('h3.t a, .c-container h3 a').each((_, element) => {
    const node = $(element);
    const title = node.text().trim();
    const href = node.attr('href') || '';
    if (title && href) {
      rawResults.push({ title, url: href });
    }
  });

  // Baidu links are redirects; also collect snippets from parent container
  return rawResults.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: 'baidu',
      title: item.title,
      summary: '',
      url: item.url,
      author: '',
      contentSnippet: '',
    }),
  );
}

async function collectBing(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    `https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=zh-Hans`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const rawResults = [];

  $('li.b_algo').each((_, element) => {
    const node = $(element);
    const titleEl = node.find('h2 a');
    const title = titleEl.text().trim();
    const href = titleEl.attr('href') || '';
    const snippet = node.find('.b_caption p, .b_algoSlug').text().trim();
    if (title && href) {
      rawResults.push({ title, url: href, summary: snippet });
    }
  });

  return rawResults.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: 'bing',
      title: item.title,
      summary: item.summary || '',
      url: item.url,
      author: '',
      contentSnippet: item.summary || '',
    }),
  );
}

async function collectSogouWeixin(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    `https://weixin.sogou.com/weixin?type=2&query=${encodeURIComponent(query)}`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const rawResults = [];

  $('ul.news-list li .txt-box').each((_, element) => {
    const node = $(element);
    const titleEl = node.find('h3 a');
    const title = titleEl.text().trim();
    const href = titleEl.attr('href') || '';
    const summary = node.find('p.txt-info').text().trim();
    const account = node.find('.s-p .account').text().trim();
    if (title && href) {
      const fullUrl = href.startsWith('http') ? href : `https://weixin.sogou.com${href}`;
      rawResults.push({ title, url: fullUrl, summary, author: account });
    }
  });

  return rawResults.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: 'weixin',
      title: item.title,
      summary: item.summary || '',
      url: item.url,
      author: item.author || '',
      contentSnippet: item.summary || '',
    }),
  );
}

async function collectSogou(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    `https://www.sogou.com/web?query=${encodeURIComponent(query)}`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const rawResults = [];

  $('div.vrwrap h3 a, div.rb h3 a').each((_, element) => {
    const node = $(element);
    const title = node.text().trim();
    const href = node.attr('href') || '';
    if (title && href) {
      const fullUrl = href.startsWith('http') ? href : `https://www.sogou.com${href}`;
      rawResults.push({ title, url: fullUrl });
    }
  });

  return rawResults.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: 'sogou',
      title: item.title,
      summary: '',
      url: item.url,
      author: '',
      contentSnippet: '',
    }),
  );
}

// --- 东方财富 (eastmoney) ---
// so.eastmoney.com is a SPA (client-side rendered), so we scrape the server-rendered
// finance news listing pages and filter by query keywords.
async function collectEastmoney(query, config, fetchImpl) {
  const pages = [
    'https://finance.eastmoney.com/a/czqyw.html',   // 证券要闻
    'https://finance.eastmoney.com/a/ccjxw.html',    // 财经新闻
  ];

  const allArticles = [];
  for (const pageUrl of pages) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
      const html = await fetchText(
        pageUrl,
        {
          headers: {
            'User-Agent': config.userAgent,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9',
          },
          signal: controller.signal,
        },
        fetchImpl,
      );
      clearTimeout(timeout);

      const $ = cheerio.load(html);
      $('div.repeatList li a, ul.newsList li a, .text a, .title a').each((_, element) => {
        const node = $(element);
        const title = node.text().trim().replace(/\s+/g, ' ');
        const href = node.attr('href') || '';
        if (title.length > 8 && href.includes('eastmoney.com')) {
          allArticles.push({ title, url: href });
        }
      });
    } catch {
      // continue with next page
    }
  }

  // Deduplicate by URL
  const seen = new Set();
  const unique = allArticles.filter((a) => {
    if (seen.has(a.url)) return false;
    seen.add(a.url);
    return true;
  });

  // Filter by query keywords
  const queryParts = tokenizeQuery(query);
  const queryLower = query.toLowerCase();
  const filtered = queryParts.length > 0
    ? unique.filter((a) => {
        const text = a.title.toLowerCase();
        return queryParts.some((part) => text.includes(part)) || text.includes(queryLower);
      })
    : unique;

  // If keyword filtering returns nothing, return top articles as general finance news
  const finalResults = filtered.length > 0 ? filtered : unique.slice(0, 5);

  return finalResults.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: 'eastmoney',
      title: item.title,
      summary: '',
      url: item.url,
      author: '',
      contentSnippet: '',
    }),
  );
}

// --- 36氪 (36kr) ---
// 36kr search API is locked to mobile app. Use RSS feed + keyword filtering instead.
async function collect36kr(query, config, fetchImpl) {
  const parser = new Parser({
    timeout: config.requestTimeoutMs,
    headers: {
      'User-Agent': config.userAgent,
      Accept: 'application/rss+xml, application/xml, text/xml',
    },
  });

  const feed = await parser.parseURL('https://36kr.com/feed');
  const items = feed.items || [];

  // Filter by query keywords
  const queryParts = tokenizeQuery(query);
  const queryLower = query.toLowerCase();
  const filtered = queryParts.length > 0
    ? items.filter((item) => {
        const text = `${item.title || ''} ${item.contentSnippet || ''}`.toLowerCase();
        return queryParts.some((part) => text.includes(part)) || text.includes(queryLower);
      })
    : items;

  // If keyword filtering returns nothing, return top items as general tech/business news
  const finalResults = filtered.length > 0 ? filtered : items.slice(0, 5);

  return finalResults.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: '36kr',
      title: (item.title || '').replace(/<[^>]+>/g, ''),
      summary: (item.contentSnippet || '').slice(0, 500),
      url: item.link || '',
      author: item.creator || '',
      publishedAt: item.pubDate || new Date().toISOString(),
      contentSnippet: (item.contentSnippet || '').slice(0, 500),
    }),
  );
}

// --- GitHub Trending ---
async function collectGithubTrending(query, config, fetchImpl) {
  // GitHub Trending doesn't have a search API — we scrape the trending page
  // and optionally filter by query terms
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    'https://github.com/trending?since=daily',
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const rawResults = [];

  $('article.Box-row').each((_, element) => {
    const node = $(element);
    const repoLink = node.find('h2 a').first();
    const repoName = repoLink.text().trim().replace(/\s+/g, '');
    const href = repoLink.attr('href') || '';
    const desc = node.find('p').first().text().trim();
    const lang = node.find('[itemprop="programmingLanguage"]').text().trim();
    const stars = node.find('.Link--muted.d-inline-block.mr-3').first().text().trim();
    if (repoName && href) {
      rawResults.push({
        title: repoName,
        url: `https://github.com${href}`,
        summary: `${desc}${lang ? ` [${lang}]` : ''}${stars ? ` ★ ${stars}` : ''}`,
        description: desc,
      });
    }
  });

  // Filter by query if provided (e.g. "Rust" only shows Rust-related repos)
  const queryLower = query.toLowerCase();
  const queryParts = tokenizeQuery(query);
  const filtered = queryParts.length > 0
    ? rawResults.filter((r) => {
        const text = `${r.title} ${r.summary} ${r.description}`.toLowerCase();
        return queryParts.some((part) => text.includes(part)) || text.includes(queryLower);
      })
    : rawResults;

  // If filtering returned nothing concrete, return top trending items as-is
  const finalResults = filtered.length > 0 ? filtered : rawResults;

  return finalResults.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: 'github-trending',
      title: item.title,
      summary: item.summary || '',
      url: item.url,
      author: item.title.split('/')[0] || '',
      contentSnippet: item.summary || '',
    }),
  );
}

// --- V2EX ---
async function collectV2ex(query, config, fetchImpl) {
  // V2EX doesn't have an official search API — use the SOV2EX search service
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const response = await fetchImpl(
    `https://www.sov2ex.com/api/search?q=${encodeURIComponent(query)}&sort=created&size=${config.maxCandidatesPerSource}`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'application/json',
      },
      signal: controller.signal,
    },
  );
  clearTimeout(timeout);

  if (!response.ok) {
    // Fallback: scrape V2EX hot topics page
    return collectV2exFallback(query, config, fetchImpl);
  }

  const payload = await response.json();
  const hits = payload?.hits || [];

  return hits.slice(0, config.maxCandidatesPerSource).map((hit) => {
    const source = hit._source || hit;
    return normalizeCandidate({
      source: 'v2ex',
      title: source.title || '',
      summary: (source.content || '').slice(0, 500),
      url: source.id ? `https://www.v2ex.com/t/${source.id}` : '',
      author: source.member || source.creator || '',
      publishedAt: source.created ? new Date(source.created).toISOString() : new Date().toISOString(),
      contentSnippet: (source.content || '').replace(/<[^>]+>/g, '').slice(0, 500),
    });
  });
}

async function collectV2exFallback(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    `https://www.v2ex.com/?tab=all`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const rawResults = [];

  $('span.item_title a').each((_, element) => {
    const node = $(element);
    const title = node.text().trim();
    const href = node.attr('href') || '';
    if (title && href) {
      rawResults.push({
        title,
        url: href.startsWith('http') ? href : `https://www.v2ex.com${href}`,
      });
    }
  });

  const queryLower = query.toLowerCase();
  const queryParts = tokenizeQuery(query);
  const filtered = queryParts.length > 0
    ? rawResults.filter((r) => {
        const text = r.title.toLowerCase();
        return queryParts.some((part) => text.includes(part)) || text.includes(queryLower);
      })
    : rawResults;

  const finalResults = filtered.length > 0 ? filtered : rawResults.slice(0, 5);

  return finalResults.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: 'v2ex',
      title: item.title,
      summary: '',
      url: item.url,
      author: '',
      contentSnippet: '',
    }),
  );
}

// --- 华尔街见闻 (wallstreetcn) ---
async function collectWallstreetcn(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const response = await fetchImpl(
    `https://api-one.wallstcn.com/apiv1/search/article?query=${encodeURIComponent(query)}&limit=${config.maxCandidatesPerSource}`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'application/json',
      },
      signal: controller.signal,
    },
  );
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error(`wallstreetcn search API failed with ${response.status}`);
  }

  const payload = await response.json();
  const items = payload?.data?.items || [];

  return items.slice(0, config.maxCandidatesPerSource).map((item) =>
    normalizeCandidate({
      source: 'wallstreetcn',
      title: (item.title || item.highlight_title || '').replace(/<[^>]+>/g, ''),
      summary: (item.content || item.content_short || '').slice(0, 500),
      url: item.uri || (item.id ? `https://wallstreetcn.com/articles/${item.id}` : ''),
      author: item.author?.display_name || '',
      publishedAt: item.display_time ? new Date(item.display_time * 1000).toISOString() : new Date().toISOString(),
      contentSnippet: (item.content || '').replace(/<[^>]+>/g, '').slice(0, 500),
    }),
  );
}

// --- 掘金 (Juejin) ---
async function collectJuejin(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const response = await fetchImpl(
    'https://api.juejin.cn/search_api/v1/search',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': config.userAgent,
      },
      body: JSON.stringify({
        search_type: 2, // articles
        keyword: query,
        limit: config.maxCandidatesPerSource,
        sort_type: 0, // relevance
      }),
      signal: controller.signal,
    },
  );
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error(`Juejin search API failed with ${response.status}`);
  }

  const payload = await response.json();
  if (payload.err_no !== 0) {
    throw new Error(`Juejin API error: ${payload.err_msg || payload.err_no}`);
  }

  const items = payload.data || [];

  return items.slice(0, config.maxCandidatesPerSource).map((item) => {
    const info = item.result_model || {};
    return normalizeCandidate({
      source: 'juejin',
      title: (info.article_info?.title || info.title || '').replace(/<[^>]+>/g, ''),
      summary: (info.article_info?.brief_content || info.content || '').slice(0, 500),
      url: info.article_info?.article_id
        ? `https://juejin.cn/post/${info.article_info.article_id}`
        : '',
      author: info.author_user_info?.user_name || '',
      publishedAt: info.article_info?.ctime
        ? new Date(Number(info.article_info.ctime) * 1000).toISOString()
        : new Date().toISOString(),
      contentSnippet: (info.article_info?.brief_content || '').slice(0, 500),
      likeCount: info.article_info?.digg_count || 0,
      viewCount: info.article_info?.view_count || 0,
      commentCount: info.article_info?.comment_count || 0,
    });
  });
}

// --- Gitee ---
async function collectGitee(query, config, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const response = await fetchImpl(
    `https://gitee.com/api/v5/search/repositories?q=${encodeURIComponent(query)}&page=1&per_page=${config.maxCandidatesPerSource}&order=desc&sort=updated`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'application/json',
      },
      signal: controller.signal,
    },
  );
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error(`Gitee API failed with ${response.status}`);
  }

  const repos = await response.json();

  return (repos || []).slice(0, config.maxCandidatesPerSource).map((repo) =>
    normalizeCandidate({
      source: 'gitee',
      title: repo.full_name || repo.name || '',
      summary: `${repo.description || ''}${repo.language ? ` [${repo.language}]` : ''} ★ ${repo.stargazers_count || 0}`,
      url: repo.html_url || '',
      author: repo.owner?.login || '',
      publishedAt: repo.updated_at || repo.pushed_at || new Date().toISOString(),
      contentSnippet: (repo.description || '').slice(0, 500),
    }),
  );
}

// --- 开源中国 (OSChina) ---
async function collectOschina(query, config, fetchImpl) {
  // OSChina provides a search page and RSS. We scrape the search results page.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    `https://www.oschina.net/search?scope=all&q=${encodeURIComponent(query)}`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const results = [];

  // Search result items
  $('.search-list .item, .search-list .search-item, .items .item').each((_, element) => {
    const node = $(element);
    const titleEl = node.find('h3 a, .header a, a.title').first();
    const title = titleEl.text().trim();
    const href = titleEl.attr('href') || '';
    const desc = node.find('.description, .content, .body, p').first().text().trim();
    const time = node.find('time, .time, .date, .timeago').first().text().trim() || '';

    if (title && href) {
      results.push(
        normalizeCandidate({
          source: 'oschina',
          title: title.replace(/<[^>]+>/g, ''),
          summary: desc.slice(0, 500),
          url: href.startsWith('http') ? href : `https://www.oschina.net${href}`,
          author: '',
          publishedAt: time || new Date().toISOString(),
          contentSnippet: desc.slice(0, 500),
        }),
      );
    }
  });

  return results.slice(0, config.maxCandidatesPerSource);
}

// --- Product Hunt ---
async function collectProductHunt(query, config, fetchImpl) {
  // Scrape Product Hunt search results page (no API key required)
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const html = await fetchText(
    `https://www.producthunt.com/search?q=${encodeURIComponent(query)}`,
    {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    },
    fetchImpl,
  );
  clearTimeout(timeout);

  const $ = cheerio.load(html);
  const results = [];

  // Try to extract product cards from the search results page
  $('[data-test="post-item"], .styles_item__lrWJ3, a[href^="/posts/"]').each(
    (_, element) => {
      const node = $(element);
      const linkEl = node.is('a') ? node : node.find('a').first();
      const href = linkEl.attr('href') || '';
      const title = node.find('h3, [data-test="post-name"]').first().text().trim() ||
        linkEl.text().trim().split('\n')[0]?.trim() || '';
      const desc = node.find('p, [data-test="tagline"]').first().text().trim();

      if (title && href) {
        results.push(
          normalizeCandidate({
            source: 'producthunt',
            title,
            summary: desc.slice(0, 500),
            url: href.startsWith('http') ? href : `https://www.producthunt.com${href}`,
            author: '',
            contentSnippet: desc.slice(0, 500),
          }),
        );
      }
    },
  );

  // If HTML parsing found nothing, try extracting from embedded JSON data
  if (results.length === 0) {
    $('script[type="application/json"], script#__NEXT_DATA__').each((_, el) => {
      try {
        const json = JSON.parse($(el).html() || '{}');
        const posts = json?.props?.pageProps?.posts || json?.props?.pageProps?.results || [];
        for (const post of posts) {
          if (post.name && post.slug) {
            results.push(
              normalizeCandidate({
                source: 'producthunt',
                title: post.name,
                summary: (post.tagline || '').slice(0, 500),
                url: `https://www.producthunt.com/posts/${post.slug}`,
                author: post.makers?.[0]?.name || '',
                contentSnippet: (post.tagline || '').slice(0, 500),
              }),
            );
          }
        }
      } catch {
        // skip unparseable scripts
      }
    });
  }

  return results.slice(0, config.maxCandidatesPerSource);
}

export function createSourceCollectors({ config, fetchImpl = fetch }) {
  return {
    async collect(task) {
      // Use AI-expanded query when available, otherwise fall back to original
      const searchQuery = task.expandedQuery || task.query;

      const enabledSources = task.sources?.length
        ? task.sources
        : ['official-ai-news', 'google-news-rss', 'duckduckgo-search', 'twitterapi.io', 'hackernews', 'reddit', 'brave-search', 'bilibili', 'baidu', 'bing', 'weixin', 'sogou', 'eastmoney', '36kr', 'github-trending', 'v2ex', 'wallstreetcn', 'juejin', 'gitee', 'oschina', 'producthunt'];
      const tasks = [];

      if (enabledSources.includes('official-ai-news')) {
        tasks.push(collectOfficialAiNews(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('google-news-rss')) {
        tasks.push(collectGoogleNews(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('duckduckgo-search')) {
        tasks.push(collectDuckDuckGo(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('twitterapi.io')) {
        tasks.push(collectTwitter(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('brave-search')) {
        tasks.push(collectBraveSearch(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('hackernews')) {
        tasks.push(collectHackerNews(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('reddit')) {
        tasks.push(collectReddit(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('bilibili')) {
        tasks.push(collectBilibili(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('baidu')) {
        tasks.push(collectBaidu(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('bing')) {
        tasks.push(collectBing(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('weixin')) {
        tasks.push(collectSogouWeixin(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('sogou')) {
        tasks.push(collectSogou(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('eastmoney')) {
        tasks.push(collectEastmoney(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('36kr')) {
        tasks.push(collect36kr(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('github-trending')) {
        tasks.push(collectGithubTrending(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('v2ex')) {
        tasks.push(collectV2ex(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('wallstreetcn')) {
        tasks.push(collectWallstreetcn(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('juejin')) {
        tasks.push(collectJuejin(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('gitee')) {
        tasks.push(collectGitee(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('oschina')) {
        tasks.push(collectOschina(searchQuery, config, fetchImpl));
      }

      if (enabledSources.includes('producthunt')) {
        tasks.push(collectProductHunt(searchQuery, config, fetchImpl));
      }

      log.info(`Collecting from ${tasks.length} sources for query "${searchQuery}"${task.expandedQuery ? ' (expanded)' : ''}`);
      const results = await Promise.allSettled(tasks);
      const succeeded = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter((r) => r.status === 'rejected');
      if (failed.length) {
        log.warn(`${failed.length} source(s) failed: ${failed.map((r) => r.reason?.message || 'unknown').join('; ')}`);
      }
      const all = uniqueByUrl(results.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])));
      log.info(`Collection done: ${all.length} unique candidates from ${succeeded.length}/${results.length} sources`);
      return all;
    },
  };
}
