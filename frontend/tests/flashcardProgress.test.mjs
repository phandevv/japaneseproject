import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STATUS_META,
  normalizeColorStatus,
  getStatusMeta,
  getCanonicalFlashcardId,
  formatNextReviewVi
} from '../src/utils/flashcardProgressUtils.js';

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
