import { createLogger } from './logger.js';

const log = createLogger('query-expansion');

/**
 * Fallback: pure text splitting when AI is not available.
 * Splits on common delimiters, extracts CJK vs Latin tokens, and generates basic variants.
 */
function fallbackExpand(query) {
  const raw = query.trim();
  const variants = new Set([raw]);

  // Split on OR, comma, space
  const parts = raw.split(/\s+OR\s+|[,，、;；]+/i).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    variants.add(part);
  }

  // Separate CJK and Latin words
  const cjk = raw.match(/[\u4e00-\u9fff\u3400-\u4dbf]+/g) || [];
  const latin = raw.match(/[A-Za-z0-9][\w.-]*/g) || [];

  for (const word of [...cjk, ...latin]) {
    if (word.length >= 2) variants.add(word);
  }

  // Lowercase/uppercase variants for Latin terms
  for (const word of latin) {
    if (word.length >= 2) {
      variants.add(word.toLowerCase());
      variants.add(word.toUpperCase());
    }
  }

  return [...variants].slice(0, 15);
}

export class QueryExpansionService {
  constructor({ config }) {
    this.config = config;
    this.cache = new Map();

    // Reuse the same OpenAI client config as AiService
    this.client = null;
    if (config.uniApiKey) {
      // Lazy-import to avoid duplicating the OpenAI import at module top when not needed
      import('openai').then(({ default: OpenAI }) => {
        this.client = new OpenAI({
          apiKey: config.uniApiKey,
          baseURL: config.uniApiBaseUrl,
        });
      }).catch(() => {
        log.warn('Failed to initialize OpenAI client for query expansion; using fallback only.');
      });
    }
  }

  /**
   * Expand a query string into 5-15 variants including aliases, abbreviations,
   * split terms, and Chinese/English equivalents.
   * Results are cached by the raw query string.
   */
  async expand(query) {
    const trimmed = query.trim();
    if (!trimmed) return [trimmed];

    // Check cache first
    if (this.cache.has(trimmed)) {
      log.debug(`Cache hit for query expansion: "${trimmed}"`);
      return this.cache.get(trimmed);
    }

    let variants;

    if (this.client) {
      try {
        variants = await this._aiExpand(trimmed);
        log.info(`AI expanded "${trimmed}" into ${variants.length} variants`);
      } catch (error) {
        log.warn(`AI expansion failed for "${trimmed}": ${error.message}; falling back to text split`);
        variants = fallbackExpand(trimmed);
      }
    } else {
      variants = fallbackExpand(trimmed);
      log.debug(`Fallback expanded "${trimmed}" into ${variants.length} variants`);
    }

    this.cache.set(trimmed, variants);
    return variants;
  }

  async _aiExpand(query) {
    const prompt = [
      '你是一个搜索查询扩展助手。给定一个监控关键词或主题，你需要输出该关键词的 5-15 个检索变体。',
      '变体应涵盖：',
      '- 原始关键词',
      '- 常见别称和缩写（如 GPT-4 → GPT4）',
      '- 拆分后的核心词（如 "OpenAI模型发布" → "OpenAI", "模型发布"）',
      '- 中英文对照形式（如 "美联储" → "Federal Reserve", "Fed"）',
      '- 相近表述（如 "降息" → "利率下调", "rate cut"）',
      '',
      '只输出 JSON 数组，不要输出任何其它内容。',
      '示例输出: ["OpenAI", "GPT", "ChatGPT", "OpenAI发布", "OpenAI release", "GPT-5", "GPT5"]',
      '',
      `关键词：${query}`,
    ].join('\n');

    const response = await this.client.chat.completions.create({
      model: this.config.uniApiModel,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You expand search queries into variant forms. Output JSON only.' },
        { role: 'user', content: prompt },
      ],
    });

    const content = response.choices?.[0]?.message?.content || '[]';
    const parsed = JSON.parse(content);

    // The model might return { "variants": [...] } or just [...]
    const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.variants) ? parsed.variants : []);
    const cleaned = arr.filter((v) => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim());

    // Always include the original query
    if (!cleaned.some((v) => v === query)) {
      cleaned.unshift(query);
    }

    // Clamp to 5-15
    if (cleaned.length < 5) {
      // Supplement with fallback to reach minimum
      const extra = fallbackExpand(query);
      for (const e of extra) {
        if (!cleaned.includes(e)) cleaned.push(e);
        if (cleaned.length >= 8) break;
      }
    }

    return cleaned.slice(0, 15);
  }

  /**
   * Build a combined search string from expanded variants,
   * suitable for passing to search APIs that support OR syntax.
   */
  buildSearchQuery(variants) {
    if (!variants || variants.length <= 1) return variants?.[0] || '';
    return variants.join(' OR ');
  }

  clearCache() {
    this.cache.clear();
  }
}
