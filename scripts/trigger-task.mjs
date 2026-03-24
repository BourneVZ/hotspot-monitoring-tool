// Trigger the 黄金逻辑 task and print results
const taskId = '6f7b99d2-c32c-472c-88a7-e7c8c41fe1b7';
const r = await fetch(`http://localhost:3000/api/tasks/${taskId}/run`, { method: 'POST' });
const d = await r.json();

if (d.error) {
  console.log('ERROR:', d.error);
  process.exit(1);
}

console.log('candidates:', d.runSummary?.candidateCount);
console.log('hotspots:', d.runSummary?.hotspotCount);
console.log('ai:', d.runSummary?.aiEnabled);

if (d.events?.length) {
  console.log('\nNew events:');
  d.events.slice(0, 5).forEach(e => console.log(`  [${e.source}] ${e.title}`));
} else {
  console.log('\nNo new events');
}

if (d.candidates?.length) {
  console.log('\nCandidate evaluations:');
  d.candidates.slice(0, 8).forEach(c => {
    const ev = c.evaluation || {};
    console.log(`  [${c.source}] relevant=${ev.relevant} conf=${ev.confidence?.toFixed(2)} score=${ev.relevanceScore} imp=${ev.importance}`);
    console.log(`    ${c.title.slice(0, 80)}`);
  });
}
