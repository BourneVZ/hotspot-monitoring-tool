import * as cheerio from 'cheerio';
import Parser from 'rss-parser';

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
const TRUSTED_MEDIA_HANDLES = ['TechCrunch', 'verge', 'TheInformation', 'VentureBeat'];
const OFFICIAL_AI_HANDLES = ['OpenAI', 'OpenAIDevs', 'sama', 'AnthropicAI', 'GoogleDeepMind', 'demishassabis'];
const WHITELISTED_HANDLES = new Set([...TRUSTED_MEDIA_HANDLES, ...OFFICIAL_AI_HANDLES].map((h) => h.toLowerCase()));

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

function inferVendorTerms(query) {
  const lowerQuery = query.toLowerCase();
  const terms = new Set();

  if (lowerQuery.includes('openai') || lowerQuery.includes('chatgpt') || lowerQuery.includes('gpt')) {
    ['OpenAI', 'ChatGPT', 'GPT', 'o3', 'o4'].forEach((term) => terms.add(term));
  }

  if (lowerQuery.includes('anthropic') || lowerQuery.includes('claude')) {
    ['Anthropic', 'Claude', 'Opus', 'Sonnet'].forEach((term) => terms.add(term));
  }

  if (lowerQuery.includes('google') || lowerQuery.includes('gemini') || lowerQuery.includes('deepmind')) {
    ['Google', 'Gemini', 'DeepMind'].forEach((term) => terms.add(term));
  }

  if (terms.size === 0) {
    ['OpenAI', 'Anthropic', 'Google DeepMind', 'Gemini', 'Claude'].forEach((term) => terms.add(term));
  }

  return [...terms];
}

function queryReleaseTerms() {
  return ['release', 'launch', 'rollout', 'announcement', 'news', 'research', 'model', 'api', 'update'];
}

function buildTwitterQueries(query) {
  const vendorTerms = inferVendorTerms(query);
  const queryTerms = tokenizeQuery(query);
  const topicTerms = [...new Set([...vendorTerms, ...queryTerms])].slice(0, 8);
  const keywordClause = topicTerms.length ? `(${topicTerms.join(' OR ')})` : '(OpenAI OR Anthropic OR Gemini OR Claude)';
  const releaseClause = `(${queryReleaseTerms().join(' OR ')})`;
  const officialClause = `(${OFFICIAL_AI_HANDLES.map((handle) => `from:${handle}`).join(' OR ')}) ${keywordClause} ${releaseClause} -is:retweet -is:reply`;
  const mediaClause = `(${TRUSTED_MEDIA_HANDLES.map((handle) => `from:${handle}`).join(' OR ')}) ${keywordClause} ${releaseClause} -is:retweet -is:reply`;
  const broadClause = `${keywordClause} ${releaseClause} -is:retweet -is:reply lang:en`;

  return [officialClause, mediaClause, broadClause];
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
  if (!config.twitterApiKey) {
    return [];
  }

  const queryVariants = buildTwitterQueries(query);
  const settled = await Promise.allSettled(
    queryVariants.map(async (variant) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
      const response = await fetchImpl(
        `https://api.twitterapi.io/twitter/tweet/advanced_search?query=${encodeURIComponent(variant)}&queryType=Latest`,
        {
          headers: {
            'X-API-Key': config.twitterApiKey,
          },
          signal: controller.signal,
        },
      );
      clearTimeout(timeout);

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

export function createSourceCollectors({ config, fetchImpl = fetch }) {
  return {
    async collect(task) {
      const enabledSources = task.sources?.length
        ? task.sources
        : ['official-ai-news', 'google-news-rss', 'duckduckgo-search', 'twitterapi.io', 'hackernews', 'reddit', 'brave-search', 'bilibili', 'baidu', 'bing', 'weixin', 'sogou'];
      const tasks = [];

      if (enabledSources.includes('official-ai-news')) {
        tasks.push(collectOfficialAiNews(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('google-news-rss')) {
        tasks.push(collectGoogleNews(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('duckduckgo-search')) {
        tasks.push(collectDuckDuckGo(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('twitterapi.io')) {
        tasks.push(collectTwitter(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('brave-search')) {
        tasks.push(collectBraveSearch(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('hackernews')) {
        tasks.push(collectHackerNews(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('reddit')) {
        tasks.push(collectReddit(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('bilibili')) {
        tasks.push(collectBilibili(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('baidu')) {
        tasks.push(collectBaidu(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('bing')) {
        tasks.push(collectBing(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('weixin')) {
        tasks.push(collectSogouWeixin(task.query, config, fetchImpl));
      }

      if (enabledSources.includes('sogou')) {
        tasks.push(collectSogou(task.query, config, fetchImpl));
      }

      const results = await Promise.allSettled(tasks);
      return uniqueByUrl(results.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])));
    },
  };
}
