import { performance } from 'node:perf_hooks';
import { loadConfig } from '../src/config/env.js';
import { createDbPool } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { generateOriginalArtworkBuffer } from '../database/seed.js';
import { processAndStorePinImage } from '../src/services/media.service.js';
import { resetTestEnvironment } from '../tests/testHelper.js';
import { createPrefetchScheduler } from '../../src/utils/prefetchScheduler.js';

const RUNS = 3;
const TARGET_COUNTS = [20, 50, 100];

const SHAPES = ['arch', 'horizon', 'monolith', 'grid', 'vessel', 'window', 'diagonal', 'orbit'];
const PALETTES = [
  ['#FAF6F2', '#C96F4B', '#241F20', '#E8D5C4'],
  ['#F4F2F0', '#4F5A65', '#241F20', '#DCD5CE'],
  ['#1D222B', '#E5A854', '#394352', '#F4F2F0'],
  ['#F6EDE4', '#5A4A42', '#C88D66', '#241F20'],
  ['#ECE7E2', '#7A6F68', '#B98D68', '#241F20'],
  ['#F8F1EA', '#B85D43', '#3F4247', '#E3CEBC'],
];

const formatKb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const formatMb = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
};

const estimatedSlow3gSeconds = (bytes) => ((bytes * 8) / 1_600_000).toFixed(2);

const isValidWebp = (buf) =>
  buf.byteLength >= 12 &&
  buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
  buf.subarray(8, 12).toString('ascii') === 'WEBP';

