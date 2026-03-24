// Quick diagnostic: test source collectors directly for "黄金"
import 'dotenv/config';
import { loadConfig } from '../src/config.js';
import { createSourceCollectors } from '../src/services/sourceCollectors.js';

const config = loadConfig();
const collectors = createSourceCollectors({ config });

const task = {
  query: '黄金',
  type: 'keyword',
  description: '',
  sources: [
    'google-news-rss', 'duckduckgo-search', 'twitterapi.io', 'brave-search',
    'hackernews', 'reddit', 'bilibili', 'baidu', 'bing', 'weixin', 'sogou',
    'eastmoney', '36kr', 'github-trending', 'v2ex', 'wallstreetcn',
  ],
};

console.log('Testing source collection for query: 黄金');
console.log('---');

try {
  const candidates = await collectors.collect(task);
  console.log(`Total candidates collected: ${candidates.length}`);
  
  // Group by source
  const bySource = {};
  for (const c of candidates) {
    bySource[c.source] = (bySource[c.source] || 0) + 1;
  }
  console.log('\nBy source:');
  for (const [src, count] of Object.entries(bySource)) {
    console.log(`  ${src}: ${count}`);
  }
  
  // Show first few
  console.log('\nFirst 5 candidates:');
  for (const c of candidates.slice(0, 5)) {
    console.log(`  [${c.source}] ${c.title}`);
    console.log(`    URL: ${c.url}`);
  }
} catch (e) {
  console.error('Collection failed:', e.message);
  console.error(e.stack);
}
