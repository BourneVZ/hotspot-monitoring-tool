import 'dotenv/config';
import { loadConfig } from '../src/config.js';
import { createSourceCollectors } from '../src/services/sourceCollectors.js';

const config = loadConfig();
const collectors = createSourceCollectors({ config });

console.log('freshnessDays:', config.freshnessDays);

const task = {
  query: 'Claude Opus 4.7',
  sources: ['bilibili', 'baidu', 'bing', 'weixin', 'sogou', 'hackernews', 'brave-search', 'twitterapi.io'],
};

const results = await collectors.collect(task);

const bySrc = {};
results.forEach(c => { bySrc[c.source] = (bySrc[c.source] || 0) + 1; });
console.log('Results by source:', JSON.stringify(bySrc));
console.log('Total:', results.length);

for (const c of results.slice(0, 20)) {
  console.log('---');
  console.log(`[${c.source}] ${(c.title || '').slice(0, 90)}`);
  console.log(`  url: ${(c.url || '').slice(0, 80)}`);
  console.log(`  author: ${c.author || '-'} | published: ${c.publishedAt || '-'}`);
}
