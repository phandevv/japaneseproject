import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STATUS_META,
  normalizeColorStatus,
  getStatusMeta,
  getCanonicalFlashcardId,
  formatNextReviewVi
} from '../src/utils/flashcardProgressUtils.js';
import {
  createBackgroundRatingQueue,
  buildOptimisticProgress
} from '../src/utils/backgroundRatingQueue.js';

test('normalizeColorStatus normalizes valid statuses and rejects invalid ones', () => {
  assert.equal(normalizeColorStatus('green'), 'green');
  assert.equal(normalizeColorStatus(' GREEN '), 'green');
  assert.equal(normalizeColorStatus('Yellow'), 'yellow');
  assert.equal(normalizeColorStatus('RED'), 'red');
  assert.equal(normalizeColorStatus('blue'), null);
  assert.equal(normalizeColorStatus(''), null);
  assert.equal(normalizeColorStatus(null), null);
});

test('getStatusMeta returns matching metadata or null', () => {
  assert.deepEqual(getStatusMeta('GREEN'), STATUS_META.green);
  assert.deepEqual(getStatusMeta('yellow'), STATUS_META.yellow);
  assert.deepEqual(getStatusMeta('red'), STATUS_META.red);
  assert.equal(getStatusMeta('unknown'), null);
});

test('getCanonicalFlashcardId resolves VOCAB, GRAMMAR, and KANJI cards', () => {
  assert.deepEqual(getCanonicalFlashcardId({ id: 42 }), {
    flashcardId: 'VOCAB:42',
    cardType: 'VOCAB',
    sourceId: 42
  });

  assert.deepEqual(getCanonicalFlashcardId({ id: 'grammar-15', wordType: 'Grammar' }), {
    flashcardId: 'GRAMMAR:15',
    cardType: 'GRAMMAR',
    sourceId: 15
  });

  assert.deepEqual(getCanonicalFlashcardId({ id: 88, cau_truc: '〜てしまう' }), {
    flashcardId: 'GRAMMAR:88',
    cardType: 'GRAMMAR',
    sourceId: 88
  });

  assert.deepEqual(getCanonicalFlashcardId({ id: '7', wordType: 'Kanji', category: 'Chương 1 - Kanji' }), {
    flashcardId: 'KANJI:7',
    cardType: 'KANJI',
    sourceId: 7
  });

  assert.deepEqual(getCanonicalFlashcardId({ flashcardId: 'grammar:99' }), {
    flashcardId: 'GRAMMAR:99',
    cardType: 'GRAMMAR',
    sourceId: 99
  });

  assert.equal(getCanonicalFlashcardId(null), null);
  assert.equal(getCanonicalFlashcardId({ id: 'abc' }), null);
  assert.equal(getCanonicalFlashcardId({ id: 0 }), null);
});

test('formatNextReviewVi formats past, today, tomorrow, and future dates in Asia/Ho_Chi_Minh', (t) => {
  assert.equal(formatNextReviewVi(''), '');
  assert.equal(formatNextReviewVi(null), '');
  assert.equal(formatNextReviewVi('not-a-date'), '');

  // Fix current time to 2026-05-10 10:00:00 +07:00 (03:00:00Z)
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-05-10T03:00:00Z') });

  assert.equal(formatNextReviewVi('2026-05-10T02:50:00Z'), 'Đến hạn ôn');
  assert.equal(formatNextReviewVi('2026-05-10T03:00:00Z'), 'Đến hạn ôn');

  // Same VN day: 2026-05-10 18:30 +07:00 (11:30Z)
  const todayFormatted = formatNextReviewVi('2026-05-10T11:30:00Z');
  assert.match(todayFormatted, /^Hôm nay, 18:30$/);

  // Tomorrow VN day: 2026-05-11 00:00 +07:00 (2026-05-10T17:00:00Z)
  const tomorrowFormatted = formatNextReviewVi('2026-05-10T17:00:00Z');
  assert.match(tomorrowFormatted, /^Ngày mai, 00:00$/);

  // Future > 1 day: 2026-05-14 00:00 +07:00 (2026-05-13T17:00:00Z)
  const futureFormatted = formatNextReviewVi('2026-05-13T17:00:00Z');
  assert.equal(futureFormatted, '14/05/2026');
});

test('createBackgroundRatingQueue executes tasks in strict FIFO order even when one fails', async () => {
  const order = [];
  const pendingHistory = [];
  const errors = [];

  const queue = createBackgroundRatingQueue({
    onPendingChange: (c) => pendingHistory.push(c),
    onTaskError: (err) => errors.push(err.message)
  });

  queue.enqueue(async () => {
    await new Promise((r) => setTimeout(r, 15));
    order.push('first');
  });
  queue.enqueue(async () => {
    order.push('second-fail');
    throw new Error('boom');
  });
  queue.enqueue(async () => {
    order.push('third');
  });

  assert.equal(queue.getPendingCount(), 3);
  await queue.flush();
  assert.equal(queue.getPendingCount(), 0);
  assert.deepEqual(order, ['first', 'second-fail', 'third']);
  assert.deepEqual(errors, ['boom']);
  assert.equal(pendingHistory.at(-1), 0);
});

test('buildOptimisticProgress computes immediate interval and counts', () => {
  const g1 = buildOptimisticProgress(null, 'green');
  assert.equal(g1.status, 'green');
  assert.equal(g1.consecutiveCorrect, 1);
  assert.equal(g1.nextIntervalLabel, '3 ngày');

  const g2 = buildOptimisticProgress(g1, 'green');
  assert.equal(g2.consecutiveCorrect, 2);
  assert.equal(g2.nextIntervalLabel, '7 ngày');

  const y = buildOptimisticProgress(g2, 'yellow');
  assert.equal(y.status, 'yellow');
  assert.equal(y.consecutiveCorrect, 0);
  assert.equal(y.nextIntervalLabel, '1 ngày');

  const r = buildOptimisticProgress(y, 'red');
  assert.equal(r.status, 'red');
  assert.equal(r.wrongCount, 1);
  assert.equal(r.nextIntervalLabel, '10 phút');
});
