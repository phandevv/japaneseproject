/**
 * Smart Spaced Repetition Session Scheduler utilities
 * Timezone: Asia/Ho_Chi_Minh (Vietnam)
 */

export const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';

export const STATUS_PRIORITY = {
  red: 0,
  yellow: 1,
  green: 2
};

const DEFAULT_RED_RETRY_DELAY_MS = 10 * 60 * 1000;

function normalizeStatus(item) {
  const raw = item?.progress?.status ?? item?.status ?? 'red';
  return typeof raw === 'string' ? raw.toLowerCase() : 'red';
}

function getSessionKey(item, fallbackIndex = 0) {
  return (
    item?.sessionKey ||
    item?.progress?.flashcardId ||
    item?.card?.flashcardId ||
    item?.flashcardId ||
    `session-item-${fallbackIndex}`
  );
}

function parseReviewTimestamp(item) {
  const raw = item?.progress?.nextReviewAt ?? item?.nextReviewAt;
  if (raw === null || raw === undefined || raw === '') {
    return Number.MAX_SAFE_INTEGER;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : Number.MAX_SAFE_INTEGER;
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

/**
 * Builds an ordered review queue from vault items.
 * Orders by status priority (red -> yellow -> green when prioritizeRed is true),
 * tie-breaking by nextReviewAt ascending.
 */
export function buildReviewQueue(vaultItems, options = { prioritizeRed: true }) {
  if (!Array.isArray(vaultItems) || vaultItems.length === 0) {
    return [];
  }

  const { prioritizeRed = true } = options || {};

  const normalized = vaultItems.map((item, idx) => ({
    ...item,
    sessionKey: item?.progress?.flashcardId || item?.card?.flashcardId || item?.flashcardId || `card-${idx}`,
    retryAtMs: null
  }));

  normalized.sort((a, b) => {
    if (prioritizeRed) {
      const priorityA = STATUS_PRIORITY[normalizeStatus(a)] ?? 3;
      const priorityB = STATUS_PRIORITY[normalizeStatus(b)] ?? 3;
      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
    }

    const timeA = parseReviewTimestamp(a);
    const timeB = parseReviewTimestamp(b);
    return timeA - timeB;
  });

  return normalized;
}

/**
 * Schedules a RED-rated item to reappear later in the active session.
 * Appends a retry entry with retryAtMs = Date.now() + delayMs if not already
 * pending retry in the remaining queue.
 */
export function scheduleRedRetryInSession(
  queue,
  currentIndex,
  item,
  delayMs = DEFAULT_RED_RETRY_DELAY_MS
) {
  if (!Array.isArray(queue)) {
    return [];
  }
  if (!item) {
    return queue;
  }

  const targetKey = getSessionKey(item);
  const startScan = typeof currentIndex === 'number' && currentIndex >= -1 ? currentIndex + 1 : 0;

  const alreadyPendingInRemaining = queue.slice(startScan).some((entry) => {
    if (!entry || entry.completed) return false;
    return getSessionKey(entry) === targetKey;
  });

  if (alreadyPendingInRemaining) {
    return queue;
  }

  const retryEntry = {
    ...item,
    sessionKey: targetKey,
    completed: false,
    retryAtMs: Date.now() + Math.max(0, Number(delayMs) || 0)
  };

  return [...queue, retryEntry];
}

/**
 * Finds the next uncompleted index in the session queue.
 * Prioritizes any uncompleted retry item whose retryAtMs <= nowMs.
 * Returns -1 when no uncompleted items remain.
 */
export function pickNextSessionIndex(queue, currentIndex, nowMs = Date.now()) {
  if (!Array.isArray(queue) || queue.length === 0) {
    return -1;
  }

  const safeCurrent = typeof currentIndex === 'number' ? currentIndex : -1;
  const usesCompletedTracking = queue.some((entry) => entry?.completed === true);

  const isCandidate = (idx) => {
    const entry = queue[idx];
    if (!entry || entry.completed === true) {
      return false;
    }
    if (idx === safeCurrent) {
      return false;
    }
    return idx > safeCurrent || usesCompletedTracking;
  };

  // 1. Prioritize any due retry item (retryAtMs <= nowMs), picking the earliest scheduled one
  let bestDueRetryIdx = -1;
  let bestDueRetryTime = Infinity;

  for (let i = 0; i < queue.length; i++) {
    if (!isCandidate(i)) continue;
    const retryAtMs = queue[i].retryAtMs;
    if (typeof retryAtMs === 'number' && retryAtMs <= nowMs) {
      if (retryAtMs < bestDueRetryTime) {
        bestDueRetryTime = retryAtMs;
        bestDueRetryIdx = i;
      }
    }
  }

  if (bestDueRetryIdx !== -1) {
    return bestDueRetryIdx;
  }

  // 2. Next uncompleted non-retry (or immediate) card after currentIndex
  for (let i = safeCurrent + 1; i < queue.length; i++) {
    if (!isCandidate(i)) continue;
    if (queue[i].retryAtMs == null) {
      return i;
    }
  }

  // 3. Wrap-around for non-retry cards if session uses completed tracking and jumped ahead for a retry
  if (usesCompletedTracking) {
    for (let i = 0; i < safeCurrent; i++) {
      if (!isCandidate(i)) continue;
      if (queue[i].retryAtMs == null) {
        return i;
      }
    }
  }

  // 4. Finally, if only future retry items remain, return the earliest one so the session can finish
  let earliestFutureRetryIdx = -1;
  let earliestFutureRetryTime = Infinity;

  for (let i = 0; i < queue.length; i++) {
    if (!isCandidate(i)) continue;
    const retryAtMs = queue[i].retryAtMs;
    if (typeof retryAtMs === 'number' && retryAtMs < earliestFutureRetryTime) {
      earliestFutureRetryTime = retryAtMs;
      earliestFutureRetryIdx = i;
    }
  }

  return earliestFutureRetryIdx;
}

/**
 * Returns Vietnamese human-readable interval summary for SRS status.
 */
export function getIntervalDescription(status, consecutiveCorrect = 0) {
  const normalized = typeof status === 'string' ? status.toLowerCase() : '';

  if (normalized === 'red') {
    return '10 phút trong phiên / Hôm sau';
  }

  if (normalized === 'yellow') {
    return '1 ngày';
  }

  if (normalized === 'green') {
    const streak = Number(consecutiveCorrect) || 0;
    if (streak <= 1) return '3 ngày';
    if (streak === 2) return '7 ngày';
    if (streak === 3) return '14 ngày';
    return '30 ngày';
  }

  return '1 ngày';
}

/**
 * Returns current date label in Asia/Ho_Chi_Minh timezone (dd/MM/yyyy).
 */
export function getVietnamTodayRange(referenceDate = new Date()) {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: VIETNAM_TIMEZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(referenceDate);
  } catch {
    return new Date().toLocaleDateString('vi-VN');
  }
}
