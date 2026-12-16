import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectImageAsset,
  normalizeImageAssetWithConverter,
  replaceExtension,
} from '../imageNormalizeCore.js';
import {
  computeVisibleFraction,
  isPhotoQualifiedVisible,
} from '../viewVisibility.js';
import { createPrefetchScheduler } from '../prefetchScheduler.js';
import { resolveApiBaseUrl } from '../resolveApiBaseUrl.js';
import { createUploadFilePartFromFile } from '../uploadFormDataCore.js';

test('FIX-002: imageNormalizeCore converts HEIC/HEIF and unsupported formats while keeping JPEG/PNG/WebP in sync', async () => {
  // HEIC with explicit mimeType
  assert.deepEqual(
    inspectImageAsset({ uri: 'file:///IMG_1234.HEIC', fileName: 'IMG_1234.HEIC', mimeType: 'image/heic' }),
    { detectedMime: 'image/heic', needsConversion: true }
  );

  // HEIC with missing mimeType still detected from filename/URI
  assert.deepEqual(
    inspectImageAsset({ uri: 'file:///IMG_5678.heif', fileName: 'IMG_5678.heif', mimeType: '' }),
    { detectedMime: 'image/heif', needsConversion: true }
  );

  // Standard PNG passthrough with synced extension
  const pngResult = await normalizeImageAssetWithConverter(
    { uri: 'file:///shot.png', fileName: 'shot.png', mimeType: 'image/png', width: 1200, height: 900 },
    {
      convertToJpeg: async () => {
        throw new Error('Should not convert supported PNG');
      },
    }
  );
  assert.equal(pngResult.converted, false);
  assert.equal(pngResult.mimeType, 'image/png');
  assert.equal(pngResult.fileName, 'shot.png');

  // HEIC triggers real converter and syncs filename + mimeType to JPEG
  let converterCalls = 0;
  const heicResult = await normalizeImageAssetWithConverter(
    { uri: 'file:///IMG_0099.HEIC', fileName: 'IMG_0099.HEIC', mimeType: 'image/heic', width: 4032, height: 3024 },
    {
      convertToJpeg: async (uri) => {
        converterCalls += 1;
        assert.equal(uri, 'file:///IMG_0099.HEIC');
        return { uri: 'file:///cache/converted-0099.jpg', width: 4032, height: 3024 };
      },
    }
  );
  assert.equal(converterCalls, 1);
  assert.equal(heicResult.converted, true);
  assert.equal(heicResult.uri, 'file:///cache/converted-0099.jpg');
  assert.equal(heicResult.fileName, 'IMG_0099.jpg');
  assert.equal(heicResult.mimeType, 'image/jpeg');

  // Failed conversion produces a clear recoverable user error
  await assert.rejects(
    () =>
      normalizeImageAssetWithConverter(
        { uri: 'file:///corrupt.heic', fileName: 'corrupt.heic', mimeType: 'image/heic' },
        {
          convertToJpeg: async () => {
            throw new Error('Decoder failed');
          },
        }
      ),
    /Could not convert this photo/
  );

  assert.equal(replaceExtension('portrait.HEIC', '.jpg'), 'portrait.jpg');
  assert.equal(replaceExtension('noext', '.jpg'), 'noext.jpg');
});

test('FIX-004: viewVisibility accurately measures 49%, 50%, 51% across 667, 844, and 932 viewport heights', () => {
  const viewports = [
    { name: 'iPhone SE (667)', top: 100, bottom: 667 },
    { name: 'iPhone 14 (844)', top: 103, bottom: 810 },
    { name: 'iPhone Pro Max (932)', top: 115, bottom: 898 },
  ];

  for (const vp of viewports) {
    const photoHeight = 500;

    // 49% visible (245px below viewport top)
    const rect49 = { y: vp.top - 255, height: photoHeight };
    assert.ok(Math.abs(computeVisibleFraction(rect49, vp) - 0.49) < 1e-6, `${vp.name} 49%`);
    assert.equal(isPhotoQualifiedVisible(rect49, vp), false);

    // Exactly 50% visible (250px below viewport top)
    const rect50 = { y: vp.top - 250, height: photoHeight };
    assert.ok(Math.abs(computeVisibleFraction(rect50, vp) - 0.5) < 1e-6, `${vp.name} 50%`);
    assert.equal(isPhotoQualifiedVisible(rect50, vp), true);

    // 51% visible (255px below viewport top)
    const rect51 = { y: vp.top - 245, height: photoHeight };
    assert.ok(Math.abs(computeVisibleFraction(rect51, vp) - 0.51) < 1e-6, `${vp.name} 51%`);
    assert.equal(isPhotoQualifiedVisible(rect51, vp), true);

    // Clipped by bottom edge: only 49% above viewport bottom
    const rectBottom49 = { y: vp.bottom - 245, height: photoHeight };
    assert.equal(isPhotoQualifiedVisible(rectBottom49, vp), false);

    // Fully scrolled past viewport
    assert.equal(computeVisibleFraction({ y: vp.top - 600, height: photoHeight }, vp), 0);
  }
});

