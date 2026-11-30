export const STATUS_META = {
  green: {
    key: 'green',
    label: 'Đã nhớ',
    shortLabel: 'Xanh',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.14)',
    border: 'rgba(16, 185, 129, 0.4)',
    hint: 'Ôn lại sau 3–30 ngày'
  },
  yellow: {
    key: 'yellow',
    label: 'Chưa chắc',
    shortLabel: 'Vàng',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.4)',
    hint: 'Ôn lại sau 1 ngày'
  },
  red: {
    key: 'red',
    label: 'Chưa nhớ',
    shortLabel: 'Đỏ',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.4)',
    hint: 'Ưu tiên ôn sau 10 phút / hôm sau'
  }
};

export const normalizeColorStatus = (status) => {
  if (!status) return null;
  const key = String(status).trim().toLowerCase();
  return STATUS_META[key] ? key : null;
};

export const getStatusMeta = (status) => {
  const key = normalizeColorStatus(status);
  return key ? STATUS_META[key] : null;
};

const detectCardType = (word) => {
  if (
    word.cardType === 'GRAMMAR' ||
    word.wordType === 'Grammar' ||
    word.category === 'grammar' ||
    String(word.id || '').startsWith('grammar-') ||
    Boolean(word.cau_truc || word.grammar)
  ) {
    return 'GRAMMAR';
  }

  if (
    word.cardType === 'KANJI' ||
    word.wordType === 'Kanji' ||
    String(word.category || '').includes('- Kanji')
  ) {
    return 'KANJI';
  }

  return 'VOCAB';
};

const extractNumericSourceId = (rawId) => {
  if (rawId === null || rawId === undefined) return null;
  if (typeof rawId === 'number') {
    return Number.isSafeInteger(rawId) && rawId > 0 ? rawId : null;
  }

  const stripped = String(rawId)
    .trim()
    .replace(/^(grammar|vocab|kanji)-/i, '');

  if (!/^\d+$/.test(stripped)) {
    return null;
  }

  const parsed = Number(stripped);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

export const getCanonicalFlashcardId = (word) => {
  if (!word || typeof word !== 'object') return null;

  if (word.flashcardId) {
    const existing = String(word.flashcardId).trim();
    const match = existing.match(/^(VOCAB|KANJI|GRAMMAR):(\d+)$/i);
    if (match) {
      const cardType = match[1].toUpperCase();
      const sourceId = Number(match[2]);
      return {
        flashcardId: `${cardType}:${sourceId}`,
        cardType,
        sourceId
      };
    }
    const fallbackCardType = detectCardType(word);
    const fallbackSourceId = extractNumericSourceId(word.sourceId ?? word.id);
    return {
      flashcardId: existing,
      cardType: fallbackCardType,
      sourceId: fallbackSourceId
    };
  }

  const cardType = detectCardType(word);
  const sourceId = extractNumericSourceId(word.sourceId ?? word.id);

  if (sourceId === null) {
    return null;
  }

  return {
    flashcardId: `${cardType}:${sourceId}`,
    cardType,
    sourceId
  };
};

const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const getVnDateKey = (date) => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: VN_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  } catch {
    return '';
  }
};

export const formatNextReviewVi = (isoStr) => {
  if (!isoStr) return '';
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  if (date.getTime() <= now.getTime()) {
    return 'Đến hạn ôn';
  }

  const targetDateKey = getVnDateKey(date);
  const todayKey = getVnDateKey(now);
  const tomorrowKey = getVnDateKey(new Date(now.getTime() + 24 * 60 * 60 * 1000));

  try {
    const timeStr = new Intl.DateTimeFormat('vi-VN', {
      timeZone: VN_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(date);

    if (targetDateKey && targetDateKey === todayKey) {
      return `Hôm nay, ${timeStr}`;
    }
    if (targetDateKey && targetDateKey === tomorrowKey) {
      return `Ngày mai, ${timeStr}`;
    }

    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: VN_TIME_ZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(date);
  } catch {
    return date.toLocaleDateString('vi-VN');
  }
};
