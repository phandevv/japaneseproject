import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layers,
  CalendarClock,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  BarChart3,
  Play,
  Search,
  Volume2,
  ChevronLeft,
  ChevronRight,
  X,
  RefreshCw,
  ArrowLeft,
  BookOpen,
  Trophy,
  Clock,
  Keyboard,
  AlertCircle,
  SlidersHorizontal
} from 'lucide-react';
import { flashcardProgressApi } from '../services/api';
import FlashcardCard from '../components/FlashcardCard';
import ReviewVaultStats from '../components/ReviewVaultStats';
import {
  STATUS_META,
  normalizeColorStatus,
  getCanonicalFlashcardId,
  formatNextReviewVi
} from '../utils/flashcardProgressUtils';
import {
  buildReviewQueue,
  scheduleRedRetryInSession,
  pickNextSessionIndex
} from '../utils/reviewSessionScheduler';
import { createBackgroundRatingQueue, buildOptimisticProgress } from '../utils/backgroundRatingQueue';
import '../styles/ReviewVaultPage.css';

const PAGE_SIZE = 12;
const RED_RETRY_DELAY_MS = 10 * 60 * 1000;

const TABS = [
  { id: 'due', label: 'Ôn tập hôm nay', icon: CalendarClock, statKey: 'dueTodayCount' },
  { id: 'red', label: 'Thẻ đỏ – Chưa nhớ', icon: RotateCcw, statKey: 'redCount', modifier: 'rvp-tab--red' },
  { id: 'yellow', label: 'Thẻ vàng – Chưa chắc', icon: AlertTriangle, statKey: 'yellowCount', modifier: 'rvp-tab--yellow' },
  { id: 'green', label: 'Thẻ xanh – Đã nhớ', icon: CheckCircle2, statKey: 'greenCount', modifier: 'rvp-tab--green' },
  { id: 'all', label: 'Tất cả thẻ', icon: Layers, statKey: 'totalLearned' },
  { id: 'stats', label: 'Thống kê tiến độ', icon: BarChart3, statKey: null }
];

const CARD_TYPE_LABELS = {
  VOCAB: 'Từ vựng',
  KANJI: 'Hán tự',
  GRAMMAR: 'Ngữ pháp'
};

const extractVaultItems = (response) => {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.items)) return response.items;
  if (Array.isArray(response?.cards)) return response.cards;
  if (Array.isArray(response?.content)) return response.content;
  return [];
};

const normalizeVaultItem = (raw, index = 0) => {
  const progress = raw?.progress ? { ...raw.progress } : {
    flashcardId: raw?.flashcardId,
    cardType: raw?.cardType,
    chapterId: raw?.chapterId,
    lessonId: raw?.lessonId,
    status: raw?.status ?? raw?.colorStatus,
    nextReviewAt: raw?.nextReviewAt,
    reviewCount: raw?.reviewCount ?? 0,
    correctCount: raw?.correctCount ?? 0,
    consecutiveCorrect: raw?.consecutiveCorrect ?? 0,
    lastReviewedAt: raw?.lastReviewedAt
  };

  const rawCard = raw?.card ? { ...raw.card } : { ...raw };
  const rawType = String(progress.cardType || rawCard.cardType || rawCard.type || '').toUpperCase();
  const detectedType = rawType === 'KANJI' || rawType === 'GRAMMAR' || rawType === 'VOCAB'
    ? rawType
    : (rawCard.cau_truc || rawCard.grammar ? 'GRAMMAR' : rawCard.wordType === 'Kanji' ? 'KANJI' : 'VOCAB');

  const status = normalizeColorStatus(progress.status ?? raw?.status ?? raw?.colorStatus) || 'red';
  const canonical = getCanonicalFlashcardId({
    ...rawCard,
    flashcardId: progress.flashcardId || rawCard.flashcardId,
    cardType: detectedType,
    sourceId: progress.sourceId ?? rawCard.sourceId ?? rawCard.id
  });

  const flashcardId = progress.flashcardId || canonical?.flashcardId || `${detectedType}:${rawCard.id ?? index}`;
  const chapterId = progress.chapterId ?? rawCard.chapterId ?? rawCard.chapter ?? null;
  const lessonId = progress.lessonId ?? rawCard.lessonId ?? rawCard.lesson ?? null;

  const kanji = rawCard.kanji || rawCard.tu || rawCard.cau_truc || rawCard.grammar || rawCard.word || '';
  const hiragana = rawCard.hiragana || rawCard.cach_doc || rawCard.furigana || rawCard.am_doc || '';
  const meaning = rawCard.meaning || rawCard.nghia || rawCard.y_nghia || '';
  const hanViet = rawCard.hanViet || rawCard.han_viet || rawCard.am_han || (detectedType === 'GRAMMAR' ? 'Ngữ Pháp N3' : '');
  const wordType = rawCard.wordType || rawCard.loai_tu || (detectedType === 'KANJI' ? 'Kanji' : detectedType === 'GRAMMAR' ? 'Grammar' : '');

  const rawId = rawCard.id ?? canonical?.sourceId ?? flashcardId;
  // Prefix non-VOCAB IDs so FlashcardCard skips vocabApi.enrich on grammar/kanji items
  const flashcardDisplayId = detectedType === 'GRAMMAR' && !String(rawId).startsWith('grammar-')
    ? `grammar-${rawId}`
    : detectedType === 'KANJI' && !String(rawId).startsWith('kanji-')
      ? `kanji-${rawId}`
      : rawId;

  const normalizedCard = {
    ...rawCard,
    id: flashcardDisplayId,
    sourceId: canonical?.sourceId ?? rawCard.sourceId ?? rawCard.id,
    flashcardId,
    cardType: detectedType,
    chapterId,
    lessonId,
    kanji: kanji || hiragana,
    hiragana: hiragana || (detectedType === 'GRAMMAR' ? kanji : ''),
    meaning,
    hanViet,
    wordType,
    level: rawCard.level || 'N3',
    sampleSentence: rawCard.sampleSentence || rawCard.vi_du || rawCard.examples || '',
    category: rawCard.category || (chapterId && lessonId ? `Tổng ôn N3 - Chương ${chapterId} Bài ${lessonId}` : detectedType.toLowerCase())
  };

  return {
    progress: {
      ...progress,
      flashcardId,
      cardType: detectedType,
      chapterId,
      lessonId,
      status,
      reviewCount: Number(progress.reviewCount ?? 0),
      correctCount: Number(progress.correctCount ?? 0),
      consecutiveCorrect: Number(progress.consecutiveCorrect ?? 0)
    },
    card: normalizedCard
  };
};

