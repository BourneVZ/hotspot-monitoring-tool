import OpenAI from 'openai';
import { createLogger } from './logger.js';

const log = createLogger('ai');

function clampConfidence(value) {
  const numericValue = Number(value);

  if (Number.isNaN(numericValue)) {
    return 0;
  }

  return Math.min(1, Math.max(0, numericValue));
}

function normalizeAuthenticity(value) {
  const allowedValues = ['confirmed', 'likely', 'unclear', 'fake_or_irrelevant'];
  return allowedValues.includes(value) ? value : 'unclear';
}

function normalizeImportance(value) {
  const allowedValues = ['urgent', 'high', 'medium', 'low'];
  return allowedValues.includes(value) ? value : 'medium';
}

function deriveImportance({ relevant, authenticity, confidence, relevanceScore }) {
  if (!relevant || authenticity === 'fake_or_irrelevant') return 'low';
  if (confidence >= 0.85 && relevanceScore >= 80) return 'urgent';
  if (confidence >= 0.7 && relevanceScore >= 60) return 'high';
  if (relevanceScore >= 40) return 'medium';
  return 'low';
}

function clampRelevanceScore(value) {
  const numericValue = Number(value);
  if (Number.isNaN(numericValue)) return 0;
  return Math.min(100, Math.max(0, Math.round(numericValue)));
}

function deriveActionLevel({ relevant, authenticity, confidence }) {
  if (relevant && confidence >= 0.72 && authenticity !== 'fake_or_irrelevant') {
    return 'priority_followup';
  }

  if (authenticity === 'unclear' || relevant || confidence >= 0.45) {
    return 'watch';
  }

  return 'hold';
}

function normalizeActionLevel(value, evaluation) {
  const allowedValues = ['priority_followup', 'watch', 'hold'];
  return allowedValues.includes(value) ? value : deriveActionLevel(evaluation);
}

function buildFriendlyFallbackReason(error) {
  const message = error instanceof Error ? error.message : String(error);

  if (message.includes('404')) {
    return 'AI 服务地址未命中，系统已切换为规则补充判断。请检查 UNIAPI_BASE_URL 是否指向可用的 /v1 接口。';
  }

  if (message.toLowerCase().includes('timeout') || message.toLowerCase().includes('abort')) {
    return 'AI 服务响应超时，系统已切换为规则补充判断，当前结果仍可继续参考。';
  }

  if (message.toLowerCase().includes('unauthorized') || message.includes('401')) {
    return 'AI 服务鉴权失败，系统已切换为规则补充判断。请检查 UNIAPI_API_KEY 是否有效。';
  }

  return 'AI 服务暂时不可用，系统已切换为规则补充判断，当前候选仍会继续进入工作流。';
}

function fallbackEvaluation(task, candidate) {
  const query = task.query.toLowerCase();
  const text = `${candidate.title} ${candidate.summary || ''}`.toLowerCase();

  // Use expanded variants when available for better matching
  const variants = task.expandedVariants?.length
    ? task.expandedVariants.map((v) => v.toLowerCase())
    : query.split(/\s+/).filter(Boolean);

  const matchedCount = variants.filter((v) => text.includes(v)).length;
  const confidence = variants.length === 0 ? 0.2 : Math.min(0.92, matchedCount / variants.length + 0.2);
  const relevant = matchedCount > 0 || text.includes(query);
  const relevanceScore = Math.round(confidence * 100);
  const importance = deriveImportance({ relevant, authenticity: relevant ? 'likely' : 'fake_or_irrelevant', confidence, relevanceScore });

  return {
    relevant,
    confidence,
    relevanceScore,
    importance,
    authenticity: relevant ? 'likely' : 'fake_or_irrelevant',
    actionLevel: relevant ? 'watch' : 'hold',
    headline: candidate.title,
    summary: candidate.summary || candidate.title,
    reason: relevant
      ? '规则补充判断认为这条内容与当前监控主题相关。'
      : '规则补充判断认为这条内容相关性较弱。',
    tags: relevant ? ['规则补充判断'] : ['规则补充判断', '相关性偏弱'],
  };
}

