import React, { useState, useEffect } from 'react';
import { Volume2, Pencil, Check, X, Sparkles } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { vocabApi } from '../services/api';
import AiEnrichedTabbedView from './AiEnrichedTabbedView';
import { getHanViet, containsKanji } from '../utils/hanVietDict';
import '../styles/FlashcardColorStatus.css';
import { STATUS_META, normalizeColorStatus } from '../utils/flashcardProgressUtils';

const COLOR_RATING_OPTIONS = [STATUS_META.green, STATUS_META.yellow, STATUS_META.red];

const FlashcardCard = ({
  word,
  flipped,
  onFlip,
  onRateWord,
  colorStatus = null,
  onRateColor = null,
  colorRatingLoading = false,
  colorRatingFeedback = null,
  nextReviewLabel = null
}) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const isAdmin = user && (user.username === "admin" || user.role === "ADMIN" || user.roles?.includes("ADMIN") || user.roles?.includes("ROLE_ADMIN"));

  // Pre-fill Hán Việt instantly (< 0.01ms) from client dictionary if available and missing on word
  if (word && (!word.hanViet || !word.hanViet.trim()) && containsKanji(word.kanji || word.word || '')) {
    const instantHv = getHanViet(word.kanji || word.word || '');
    if (instantHv) {
      word.hanViet = instantHv;
    }
  }

  const [enriched, setEnriched] = useState(null);
  const [loadingEnrich, setLoadingEnrich] = useState(false);

  // Admin inline editing for Flashcard left column
  const [isEditingLeft, setIsEditingLeft] = useState(false);
  const [editDraft, setEditDraft] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [editSuccess, setEditSuccess] = useState(false);
  const [enrichingBasic, setEnrichingBasic] = useState(false);
  const [enrichBasicSuccess, setEnrichBasicSuccess] = useState(false);
  const [enrichingHanViet, setEnrichingHanViet] = useState(false);
  const [enrichHanVietSuccess, setEnrichHanVietSuccess] = useState(false);

  const startEdit = () => {
    setIsEditingLeft(true);
    setEditDraft({
      kanji: word.kanji || '',
      hiragana: word.hiragana || '',
      meaning: word.meaning || '',
      hanViet: word.hanViet || '',
      wordType: word.wordType || ''
    });
  };

  const cancelEdit = () => {
    setIsEditingLeft(false);
    setEditDraft({});
  };

  // CÔ LẬP NẠP THÔNG TIN GỐC: Chỉ cập nhật các trường header mà không ghi đè mất các tab rich AI khác
  const handleEnrichBasic = async () => {
    if (!word?.id || enrichingBasic) return;
    setEnrichingBasic(true);
    try {
      const updated = await vocabApi.enrichSection(word.id, 'header');
      if (updated) {
        if (updated.hanViet) word.hanViet = updated.hanViet;
        if (updated.pitchAccent) word.pitchAccent = updated.pitchAccent;
        if (updated.wordType) word.wordType = updated.wordType;
        if (updated.onReading) word.onReading = updated.onReading;
        if (updated.kunReading) word.kunReading = updated.kunReading;
        setEnriched(prev => ({
          ...(prev || {}),
          ...(updated.hanViet ? { hanViet: updated.hanViet } : {}),
          ...(updated.pitchAccent ? { pitchAccent: updated.pitchAccent } : {}),
          ...(updated.wordType ? { wordType: updated.wordType } : {}),
          ...(updated.onReading ? { onReading: updated.onReading } : {}),
          ...(updated.kunReading ? { kunReading: updated.kunReading } : {})
        }));
        setEnrichBasicSuccess(true);
        setTimeout(() => setEnrichBasicSuccess(false), 2500);
      }
    } catch (err) {
      console.error("Failed to enrich basic section:", err);
      alert("Lỗi khi AI nạp thông tin gốc: " + (err.response?.data?.message || err.message));
    } finally {
      setEnrichingBasic(false);
    }
  };

  // CÔ LẬP NẠP HÁN VIỆT: Chỉ cập nhật duy nhất hanViet, bảo toàn 100% các trường đã làm giàu khác
  const handleEnrichHanViet = async () => {
    if (!word?.id || enrichingHanViet) return;
    setEnrichingHanViet(true);
    try {
      const updated = await vocabApi.enrichSection(word.id, 'hanViet');
      if (updated && updated.hanViet) {
        word.hanViet = updated.hanViet;
        setEnriched(prev => ({
          ...(prev || {}),
          hanViet: updated.hanViet
        }));
        setEnrichHanVietSuccess(true);
        setTimeout(() => setEnrichHanVietSuccess(false), 2500);
      }
    } catch (err) {
      console.error("Failed to enrich hanViet section:", err);
      alert("Lỗi khi AI nạp Hán Việt: " + (err.response?.data?.message || err.message));
    } finally {
      setEnrichingHanViet(false);
    }
  };

  const saveEdit = async () => {
    if (!word?.id) return;
    setSavingEdit(true);
    try {
      const payload = {
        ...word,
        ...(enriched || {}),
        ...editDraft
      };
      if (payload.hanViet) {
        payload.hanViet = String(payload.hanViet).trim().toUpperCase();
      }

      const saved = await vocabApi.update(word.id, payload);
      Object.assign(word, saved);
      setEnriched(saved);
      setIsEditingLeft(false);
      setEditDraft({});
      setEditSuccess(true);
      setTimeout(() => setEditSuccess(false), 2500);
    } catch (err) {
      console.error("Failed to save flashcard edit:", err);
      alert("Lỗi khi lưu: " + (err.response?.data?.message || err.message));
    } finally {
      setSavingEdit(false);
    }
  };

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [word]);

  // Check if word already has rich AI enrichment data
  const hasRichEnrichment = (w) => {
    return w && (
      (typeof w.mnemonic === 'string' && w.mnemonic.trim().length > 0) &&
      (typeof w.usageGuide === 'string' && w.usageGuide.trim().length > 0) &&
      (typeof w.exampleSentences === 'string' && w.exampleSentences.trim().length > 0 && w.exampleSentences !== '[]' && w.exampleSentences !== 'null')
    );
  };

  useEffect(() => {
    if (!word || !word.id) {
      setLoadingEnrich(false);
      return;
    }

    if (hasRichEnrichment(word)) {
      setEnriched(word);
      return;
    }

    const isGrammarCard = word.cardType === 'GRAMMAR' || word.wordType === 'Grammar' || word.category === 'grammar' || Boolean(word.cau_truc || word.grammar);

    // Only call lazy AI enrichment when the learner actually flips the card to view the back
    if (!flipped || !word.id || isNaN(Number(word.id)) || isGrammarCard) {
      setEnriched(word);
      setLoadingEnrich(false);
      return;
    }

    // Display available word details immediately to eliminate UI flicker
    setEnriched(word);

    const targetWordId = word.id;
    let active = true;
    let pollInterval = null;

    vocabApi.enrich(targetWordId)
      .then(data => {
        if (!active || word?.id !== targetWordId || !data || data.id !== targetWordId) return;
        if (hasRichEnrichment(data)) {
          // Cache all enrichment fields on the parent word object
          word.pitchAccent = data.pitchAccent;
          word.wordType = data.wordType;
          word.mnemonic = data.mnemonic;
          word.kanjiWords = data.kanjiWords;
          word.synonyms = data.synonyms;
          word.antonyms = data.antonyms;
          word.commonMistakes = data.commonMistakes;
          word.exampleSentences = data.exampleSentences;
          word.collocations = data.collocations;
          word.conversationExamples = data.conversationExamples;
          if (data.hanViet && !word.hanViet) word.hanViet = data.hanViet;
          // Keep backward compatibility
          word.sampleSentence = data.sampleSentence;
          word.sampleReading = data.sampleReading;
          word.sampleTranslation = data.sampleTranslation;

          setEnriched(data);
          setLoadingEnrich(false);
        } else {
          // Start polling every 1.5s (max 5 attempts / 7.5s) until database is updated
          let pollAttempts = 0;
          pollInterval = setInterval(() => {
            pollAttempts++;
            if (pollAttempts >= 5) {
              if (pollInterval) clearInterval(pollInterval);
              setLoadingEnrich(false);
              return;
            }
            vocabApi.getById(targetWordId)
              .then(pollData => {
                if (!active || word?.id !== targetWordId || !pollData || pollData.id !== targetWordId) return;
                if (hasRichEnrichment(pollData) || pollData.isEnriching === false) {
                  word.pitchAccent = pollData.pitchAccent;
                  word.wordType = pollData.wordType;
                  word.mnemonic = pollData.mnemonic;
                  word.kanjiWords = pollData.kanjiWords;
                  word.synonyms = pollData.synonyms;
                  word.antonyms = pollData.antonyms;
                  word.commonMistakes = pollData.commonMistakes;
                  word.exampleSentences = pollData.exampleSentences;
                  word.collocations = pollData.collocations;
                  word.conversationExamples = pollData.conversationExamples;
                  if (pollData.hanViet && !word.hanViet) word.hanViet = pollData.hanViet;
                  word.sampleSentence = pollData.sampleSentence;
                  word.sampleReading = pollData.sampleReading;
                  word.sampleTranslation = pollData.sampleTranslation;

                  setEnriched(pollData);
                  setLoadingEnrich(false);
                  if (pollInterval) clearInterval(pollInterval);
                }
              })
              .catch(err => {
                console.error("Failed to poll vocabulary details:", err);
                if (pollInterval) clearInterval(pollInterval);
                setLoadingEnrich(false);
              });
          }, 1500);
        }
      })
      .catch(err => {
        console.error("Failed to lazy load enrichment details:", err);
        if (active) {
          setLoadingEnrich(false);
        }
      });

    return () => {
      active = false;
      if (pollInterval) clearInterval(pollInterval);
    };
  }, [word?.id, flipped]);

  // Auto pronounce word when flashcard is flipped to back side
  useEffect(() => {
    if (flipped && word) {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;
      const textToSpeak = word.hiragana || word.kanji || word.word || word.cau_truc || word.grammar || '';
      if (!textToSpeak) return;

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(textToSpeak);
        utterance.lang = 'ja-JP';
        utterance.rate = 0.95;
        utterance.pitch = 1;
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        console.error("Auto-speech synthesis error:", err);
      }
    }
  }, [flipped, word?.id, word?.kanji, word?.hiragana, word?.word, word?.cau_truc, word?.grammar]);

  const handleFlip = () => {
    if (onFlip) {
      onFlip();
    }
  };

  const handleSpeak = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (typeof window === 'undefined' || !window.speechSynthesis) return;

    const textToSpeak = word?.hiragana || word?.kanji || word?.word || word?.cau_truc || word?.grammar || '';
    if (!textToSpeak) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.lang = 'ja-JP';
    utterance.rate = 0.95;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  };

  if (!word) return null;

  const getGlowColor = (level) => {
    if (!level) return 'rgba(0, 0, 0, 0.08)';
    const l = level.toUpperCase();
    if (l.includes('N1')) return 'rgba(139, 92, 246, 0.4)';
    if (l.includes('N2')) return 'rgba(239, 68, 68, 0.4)';
    if (l.includes('N3')) return 'rgba(245, 158, 11, 0.4)';
    if (l.includes('N4')) return 'rgba(16, 185, 129, 0.4)';
    if (l.includes('N5')) return 'rgba(59, 130, 246, 0.4)';
    return 'rgba(0, 0, 0, 0.08)';
  };
  
  const cardGlowStyle = {
    boxShadow: `0 12px 40px ${getGlowColor(word?.level)}`
  };

  const normalizedColorStatus = normalizeColorStatus(colorStatus);
  const activeStatusMeta = normalizedColorStatus ? STATUS_META[normalizedColorStatus] : null;
  const showColorBadge = Boolean(activeStatusMeta || onRateColor);

  const parsedFeedback = (() => {
    if (!colorRatingFeedback) return null;
    if (typeof colorRatingFeedback === 'string') {
      const msg = colorRatingFeedback.trim();
      if (!msg) return null;
      const isErr = msg.toLowerCase().includes('lỗi') || msg.toLowerCase().includes('error');
      return { type: isErr ? 'error' : 'success', message: msg };
    }
    if (typeof colorRatingFeedback === 'object') {
      const msg = colorRatingFeedback.message || colorRatingFeedback.text || '';
      if (!msg) return null;
      const rawType = colorRatingFeedback.type || colorRatingFeedback.status;
      return { type: rawType === 'error' ? 'error' : 'success', message: msg };
    }
    return null;
  })();

  const handleRateColorClick = (e, statusKey) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (colorRatingLoading || !onRateColor) return;
    onRateColor(statusKey);
  };

  const renderStatusBadge = () => {
    if (!showColorBadge) return null;
    const badgeClass = activeStatusMeta
      ? `fc-status-badge fc-status-${activeStatusMeta.key}`
      : 'fc-status-badge fc-status-none';
    const badgeLabel = activeStatusMeta ? activeStatusMeta.label : 'Chưa đánh giá';
    const badgeTitle = activeStatusMeta
      ? (nextReviewLabel ? `${activeStatusMeta.label} • ${nextReviewLabel}` : activeStatusMeta.hint)
      : 'Chưa đánh giá';

    return (
      <span className={badgeClass} title={badgeTitle}>
        <span className="fc-status-dot" aria-hidden="true" />
        <span>{badgeLabel}</span>
      </span>
    );
  };

  const renderColorRatingControls = (isFront = false) => {
    if (!onRateColor) return null;

    return (
      <div
        className={`fc-color-rating-wrap${isFront ? ' is-front' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="fc-color-rating-bar"
          role="group"
          aria-label="Đánh giá mức độ ghi nhớ"
        >
          {COLOR_RATING_OPTIONS.map((option) => {
            const isSelected = normalizedColorStatus === option.key;
            return (
              <button
                type="button"
                key={option.key}
                className={`fc-rate-btn fc-rate-${option.key}${isSelected ? ' is-selected' : ''}${colorRatingLoading ? ' is-loading' : ''}`}
                onClick={(e) => handleRateColorClick(e, option.key)}
                disabled={colorRatingLoading}
                title={option.hint}
                aria-pressed={isSelected}
              >
                <span className="fc-rate-btn-top">
                  {colorRatingLoading ? (
                    <span className="fc-btn-spinner" aria-hidden="true" />
                  ) : (
                    <span className="fc-rate-dot" aria-hidden="true" />
                  )}
                  <span>{option.shortLabel}</span>
                </span>
                <span className="fc-rate-btn-sub">
                  {colorRatingLoading ? 'Đang lưu...' : option.label}
                </span>
              </button>
            );
          })}
        </div>
        <div className="fc-rating-feedback-slot" aria-live="polite">
          {parsedFeedback && (
            <div className={`fc-rating-feedback ${parsedFeedback.type === 'error' ? 'is-error' : 'is-success'}`}>
              {parsedFeedback.message}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flashcard-container" onClick={handleFlip}>
      <div className={`flashcard ${flipped ? 'is-flipped' : ''}`}>
        
        {/* Front side (Japanese) */}
        <div className="flashcard-face flashcard-front" style={{ ...cardGlowStyle, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '24px 20px 20px 20px' }}>
          {/* Top header bar */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', width: '100%', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="level-badge">{word.level}</span>
              <span className="level-badge" style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)', backgroundColor: 'transparent' }}>
                {t.card.clickToFlip}
              </span>
              {renderStatusBadge()}
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSpeak}
              style={{ padding: '6px 12px', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Volume2 size={16} /> {t.card.pronounce}
            </button>
          </div>

          {/* Main Japanese Word Display */}
          <div style={{ marginTop: 'auto', marginBottom: 'auto', textAlign: 'center', width: '100%', padding: '0 8px' }}>
            {word.kanji ? (
              <h2 className="jp-text" style={{ fontSize: 'clamp(2.4rem, 10vw, 4.2rem)', marginBottom: '0.5rem', color: 'var(--text-primary)', transition: 'font-size 0.2s', wordBreak: 'break-word', lineHeight: 1.15 }}>
                {word.kanji}
              </h2>
            ) : (
              <p className="jp-text" style={{ fontSize: 'clamp(2rem, 8vw, 3.6rem)', color: 'var(--text-primary)', transition: 'font-size 0.2s', wordBreak: 'break-word', lineHeight: 1.15 }}>
                {word.hiragana}
              </p>
            )}
          </div>
          
          {/* Difficulty Rate Buttons directly on Front Side */}
          {onRateWord && (() => {
            const proj = word.projections || { AGAIN: 0, HARD: 0, GOOD: 1, EASY: 5 };
            return (
              <div style={{ display: 'flex', gap: '6px', width: '100%', maxWidth: '500px', justifyContent: 'center', marginTop: 'auto' }} onClick={e => e.stopPropagation()}>
                <button className="glass-pill-btn glass-pill-forgot" onClick={() => onRateWord(1)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, padding: '8px 2px' }}>
                  <span style={{fontSize: '0.7rem', opacity: 0.8}}>{proj.AGAIN === 0 ? '<10m' : proj.AGAIN + 'd'}</span>
                  <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>Forgot</span>
                </button>
                <button className="glass-pill-btn glass-pill-hard" onClick={() => onRateWord(2)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, padding: '8px 2px' }}>
                  <span style={{fontSize: '0.7rem', opacity: 0.8}}>{proj.HARD === 0 ? '<10m' : proj.HARD + 'd'}</span>
                  <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>Hard</span>
                </button>
                <button className="glass-pill-btn glass-pill-good" onClick={() => onRateWord(3)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, padding: '8px 2px' }}>
                  <span style={{fontSize: '0.7rem', opacity: 0.8}}>{proj.GOOD === 0 ? '<10m' : proj.GOOD + 'd'}</span>
                  <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>Good</span>
                </button>
                <button className="glass-pill-btn glass-pill-easy" onClick={() => onRateWord(4)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, padding: '8px 2px' }}>
                  <span style={{fontSize: '0.7rem', opacity: 0.8}}>{proj.EASY === 0 ? '<10m' : proj.EASY + 'd'}</span>
                  <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>Easy</span>
                </button>
              </div>
            );
          })()}

          {!onRateWord && onRateColor && renderColorRatingControls(true)}
        </div>

        {/* Back side (Meaning) */}
        <div className="flashcard-face flashcard-back" style={{ padding: 0, ...cardGlowStyle }}>
          <div className="flashcard-back-content">
            
            {/* Left Column: Basic word information and Rate buttons */}
            <div className="flashcard-back-left" style={{ position: 'relative' }}>
              {/* Admin Edit & AI Enrich buttons in top left */}
              {isAdmin && (
                <div style={{ position: 'absolute', top: '12px', left: '12px', zIndex: 3, display: 'inline-flex', gap: '6px', alignItems: 'center' }} onClick={e => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={handleEnrichBasic}
                    disabled={enrichingBasic || enrichingHanViet}
                    title="Admin: Dùng DeepSeek AI nạp lại thông tin gốc (Hán Việt, Hiragana, Từ loại, Âm On/Kun)"
                    style={{
                      background: enrichBasicSuccess ? 'rgba(16, 185, 129, 0.15)' : enrichingBasic ? 'rgba(245, 158, 11, 0.15)' : 'rgba(245, 158, 11, 0.1)',
                      border: `1px solid ${enrichBasicSuccess ? '#10b981' : enrichingBasic ? '#f59e0b' : 'rgba(245, 158, 11, 0.3)'}`,
                      borderRadius: '5px',
                      color: enrichBasicSuccess ? '#10b981' : '#f59e0b',
                      padding: '3px 8px',
                      fontSize: '0.72rem',
                      cursor: (enrichingBasic || enrichingHanViet) ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontWeight: 600,
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <Sparkles size={11} style={{ animation: enrichingBasic ? 'spin 1s linear infinite' : 'none' }} />
                    {enrichBasicSuccess ? 'Đã nạp!' : enrichingBasic ? 'Đang nạp...' : 'AI nạp gốc'}
                  </button>
                  <button
                    type="button"
                    onClick={handleEnrichHanViet}
                    disabled={enrichingBasic || enrichingHanViet}
                    title="Admin: Dùng DeepSeek AI nạp lại riêng âm Hán Việt"
                    style={{
                      background: enrichHanVietSuccess ? 'rgba(16, 185, 129, 0.15)' : enrichingHanViet ? 'rgba(245, 158, 11, 0.15)' : 'rgba(245, 158, 11, 0.1)',
                      border: `1px solid ${enrichHanVietSuccess ? '#10b981' : enrichingHanViet ? '#f59e0b' : 'rgba(245, 158, 11, 0.3)'}`,
                      borderRadius: '5px',
                      color: enrichHanVietSuccess ? '#10b981' : '#f59e0b',
                      padding: '3px 8px',
                      fontSize: '0.72rem',
                      cursor: (enrichingBasic || enrichingHanViet) ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontWeight: 600,
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <Sparkles size={11} style={{ animation: enrichingHanViet ? 'spin 1s linear infinite' : 'none' }} />
                    {enrichHanVietSuccess ? 'Đã nạp!' : enrichingHanViet ? 'Đang nạp...' : 'AI Hán Việt'}
                  </button>
                  <button
                    type="button"
                    onClick={startEdit}
                    style={{
                      background: editSuccess ? 'rgba(16, 185, 129, 0.15)' : 'rgba(37,99,235,0.1)',
                      border: `1px solid ${editSuccess ? '#10b981' : 'rgba(37,99,235,0.25)'}`,
                      borderRadius: '5px',
                      color: editSuccess ? '#10b981' : 'var(--accent-color)',
                      padding: '3px 8px',
                      fontSize: '0.72rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontWeight: 600
                    }}
                  >
                    {editSuccess ? <><Check size={11} /> Đã lưu</> : <><Pencil size={11} /> Sửa</>}
                  </button>
                </div>
              )}

              {showColorBadge && (
                <div
                  className={`fc-back-status-header${isAdmin ? ' has-admin-bar' : ''}`}
                  onClick={e => e.stopPropagation()}
                >
                  {renderStatusBadge()}
                  {nextReviewLabel && (
                    <span className="fc-next-review-meta">Ôn tiếp: {nextReviewLabel}</span>
                  )}
                </div>
              )}

              {isEditingLeft ? (
                <div style={{ padding: '16px', background: 'var(--surface-color)', borderRadius: '12px', border: '1px solid var(--accent-color)', textAlign: 'left', width: '90%', margin: 'auto' }} onClick={e => e.stopPropagation()}>
                  <div style={{ marginBottom: '8px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Từ Kanji</label>
                    <input 
                      type="text" 
                      value={editDraft.kanji || ''} 
                      onChange={(e) => setEditDraft(prev => ({ ...prev, kanji: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '5px', border: '1px solid var(--border-color)', background: 'var(--surface-hover)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div style={{ marginBottom: '8px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Cách đọc Hiragana</label>
                    <input 
                      type="text" 
                      value={editDraft.hiragana || ''} 
                      onChange={(e) => setEditDraft(prev => ({ ...prev, hiragana: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '5px', border: '1px solid var(--border-color)', background: 'var(--surface-hover)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div style={{ marginBottom: '8px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Ý nghĩa</label>
                    <input 
                      type="text" 
                      value={editDraft.meaning || ''} 
                      onChange={(e) => setEditDraft(prev => ({ ...prev, meaning: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '5px', border: '1px solid var(--border-color)', background: 'var(--surface-hover)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div style={{ marginBottom: '8px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Hán Việt (VIẾT HOA)</label>
                    <input 
                      type="text" 
                      value={editDraft.hanViet || ''} 
                      onChange={(e) => setEditDraft(prev => ({ ...prev, hanViet: e.target.value.toUpperCase() }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '5px', border: '1px solid var(--border-color)', background: 'var(--surface-hover)', color: 'var(--text-primary)', fontSize: '0.85rem', textTransform: 'uppercase' }}
                    />
                  </div>
                  <div style={{ marginBottom: '10px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Từ loại</label>
                    <input 
                      type="text" 
                      value={editDraft.wordType || ''} 
                      onChange={(e) => setEditDraft(prev => ({ ...prev, wordType: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '5px', border: '1px solid var(--border-color)', background: 'var(--surface-hover)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                    <button type="button" onClick={cancelEdit} disabled={savingEdit} style={{ padding: '4px 10px', borderRadius: '5px', border: '1px solid var(--border-color)', background: 'var(--surface-color)', color: 'var(--text-secondary)', fontSize: '0.78rem', cursor: 'pointer' }}>Hủy</button>
                    <button type="button" onClick={saveEdit} disabled={savingEdit} style={{ padding: '4px 12px', borderRadius: '5px', border: 'none', background: 'var(--accent-color)', color: 'white', fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer' }}>{savingEdit ? 'Đang lưu...' : 'Lưu'}</button>
                  </div>
                </div>
              ) : (
                <div style={{ textAlign: 'center', marginTop: 'auto', marginBottom: 'auto', padding: '0 8px' }}>
                  {word.kanji && word.hiragana && (
                    <h2 className="jp-text" style={{ fontSize: 'clamp(1.4rem, 5.5vw, 2.2rem)', marginBottom: '0.4rem', color: 'var(--accent-color)', wordBreak: 'break-word', lineHeight: 1.2 }}>
                      {word.hiragana}
                    </h2>
                  )}
                  
                  <h3 style={{ fontSize: 'clamp(1.15rem, 4.5vw, 1.8rem)', marginBottom: '0.4rem', color: 'var(--success-color)', wordBreak: 'break-word', lineHeight: 1.3 }}>
                    {word.meaning || "N/A"}
                  </h3>
                  
                  {word.hanViet ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', marginBottom: '0.6rem' }}>
                      <span style={{ fontSize: '1.15rem', color: 'var(--text-secondary)' }}>
                        【{word.hanViet}】
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleEnrichHanViet(); }}
                          disabled={enrichingHanViet}
                          title="Admin: Dùng DeepSeek AI nạp lại Hán Việt"
                          style={{
                            background: enrichHanVietSuccess ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.1)',
                            border: `1px solid ${enrichHanVietSuccess ? '#10b981' : 'rgba(245, 158, 11, 0.3)'}`,
                            borderRadius: '4px',
                            color: enrichHanVietSuccess ? '#10b981' : '#f59e0b',
                            padding: '2px 6px',
                            fontSize: '0.7rem',
                            cursor: enrichingHanViet ? 'not-allowed' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            fontWeight: 600
                          }}
                        >
                          <Sparkles size={10} style={{ animation: enrichingHanViet ? 'spin 1s linear infinite' : 'none' }} />
                          {enrichHanVietSuccess ? 'Đã nạp!' : enrichingHanViet ? 'Đang nạp...' : 'AI nạp'}
                        </button>
                      )}
                    </div>
                  ) : isAdmin ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', marginBottom: '0.8rem' }}>
                      <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        Hán Việt: (Chưa có)
                      </span>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); handleEnrichHanViet(); }}
                        disabled={enrichingHanViet}
                        title="Admin: Dùng DeepSeek AI nạp Hán Việt"
                        style={{
                          background: enrichHanVietSuccess ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.1)',
                          border: `1px solid ${enrichHanVietSuccess ? '#10b981' : 'rgba(245, 158, 11, 0.3)'}`,
                          borderRadius: '4px',
                          color: enrichHanVietSuccess ? '#10b981' : '#f59e0b',
                          padding: '2px 6px',
                          fontSize: '0.7rem',
                          cursor: enrichingHanViet ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px',
                          fontWeight: 600
                        }}
                      >
                        <Sparkles size={10} style={{ animation: enrichingHanViet ? 'spin 1s linear infinite' : 'none' }} />
                        {enrichHanVietSuccess ? 'Đã nạp!' : enrichingHanViet ? 'Đang nạp...' : 'AI nạp Hán Việt'}
                      </button>
                    </div>
                  ) : null}
                  
                  {word.wordType && (
                    <span style={{ 
                      display: 'inline-block',
                      padding: '4px 12px', 
                      backgroundColor: 'var(--surface-hover)', 
                      borderRadius: '4px',
                      color: 'var(--text-secondary)',
                      fontSize: '0.85rem',
                      marginBottom: '8px'
                    }}>
                      {word.wordType}
                    </span>
                  )}

                  {/* Related words list for Kanji */}
                  {word.tu_vung && Array.isArray(word.tu_vung) && word.tu_vung.length > 0 && (
                    <div style={{ marginTop: '8px', width: '100%', textAlign: 'left', padding: '8px', background: 'var(--surface-hover)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                      <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Từ vựng chứa chữ Hán:</span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                        {word.tu_vung.map((tv, idx) => (
                          <span key={idx} style={{ fontSize: '0.76rem', background: 'var(--surface-color)', padding: '2px 6px', borderRadius: '4px', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}>
                            {tv}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Sample sentence for Vocab / Grammar */}
                  {word.sampleSentence && !word.tu_vung && (
                    <div style={{ marginTop: '8px', width: '100%', textAlign: 'left', padding: '8px', background: 'var(--surface-hover)', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '0.8rem', color: 'var(--text-primary)' }}>
                      <span style={{ fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '2px' }}>Ví dụ:</span>
                      {typeof word.sampleSentence === 'string' ? (
                        word.sampleSentence
                      ) : typeof word.sampleSentence === 'object' && word.sampleSentence !== null ? (
                        <div>
                          <div className="font-jp" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {word.sampleSentence.ja || word.sampleSentence.jp || word.sampleSentence.text || ''}
                            {word.sampleSentence.reading ? ` (${word.sampleSentence.reading})` : ''}
                          </div>
                          {(word.sampleSentence.vi || word.sampleSentence.vn || word.sampleSentence.meaning) && (
                            <div style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '2px' }}>
                              👉 {word.sampleSentence.vi || word.sampleSentence.vn || word.sampleSentence.meaning}
                            </div>
                          )}
                        </div>
                      ) : (
                        String(word.sampleSentence)
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Rate buttons for logged-in user in flashcard mode */}
              {onRateWord && (() => {
                // Fallback default FSRS projections for NEW cards (when studying in Daily Study mode)
                const proj = word.projections || { AGAIN: 0, HARD: 0, GOOD: 1, EASY: 5 };
                return (
                  <div style={{ display: 'flex', gap: '6px', width: '100%', justifyContent: 'center', marginTop: '16px' }} onClick={e => e.stopPropagation()}>
                    <button className="glass-pill-btn glass-pill-forgot" onClick={() => onRateWord(1)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', padding: '8px 2px' }}>
                      <span style={{fontSize: '0.7rem', opacity: 0.7}}>{proj.AGAIN === 0 ? '<10m' : proj.AGAIN + 'd'}</span>
                      <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>Forgot</span>
                    </button>
                    <button className="glass-pill-btn glass-pill-hard" onClick={() => onRateWord(2)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', padding: '8px 2px' }}>
                      <span style={{fontSize: '0.7rem', opacity: 0.7}}>{proj.HARD === 0 ? '<10m' : proj.HARD + 'd'}</span>
                      <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>Hard</span>
                    </button>
                    <button className="glass-pill-btn glass-pill-good" onClick={() => onRateWord(3)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', padding: '8px 2px' }}>
                      <span style={{fontSize: '0.7rem', opacity: 0.7}}>{proj.GOOD === 0 ? '<10m' : proj.GOOD + 'd'}</span>
                      <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>Good</span>
                    </button>
                    <button className="glass-pill-btn glass-pill-easy" onClick={() => onRateWord(4)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', padding: '8px 2px' }}>
                      <span style={{fontSize: '0.7rem', opacity: 0.7}}>{proj.EASY === 0 ? '<10m' : proj.EASY + 'd'}</span>
                      <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>Easy</span>
                    </button>
                  </div>
                );
              })()}

              {onRateColor && renderColorRatingControls(false)}
            </div>

            {/* Right Column: AI Rich Data Section */}
            <div className="flashcard-back-right hide-scrollbar" style={{ overflowY: 'auto', flex: 1, minWidth: 0 }} onClick={e => e.stopPropagation()}>
              {loadingEnrich && (
                <div style={{ 
                  color: 'var(--accent-color)', 
                  fontSize: '0.78rem', 
                  padding: '6px 12px',
                  backgroundColor: 'rgba(239, 68, 68, 0.08)',
                  borderRadius: '6px',
                  textAlign: 'center',
                  marginBottom: '8px',
                  fontWeight: '600'
                }}>
                  ✨ Đang tự động gọi DeepSeek AI làm giàu dữ liệu (mẹo nhớ, ngữ cảnh, ví dụ)...
                </div>
              )}

              <AiEnrichedTabbedView data={enriched || word} />
            </div>

          </div>
        </div>

      </div>
    </div>
  );
};

export default FlashcardCard;
