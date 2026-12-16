export const createPrefetchScheduler = ({
  prefetchFn,
  maxConcurrent = 2,
  maxCached = 150,
  maxQueue = 6,
  isConstrained = () => false,
} = {}) => {
  let generation = 0;
  let activeInFlight = new Set();
  let queue = [];
  const completed = new Map();

  const stats = {
    requested: 0,
    completed: 0,
    failed: 0,
    skippedCached: 0,
    skippedConstrained: 0,
    cancelled: 0,
    maxObservedConcurrency: 0,
  };

  const markCompleted = (url) => {
    if (completed.has(url)) {
      completed.delete(url);
    } else if (completed.size >= maxCached) {
      const oldestKey = completed.keys().next().value;
      if (oldestKey !== undefined) {
        completed.delete(oldestKey);
      }
    }
    completed.set(url, true);
  };

  const pump = () => {
    if (typeof prefetchFn !== 'function') return;
    if (isConstrained()) return;

    while (activeInFlight.size < maxConcurrent && queue.length > 0) {
      if (isConstrained()) break;
      const url = queue.shift();
      if (!url || completed.has(url) || activeInFlight.has(url)) {
        continue;
      }

      const taskGen = generation;
      const flightSet = activeInFlight;
      flightSet.add(url);
      stats.requested += 1;
      if (flightSet.size > stats.maxObservedConcurrency) {
        stats.maxObservedConcurrency = flightSet.size;
      }

      let taskPromise;
      try {
        taskPromise = Promise.resolve(prefetchFn(url));
      } catch (err) {
        taskPromise = Promise.reject(err);
      }

      taskPromise
        .then((result) => {
          flightSet.delete(url);
          if (taskGen !== generation) {
            stats.cancelled += 1;
            return;
          }
          if (result === false) {
            stats.failed += 1;
          } else {
            markCompleted(url);
            stats.completed += 1;
          }
          pump();
        })
        .catch(() => {
          flightSet.delete(url);
          if (taskGen !== generation) {
            stats.cancelled += 1;
            return;
          }
          // Release failed URL so a later scroll pass can retry it
          stats.failed += 1;
          pump();
        });
    }
  };

  const enqueue = (urls = []) => {
    if (!Array.isArray(urls) || urls.length === 0) return;
    if (isConstrained()) {
      stats.skippedConstrained += urls.length;
      return;
    }

    const nextPending = [];
    const seenBatch = new Set();

    for (const url of urls) {
      if (!url || typeof url !== 'string' || seenBatch.has(url)) continue;
      seenBatch.add(url);
      if (completed.has(url)) {
        stats.skippedCached += 1;
        continue;
      }
      if (activeInFlight.has(url)) {
        continue;
      }
      nextPending.push(url);
      if (nextPending.length >= maxQueue) break;
    }

    // Replace stale queued lookahead items with the freshest viewport lookahead
    queue = nextPending;
    pump();
  };

  const reset = ({ clearCompleted = false } = {}) => {
    generation += 1;
    queue = [];
    activeInFlight = new Set();
    if (clearCompleted) {
      completed.clear();
    }
  };

  const getStats = () => ({
    ...stats,
    activeInFlight: activeInFlight.size,
    queued: queue.length,
    cachedCount: completed.size,
  });

  return {
    enqueue,
    reset,
    getStats,
    hasCompleted: (url) => completed.has(url),
  };
};