export class AiService {
  constructor(config) {
    this.config = config;
    this.client = config.uniApiKey
      ? new OpenAI({
          apiKey: config.uniApiKey,
          baseURL: config.uniApiBaseUrl,
        })
      : null;
  }

  isEnabled() {
    return Boolean(this.client);
  }

  async evaluateCandidate(task, candidate) {
    if (!this.client) {
      return fallbackEvaluation(task, candidate);
    }

    const isSearch = task.type === 'search';
    const isKeyword = task.type === 'keyword';
    const isDiscovery = task.type === 'discovery';

    let promptLines;
    if (isSearch) {
      promptLines = [
        '你是一名搜索结果审核助手，负责判断搜索结果是否与用户的搜索关键词直接相关。',
        '评估标准：结果必须直接提及或围绕搜索关键词本身展开。仅仅包含个别相同词汇但主题完全不同的结果应判定为不相关。',
        '搜索主题不限于任何特定领域，可能涉及 AI、编程、金融、科技或其他任何方向。请根据搜索关键词本身判断相关性。',
        '请识别伪相关、标题党、关键词堆砌和缺乏可信来源的内容。',
      ];
    } else if (isKeyword) {
      promptLines = [
        '你是一名热点监控审核助手，当前任务类型为「关键词精确监控」。',
        '你的职责是判断候选内容是否与用户设定的监控关键词 **直接相关**。',
        '评判标准（严格模式）：',
        '- 候选内容必须直接提及、讨论或深入报道该关键词本身。',
        '- 仅仅在文中出现个别相同词汇但主题实际毫不相关的内容，应判定为不相关。',
        '- 泛泛提及关键词所在行业但不聚焦该关键词的内容，应判定为不相关或低相关。',
        '- 旧闻翻炒、标题党、关键词堆砌、弱关联评论应判定为不相关。',
        '- 只有真正围绕该关键词本身展开报道或分析的内容才能判定为相关。',
        '请识别伪相关、标题党、关键词堆砌、旧闻翻炒和缺乏可信来源的内容。',
      ];
    } else {
      // discovery mode
      promptLines = [
        '你是一名热点监控审核助手，当前任务类型为「主题范围发现」。',
        '你的职责是在用户设定的主题范围内，发现值得用户关注的新热点和新动态。',
        '评判标准（开放模式）：',
        '- 候选内容只需要属于该主题范围内即可判定为相关，不要求精确匹配特定关键词。',
        '- 鼓励发现用户可能没有预想到的、但确实属于该主题域内的新鲜信号。',
        '- 同一主题域内的相邻话题、衍生事件、上下游变化都应视为相关。',
        '- 但与主题域完全无关的内容仍应判定为不相关。',
        '- 旧闻翻炒、纯标题党、缺乏实质信息的内容应降低评分。',
        '请识别伪相关、标题党和缺乏可信来源的内容，但对主题范围内的泛相关内容保持开放态度。',
      ];
    }

    const prompt = [
      ...promptLines,
      '只允许输出 JSON，不要输出 Markdown，不要输出额外说明。',
      '严格使用下面的 JSON 模板，summary、reason、tags 必须全部使用简体中文：',
      JSON.stringify(
        {
          relevant: true,
          confidence: 0.86,
          relevanceScore: 82,
          importance: 'high',
          authenticity: 'confirmed',
          actionLevel: 'priority_followup',
          headline: '候选标题，可保留原标题或给出简短中文概括',
          summary: '用两句话概括这条候选对当前监控主题的核心信息。',
          reason: '说明为何判定为相关或不相关，并指出可信度依据。',
          tags: ['官方发布', '高相关'],
        },
        null,
        2,
      ),
      '字段要求：',
      '- relevant: 布尔值，是否与监控主题直接相关。',
      '- confidence: 0 到 1 之间的小数，表示判断置信度。',
      '- relevanceScore: 0 到 100 之间的整数，表示与监控关键词的匹配程度。0 表示完全不相关，100 表示高度相关。',
      '- importance: 只能是 urgent、high、medium、low 之一。urgent 表示重大突发事件需要立即关注，high 表示高价值信号，medium 表示一般相关内容，low 表示价值较低。',
      '- authenticity 只能是 confirmed、likely、unclear、fake_or_irrelevant 之一。',
      '- actionLevel 只能是 priority_followup、watch、hold 之一。',
      isSearch ? `搜索关键词：${task.query}。` : `监控任务类型：${task.type === 'keyword' ? '关键词精确监控（严格匹配）' : '主题范围发现（开放匹配）'}。`,
      isSearch ? '' : `监控主题：${task.query}。`,
      isSearch ? '' : `任务说明：${task.description || '无额外说明'}。`,
      task.expandedVariants?.length ? `关键词扩展变体（用于辅助判断相关性）：${task.expandedVariants.join('、')}。` : '',
      `候选来源：${candidate.source}。`,
      `候选标题：${candidate.title}。`,
      `候选摘要：${candidate.summary || '无'}。`,
      `候选链接：${candidate.url || '无'}。`,
      `候选作者：${candidate.author || '未知'}。`,
      `候选正文片段：${candidate.contentSnippet || '无'}。`,
      candidate.source === 'twitterapi.io'
        ? `社交互动数据：点赞 ${candidate.likeCount || 0}、转发 ${candidate.retweetCount || 0}、浏览 ${candidate.viewCount || 0}、粉丝 ${candidate.followerCount || 0}、认证账号 ${candidate.isVerified ? '是' : '否'}。互动量低的推文可信度更低。`
        : '',
      '如果证据不足，请降低 confidence，并在 reason 中明确写出不确定原因。',
    ].filter(Boolean).join('\n');

    const systemMessage = isSearch
      ? 'You evaluate search result relevance to the user query. Output JSON only.'
      : 'You evaluate hotspot relevance and authenticity. Output JSON only.';

    try {
      log.debug(`Evaluating: "${candidate.title?.slice(0, 80)}" (source: ${candidate.source})`);
      const response = await this.client.chat.completions.create({
        model: this.config.uniApiModel,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: systemMessage,
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
      });

      const content = response.choices?.[0]?.message?.content || '{}';
      const parsed = JSON.parse(content);
      const relevant = Boolean(parsed.relevant);
      const confidence = clampConfidence(parsed.confidence);
      const relevanceScore = clampRelevanceScore(parsed.relevanceScore ?? Math.round(confidence * 100));
      const authenticity = normalizeAuthenticity(parsed.authenticity);
      const importance = normalizeImportance(parsed.importance) || deriveImportance({ relevant, authenticity, confidence, relevanceScore });
      const actionLevel = normalizeActionLevel(parsed.actionLevel, {
        relevant,
        authenticity,
        confidence,
      });

      return {
        relevant,
        confidence,
        relevanceScore,
        importance,
        authenticity,
        actionLevel,
        headline: parsed.headline || candidate.title,
        summary: parsed.summary || candidate.summary || candidate.title,
        reason: parsed.reason || 'AI 未返回明确原因，已保留当前候选供后续判断。',
        tags: Array.isArray(parsed.tags) ? parsed.tags.filter(Boolean) : [],
      };
    } catch (error) {
      log.warn(`AI call failed for "${candidate.title?.slice(0, 80)}": ${error.message}`);
      const fallback = fallbackEvaluation(task, candidate);
      return {
        ...fallback,
        reason: buildFriendlyFallbackReason(error),
        tags: [...fallback.tags, 'AI服务降级'],
      };
    }
  }
}