const buildRatingPayload = (item, colorKey) => {
  const canonical = getCanonicalFlashcardId(item.card);
  const chapterId = item.progress?.chapterId ?? item.card?.chapterId ?? null;
  const lessonId = item.progress?.lessonId ?? item.card?.lessonId ?? null;
  const lessonLabel =
    item.progress?.lessonLabel ??
    item.card?.lessonLabel ??
    (chapterId && lessonId ? `Chương ${chapterId} - Bài ${lessonId}` : null);

  return {
    flashcardId: item.progress?.flashcardId || canonical?.flashcardId,
    cardType: item.progress?.cardType || canonical?.cardType || 'VOCAB',
    sourceId: item.card?.sourceId ?? canonical?.sourceId,
    chapterId,
    lessonId,
    lessonLabel,
    status: colorKey
  };
};

const getErrorMessage = (err, fallback) =>
  err?.response?.data?.error || err?.response?.data?.message || err?.message || fallback;

const speakJapaneseText = (text) => {
  if (!text || typeof window === 'undefined' || !window.speechSynthesis) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    utterance.rate = 0.95;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.error('Speech synthesis error:', err);
  }
};

const ReviewVaultPage = () => {
  const navigate = useNavigate();

  // Stats & Tabs
  const [activeTab, setActiveTab] = useState('due');
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);

  // Vault Cards & List Filters
  const [vaultItems, setVaultItems] = useState([]);
  const [cardsLoading, setCardsLoading] = useState(true);
  const [cardsError, setCardsError] = useState('');
  const [lessonFilter, setLessonFilter] = useState(''); // '' or 'chapter:lesson'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'red' | 'yellow' | 'green'
  const [cardTypeFilter, setCardTypeFilter] = useState('all'); // 'all' | 'VOCAB' | 'KANJI' | 'GRAMMAR'
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [vaultNotice, setVaultNotice] = useState(null); // { type: 'info' | 'error', text: string }

  // Active Review Session State
  const [sessionPhase, setSessionPhase] = useState('idle'); // 'idle' | 'active' | 'summary'
  const [sessionTitle, setSessionTitle] = useState('Phiên ôn tập');
  const [sessionQueue, setSessionQueue] = useState([]);
  const [sessionIndex, setSessionIndex] = useState(0);
  const [sessionTotalUnique, setSessionTotalUnique] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionRatingsById, setSessionRatingsById] = useState({});
  const [sessionRedIds, setSessionRedIds] = useState(() => new Set());
  const [redRetriesScheduled, setRedRetriesScheduled] = useState(0);
  const [colorRatingLoading, setColorRatingLoading] = useState(false);
  const [colorRatingFeedback, setColorRatingFeedback] = useState(null);
  const [showEndConfirmModal, setShowEndConfirmModal] = useState(false);
  const [endingSession, setEndingSession] = useState(false);
  const [deferredRedCount, setDeferredRedCount] = useState(0);
  const [launchingSession, setLaunchingSession] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const advanceTimerRef = useRef(null);
  const noticeTimerRef = useRef(null);
  const ratingQueueRef = useRef(null);
  if (!ratingQueueRef.current) {
    ratingQueueRef.current = createBackgroundRatingQueue({
      onPendingChange: (count) => setPendingSyncCount(count)
    });
  }

  const clearPendingTimers = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPendingTimers();
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [clearPendingTimers]);

  const showNotice = useCallback((type, text) => {
    setVaultNotice({ type, text });
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setVaultNotice(null);
    }, 4500);
  }, []);

  const parsedLessonFilter = useMemo(() => {
    if (!lessonFilter) return { chapterId: null, lessonId: null };
    const [ch, ls] = lessonFilter.split(':').map(Number);
    return {
      chapterId: Number.isFinite(ch) && ch > 0 ? ch : null,
      lessonId: Number.isFinite(ls) && ls > 0 ? ls : null
    };
  }, [lessonFilter]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const data = await flashcardProgressApi.getStats();
      setStats(data || null);
    } catch (err) {
      console.error('Failed to load flashcard progress stats:', err);
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const fetchAllVaultPages = useCallback(async (params) => {
    const firstPage = await flashcardProgressApi.getVaultCards({ ...params, page: 0, size: 200 });
    const combined = [...extractVaultItems(firstPage)];
    const totalPages = Number(firstPage?.totalPages || 1);
    const maxPages = Math.min(totalPages, 15);
    if (maxPages > 1) {
      const pagePromises = [];
      for (let p = 1; p < maxPages; p++) {
        pagePromises.push(flashcardProgressApi.getVaultCards({ ...params, page: p, size: 200 }));
      }
      const restPages = await Promise.all(pagePromises);
      restPages.forEach((res) => {
        combined.push(...extractVaultItems(res));
      });
    }
    return combined;
  }, []);

  const loadVaultCards = useCallback(async () => {
    if (activeTab === 'stats') return;
    setCardsLoading(true);
    setCardsError('');
    try {
      const params = {
        bucket: activeTab
      };
      if (parsedLessonFilter.chapterId) params.chapterId = parsedLessonFilter.chapterId;
      if (parsedLessonFilter.lessonId) params.lessonId = parsedLessonFilter.lessonId;
      if (statusFilter !== 'all') params.status = statusFilter;
      if (cardTypeFilter !== 'all') params.cardType = cardTypeFilter;

      const rawItems = await fetchAllVaultPages(params);
      setVaultItems(rawItems.map((item, idx) => normalizeVaultItem(item, idx)));
    } catch (err) {
      console.error('Failed to load vault cards:', err);
      setCardsError(getErrorMessage(err, 'Không thể tải danh sách thẻ ôn tập.'));
    } finally {
      setCardsLoading(false);
    }
  }, [activeTab, parsedLessonFilter, statusFilter, cardTypeFilter, fetchAllVaultPages]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    loadVaultCards();
  }, [loadVaultCards]);

  // Reset pagination when filters/tab change
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, lessonFilter, statusFilter, cardTypeFilter, searchQuery]);

  // Build Lesson dropdown options: all 9 chapters x 3 lessons + any lessonStats metadata
  const lessonOptions = useMemo(() => {
    const map = new Map();
    for (let ch = 1; ch <= 9; ch++) {
      for (let ls = 1; ls <= 3; ls++) {
        const key = `${ch}:${ls}`;
        map.set(key, {
          value: key,
          chapterId: ch,
          lessonId: ls,
          title: '',
          learned: 0,
          due: 0
        });
      }
    }

    const lessonStats = Array.isArray(stats?.lessonStats) ? stats.lessonStats : [];
    lessonStats.forEach((ls) => {
      const ch = Number(ls.chapterId ?? ls.chapter);
      const lessonNum = Number(ls.lessonId ?? ls.lesson);
      if (!ch || !lessonNum) return;
      const key = `${ch}:${lessonNum}`;
      const existing = map.get(key) || { value: key, chapterId: ch, lessonId: lessonNum };
      const learned = Number(
        ls.totalLearned ?? ls.learnedCount ?? ((ls.greenCount ?? 0) + (ls.yellowCount ?? 0) + (ls.redCount ?? 0))
      );
      map.set(key, {
        ...existing,
        title: ls.lessonTitle || ls.title || existing.title || '',
        learned,
        due: Number(ls.dueCount ?? ls.dueTodayCount ?? 0)
      });
    });

    return Array.from(map.values()).sort((a, b) =>
      a.chapterId !== b.chapterId ? a.chapterId - b.chapterId : a.lessonId - b.lessonId
    );
  }, [stats]);

  // Client-side filtering (also enforces searchQuery immediately)
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vaultItems.filter((item) => {
      const { progress, card } = item;
      if (parsedLessonFilter.chapterId && Number(progress.chapterId) !== parsedLessonFilter.chapterId) {
        return false;
      }
      if (parsedLessonFilter.lessonId && Number(progress.lessonId) !== parsedLessonFilter.lessonId) {
        return false;
      }
      if (statusFilter !== 'all' && progress.status !== statusFilter) {
        return false;
      }
      if (cardTypeFilter !== 'all' && progress.cardType !== cardTypeFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          card.kanji,
          card.hiragana,
          card.meaning,
          card.hanViet
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [vaultItems, parsedLessonFilter, statusFilter, cardTypeFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, safePage]);

  const hasActiveFilters = Boolean(lessonFilter || statusFilter !== 'all' || cardTypeFilter !== 'all' || searchQuery.trim());

  const resetFilters = () => {
    setLessonFilter('');
    setStatusFilter('all');
    setCardTypeFilter('all');
    setSearchQuery('');
  };

  // Start an active review session from a list of normalized vault items
  const startSessionWithItems = useCallback((items, title = 'Phiên ôn tập thông minh', startItemId = null) => {
    if (!Array.isArray(items) || items.length === 0) {
      showNotice('info', 'Không có thẻ nào phù hợp để bắt đầu phiên ôn tập.');
      return;
    }

    clearPendingTimers();
    let orderedQueue = buildReviewQueue(items, { prioritizeRed: !startItemId });

    if (startItemId) {
      const targetIdx = orderedQueue.findIndex((it) => it.progress.flashcardId === startItemId);
      if (targetIdx > 0) {
        const [picked] = orderedQueue.splice(targetIdx, 1);
        orderedQueue = [picked, ...orderedQueue];
      }
    }

    const uniqueIds = new Set(orderedQueue.map((it) => it.progress.flashcardId));

    setSessionTitle(title);
    setSessionQueue(orderedQueue);
    setSessionIndex(0);
    setSessionTotalUnique(uniqueIds.size);
    setIsFlipped(false);
    setSessionRatingsById({});
    setSessionRedIds(new Set());
    setRedRetriesScheduled(0);
    setColorRatingLoading(false);
    setColorRatingFeedback(null);
    setShowEndConfirmModal(false);
    setEndingSession(false);
    setDeferredRedCount(0);
    setSessionPhase('active');
  }, [clearPendingTimers, showNotice]);

  // Fetch bucket & launch review session
  const launchBucketSession = useCallback(async (bucket, customParams = {}, titleOverride = null) => {
    setLaunchingSession(true);
    try {
      const rawItems = await fetchAllVaultPages({
        bucket,
        ...customParams
      });
      const items = rawItems.map((item, idx) => normalizeVaultItem(item, idx));
      if (items.length === 0) {
        showNotice('info', 'Hiện chưa có thẻ nào trong nhóm này để ôn tập.');
        return;
      }

      const defaultTitles = {
        due: 'Ôn tất cả thẻ đến hạn hôm nay',
        red_yellow: 'Ôn tập trung thẻ Đỏ & Vàng',
        red: 'Ôn thẻ Đỏ – Chưa nhớ',
        yellow: 'Ôn thẻ Vàng – Chưa chắc',
        green: 'Ôn thẻ Xanh – Đã nhớ',
        all: 'Ôn tập tất cả thẻ'
      };
      startSessionWithItems(items, titleOverride || defaultTitles[bucket] || 'Phiên ôn tập');
    } catch (err) {
      console.error('Failed to launch session:', err);
      showNotice('error', getErrorMessage(err, 'Không thể tải danh sách thẻ cho phiên ôn tập.'));
    } finally {
      setLaunchingSession(false);
    }
  }, [fetchAllVaultPages, showNotice, startSessionWithItems]);

  const handleSelectLessonFromStats = useCallback(async (chapterId, lessonId) => {
    if (!chapterId || !lessonId) return;
    setLessonFilter(`${chapterId}:${lessonId}`);
    setStatusFilter('all');
    setCardTypeFilter('all');
    setActiveTab('all');
    await launchBucketSession(
      'all',
      { chapterId, lessonId },
      `Ôn tập Chương ${chapterId} - Bài ${lessonId}`
    );
  }, [launchBucketSession]);

  const handleQuickStartBucket = useCallback((bucketId) => {
    launchBucketSession(bucketId);
  }, [launchBucketSession]);

  // Quick 1-click status update directly from card list (optimistic + background queue)
  const handleQuickListRate = (e, item, newStatus) => {
    e.stopPropagation();
    const id = item.progress.flashcardId;
    const oldStatus = item.progress.status;
    if (oldStatus === newStatus) return;

    const prevVaultSnapshot = vaultItems;
    const prevStatsSnapshot = stats;
    const optimisticProg = buildOptimisticProgress(item.progress, newStatus);
    const payload = buildRatingPayload(item, newStatus);

    setVaultItems((prev) => {
      if (activeTab === 'red' || activeTab === 'yellow' || activeTab === 'green') {
        return prev.filter((entry) => entry.progress.flashcardId !== id);
      }
      return prev.map((entry) => {
        if (entry.progress.flashcardId !== id) return entry;
        return {
          ...entry,
          progress: {
            ...entry.progress,
            ...optimisticProg,
            status: newStatus
          }
        };
      });
    });

    setStats((prev) => {
      if (!prev) return prev;
      const delta = { green: 0, yellow: 0, red: 0 };
      if (oldStatus && delta[oldStatus] !== undefined) delta[oldStatus] -= 1;
      if (newStatus && delta[newStatus] !== undefined) delta[newStatus] += 1;
      const nextGreen = Math.max(0, (prev.greenCount || 0) + delta.green);
      const nextYellow = Math.max(0, (prev.yellowCount || 0) + delta.yellow);
      const nextRed = Math.max(0, (prev.redCount || 0) + delta.red);
      return {
        ...prev,
        greenCount: nextGreen,
        yellowCount: nextYellow,
        redCount: nextRed,
        redYellowCount: nextRed + nextYellow
      };
    });

    ratingQueueRef.current.enqueue(async () => {
      try {
        const updated = await flashcardProgressApi.rateCard(payload);
        if (updated) {
          setVaultItems((prev) =>
            prev.map((entry) =>
              entry.progress.flashcardId === id
                ? { ...entry, progress: { ...entry.progress, ...updated } }
                : entry
            )
          );
        }
      } catch (err) {
        console.error('Failed to quick update card status in background:', err);
        setVaultItems(prevVaultSnapshot);
        setStats(prevStatsSnapshot);
        showNotice('error', 'Không thể lưu trạng thái thẻ vừa chọn. Đã hoàn tác lại trạng thái cũ.');
      }
    });
  };

  // Active session rating handler (0ms instant advance + sequential background queue)
  const currentSessionItem = sessionQueue[sessionIndex] || null;

  const handleRateInSession = useCallback(async (colorKey) => {
    if (!currentSessionItem) return;
    clearPendingTimers();
    setColorRatingFeedback(null);
    setColorRatingLoading(false);

    const flashcardId = currentSessionItem.progress.flashcardId;
    const oldStatus = currentSessionItem.progress.status;
    const optimisticProg = buildOptimisticProgress(currentSessionItem.progress, colorKey);
    const payload = buildRatingPayload(currentSessionItem, colorKey);

    // 1. Update session state & breakdown immediately (0ms)
    setSessionRatingsById((prev) => ({ ...prev, [flashcardId]: colorKey }));
    setSessionRedIds((prev) => {
      const next = new Set(prev);
      if (colorKey === 'red') {
        next.add(flashcardId);
      } else {
        next.delete(flashcardId);
      }
      return next;
    });

    setStats((prev) => {
      if (!prev || oldStatus === colorKey) return prev;
      const delta = { green: 0, yellow: 0, red: 0 };
      if (oldStatus && delta[oldStatus] !== undefined) delta[oldStatus] -= 1;
      if (colorKey && delta[colorKey] !== undefined) delta[colorKey] += 1;
      const nextGreen = Math.max(0, (prev.greenCount || 0) + delta.green);
      const nextYellow = Math.max(0, (prev.yellowCount || 0) + delta.yellow);
      const nextRed = Math.max(0, (prev.redCount || 0) + delta.red);
      return {
        ...prev,
        greenCount: nextGreen,
        yellowCount: nextYellow,
        redCount: nextRed,
        redYellowCount: nextRed + nextYellow
      };
    });

    const updatedItem = {
      ...currentSessionItem,
      completed: true,
      progress: {
        ...currentSessionItem.progress,
        ...optimisticProg,
        status: colorKey
      }
    };

    let nextQueue = sessionQueue.map((entry, idx) =>
      idx === sessionIndex ? updatedItem : entry
    );

    if (colorKey === 'red') {
      const beforeLen = nextQueue.length;
      nextQueue = scheduleRedRetryInSession(nextQueue, sessionIndex, updatedItem, RED_RETRY_DELAY_MS);
      if (nextQueue.length > beforeLen) {
        setRedRetriesScheduled((c) => c + 1);
      }
    }

    setSessionQueue(nextQueue);
    const nextIdx = pickNextSessionIndex(nextQueue, sessionIndex, Date.now());

    // 2. Queue API persistence in background (strict FIFO)
    ratingQueueRef.current.enqueue(async () => {
      try {
        const updatedProgress = await flashcardProgressApi.rateCard(payload);
        if (updatedProgress) {
          setSessionQueue((prev) =>
            prev.map((entry) =>
              entry.progress.flashcardId === flashcardId
                ? { ...entry, progress: { ...entry.progress, ...updatedProgress } }
                : entry
            )
          );
        }
      } catch (err) {
        console.error('Background session rating failed:', err);
        showNotice('error', getErrorMessage(err, 'Lỗi khi lưu ngầm một thẻ trong phiên ôn.'));
      }
    });

    // 3. Advance immediately to next card; only flush queue when finishing the final card
    if (nextIdx === -1) {
      setColorRatingLoading(true);
      try {
        await ratingQueueRef.current.flush();
      } finally {
        setColorRatingLoading(false);
        setSessionPhase('summary');
        loadStats();
        loadVaultCards();
      }
    } else {
      setSessionIndex(nextIdx);
      setIsFlipped(false);
    }
  }, [
    currentSessionItem,
    clearPendingTimers,
    sessionQueue,
    sessionIndex,
    loadStats,
    loadVaultCards,
    showNotice
  ]);

  const goToPrevCard = useCallback(() => {
    if (sessionIndex <= 0) return;
    clearPendingTimers();
    setColorRatingFeedback(null);
    setSessionIndex((prev) => Math.max(0, prev - 1));
    setIsFlipped(false);
  }, [sessionIndex, clearPendingTimers]);

  const goToNextCard = useCallback(() => {
    if (sessionIndex >= sessionQueue.length - 1) return;
    clearPendingTimers();
    setColorRatingFeedback(null);
    setSessionIndex((prev) => Math.min(sessionQueue.length - 1, prev + 1));
    setIsFlipped(false);
  }, [sessionIndex, sessionQueue.length, clearPendingTimers]);

  const reviewedUniqueCount = Object.keys(sessionRatingsById).length;
  const unratedCount = Math.max(0, sessionTotalUnique - reviewedUniqueCount);

  const sessionBreakdown = useMemo(() => {
    const counts = { green: 0, yellow: 0, red: 0 };
    Object.values(sessionRatingsById).forEach((status) => {
      if (counts[status] !== undefined) counts[status] += 1;
    });
    return counts;
  }, [sessionRatingsById]);

  const confirmEndSession = useCallback(async () => {
    clearPendingTimers();
    setEndingSession(true);
    const redIds = Array.from(sessionRedIds);
    try {
      await ratingQueueRef.current.flush();
      if (redIds.length > 0) {
        await flashcardProgressApi.deferRedCards(redIds);
        setDeferredRedCount(redIds.length);
      } else {
        setDeferredRedCount(0);
      }
    } catch (err) {
      console.error('Failed to defer red cards on session end:', err);
      showNotice('error', 'Không thể dời một số thẻ Đỏ sang ngày mai, nhưng phiên đã kết thúc.');
    } finally {
      setEndingSession(false);
      setShowEndConfirmModal(false);
      setSessionPhase('summary');
      loadStats();
      loadVaultCards();
    }
  }, [clearPendingTimers, sessionRedIds, loadStats, loadVaultCards, showNotice]);

  const handleRequestEndSession = () => {
    if (unratedCount > 0 || sessionRedIds.size > 0) {
      setShowEndConfirmModal(true);
    } else {
      confirmEndSession();
    }
  };

  const exitToVault = () => {
    clearPendingTimers();
    setSessionPhase('idle');
    setSessionQueue([]);
    setSessionIndex(0);
    setIsFlipped(false);
    setColorRatingFeedback(null);
    loadStats();
    loadVaultCards();
  };

  // Keyboard shortcuts during active review session
  useEffect(() => {
    if (sessionPhase !== 'active' || showEndConfirmModal) return;

    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        goToPrevCard();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        goToNextCard();
      } else if (e.key === '1') {
        e.preventDefault();
        handleRateInSession('green');
      } else if (e.key === '2') {
        e.preventDefault();
        handleRateInSession('yellow');
      } else if (e.key === '3') {
        e.preventDefault();
        handleRateInSession('red');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sessionPhase, showEndConfirmModal, goToPrevCard, goToNextCard, handleRateInSession]);

  // ============================================================
  // RENDER: SESSION SUMMARY SCREEN
  // ============================================================
  if (sessionPhase === 'summary') {
    return (
      <div className="rvp-page animate-fade-in">
        <div className="rvp-summary-card">
          <div className="rvp-summary-icon">
            <Trophy size={32} />
          </div>
          <div>
            <h1 className="rvp-title">Hoàn thành phiên ôn tập!</h1>
            <p className="rvp-subtitle">{sessionTitle}</p>
          </div>

          <div className="rvp-summary-grid">
            <div className="rvp-summary-stat">
              <span className="rvp-summary-stat-val">
                {reviewedUniqueCount}/{sessionTotalUnique}
              </span>
              <span className="rvp-summary-stat-lbl">Thẻ đã ôn</span>
            </div>
            <div className="rvp-summary-stat is-green">
              <span className="rvp-summary-stat-val">{sessionBreakdown.green}</span>
              <span className="rvp-summary-stat-lbl">Xanh – Đã nhớ</span>
            </div>
            <div className="rvp-summary-stat is-yellow">
              <span className="rvp-summary-stat-val">{sessionBreakdown.yellow}</span>
              <span className="rvp-summary-stat-lbl">Vàng – Chưa chắc</span>
            </div>
            <div className="rvp-summary-stat is-red">
              <span className="rvp-summary-stat-val">{sessionBreakdown.red}</span>
              <span className="rvp-summary-stat-lbl">Đỏ – Chưa nhớ</span>
            </div>
          </div>

          {deferredRedCount > 0 && (
            <div className="rvp-summary-note">
              Đã đưa <strong>{deferredRedCount} thẻ Đỏ</strong> vào lịch ôn lại vào ngày mai để bạn củng cố thêm.
            </div>
          )}

          <div className="rvp-state-actions">
            <button type="button" className="btn btn-primary" onClick={exitToVault}>
              <ArrowLeft size={16} /> Quay lại Kho ôn tập
            </button>
            {sessionBreakdown.red + sessionBreakdown.yellow > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => launchBucketSession('red_yellow')}
                disabled={launchingSession}
              >
                <RotateCcw size={16} /> Ôn tiếp thẻ Đỏ & Vàng
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================
  // RENDER: ACTIVE REVIEW SESSION MODE
  // ============================================================
  if (sessionPhase === 'active' && currentSessionItem) {
    const progressPct = sessionTotalUnique > 0
      ? Math.min(100, Math.round((reviewedUniqueCount / sessionTotalUnique) * 100))
      : 0;
    const isRetryCard = typeof currentSessionItem.retryAtMs === 'number';
    const currentStatus =
      sessionRatingsById[currentSessionItem.progress.flashcardId] ||
      currentSessionItem.progress.status;

    return (
      <div className="rvp-page animate-fade-in">
        <div className="rvp-session-box">
          {/* Top Bar */}
          <div className="rvp-session-topbar">
            <div className="rvp-session-title-wrap">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleRequestEndSession}
              >
                <ArrowLeft size={16} /> Kết thúc phiên
              </button>
              <span className="rvp-session-badge">
                <Layers size={14} /> {sessionTitle}
              </span>
              {isRetryCard && (
                <span className="rvp-session-retry-pill">
                  <Clock size={13} /> Ôn lại thẻ Đỏ (10 phút)
                </span>
              )}
              {pendingSyncCount > 0 && (
                <span className="rvp-session-badge">
                  ⏳ Đang lưu ngầm ({pendingSyncCount})
                </span>
              )}
            </div>

            <div className="rvp-session-metrics">
              <span className="rvp-session-chip rvp-session-chip--green">
                Xanh: {sessionBreakdown.green}
              </span>
              <span className="rvp-session-chip rvp-session-chip--yellow">
                Vàng: {sessionBreakdown.yellow}
              </span>
              <span className="rvp-session-chip rvp-session-chip--red">
                Đỏ: {sessionBreakdown.red}
              </span>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="rvp-progress-panel">
            <div className="rvp-progress-header">
              <span>
                Tiến độ: {reviewedUniqueCount} / {sessionTotalUnique} thẻ ({progressPct}%)
              </span>
              <span>
                Thẻ {sessionIndex + 1} / {sessionQueue.length}
                {redRetriesScheduled > 0 ? ` • ${redRetriesScheduled} lượt nhắc lại Đỏ` : ''}
              </span>
            </div>
            <div className="rvp-progress-bar" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="rvp-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          {/* Flashcard */}
          <div className="rvp-session-card-stage">
            <FlashcardCard
              key={`${currentSessionItem.progress.flashcardId}-${sessionIndex}`}
              word={currentSessionItem.card}
              flipped={isFlipped}
              onFlip={() => setIsFlipped((prev) => !prev)}
              colorStatus={currentStatus}
              onRateColor={handleRateInSession}
              colorRatingLoading={colorRatingLoading}
              colorRatingFeedback={colorRatingFeedback}
              nextReviewLabel={formatNextReviewVi(currentSessionItem.progress.nextReviewAt)}
            />
          </div>

          {/* Controls & Shortcuts */}
          <div className="rvp-session-controls">
            <div className="rvp-session-nav">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={goToPrevCard}
                disabled={sessionIndex === 0}
              >
                <ChevronLeft size={16} /> Thẻ trước
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsFlipped((prev) => !prev)}
              >
                Lật thẻ
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={goToNextCard}
                disabled={sessionIndex >= sessionQueue.length - 1}
              >
                Thẻ tiếp <ChevronRight size={16} />
              </button>
            </div>

            <div className="rvp-shortcuts-hint" aria-label="Phím tắt ôn tập">
              <Keyboard size={14} />
              <span><span className="rvp-kbd">Space</span> Lật</span>
              <span><span className="rvp-kbd">←</span>/<span className="rvp-kbd">→</span> Chuyển</span>
              <span><span className="rvp-kbd">1</span> Xanh</span>
              <span><span className="rvp-kbd">2</span> Vàng</span>
              <span><span className="rvp-kbd">3</span> Đỏ</span>
            </div>
          </div>
        </div>

        {/* Confirm End Session Modal */}
        {showEndConfirmModal && (
          <div
            className="rvp-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rvp-end-modal-title"
          >
            <div className="rvp-modal">
              <div className="rvp-modal-header">
                <h2 id="rvp-end-modal-title" className="rvp-modal-title">
                  <AlertTriangle size={20} color="var(--warning-color)" />
                  Kết thúc phiên ôn tập?
                </h2>
                <button
                  type="button"
                  className="rvp-modal-close"
                  onClick={() => setShowEndConfirmModal(false)}
                  aria-label="Đóng hộp thoại"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="rvp-modal-body">
                <p style={{ margin: 0 }}>
                  Bạn đã ôn <strong>{reviewedUniqueCount} / {sessionTotalUnique}</strong> thẻ trong phiên này.
                  {unratedCount > 0 && (
                    <> Hiện vẫn còn <strong>{unratedCount} thẻ chưa đánh giá</strong>.</>
                  )}
                </p>

                {sessionRedIds.size > 0 && (
                  <div className="rvp-modal-callout">
                    Có <strong>{sessionRedIds.size} thẻ Đỏ</strong> trong phiên sẽ được tự động dời lịch để bạn ôn lại vào ngày mai.
                  </div>
                )}
              </div>

              <div className="rvp-modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowEndConfirmModal(false)}
                  disabled={endingSession}
                >
                  Tiếp tục ôn
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={confirmEndSession}
                  disabled={endingSession}
                >
                  {endingSession ? 'Đang lưu...' : 'Xác nhận kết thúc'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================
  // RENDER: VAULT MAIN PAGE (TABS + QUICK ACTIONS + FILTERS + LIST/STATS)
  // ============================================================
  const dueCount = Number(stats?.dueTodayCount ?? 0);
  const redYellowCount = Number(stats?.redCount ?? 0) + Number(stats?.yellowCount ?? 0);

  return (
    <div className="rvp-page animate-fade-in">
      {/* Page Header */}
      <header className="rvp-header">
        <div className="rvp-title-group">
          <div className="rvp-title-icon">
            <Layers size={24} />
          </div>
          <div>
            <h1 className="rvp-title">Kho Ôn Tập Thông Minh</h1>
            <p className="rvp-subtitle">
              Quản lý thẻ theo mức độ ghi nhớ Xanh – Vàng – Đỏ và tự động ưu tiên lịch ôn tập JLPT N3
            </p>
          </div>
        </div>

        <div className="rvp-header-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              loadStats();
              loadVaultCards();
            }}
            disabled={statsLoading || cardsLoading}
          >
            <RefreshCw size={15} className={statsLoading || cardsLoading ? 'animate-spin' : ''} />
            Làm mới
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => navigate('/jlpt-n3')}
          >
            <BookOpen size={15} /> Học bài JLPT N3
          </button>
        </div>
      </header>

      {/* Quick Action Bar */}
      <section className="rvp-quick-bar" aria-label="Bắt đầu ôn tập nhanh">
        <span className="rvp-quick-bar-label">
          <Play size={15} color="var(--accent-color)" /> Bắt đầu phiên ôn tập:
        </span>

        <div className="rvp-quick-buttons">
          <button
            type="button"
            className="rvp-quick-btn rvp-quick-btn--primary"
            disabled={launchingSession || dueCount <= 0}
            onClick={() => launchBucketSession('due')}
          >
            <CalendarClock size={15} />
            <span>Ôn tất cả thẻ đến hạn</span>
            <span className="rvp-quick-count">{dueCount}</span>
          </button>

          <button
            type="button"
            className="rvp-quick-btn rvp-quick-btn--warm"
            disabled={launchingSession || redYellowCount <= 0}
            onClick={() => launchBucketSession('red_yellow')}
          >
            <RotateCcw size={15} />
            <span>Ôn riêng thẻ Đỏ & Vàng</span>
            <span className="rvp-quick-count">{redYellowCount}</span>
          </button>

          {activeTab !== 'stats' && (
            <button
              type="button"
              className="rvp-quick-btn rvp-quick-btn--filtered"
              disabled={launchingSession || filteredItems.length === 0}
              onClick={() =>
                startSessionWithItems(
                  filteredItems,
                  `Ôn danh sách đang lọc (${filteredItems.length} thẻ)`
                )
              }
            >
              <SlidersHorizontal size={15} />
              <span>Ôn danh sách đang lọc</span>
              <span className="rvp-quick-count">{filteredItems.length}</span>
            </button>
          )}
        </div>
      </section>

      {vaultNotice && (
        <div className={`rvp-notice ${vaultNotice.type === 'error' ? 'is-error' : 'is-info'}`}>
          <span>{vaultNotice.text}</span>
          <button
            type="button"
            className="rvp-modal-close"
            onClick={() => setVaultNotice(null)}
            aria-label="Đóng thông báo"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Bucket Tabs */}
      <nav className="rvp-tabs" role="tablist" aria-label="Nhóm thẻ ôn tập">
        {TABS.map((tab) => {
          const IconComponent = tab.icon;
          const isActive = activeTab === tab.id;
          const count = tab.statKey ? Number(stats?.[tab.statKey] ?? 0) : null;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`rvp-tab ${tab.modifier || ''}${isActive ? ' is-active' : ''}`}
              onClick={() => {
                setActiveTab(tab.id);
                if (tab.id === 'red' || tab.id === 'yellow' || tab.id === 'green') {
                  setStatusFilter('all');
                }
              }}
            >
              <IconComponent size={15} />
              <span>{tab.label}</span>
              {count !== null && <span className="rvp-tab-badge">{count}</span>}
            </button>
          );
        })}
      </nav>

      {/* Stats Tab vs Card List Tabs */}
      {activeTab === 'stats' ? (
        <ReviewVaultStats
          stats={stats}
          loading={statsLoading}
          onSelectLesson={handleSelectLessonFromStats}
          onQuickStartBucket={handleQuickStartBucket}
        />
      ) : (
        <>
          {/* Filters */}
          <section className="rvp-filters" aria-label="Bộ lọc thẻ">
            <div className="rvp-filter-field">
              <label className="rvp-filter-label" htmlFor="rvp-search-input">Tìm nhanh</label>
              <div className="rvp-search-wrap">
                <Search size={15} className="rvp-search-icon" />
                <input
                  id="rvp-search-input"
                  type="text"
                  className="rvp-search-input"
                  placeholder="Kanji, Hiragana, nghĩa tiếng Việt..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="rvp-search-clear"
                    onClick={() => setSearchQuery('')}
                    aria-label="Xóa từ khóa tìm kiếm"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            <div className="rvp-filter-field">
              <label className="rvp-filter-label" htmlFor="rvp-lesson-select">Bài học</label>
              <select
                id="rvp-lesson-select"
                className="rvp-select"
                value={lessonFilter}
                onChange={(e) => setLessonFilter(e.target.value)}
              >
                <option value="">Tất cả bài học (9 Chương)</option>
                {lessonOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    Chương {opt.chapterId} - Bài {opt.lessonId}
                    {opt.title ? ` (${opt.title})` : ''}
                    {opt.learned > 0 ? ` • ${opt.learned} thẻ` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="rvp-filter-field">
              <label className="rvp-filter-label" htmlFor="rvp-status-select">Trạng thái nhớ</label>
              <select
                id="rvp-status-select"
                className="rvp-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="red">Thẻ đỏ – Chưa nhớ</option>
                <option value="yellow">Thẻ vàng – Chưa chắc</option>
                <option value="green">Thẻ xanh – Đã nhớ</option>
              </select>
            </div>

            <div className="rvp-filter-field">
              <label className="rvp-filter-label" htmlFor="rvp-type-select">Loại thẻ</label>
              <select
                id="rvp-type-select"
                className="rvp-select"
                value={cardTypeFilter}
                onChange={(e) => setCardTypeFilter(e.target.value)}
              >
                <option value="all">Tất cả loại thẻ</option>
                <option value="VOCAB">Từ vựng</option>
                <option value="KANJI">Hán tự</option>
                <option value="GRAMMAR">Ngữ pháp</option>
              </select>
            </div>
          </section>

          {/* Results Summary Bar */}
          <div className="rvp-results-meta">
            <span>
              Hiển thị <strong>{paginatedItems.length}</strong> / <strong>{filteredItems.length}</strong> thẻ phù hợp
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                className="rvp-reset-filters-btn"
                onClick={resetFilters}
              >
                <X size={13} /> Xóa bộ lọc
              </button>
            )}
          </div>

          {/* Content: Loading / Error / Empty / Card Grid */}
          {cardsLoading ? (
            <div className="rvp-skeleton-grid" aria-busy="true" aria-label="Đang tải thẻ ôn tập">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div key={idx} className="rvp-skeleton-card" />
              ))}
            </div>
          ) : cardsError ? (
            <div className="rvp-state-box">
              <div className="rvp-state-icon is-error">
                <AlertCircle size={26} />
              </div>
              <h2 className="rvp-state-title">Không thể tải dữ liệu kho ôn tập</h2>
              <p className="rvp-state-desc">{cardsError}</p>
              <div className="rvp-state-actions">
                <button type="button" className="btn btn-primary" onClick={loadVaultCards}>
                  <RefreshCw size={15} /> Thử lại
                </button>
              </div>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rvp-state-box">
              <div className="rvp-state-icon">
                <BookOpen size={26} />
              </div>
              <h2 className="rvp-state-title">
                {hasActiveFilters
                  ? 'Không có thẻ nào khớp với bộ lọc hiện tại'
                  : 'Chưa có thẻ nào trong mục này'}
              </h2>
              <p className="rvp-state-desc">
                {hasActiveFilters
                  ? 'Thử thay đổi từ khóa tìm kiếm, bài học hoặc trạng thái thẻ để xem thêm kết quả.'
                  : 'Hãy học flashcard trong lộ trình JLPT N3 và đánh giá Xanh / Vàng / Đỏ để thẻ tự động được lưu vào kho ôn tập thông minh.'}
              </p>
              <div className="rvp-state-actions">
                {hasActiveFilters && (
                  <button type="button" className="btn btn-secondary" onClick={resetFilters}>
                    <X size={15} /> Xóa bộ lọc
                  </button>
                )}
                <button type="button" className="btn btn-primary" onClick={() => navigate('/jlpt-n3')}>
                  <BookOpen size={15} /> Đi tới học JLPT N3
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="rvp-card-grid">
                {paginatedItems.map((item) => {
                  const { progress, card } = item;
                  const statusMeta = STATUS_META[progress.status] || STATUS_META.red;
                  const nextReviewText = formatNextReviewVi(progress.nextReviewAt) || 'Chưa lên lịch';
                  const typeLabel = CARD_TYPE_LABELS[progress.cardType] || 'Từ vựng';
                  const speakTarget = card.hiragana || card.kanji;

                  return (
                    <article
                      key={progress.flashcardId}
                      className={`rvp-card-item is-status-${progress.status}`}
                    >
                      <div className="rvp-card-top">
                        <div className="rvp-card-badges">
                          <span className="rvp-type-badge">{typeLabel}</span>
                          {progress.chapterId && progress.lessonId && (
                            <span className="rvp-lesson-badge">
                              Ch.{progress.chapterId} - Bài {progress.lessonId}
                            </span>
                          )}
                        </div>
                        <span className={`rvp-status-pill rvp-status-pill--${progress.status}`}>
                          <span className="rvp-status-dot" aria-hidden="true" />
                          {statusMeta.shortLabel} – {statusMeta.label}
                        </span>
                      </div>

                      <div className="rvp-card-main">
                        <h3 className="rvp-card-term">{card.kanji || card.hiragana || '—'}</h3>
                        {speakTarget && (
                          <button
                            type="button"
                            className="rvp-speak-btn"
                            title="Nghe phát âm"
                            aria-label={`Phát âm ${speakTarget}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              speakJapaneseText(speakTarget);
                            }}
                          >
                            <Volume2 size={15} />
                          </button>
                        )}
                      </div>

                      {(card.hiragana && card.hiragana !== card.kanji) || card.hanViet ? (
                        <div className="rvp-card-reading-row">
                          {card.hiragana && card.hiragana !== card.kanji && (
                            <span className="rvp-card-hiragana">{card.hiragana}</span>
                          )}
                          {card.hanViet && (
                            <span className="rvp-card-hanviet">【{card.hanViet}】</span>
                          )}
                        </div>
                      ) : null}

                      <p className="rvp-card-meaning">{card.meaning || 'Chưa có nghĩa'}</p>

                      <div className="rvp-card-meta">
                        <span className="rvp-card-meta-item" title="Thời điểm ôn tiếp theo">
                          <CalendarClock size={13} /> {nextReviewText}
                        </span>
                        <span className="rvp-card-meta-item">
                          Ôn {progress.reviewCount} lần • Đúng {progress.correctCount}
                        </span>
                      </div>

                      <div className="rvp-card-actions-row">
                        <div className="rvp-quick-status-group" role="group" aria-label="Đổi nhanh mức độ nhớ">
                          {(['green', 'yellow', 'red']).map((key) => {
                            const opt = STATUS_META[key];
                            const selected = progress.status === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                className={`rvp-quick-dot-btn is-${key}${selected ? ' is-selected' : ''}`}
                                onClick={(e) => handleQuickListRate(e, item, key)}
                                title={`Đánh dấu ${opt.shortLabel} (${opt.label})`}
                              >
                                {opt.shortLabel}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          className="rvp-card-review-btn"
                          onClick={() =>
                            startSessionWithItems(
                              filteredItems,
                              'Ôn từ danh sách đang lọc',
                              progress.flashcardId
                            )
                          }
                        >
                          <Play size={12} /> Ôn thẻ
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="rvp-pagination" role="navigation" aria-label="Phân trang thẻ">
                  <button
                    type="button"
                    className="rvp-page-btn"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={16} />
                  </button>

                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter((pageNum) => {
                      if (totalPages <= 7) return true;
                      return (
                        pageNum === 1 ||
                        pageNum === totalPages ||
                        Math.abs(pageNum - safePage) <= 1
                      );
                    })
                    .reduce((acc, pageNum, idx, arr) => {
                      if (idx > 0 && pageNum - arr[idx - 1] > 1) {
                        acc.push(`ellipsis-${pageNum}`);
                      }
                      acc.push(pageNum);
                      return acc;
                    }, [])
                    .map((entry) =>
                      typeof entry === 'string' ? (
                        <span key={entry} style={{ padding: '0 4px', color: 'var(--text-muted)' }}>
                          …
                        </span>
                      ) : (
                        <button
                          key={entry}
                          type="button"
                          className={`rvp-page-btn${entry === safePage ? ' is-active' : ''}`}
                          onClick={() => setCurrentPage(entry)}
                        >
                          {entry}
                        </button>
                      )
                    )}

                  <button
                    type="button"
                    className="rvp-page-btn"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

export default ReviewVaultPage;
