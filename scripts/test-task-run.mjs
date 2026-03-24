// Temporary test script: manually trigger the 黄金逻辑 task
const taskId = '6f7b99d2-c32c-472c-88a7-e7c8c41fe1b7';
try {
  const r = await fetch(`http://localhost:3000/api/tasks/${taskId}/run`, { method: 'POST' });
  const d = await r.json();
  if (d.error) {
    console.log('ERROR:', d.error);
  } else {
    console.log('candidates:', d.runSummary?.candidateCount);
    console.log('hotspots:', d.runSummary?.hotspotCount);
    console.log('ai:', d.runSummary?.aiEnabled);
    if (d.events?.length) {
      d.events.slice(0, 5).forEach(e => console.log(' -', e.title, '|', e.source));
    } else {
      console.log('No events created (all candidates filtered out by AI or dedup)');
    }
    if (d.candidates?.length) {
      console.log('\nSample candidates:');
      d.candidates.slice(0, 5).forEach(c => {
        const ev = c.evaluation || {};
        console.log(` [${c.source}] ${c.title}`);
        console.log(`   relevant=${ev.relevant} confidence=${ev.confidence} score=${ev.relevanceScore}`);
      });
    } else {
      console.log('No candidates collected from any source');
    }
  }
} catch (e) {
  console.error('FAIL:', e.message);
}