test('IMG-005: prefetchScheduler strictly enforces max 2 concurrency, retries failures, bounds cache, and cancels on reset', async () => {
  const resolvers = new Map();
  let currentActive = 0;
  let peakActive = 0;
  let constrained = false;

  const scheduler = createPrefetchScheduler({
    maxConcurrent: 2,
    maxCached: 3,
    maxQueue: 6,
    isConstrained: () => constrained,
    prefetchFn: (url) =>
      new Promise((resolve, reject) => {
        currentActive += 1;
        peakActive = Math.max(peakActive, currentActive);
        resolvers.set(url, {
          ok: () => {
            currentActive -= 1;
            resolve(true);
          },
          fail: () => {
            currentActive -= 1;
            reject(new Error('network blip'));
          },
        });
      }),
  });

  // Enqueue 6 URLs rapidly -> only 2 must be in-flight simultaneously
  scheduler.enqueue(['u1', 'u2', 'u3', 'u4', 'u5', 'u6']);
  assert.equal(peakActive, 2);
  assert.equal(scheduler.getStats().activeInFlight, 2);
  assert.equal(scheduler.getStats().maxObservedConcurrency, 2);
  assert.equal(scheduler.hasCompleted('u1'), false);

  // Fail u1 -> must NOT be marked completed, so it can be retried later
  resolvers.get('u1').fail();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(scheduler.hasCompleted('u1'), false);
  assert.equal(scheduler.getStats().failed, 1);
  assert.equal(peakActive, 2);

  // Complete u2, u3, u4, u5 -> cache bounded at maxCached=3
  for (const key of ['u2', 'u3', 'u4', 'u5', 'u6']) {
    if (resolvers.has(key)) {
      resolvers.get(key).ok();
      await new Promise((r) => setTimeout(r, 10));
    }
  }
  assert.equal(peakActive, 2);
  assert.equal(scheduler.getStats().cachedCount, 3);
  assert.equal(scheduler.hasCompleted('u2'), false); // evicted oldest
  assert.equal(scheduler.hasCompleted('u6'), true);

  // Retry failed u1 -> allowed because failure released it
  scheduler.enqueue(['u1']);
  assert.equal(scheduler.getStats().activeInFlight, 1);
  // Reset mid-flight -> stale completion must be ignored
  scheduler.reset();
  resolvers.get('u1').ok();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(scheduler.hasCompleted('u1'), false);
  assert.equal(scheduler.getStats().cancelled, 1);

  // Constrained connection skips prefetching entirely
  constrained = true;
  scheduler.enqueue(['u7', 'u8']);
  assert.equal(scheduler.getStats().activeInFlight, 0);
  assert.equal(scheduler.getStats().skippedConstrained, 2);
});

test('resolveApiBaseUrl automatically adapts stale private LAN IPs to live Expo hostUri in dev', () => {
  // Stale hotspot IP in .env.local while Expo is connected on home Wi-Fi
  assert.equal(
    resolveApiBaseUrl({
      envUrl: 'http://172.20.10.2:3000/api/v1',
      hostUri: '192.168.1.14:8081',
      platformOS: 'ios',
      isDev: true,
    }),
    'http://192.168.1.14:3000/api/v1'
  );

  // Unset envUrl uses live Expo hostUri directly
  assert.equal(
    resolveApiBaseUrl({
      envUrl: '',
      hostUri: '172.20.10.4:8081',
      platformOS: 'ios',
      isDev: true,
    }),
    'http://172.20.10.4:3000/api/v1'
  );

  // Android localhost maps to emulator host loopback 10.0.2.2
  assert.equal(
    resolveApiBaseUrl({
      envUrl: '',
      hostUri: '127.0.0.1:8081',
      platformOS: 'android',
      isDev: true,
    }),
    'http://10.0.2.2:3000/api/v1'
  );

  // Expo tunnel host is ignored so it does not break port 3000
  assert.equal(
    resolveApiBaseUrl({
      envUrl: 'http://192.168.1.14:3000/api/v1',
      hostUri: 'abc123.exp.direct',
      platformOS: 'ios',
      isDev: true,
    }),
    'http://192.168.1.14:3000/api/v1'
  );

  // Production / custom public domain is never rewritten
  assert.equal(
    resolveApiBaseUrl({
      envUrl: 'https://api.folio.example.com/api/v1',
      hostUri: '192.168.1.14:8081',
      platformOS: 'ios',
      isDev: true,
    }),
    'https://api.folio.example.com/api/v1'
  );
});

test('createUploadFilePartFromFile satisfies expo/fetch FormData part contract (bytes + name + type + uri)', async () => {
  const fakeBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const fakeFile = {
    uri: 'file:///cache/avatar_tmp.jpg',
    name: 'avatar_tmp.jpg',
    type: 'image/jpeg',
    bytes: async () => fakeBytes,
  };

  const part = createUploadFilePartFromFile(fakeFile, {
    uri: 'file:///cache/avatar_tmp.jpg',
    fileName: 'avatar.jpg',
    mimeType: 'image/jpeg',
  });

  assert.equal(part.uri, 'file:///cache/avatar_tmp.jpg');
  assert.equal(part.name, 'avatar.jpg');
  assert.equal(part.type, 'image/jpeg');
  assert.equal('bytes' in part, true);
  assert.deepEqual(await part.bytes(), fakeBytes);
});
