import 'dotenv/config';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0 Safari/537.36';

async function testSource(name, url, headers) {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: controller.signal });
    clearTimeout(t);
    console.log(`[${name}] status=${res.status} size=${(await res.text()).length}`);
  } catch (e) {
    console.log(`[${name}] FAILED: ${e.message}`);
  }
}

const q = encodeURIComponent('Claude Opus');

// Bilibili search API (public JSON)
await testSource('Bilibili', `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${q}&page=1&pagesize=5`, {
  Referer: 'https://search.bilibili.com',
});

// Weibo search (HTML)
await testSource('Weibo', `https://s.weibo.com/weibo?q=${q}&typeall=1&suball=1`, {
  Referer: 'https://s.weibo.com',
  Cookie: 'SUB=_2AkMS-fake; SUBP=0033', // minimal cookie
});

// Zhihu search (HTML)
await testSource('Zhihu', `https://www.zhihu.com/search?type=content&q=${q}`, {
  Referer: 'https://www.zhihu.com',
});

// Baidu search (HTML)
await testSource('Baidu', `https://www.baidu.com/s?wd=${q}&ie=utf-8`, {});

// Sogou search (HTML)
await testSource('Sogou', `https://www.sogou.com/web?query=${q}`, {});

// Sogou weixin (public articles)
await testSource('Sogou-Weixin', `https://weixin.sogou.com/weixin?type=2&query=${q}`, {});

// Bing CN
await testSource('Bing-CN', `https://cn.bing.com/search?q=${q}`, {});

// Bilibili user search
const userQ = encodeURIComponent('OpenAI');
await testSource('Bilibili-User', `https://api.bilibili.com/x/web-interface/search/type?search_type=bili_user&keyword=${userQ}&page=1&pagesize=3`, {
  Referer: 'https://search.bilibili.com',
});
