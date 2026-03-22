import { describe, expect, it, vi } from 'vitest';
import { AiService } from '../src/services/aiService.js';

describe('AiService', () => {
  it('returns fallback action level when AI client is unavailable', async () => {
    const service = new AiService({
      uniApiKey: '',
      uniApiBaseUrl: 'https://api.uniapi.io/v1',
      uniApiModel: 'gpt-test',
    });

    const result = await service.evaluateCandidate(
      {
        type: 'keyword',
        query: 'OpenAI model release',
        description: '只关注正式发布',
      },
      {
        source: 'google-news-rss',
        title: 'OpenAI releases a new model',
        summary: 'Official announcement about a new model release.',
      },
    );

    expect(result.actionLevel).toBe('watch');
    expect(result.reason).toContain('规则补充判断');
  });

  it('normalizes structured AI JSON responses', async () => {
    const service = new AiService({
      uniApiKey: '',
      uniApiBaseUrl: 'https://api.uniapi.io/v1',
      uniApiModel: 'gpt-test',
    });

    service.client = {
      chat: {
        completions: {
          create: vi.fn(async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    relevant: true,
                    confidence: 1.5,
                    authenticity: 'likely',
                    summary: '这是中文摘要。',
                    reason: '这是中文原因。',
                    tags: ['官方消息'],
                  }),
                },
              },
            ],
          })),
        },
      },
    };

    const result = await service.evaluateCandidate(
      {
        type: 'keyword',
        query: 'OpenAI model release',
        description: '只关注正式发布',
      },
      {
        source: 'google-news-rss',
        title: 'OpenAI releases a new model',
        summary: 'Official announcement about a new model release.',
      },
    );

    expect(result.confidence).toBe(1);
    expect(result.actionLevel).toBe('priority_followup');
    expect(result.summary).toBe('这是中文摘要。');
    expect(result.reason).toBe('这是中文原因。');
  });
});