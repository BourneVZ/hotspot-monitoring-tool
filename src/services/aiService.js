import OpenAI from 'openai';

function fallbackEvaluation(task, candidate) {
  const query = task.query.toLowerCase();
  const text = `${candidate.title} ${candidate.summary || ''}`.toLowerCase();
  const keywordParts = query.split(/\s+/).filter(Boolean);
  const matchedCount = keywordParts.filter((part) => text.includes(part)).length;
  const confidence = keywordParts.length === 0 ? 0.2 : Math.min(0.92, matchedCount / keywordParts.length + 0.2);
  const relevant = matchedCount > 0 || text.includes(query);

  return {
    relevant,
    confidence,
    authenticity: relevant ? 'likely' : 'fake_or_irrelevant',
    headline: candidate.title,
    summary: candidate.summary || candidate.title,
    reason: relevant
      ? 'Fallback keyword scoring considered this content relevant.'
      : 'Fallback keyword scoring rejected this content as weakly related.',
    tags: relevant ? ['fallback-eval'] : ['fallback-eval', 'weak-match'],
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

    const prompt = [
      'You are verifying whether a piece of content is a real hotspot match for a video creator.',
      'Detect fake relevance, keyword stuffing, misleading headlines, recycled rumors, and weak matches.',
      'Return strict JSON with fields: relevant (boolean), confidence (0-1 number), authenticity (confirmed|likely|unclear|fake_or_irrelevant), headline (string), summary (string), reason (string), tags (string[]).',
      `Monitoring intent: ${task.type} for query "${task.query}".`,
      `Task notes: ${task.description || 'None'}.`,
      `Candidate source: ${candidate.source}.`,
      `Candidate title: ${candidate.title}.`,
      `Candidate summary: ${candidate.summary || 'None'}.`,
      `Candidate url: ${candidate.url}.`,
      `Candidate author: ${candidate.author || 'Unknown'}.`,
      `Candidate extracted content: ${candidate.contentSnippet || 'None'}.`,
      'Bias toward caution. If uncertain, reduce confidence and explain why.',
    ].join('\n');

    try {
      const response = await this.client.chat.completions.create({
        model: this.config.uniApiModel,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: 'You evaluate hotspot relevance and authenticity. Output JSON only.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
      });

      const content = response.choices?.[0]?.message?.content || '{}';
      const parsed = JSON.parse(content);

      return {
        relevant: Boolean(parsed.relevant),
        confidence: Number(parsed.confidence || 0),
        authenticity: parsed.authenticity || 'unclear',
        headline: parsed.headline || candidate.title,
        summary: parsed.summary || candidate.summary || candidate.title,
        reason: parsed.reason || 'No reason provided.',
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
      };
    } catch (error) {
      const fallback = fallbackEvaluation(task, candidate);
      return {
        ...fallback,
        reason: `AI evaluation failed, fallback applied: ${error instanceof Error ? error.message : String(error)}`,
        tags: [...fallback.tags, 'ai-fallback'],
      };
    }
  }
}
