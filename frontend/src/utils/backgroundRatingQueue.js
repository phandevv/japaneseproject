/**
 * Sequential background queue for flashcard color ratings.
 * Ensures rapid ratings advance cards immediately (0ms UI latency) while
 * persisting to the backend in strict FIFO order without race conditions.
 */
export function createBackgroundRatingQueue({ onPendingChange, onTaskError } = {}) {
  let chain = Promise.resolve();
  let pendingCount = 0;

  const notifyPending = () => {
    if (typeof onPendingChange === 'function') {
      onPendingChange(pendingCount);
    }
  };

  const enqueue = (taskFn) => {
    pendingCount += 1;
    notifyPending();

    const run = chain.then(async () => {
      try {
        return await taskFn();
      } catch (err) {
        if (typeof onTaskError === 'function') {
          onTaskError(err);
        }
        return null;
      } finally {
        pendingCount = Math.max(0, pendingCount - 1);
        notifyPending();
      }
    });

    chain = run.then(
      () => undefined,
      () => undefined
    );

    return run;
  };

  const flush = () => chain;

  const getPendingCount = () => pendingCount;

  return {
    enqueue,
    flush,
    getPendingCount
  };
}

/**
 * Computes an optimistic progress snapshot immediately on click
 * before the background API request settles.
 */
export function buildOptimisticProgress(existingProgress, colorKey) {
  const prev = existingProgress || {};
  const prevConsecutive = Number(prev.consecutiveCorrect || 0);
  const nextConsecutive = colorKey === 'green' ? Math.max(0, prevConsecutive) + 1 : 0;

  let nextIntervalLabel = '1 ngày';
  if (colorKey === 'red') {
    nextIntervalLabel = '10 phút';
  } else if (colorKey === 'green') {
    const days =
      nextConsecutive === 1 ? 3 : nextConsecutive === 2 ? 7 : nextConsecutive === 3 ? 14 : 30;
    nextIntervalLabel = `${days} ngày`;
  }

  return {
    ...prev,
    status: colorKey,
    reviewCount: Number(prev.reviewCount || 0) + 1,
    correctCount: Number(prev.correctCount || 0) + (colorKey === 'green' ? 1 : 0),
    wrongCount: Number(prev.wrongCount || 0) + (colorKey === 'red' ? 1 : 0),
    consecutiveCorrect: nextConsecutive,
    lastReviewedAt: new Date().toISOString(),
    nextIntervalLabel
  };
}