const seedHundredDistinctPins = async (env) => {
  const [[countRow]] = await env.pool.query(
    "SELECT COUNT(DISTINCT pi.id) AS total FROM pin_images pi INNER JOIN pins p ON p.id = pi.pin_id WHERE p.status = 'published' AND p.deleted_at IS NULL"
  );
  const existingCount = Number(countRow.total);
  const needed = Math.max(0, 100 - existingCount);
  const baseMs = new Date('2026-11-01T00:00:00.000Z').getTime();

  for (let i = 1; i <= needed; i += 1) {
    const pinId = `pin_bench_${String(i).padStart(3, '0')}`;
    const mediaId = `m_bench_${String(i).padStart(3, '0')}`;
    const width = 900 + ((i * 73) % 700);
    const height = 900 + ((i * 97) % 650);
    const palette = PALETTES[i % PALETTES.length];
    const shape = SHAPES[i % SHAPES.length];
    const rawBuf = await generateOriginalArtworkBuffer({
      width,
      height,
      palette,
      shape,
      label: `BENCH ${String(i).padStart(3, '0')}`,
    });
    const stored = await processAndStorePinImage({
      buffer: rawBuf,
      uploadDir: env.config.uploadDir,
      mediaId,
    });
    const ts = new Date(baseMs + i * 60_000)
      .toISOString()
      .slice(0, 23)
      .replace('T', ' ');

    await env.pool.query(
      `INSERT INTO pins (id, creator_id, category_id, title, description, status, published_at, allow_download, reward_eligible, created_at, updated_at)
       VALUES (?, 'u_aya', 'c_art_form', ?, 'Distinct benchmark artwork', 'published', ?, 1, 1, ?, ?)`,
      [pinId, `Benchmark Artwork ${i}`, ts, ts, ts]
    );
    await env.pool.query(
      `INSERT INTO pin_images (id, pin_id, display_key, thumb_key, tiny_key, small_key, medium_key, download_key, revision, width, height, tiny_data_uri, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        stored.id,
        pinId,
        stored.displayKey,
        stored.thumbKey,
        stored.tinyKey,
        stored.smallKey,
        stored.mediumKey,
        stored.downloadKey,
        stored.revision,
        stored.width,
        stored.height,
        stored.tinyDataUri,
        ts,
      ]
    );
  }
};

const fetchFeedPins = async (baseUrl, targetCount) => {
  const pins = [];
  const seen = new Set();
  let cursor = null;
  let apiDurationMs = 0;
  let apiRequests = 0;

  while (pins.length < targetCount) {
    const remaining = targetCount - pins.length;
    const limit = Math.min(50, remaining);
    const qs = cursor
      ? `?limit=${limit}&cursor=${encodeURIComponent(cursor)}`
      : `?limit=${limit}`;
    const t0 = performance.now();
    const res = await fetch(`${baseUrl}/api/v1/feed${qs}`);
    const json = await res.json();
    apiDurationMs += performance.now() - t0;
    apiRequests += 1;

    if (res.status !== 200 || !Array.isArray(json.data)) {
      throw new Error(`Feed request failed with HTTP ${res.status}`);
    }
    for (const pin of json.data) {
      if (pin?.id && !seen.has(pin.id)) {
        seen.add(pin.id);
        pins.push(pin);
      }
      if (pins.length >= targetCount) break;
    }
    if (!json.nextCursor) break;
    cursor = json.nextCursor;
  }

  return { pins, apiDurationMs, apiRequests };
};

const fetchVariantBatch = async (baseUrl, pins, variant) => {
  let totalBytes = 0;
  let okCount = 0;
  let invalidFormatCount = 0;
  let errorCount = 0;
  const distinctIds = new Set();
  const etags = new Map();
  const urls = [];

  const tStart = performance.now();
  for (const pin of pins) {
    const img = pin.images?.[0];
    if (!img) continue;
    distinctIds.add(img.id);
    const url = `${baseUrl}/media/${img.id}/${variant}?v=${encodeURIComponent(img.revision)}`;
    urls.push({ id: img.id, url });

    const res = await fetch(url);
    const buf = Buffer.from(await res.arrayBuffer());
    if (res.status !== 200) {
      errorCount += 1;
      continue;
    }
    if (res.headers.get('content-type') !== 'image/webp' || !isValidWebp(buf)) {
      invalidFormatCount += 1;
    }
    okCount += 1;
    totalBytes += buf.byteLength;
    etags.set(img.id, { url, etag: res.headers.get('etag'), cacheControl: res.headers.get('cache-control') });
  }
  const transferMs = performance.now() - tStart;

  return {
    distinctCount: distinctIds.size,
    okCount,
    errorCount,
    invalidFormatCount,
    totalBytes,
    transferMs,
    etags,
    urls,
  };
};

const runWarmRevalidation = async (etagsMap) => {
  let hits304 = 0;
  let misses200 = 0;
  let errors = 0;
  let transferredBytes = 0;
  let immutableHeaderCount = 0;

  const t0 = performance.now();
  for (const { url, etag, cacheControl } of etagsMap.values()) {
    if (cacheControl && cacheControl.includes('immutable')) {
      immutableHeaderCount += 1;
    }
    const res = await fetch(url, {
      headers: etag ? { 'If-None-Match': etag } : {},
    });
    const buf = await res.arrayBuffer();
    transferredBytes += buf.byteLength;
    if (res.status === 304) hits304 += 1;
    else if (res.status === 200) misses200 += 1;
    else errors += 1;
  }
  const durationMs = performance.now() - t0;
  const total = hits304 + misses200 + errors;
  const hitRatePct = total > 0 ? (hits304 / total) * 100 : 0;

  return {
    total,
    hits304,
    misses200,
    errors,
    hitRatePct,
    transferredBytes,
    immutableHeaderCount,
    durationMs,
  };
};

const measurePrefetchComparison = async (baseUrl, pins50) => {
  // Prefetch OFF: simulate viewing first 30 pins only (visible items fetched sequentially in pairs)
  const urls = pins50.map(
    (p) => `${baseUrl}/media/${p.images[0].id}/thumb?v=${encodeURIComponent(p.images[0].revision)}`
  );

  let offBytes = 0;
  let offRequests = 0;
  const tOff = performance.now();
  for (let i = 0; i < 30; i += 1) {
    const res = await fetch(urls[i]);
    const buf = await res.arrayBuffer();
    offRequests += 1;
    offBytes += buf.byteLength;
  }
  const offMs = performance.now() - tOff;

  // Prefetch ON (max 2 concurrent lookahead of 4 upcoming thumbs while scrolling 30 visible items)
  const fetchedCache = new Map();
  let onBytes = 0;
  let onRequests = 0;
  let onCacheReused = 0;

  const scheduler = createPrefetchScheduler({
    maxConcurrent: 2,
    maxCached: 150,
    maxQueue: 4,
    prefetchFn: async (url) => {
      const res = await fetch(url);
      const buf = await res.arrayBuffer();
      onRequests += 1;
      onBytes += buf.byteLength;
      fetchedCache.set(url, buf.byteLength);
      return res.status === 200;
    },
  });

  const tOn = performance.now();
  for (let i = 0; i < 30; i += 2) {
    // Visible pair
    for (const visUrl of urls.slice(i, i + 2)) {
      if (fetchedCache.has(visUrl)) {
        onCacheReused += 1;
      } else {
        const res = await fetch(visUrl);
        const buf = await res.arrayBuffer();
        onRequests += 1;
        onBytes += buf.byteLength;
        fetchedCache.set(visUrl, buf.byteLength);
      }
    }
    // Enqueue 4 upcoming thumbnails into bounded scheduler (max 2 concurrent)
    scheduler.enqueue(urls.slice(i + 2, i + 6));
    await new Promise((r) => setTimeout(r, 4));
  }
  // Wait for at most 2 in-flight to settle
  while (scheduler.getStats().activeInFlight > 0) {
    await new Promise((r) => setTimeout(r, 5));
  }
  const onMs = performance.now() - tOn;

  return {
    off: { requests: offRequests, bytes: offBytes, durationMs: offMs },
    on: {
      requests: onRequests,
      bytes: onBytes,
      durationMs: onMs,
      cacheReused: onCacheReused,
      schedulerStats: scheduler.getStats(),
    },
  };
};

const runBenchmark = async () => {
  process.env.NODE_ENV = 'test';
  const env = await resetTestEnvironment();
  await seedHundredDistinctPins(env);

  const server = await new Promise((resolve) => {
    const s = env.app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // Verify dataset really has 100 distinct images
    const check = await fetchFeedPins(baseUrl, 100);
    const distinctCatalogIds = new Set(check.pins.map((p) => p.images?.[0]?.id).filter(Boolean));
    if (distinctCatalogIds.size < 100) {
      throw new Error(
        `INSUFFICIENT_DATASET: expected 100 distinct images, found ${distinctCatalogIds.size}`
      );
    }

    // Login as Rio to compare real pre-generated JPEG downloads vs WebP display on the exact 100 pins
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'rio@folio.test', password: 'FolioDemo123!' }),
    });
    const { data: authData } = await loginRes.json();
    const rioToken = authData.token;

    console.log('\n=== FOLIO V2 IMAGE PERFORMANCE BENCHMARK (100 DISTINCT IMAGES · MEDIAN OF 3 RUNS) ===');
    console.log(`Isolated dataset verified: ${distinctCatalogIds.size} genuinely distinct images on folio_v2_test`);
    console.log(`Runs per target count: ${RUNS} | Protocol: IMG-007 (zero extrapolation)\n`);

    const scaleResults = {};
    let last100ThumbEtags = null;

    for (const count of TARGET_COUNTS) {
      const apiMsRuns = [];
      const thumbMsRuns = [];
      const thumbBytesRuns = [];
      const mediumBytesRuns = [];
      const displayBytesRuns = [];
      const smallBytesRuns = [];
      const tinyBytesRuns = [];
      let totalErrors = 0;
      let totalInvalid = 0;

      for (let r = 0; r < RUNS; r += 1) {
        const feed = await fetchFeedPins(baseUrl, count);
        if (feed.pins.length < count) {
          throw new Error(`Insufficient pins for count=${count}: got ${feed.pins.length}`);
        }
        apiMsRuns.push(feed.apiDurationMs);

        const [tiny, small, thumb, medium, display] = [
          await fetchVariantBatch(baseUrl, feed.pins, 'tiny'),
          await fetchVariantBatch(baseUrl, feed.pins, 'small'),
          await fetchVariantBatch(baseUrl, feed.pins, 'thumb'),
          await fetchVariantBatch(baseUrl, feed.pins, 'medium'),
          await fetchVariantBatch(baseUrl, feed.pins, 'display'),
        ];

        for (const v of [tiny, small, thumb, medium, display]) {
          if (v.distinctCount !== count) {
            throw new Error(`Expected ${count} distinct images, observed ${v.distinctCount}`);
          }
          totalErrors += v.errorCount;
          totalInvalid += v.invalidFormatCount;
        }

        thumbMsRuns.push(thumb.transferMs);
        tinyBytesRuns.push(tiny.totalBytes);
        smallBytesRuns.push(small.totalBytes);
        thumbBytesRuns.push(thumb.totalBytes);
        mediumBytesRuns.push(medium.totalBytes);
        displayBytesRuns.push(display.totalBytes);

        if (count === 100 && r === RUNS - 1) {
          last100ThumbEtags = thumb.etags;
        }
      }

      scaleResults[count] = {
        distinctCount: count,
        apiMedianMs: median(apiMsRuns),
        thumbMedianMs: median(thumbMsRuns),
        tinyBytes: median(tinyBytesRuns),
        smallBytes: median(smallBytesRuns),
        thumbBytes: median(thumbBytesRuns),
        mediumBytes: median(mediumBytesRuns),
        displayBytes: median(displayBytesRuns),
        totalErrors,
        totalInvalid,
      };
    }

    console.log('1. Measured Distinct-Image Transfer by Count (Cold HTTP, Median of 3 Runs):');
    for (const count of TARGET_COUNTS) {
      const s = scaleResults[count];
      console.log(
        `   - ${String(count).padStart(3)} distinct pins | API JSON: ${s.apiMedianMs.toFixed(1)}ms | ` +
          `thumb(560w WebP): ${formatKb(s.thumbBytes)} (${s.thumbMedianMs.toFixed(1)}ms, est. ${estimatedSlow3gSeconds(s.thumbBytes)}s @1.6Mbps) | ` +
          `medium(1080w): ${formatMb(s.mediumBytes)} | display(2048w): ${formatMb(s.displayBytes)} | ` +
          `small(200w): ${formatKb(s.smallBytes)} | tiny(32w): ${formatKb(s.tinyBytes)} | errors=${s.totalErrors}, invalidWebP=${s.totalInvalid}`
      );
    }

    // 2. Measured JPEG download vs WebP display on downloadable pins in the 100-pin set
    let jpegBytes = 0;
    let webpDisplayBytes = 0;
    let comparedCount = 0;
    for (const pin of check.pins) {
      if (!pin.allowDownload) continue;
      const dlRes = await fetch(`${baseUrl}/api/v1/pins/${pin.id}/download`, {
        headers: { Authorization: `Bearer ${rioToken}` },
      });
      const dlBuf = await dlRes.arrayBuffer();
      const dispRes = await fetch(
        `${baseUrl}/media/${pin.images[0].id}/display?v=${encodeURIComponent(pin.images[0].revision)}`
      );
      const dispBuf = await dispRes.arrayBuffer();
      if (dlRes.status === 200 && dispRes.status === 200) {
        jpegBytes += dlBuf.byteLength;
        webpDisplayBytes += dispBuf.byteLength;
        comparedCount += 1;
      }
    }
    const webpSavingsPct = (100 - (webpDisplayBytes / jpegBytes) * 100).toFixed(1);
    console.log(`\n2. Same-Photo Format Comparison (${comparedCount} real downloadable pins):`);
    console.log(
      `   - Pre-generated JPEG download (2048w q90): ${formatMb(jpegBytes)} (avg ${formatKb(jpegBytes / comparedCount)})`
    );
    console.log(
      `   - WebP display (2048w q84):                ${formatMb(webpDisplayBytes)} (avg ${formatKb(webpDisplayBytes / comparedCount)}) [${webpSavingsPct}% vs JPEG]`
    );

    // 3. Warm-cache HTTP 304 revalidation (derived from observed HTTP statuses)
    const warm = await runWarmRevalidation(last100ThumbEtags);
    console.log('\n3. Warm Cache Revalidation (100 distinct revision-pinned thumbnails):');
    console.log(
      `   - Observed HTTP 304 hits: ${warm.hits304}/${warm.total} (${warm.hitRatePct.toFixed(1)}%) | ` +
        `HTTP 200 misses: ${warm.misses200} | Errors: ${warm.errors} | ` +
        `Immutable headers: ${warm.immutableHeaderCount}/${warm.total} | ` +
        `Body bytes transferred on 304: ${warm.transferredBytes} B | Time: ${warm.durationMs.toFixed(1)}ms`
    );

    // 4. Prefetch ON (max 2 concurrent) vs Prefetch OFF across 30 visible items of 50-pin feed
    const prefetchCmp = await measurePrefetchComparison(baseUrl, check.pins.slice(0, 50));
    console.log('\n4. Prefetch Comparison (30 visible feed items scrolled on 50-pin feed):');
    console.log(
      `   - Prefetch OFF: requests=${prefetchCmp.off.requests} | bytes=${formatKb(prefetchCmp.off.bytes)} | loopback time=${prefetchCmp.off.durationMs.toFixed(1)}ms`
    );
    console.log(
      `   - Prefetch ON (maxConcurrent=2): requests=${prefetchCmp.on.requests} | bytes=${formatKb(prefetchCmp.on.bytes)} | ` +
        `visible cache hits=${prefetchCmp.on.cacheReused}/30 | maxObservedConcurrency=${prefetchCmp.on.schedulerStats.maxObservedConcurrency} | ` +
        `loopback time=${prefetchCmp.on.durationMs.toFixed(1)}ms\n`
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await env.close();
  }
};

runBenchmark().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
