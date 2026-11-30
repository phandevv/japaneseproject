package com.flashcard.srs.service;

import com.flashcard.srs.model.FlashcardColorStatus;
import com.flashcard.srs.model.UserFlashcardProgress;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;

@Component
public class FlashcardScheduleCalculator {

    public static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    public void applyRating(UserFlashcardProgress progress, FlashcardColorStatus newStatus, Instant now) {
        if (progress == null || newStatus == null) {
            throw new IllegalArgumentException("Progress and status must not be null");
        }
        Instant effectiveNow = now != null ? now : Instant.now();
        LocalDate todayVn = ZonedDateTime.ofInstant(effectiveNow, VN_ZONE).toLocalDate();

        progress.setStatus(newStatus.toCode());
        progress.setReviewCount(progress.getReviewCount() + 1);
        progress.setLastReviewedAt(effectiveNow);
        progress.setUpdatedAt(effectiveNow);
        if (progress.getCreatedAt() == null) {
            progress.setCreatedAt(effectiveNow);
        }

        switch (newStatus) {
            case GREEN -> {
                progress.setCorrectCount(progress.getCorrectCount() + 1);
                int nextConsecutive = Math.max(0, progress.getConsecutiveCorrect()) + 1;
                progress.setConsecutiveCorrect(nextConsecutive);
                int intervalDays = greenIntervalDays(nextConsecutive);
                progress.setNextReviewAt(todayVn.plusDays(intervalDays).atStartOfDay(VN_ZONE).toInstant());
            }
            case YELLOW -> {
                progress.setConsecutiveCorrect(0);
                progress.setNextReviewAt(todayVn.plusDays(1).atStartOfDay(VN_ZONE).toInstant());
            }
            case RED -> {
                progress.setWrongCount(progress.getWrongCount() + 1);
                progress.setConsecutiveCorrect(0);
                progress.setNextReviewAt(effectiveNow.plus(10, ChronoUnit.MINUTES));
            }
        }
    }

    public Instant nextDayStartVn(Instant now) {
        Instant effectiveNow = now != null ? now : Instant.now();
        LocalDate tomorrowVn = ZonedDateTime.ofInstant(effectiveNow, VN_ZONE).toLocalDate().plusDays(1);
        return tomorrowVn.atStartOfDay(VN_ZONE).toInstant();
    }

    public String computeIntervalLabel(UserFlashcardProgress progress, Instant now) {
        if (progress == null || progress.getStatus() == null || progress.getNextReviewAt() == null) {
            return "";
        }
        Instant effectiveNow = now != null ? now : Instant.now();
        Instant reference = progress.getLastReviewedAt() != null ? progress.getLastReviewedAt() : effectiveNow;
        LocalDate refDate = ZonedDateTime.ofInstant(reference, VN_ZONE).toLocalDate();
        LocalDate nextDate = ZonedDateTime.ofInstant(progress.getNextReviewAt(), VN_ZONE).toLocalDate();

        if (FlashcardColorStatus.RED.toCode().equalsIgnoreCase(progress.getStatus())) {
            long minutes = Duration.between(reference, progress.getNextReviewAt()).toMinutes();
            if (minutes > 0 && minutes <= 60) {
                return minutes + " phút";
            }
            if (!nextDate.isAfter(refDate)) {
                return "10 phút";
            }
            long days = Math.max(1L, ChronoUnit.DAYS.between(refDate, nextDate));
            return days + " ngày";
        }

        long days = ChronoUnit.DAYS.between(refDate, nextDate);
        if (days <= 0) {
            if (FlashcardColorStatus.GREEN.toCode().equalsIgnoreCase(progress.getStatus())) {
                return greenIntervalDays(Math.max(1, progress.getConsecutiveCorrect())) + " ngày";
            }
            return "1 ngày";
        }
        return days + " ngày";
    }

    private int greenIntervalDays(int consecutiveCorrect) {
        return switch (consecutiveCorrect) {
            case 1 -> 3;
            case 2 -> 7;
            case 3 -> 14;
            default -> 30;
        };
    }
}
