import 'dotenv/config';
import * as cheerio from 'cheerio';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0 Safari/537.36';
const q = 'Claude Opus';

// 1. Bilibili video search JSON API
console.log('=== Bilibili Video Search ===');
{
  const res = await fetch(`https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(q)}&page=1&pagesize=5`, {
    headers: { 'User-Agent': UA, Referer: 'https://search.bilibili.com' },
  });
  const json = await res.json();
  console.log('code:', json.code, 'numResults:', json.data?.numResults);
  const items = json.data?.result || [];
  items.slice(0, 3).forEach(v => {
    console.log('  title:', (v.title || '').replace(/<[^>]+>/g, '').slice(0, 80));
    console.log('  author:', v.author, '| mid:', v.mid, '| play:', v.play, '| pubdate:', v.pubdate);
    console.log('  arcurl:', v.arcurl);
    console.log('  description:', (v.description || '').slice(0, 100));
    console.log('  ---');
  });
}

// 2. Baidu search
console.log('\n=== Baidu Search ===');
{
  const res = await fetch(`https://www.baidu.com/s?wd=${encodeURIComponent(q)}&ie=utf-8`, {
    headers: { 'User-Agent': UA },
  });
  const html = await res.text();
  const $ = cheerio.load(html);
  // Baidu results are in .result divs or .c-container
  const results = $('h3.t a, .c-container h3 a');
  console.log('result count:', results.length);
  results.slice(0, 3).each((i, el) => {
    console.log('  title:', $(el).text().trim().slice(0, 80));
    console.log('  href:', $(el).attr('href')?.slice(0, 80));
    console.log('  ---');
  });
}

// 3. Sogou Weixin (WeChat articles)
console.log('\n=== Sogou Weixin ===');
{
  const res = await fetch(`https://weixin.sogou.com/weixin?type=2&query=${encodeURIComponent(q)}`, {
    headers: { 'User-Agent': UA },
  });
  const html = await res.text();
  const $ = cheerio.load(html);
  const results = $('ul.news-list li .txt-box');
  console.log('result count:', results.length);
  results.slice(0, 3).each((i, el) => {
    const node = $(el);
    console.log('  title:', node.find('h3 a').text().trim().slice(0, 80));
    console.log('  href:', node.find('h3 a').attr('href')?.slice(0, 80));
    console.log('  summary:', node.find('p.txt-info').text().trim().slice(0, 100));
    console.log('  account:', node.find('.s-p .account').text().trim());
    console.log('  ---');
  });
}

// 4. Bing search
console.log('\n=== Bing Search ===');
{
  const res = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=zh-Hans`, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' },
  });
  const html = await res.text();
  const $ = cheerio.load(html);
  const results = $('li.b_algo');
  console.log('result count:', results.length);
  results.slice(0, 3).each((i, el) => {
    const node = $(el);
    console.log('  title:', node.find('h2 a').text().trim().slice(0, 80));
    console.log('  href:', node.find('h2 a').attr('href')?.slice(0, 80));
    console.log('  snippet:', node.find('.b_caption p, .b_algoSlug').text().trim().slice(0, 120));
    console.log('  ---');
  });
}

// 5. Sogou web search
console.log('\n=== Sogou Web ===');
{
  const res = await fetch(`https://www.sogou.com/web?query=${encodeURIComponent(q)}`, {
    headers: { 'User-Agent': UA },
  });
  const html = await res.text();
  const $ = cheerio.load(html);
  const results = $('div.vrwrap, div.rb');
  console.log('result count:', results.length);
  results.slice(0, 3).each((i, el) => {
    const node = $(el);
    console.log('  title:', node.find('h3 a').text().trim().slice(0, 80));
    console.log('  href:', node.find('h3 a').attr('href')?.slice(0, 80));
    console.log('  ---');
  });
}

// 6. Weibo search (may return limited data without login)
console.log('\n=== Weibo ===');
{
  const res = await fetch(`https://s.weibo.com/weibo?q=${encodeURIComponent(q)}&typeall=1&suball=1`, {
    headers: { 'User-Agent': UA, Referer: 'https://s.weibo.com' },
  });
  const html = await res.text();
  const $ = cheerio.load(html);
  // Check if login wall
  console.log('html length:', html.length);
  console.log('has login form:', html.includes('passport.weibo.com') || html.includes('login'));
  console.log('title:', $('title').text());
}
