/**
 * Source Connectivity & API Validation Test
 * Tests all 12 information sources individually + AI service + API keys.
 */
import 'dotenv/config';
import { loadConfig } from '../src/config.js';
import { createSourceCollectors } from '../src/services/sourceCollectors.js';
import OpenAI from 'openai';

const config = loadConfig();
const query = 'OpenAI GPT model release';

const ALL_SOURCES = [
  'google-news-rss',
  'duckduckgo-search',
  'official-ai-news',
  'twitterapi.io',
  'brave-search',
  'hackernews',
  'reddit',
  'bilibili',
  'baidu',
  'bing',
  'weixin',
  'sogou',
];

const results = [];

// ── Test each source individually ──────────────────────────────────
for (const source of ALL_SOURCES) {
  const label = source.padEnd(20);
  const start = Date.now();
  try {
    const collector = createSourceCollectors({ config, fetchImpl: fetch });
    const task = { query, sources: [source] };
    const candidates = await collector.collect(task);
    const elapsed = Date.now() - start;

    if (candidates.length > 0) {
      results.push({ source, status: 'OK', count: candidates.length, elapsed });
      console.log(`✅ ${label} ${candidates.length} results  (${elapsed}ms)`);
      const first = candidates[0];
      console.log(`   ↳ "${(first.title || '').slice(0, 80)}"`);
      console.log(`     ${(first.url || '').slice(0, 120)}`);
    } else {
      results.push({ source, status: 'EMPTY', count: 0, elapsed });
      console.log(`⚠️  ${label} 0 results   (${elapsed}ms) — source returned no data`);
    }
  } catch (err) {
    const elapsed = Date.now() - start;
    results.push({ source, status: 'FAIL', count: 0, elapsed, error: err.message });
    console.log(`❌ ${label} FAILED      (${elapsed}ms)`);
    console.log(`   ↳ ${err.message.slice(0, 150)}`);
  }
}

// ── Test UniAPI (AI Service) ──────────────────────────────────────
console.log('\n── AI Service (UniAPI) ──');
const aiStart = Date.now();
try {
  if (!config.uniApiKey) throw new Error('UNIAPI_API_KEY not set');
  const client = new OpenAI({ apiKey: config.uniApiKey, baseURL: config.uniApiBaseUrl });
  const completion = await client.chat.completions.create({
    model: config.uniApiModel,
    messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
    max_tokens: 10,
  });
  const reply = completion.choices?.[0]?.message?.content?.trim();
  const aiElapsed = Date.now() - aiStart;
  if (reply) {
    console.log(`✅ UniAPI AI            model=${config.uniApiModel}  reply="${reply}"  (${aiElapsed}ms)`);
    results.push({ source: 'uniapi-ai', status: 'OK', count: 1, elapsed: aiElapsed });
  } else {
    console.log(`⚠️  UniAPI AI            empty reply  (${aiElapsed}ms)`);
    results.push({ source: 'uniapi-ai', status: 'EMPTY', count: 0, elapsed: aiElapsed });
  }
} catch (err) {
  const aiElapsed = Date.now() - aiStart;
  console.log(`❌ UniAPI AI            FAILED  (${aiElapsed}ms)`);
  console.log(`   ↳ ${err.message.slice(0, 150)}`);
  results.push({ source: 'uniapi-ai', status: 'FAIL', count: 0, elapsed: aiElapsed, error: err.message });
}

// ── API Key Checks ────────────────────────────────────────────────
console.log('\n── API Keys ──');
console.log(config.twitterApiKey  ? `✅ TWITTERAPI_IO_API_KEY  set (${config.twitterApiKey.slice(0, 8)}...)` : '⚠️  TWITTERAPI_IO_API_KEY  not set');
console.log(config.braveApiKey    ? `✅ BRAVE_API_KEY          set (${config.braveApiKey.slice(0, 8)}...)`   : '⚠️  BRAVE_API_KEY          not set');
console.log(config.uniApiKey      ? `✅ UNIAPI_API_KEY         set (${config.uniApiKey.slice(0, 8)}...)`    : '⚠️  UNIAPI_API_KEY         not set');

// ── Summary ────────────────────────────────────────────────────────
console.log('\n══════════════════════════════════════════════');
console.log('SUMMARY');
console.log('══════════════════════════════════════════════');
const ok   = results.filter((r) => r.status === 'OK');
const empty = results.filter((r) => r.status === 'EMPTY');
const fail  = results.filter((r) => r.status === 'FAIL');
console.log(`✅ Working:  ${ok.length}  (${ok.map((r) => r.source).join(', ') || 'none'})`);
if (empty.length) console.log(`⚠️  Empty:    ${empty.length}  (${empty.map((r) => r.source).join(', ')})`);
if (fail.length)  console.log(`❌ Failed:   ${fail.length}  (${fail.map((r) => r.source).join(', ')})`);
console.log(`📊 Total candidates: ${results.reduce((s, r) => s + r.count, 0)}`);
