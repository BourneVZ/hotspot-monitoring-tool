import * as cheerio from 'cheerio';
import Parser from 'rss-parser';

const parser = new Parser();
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
  return {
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
        'Content-Type': 'application/x-www-form-urlencoded',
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
      return findTweetArray(payload).map((tweet) =>
        normalizeCandidate({
          source: 'twitterapi.io',
          title: tweet.text ? tweet.text.slice(0, 160) : 'Tweet update',
          summary: tweet.text || '',
          url: tweet.url || (tweet.id ? `https://x.com/i/web/status/${tweet.id}` : ''),
          author: tweet.author?.userName || tweet.author?.name || tweet.user?.userName || '',
          publishedAt: tweet.createdAt || tweet.created_at || new Date().toISOString(),
          contentSnippet: tweet.text || '',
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

export function createSourceCollectors({ config, fetchImpl = fetch }) {
  return {
    async collect(task) {
      const enabledSources = task.sources?.length
        ? task.sources
        : ['official-ai-news', 'google-news-rss', 'duckduckgo-search', 'twitterapi.io'];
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

      const results = await Promise.allSettled(tasks);
      return uniqueByUrl(results.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])));
    },
  };
}
