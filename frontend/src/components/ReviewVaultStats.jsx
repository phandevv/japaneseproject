import React from 'react';
import {
  Layers,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  CalendarClock,
  Flame,
  BookOpen,
  Play,
  BarChart3,
  Calendar
} from 'lucide-react';
import { getVietnamTodayRange } from '../utils/reviewSessionScheduler';
import '../styles/ReviewVaultStats.css';

function formatPercent(count, total) {
  if (!total || count <= 0) return '0%';
  const raw = (count / total) * 100;
  if (raw > 0 && raw < 1) return '<1%';
  return `${Math.round(raw)}%`;
}

function getExactWidthPercent(count, total) {
  if (!total || count <= 0) return 0;
  return (count / total) * 100;
}

const ReviewVaultStats = ({
  stats,
  loading = false,
  onSelectLesson = null,
  onQuickStartBucket = null
}) => {
  const todayLabel = getVietnamTodayRange();

  if (loading && !stats) {
    return (
      <div className="rv-stats-container" aria-busy="true" aria-label="Đang tải thống kê ôn tập">
        <div className="rv-stats-kpi-grid">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div key={idx} className="rv-skeleton rv-skeleton-kpi" />
          ))}
        </div>
        <div className="rv-skeleton rv-skeleton-chart" />
        <div className="rv-stats-lessons-card">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="rv-skeleton rv-skeleton-row" />
          ))}
        </div>
      </div>
    );
  }

  const totalLearned = Number(stats?.totalLearned ?? 0);
  const greenCount = Number(stats?.greenCount ?? 0);
  const yellowCount = Number(stats?.yellowCount ?? 0);
  const redCount = Number(stats?.redCount ?? 0);
  const dueTodayCount = Number(stats?.dueTodayCount ?? 0);
  const reviewedTodayCount = Number(stats?.reviewedTodayCount ?? 0);
  const lessonStats = Array.isArray(stats?.lessonStats) ? stats.lessonStats : [];

  const classifiedTotal = greenCount + yellowCount + redCount;
  const hasAnyData =
    Boolean(stats) &&
    (totalLearned > 0 || classifiedTotal > 0 || lessonStats.length > 0);

  if (!hasAnyData) {
    return (
      <div className="rv-stats-container">
        <div className="rv-stats-header-row">
          <h2 className="rv-stats-section-title">
            <BarChart3 size={18} /> Thống kê Kho Ôn Tập (SRS)
          </h2>
          <span className="rv-stats-date-pill">
            <Calendar size={14} /> Hôm nay: {todayLabel}
          </span>
        </div>

        <div className="rv-stats-empty">
          <div className="rv-stats-empty-icon">
            <Layers size={24} />
          </div>
          <h3 className="rv-stats-empty-title">Chưa có thẻ nào trong kho ôn tập</h3>
          <p className="rv-stats-empty-desc">
            Hãy học và tự đánh giá mức độ nhớ (Xanh / Vàng / Đỏ) trên các flashcard để hệ thống tự động lập lịch lặp lại ngắt quãng cho bạn.
          </p>
        </div>
      </div>
    );
  }

  const ringRadius = 56;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const greenArc = classifiedTotal > 0 ? (greenCount / classifiedTotal) * ringCircumference : 0;
  const yellowArc = classifiedTotal > 0 ? (yellowCount / classifiedTotal) * ringCircumference : 0;
  const redArc = classifiedTotal > 0 ? (redCount / classifiedTotal) * ringCircumference : 0;

  const greenWidthPct = getExactWidthPercent(greenCount, classifiedTotal);
  const yellowWidthPct = getExactWidthPercent(yellowCount, classifiedTotal);
  const redWidthPct = getExactWidthPercent(redCount, classifiedTotal);

  const kpiCards = [
    {
      key: 'total',
      label: 'Tổng số thẻ đã học',
      value: totalLearned,
      sub: 'Trong kho cá nhân',
      modifier: '',
      icon: Layers
    },
    {
      key: 'green',
      label: 'Thẻ Xanh – Đã nhớ',
      value: greenCount,
      sub: `${formatPercent(greenCount, classifiedTotal)} tổng thẻ`,
      modifier: 'rv-kpi-card--green',
      icon: CheckCircle2
    },
    {
      key: 'yellow',
      label: 'Thẻ Vàng – Chưa chắc',
      value: yellowCount,
      sub: `${formatPercent(yellowCount, classifiedTotal)} tổng thẻ`,
      modifier: 'rv-kpi-card--yellow',
      icon: AlertTriangle
    },
    {
      key: 'red',
      label: 'Thẻ Đỏ – Chưa nhớ',
      value: redCount,
      sub: `${formatPercent(redCount, classifiedTotal)} tổng thẻ`,
      modifier: 'rv-kpi-card--red',
      icon: RotateCcw
    },
    {
      key: 'due',
      label: 'Thẻ đến hạn hôm nay',
      value: dueTodayCount,
      sub: 'Cần ôn tập ngay',
      modifier: 'rv-kpi-card--due',
      icon: CalendarClock
    },
    {
      key: 'reviewed',
      label: 'Đã ôn hôm nay',
      value: reviewedTodayCount,
      sub: `Ngày ${todayLabel}`,
      modifier: 'rv-kpi-card--reviewed',
      icon: Flame
    }
  ];

  const quickBuckets = [
    {
      id: 'due',
      label: 'Đến hạn hôm nay',
      count: dueTodayCount,
      className: 'rv-quick-pill--due'
    },
    {
      id: 'red_yellow',
      label: 'Đỏ + Vàng',
      count: redCount + yellowCount,
      className: 'rv-quick-pill--red-yellow'
    },
    {
      id: 'red',
      label: 'Thẻ Đỏ',
      count: redCount,
      className: 'rv-quick-pill--red'
    },
    {
      id: 'yellow',
      label: 'Thẻ Vàng',
      count: yellowCount,
      className: 'rv-quick-pill--yellow'
    },
    {
      id: 'green',
      label: 'Thẻ Xanh',
      count: greenCount,
      className: 'rv-quick-pill--green'
    }
  ];

  return (
    <div className="rv-stats-container">
      <div className="rv-stats-header-row">
        <h2 className="rv-stats-section-title">
          <BarChart3 size={18} /> Thống kê Kho Ôn Tập (SRS)
        </h2>
        <span className="rv-stats-date-pill">
          <Calendar size={14} /> Hôm nay (VN): {todayLabel}
        </span>
      </div>

      {/* 1. Summary KPI Cards */}
      <div className="rv-stats-kpi-grid">
        {kpiCards.map((card) => {
          const IconComponent = card.icon;
          return (
            <div key={card.key} className={`rv-kpi-card ${card.modifier}`}>
              <div className="rv-kpi-top">
                <span className="rv-kpi-label">{card.label}</span>
                <span className="rv-kpi-icon">
                  <IconComponent size={16} />
                </span>
              </div>
              <div className="rv-kpi-value">{card.value}</div>
              <div className="rv-kpi-sub">{card.sub}</div>
            </div>
          );
        })}
      </div>

      {/* 2. Visual Distribution Bar & Retention Donut Chart */}
      <div className="rv-stats-chart-card">
        <div className="rv-chart-layout">
          <div className="rv-donut-wrapper">
            <svg
              className="rv-donut-svg"
              viewBox="0 0 144 144"
              role="img"
              aria-label={`Tỉ lệ ghi nhớ: Xanh ${formatPercent(greenCount, classifiedTotal)}, Vàng ${formatPercent(yellowCount, classifiedTotal)}, Đỏ ${formatPercent(redCount, classifiedTotal)}`}
            >
              <circle className="rv-donut-track" cx="72" cy="72" r={ringRadius} />
              {greenArc > 0 && (
                <circle
                  className="rv-donut-segment rv-donut-segment--green"
                  cx="72"
                  cy="72"
                  r={ringRadius}
                  strokeDasharray={`${greenArc} ${ringCircumference}`}
                  strokeDashoffset={0}
                />
              )}
              {yellowArc > 0 && (
                <circle
                  className="rv-donut-segment rv-donut-segment--yellow"
                  cx="72"
                  cy="72"
                  r={ringRadius}
                  strokeDasharray={`${yellowArc} ${ringCircumference}`}
                  strokeDashoffset={-greenArc}
                />
              )}
              {redArc > 0 && (
                <circle
                  className="rv-donut-segment rv-donut-segment--red"
                  cx="72"
                  cy="72"
                  r={ringRadius}
                  strokeDasharray={`${redArc} ${ringCircumference}`}
                  strokeDashoffset={-(greenArc + yellowArc)}
                />
              )}
            </svg>
            <div className="rv-donut-center">
              <span className="rv-donut-percent">{formatPercent(greenCount, classifiedTotal)}</span>
              <span className="rv-donut-caption">Đã nhớ</span>
              <span className="rv-donut-total">{classifiedTotal} thẻ</span>
            </div>
          </div>

          <div className="rv-distribution-details">
            <div className="rv-stacked-bar-wrap">
              <div className="rv-stacked-bar-label">
                <span>Phân bổ mức độ ghi nhớ</span>
                <span>{classifiedTotal} thẻ đã phân loại</span>
              </div>
              <div className="rv-stacked-bar" aria-label="Biểu đồ phân bổ Xanh Vàng Đỏ">
                {greenWidthPct > 0 && (
                  <div
                    className="rv-stacked-segment rv-stacked-segment--green"
                    style={{ width: `${greenWidthPct}%` }}
                    title={`Xanh (Đã nhớ): ${greenCount} thẻ (${formatPercent(greenCount, classifiedTotal)})`}
                  />
                )}
                {yellowWidthPct > 0 && (
                  <div
                    className="rv-stacked-segment rv-stacked-segment--yellow"
                    style={{ width: `${yellowWidthPct}%` }}
                    title={`Vàng (Chưa chắc): ${yellowCount} thẻ (${formatPercent(yellowCount, classifiedTotal)})`}
                  />
                )}
                {redWidthPct > 0 && (
                  <div
                    className="rv-stacked-segment rv-stacked-segment--red"
                    style={{ width: `${redWidthPct}%` }}
                    title={`Đỏ (Chưa nhớ): ${redCount} thẻ (${formatPercent(redCount, classifiedTotal)})`}
                  />
                )}
              </div>
            </div>

            <div className="rv-legend-row">
              <div className="rv-legend-item">
                <span className="rv-legend-dot rv-legend-dot--green" />
                <span>
                  Xanh – Đã nhớ: <strong>{greenCount}</strong> ({formatPercent(greenCount, classifiedTotal)})
                </span>
              </div>
              <div className="rv-legend-item">
                <span className="rv-legend-dot rv-legend-dot--yellow" />
                <span>
                  Vàng – Chưa chắc: <strong>{yellowCount}</strong> ({formatPercent(yellowCount, classifiedTotal)})
                </span>
              </div>
              <div className="rv-legend-item">
                <span className="rv-legend-dot rv-legend-dot--red" />
                <span>
                  Đỏ – Chưa nhớ: <strong>{redCount}</strong> ({formatPercent(redCount, classifiedTotal)})
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Clickable Quick-Action Pills */}
        <div className="rv-quick-actions">
          <span className="rv-quick-actions-label">Ôn nhanh theo nhóm:</span>
          {quickBuckets.map((bucket) => (
            <button
              key={bucket.id}
              type="button"
              className={`rv-quick-pill ${bucket.className}`}
              disabled={!onQuickStartBucket || bucket.count <= 0}
              onClick={() => onQuickStartBucket && onQuickStartBucket(bucket.id)}
              title={
                bucket.count <= 0
                  ? 'Không có thẻ trong nhóm này'
                  : `Bắt đầu ôn ${bucket.count} thẻ (${bucket.label})`
              }
            >
              <Play size={12} />
              <span>{bucket.label}</span>
              <span className="rv-quick-pill-count">{bucket.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 3. Lesson Progress Breakdown */}
      <div className="rv-stats-lessons-card">
        <div className="rv-lessons-header">
          <h3 className="rv-stats-section-title">
            <BookOpen size={17} /> Tiến độ theo từng bài học
          </h3>
          <span className="rv-lessons-count-badge">{lessonStats.length} bài học</span>
        </div>

        {lessonStats.length === 0 ? (
          <div className="rv-stats-empty" style={{ padding: '24px 16px' }}>
            <p className="rv-stats-empty-desc">
              Chưa có thống kê chi tiết theo từng bài học.
            </p>
          </div>
        ) : (
          <div className="rv-lessons-list">
            {lessonStats.map((lesson, idx) => {
              const chapterId = lesson.chapterId ?? lesson.chapter ?? '?';
              const lessonId = lesson.lessonId ?? lesson.lesson ?? '?';
              const lGreen = Number(lesson.greenCount ?? 0);
              const lYellow = Number(lesson.yellowCount ?? 0);
              const lRed = Number(lesson.redCount ?? 0);
              const lLearned = Number(
                lesson.totalLearned ?? lesson.learnedCount ?? lGreen + lYellow + lRed
              );
              const lTotalCards = Number(lesson.totalCards ?? lesson.cardCount ?? lesson.total ?? lLearned);
              const lDue = Number(lesson.dueCount ?? lesson.dueTodayCount ?? 0);
              const barDenominator = Math.max(lTotalCards, lGreen + lYellow + lRed, 1);

              const subtitle = lesson.lessonTitle || lesson.title || '';

              return (
                <div key={`${chapterId}-${lessonId}-${idx}`} className="rv-lesson-row">
                  <div className="rv-lesson-info">
                    <span className="rv-lesson-title">
                      Chương {chapterId} - Bài {lessonId}
                    </span>
                    {subtitle && <span className="rv-lesson-subtitle">{subtitle}</span>}
                  </div>

                  <div className="rv-lesson-progress-col">
                    <div className="rv-lesson-progress-meta">
                      <span>
                        Đã học {lLearned} / {lTotalCards} thẻ
                      </span>
                      <span>{formatPercent(lLearned, lTotalCards || lLearned)}</span>
                    </div>
                    <div className="rv-lesson-mini-bar" aria-label={`Phân bổ Chương ${chapterId} Bài ${lessonId}`}>
                      {lGreen > 0 && (
                        <div
                          className="rv-stacked-segment rv-stacked-segment--green"
                          style={{ width: `${getExactWidthPercent(lGreen, barDenominator)}%` }}
                        />
                      )}
                      {lYellow > 0 && (
                        <div
                          className="rv-stacked-segment rv-stacked-segment--yellow"
                          style={{ width: `${getExactWidthPercent(lYellow, barDenominator)}%` }}
                        />
                      )}
                      {lRed > 0 && (
                        <div
                          className="rv-stacked-segment rv-stacked-segment--red"
                          style={{ width: `${getExactWidthPercent(lRed, barDenominator)}%` }}
                        />
                      )}
                    </div>
                    <div className="rv-lesson-mini-counts">
                      <span className="rv-mini-tag rv-mini-tag--green">Xanh: {lGreen}</span>
                      <span className="rv-mini-tag rv-mini-tag--yellow">Vàng: {lYellow}</span>
                      <span className="rv-mini-tag rv-mini-tag--red">Đỏ: {lRed}</span>
                    </div>
                  </div>

                  <span
                    className={`rv-lesson-due-badge ${
                      lDue <= 0 ? 'rv-lesson-due-badge--none' : ''
                    }`}
                  >
                    <CalendarClock size={13} />
                    {lDue > 0 ? `${lDue} đến hạn` : 'Không có thẻ đến hạn'}
                  </span>

                  <button
                    type="button"
                    className="rv-lesson-btn"
                    disabled={!onSelectLesson}
                    onClick={() => onSelectLesson && onSelectLesson(lesson.chapterId, lesson.lessonId)}
                  >
                    <Play size={13} /> Ôn bài này
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default ReviewVaultStats;
