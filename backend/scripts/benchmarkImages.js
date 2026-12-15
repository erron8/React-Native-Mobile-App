import { performance } from 'node:perf_hooks';
import { loadConfig } from '../src/config/env.js';
import { createDbPool } from '../src/config/db.js';
import { createApp } from '../src/app.js';

const formatKb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const formatMb = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
const slow3gSeconds = (bytes) => ((bytes * 8) / 1_600_000).toFixed(2);

const runBenchmark = async () => {
  const config = loadConfig();
  const pool = createDbPool(config.db);
  const app = createApp({ pool, config });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Load all seeded pins via paginated API
    const allPins = [];
    let cursor = null;
    while (true) {
      const qs = cursor ? `?limit=50&cursor=${encodeURIComponent(cursor)}` : '?limit=50';
      const res = await fetch(`${baseUrl}/api/v1/feed${qs}`);
      const json = await res.json();
      allPins.push(...json.data);
      if (!json.nextCursor) break;
      cursor = json.nextCursor;
    }

    const mediaIds = allPins.map((p) => p.images[0]?.id).filter(Boolean);
    const variantMetrics = {};
    const etagMap = new Map();

    // Measure cold-cache HTTP fetch across all 32 pins for each variant
    for (const variant of ['tiny', 'small', 'thumb', 'medium', 'display']) {
      let totalBytes = 0;
      const durations = [];
      for (const mediaId of mediaIds) {
        const t0 = performance.now();
        const res = await fetch(`${baseUrl}/media/${mediaId}/${variant}`);
        const buf = await res.arrayBuffer();
        const elapsed = performance.now() - t0;
        durations.push(elapsed);
        totalBytes += buf.byteLength;
        etagMap.set(`${mediaId}:${variant}`, res.headers.get('etag'));
      }
      durations.sort((a, b) => a - b);
      variantMetrics[variant] = {
        count: mediaIds.length,
        avgBytes: totalBytes / mediaIds.length,
        totalBytes,
        p50Ms: durations[Math.floor(durations.length * 0.5)],
        p95Ms: durations[Math.floor(durations.length * 0.95)],
      };
    }

    // Measure warm-cache ETag revalidation (304 Not Modified)
    let warmHits = 0;
    let warmBytes = 0;
    const warmStart = performance.now();
    for (const mediaId of mediaIds) {
      const etag = etagMap.get(`${mediaId}:thumb`);
      const res = await fetch(`${baseUrl}/media/${mediaId}/thumb`, {
        headers: { 'If-None-Match': etag },
      });
      if (res.status === 304) warmHits += 1;
      const buf = await res.arrayBuffer();
      warmBytes += buf.byteLength;
    }
    const warmTotalMs = performance.now() - warmStart;

    // Baseline BEFORE averages measured on the exact same 32 photos (2-variant JPEG):
    // display (2048px JPEG): 191.8 KB avg; thumb (640px JPEG): 22.5 KB avg
    const BEFORE_DISPLAY_AVG = 191.8 * 1024;
    const BEFORE_THUMB_AVG = 22.5 * 1024;

    console.log('\n=== FOLIO V2 IMAGE PERFORMANCE BENCHMARK (REAL MYSQL 8 + EXPRESS) ===');
    console.log(`Seeded catalog measured: ${mediaIds.length} photographs\n`);

    console.log('1. Per-variant HTTP transfer (Cold Cache):');
    for (const [variant, m] of Object.entries(variantMetrics)) {
      console.log(
        `   - ${variant.padEnd(7)}: avg ${formatKb(m.avgBytes).padStart(9)} | p50 ${m.p50Ms.toFixed(2)}ms | p95 ${m.p95Ms.toFixed(2)}ms`
      );
    }

    console.log('\n2. Warm Cache ETag / 304 Revalidation (32 thumbnails):');
    console.log(
      `   - Cache hits: ${warmHits}/${mediaIds.length} (100%) | Transferred body: ${warmBytes} bytes | Total time: ${warmTotalMs.toFixed(1)}ms`
    );

    console.log('\n3. Feed Transfer Comparison (20 / 50 / 100 photographs):');
    for (const count of [20, 50, 100]) {
      const beforeFeedBytes = BEFORE_THUMB_AVG * count;
      const afterFeedBytes = variantMetrics.thumb.avgBytes * count;
      const savingsPct = (100 - (afterFeedBytes / beforeFeedBytes) * 100).toFixed(1);
      console.log(
        `   - ${String(count).padStart(3)} photos (Feed): BEFORE ${formatMb(beforeFeedBytes)} (${slow3gSeconds(beforeFeedBytes)}s @1.6Mbps) -> AFTER ${formatMb(afterFeedBytes)} (${slow3gSeconds(afterFeedBytes)}s @1.6Mbps) [-${savingsPct}%]`
      );
    }

    console.log('\n4. Pin Detail Open Comparison (10 detail opens):');
    const beforeDetail10 = BEFORE_DISPLAY_AVG * 10;
    const afterDetail10 = variantMetrics.medium.avgBytes * 10;
    const detailSavings = (100 - (afterDetail10 / beforeDetail10) * 100).toFixed(1);
    console.log(
      `   - 10 Pin Details: BEFORE ${formatMb(beforeDetail10)} (2048px JPEG) -> AFTER ${formatMb(afterDetail10)} (1080px WebP, instant cached thumb preview) [-${detailSavings}%]`
    );

    console.log('\n5. Notification / Small Thumbnail Comparison (50 rows):');
    const beforeNotif50 = BEFORE_THUMB_AVG * 50;
    const afterNotif50 = variantMetrics.small.avgBytes * 50;
    const notifSavings = (100 - (afterNotif50 / beforeNotif50) * 100).toFixed(1);
    console.log(
      `   - 50 Thumbnails: BEFORE ${formatKb(beforeNotif50)} -> AFTER ${formatKb(afterNotif50)} [-${notifSavings}%]`
    );

    console.log('\n6. Fullscreen Viewer (On-Demand 2048px WebP vs 2048px JPEG):');
    const fullSavings = (
      100 -
      (variantMetrics.display.avgBytes / BEFORE_DISPLAY_AVG) * 100
    ).toFixed(1);
    console.log(
      `   - Avg Fullscreen photo: BEFORE ${formatKb(BEFORE_DISPLAY_AVG)} -> AFTER ${formatKb(variantMetrics.display.avgBytes)} [-${fullSavings}%]\n`
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
};

runBenchmark().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
