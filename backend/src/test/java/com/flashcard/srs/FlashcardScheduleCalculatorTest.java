package com.flashcard.srs;

import com.flashcard.srs.model.FlashcardColorStatus;
import com.flashcard.srs.model.UserFlashcardProgress;
import com.flashcard.srs.service.FlashcardScheduleCalculator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;

import static org.junit.jupiter.api.Assertions.*;

class FlashcardScheduleCalculatorTest {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private FlashcardScheduleCalculator calculator;
    private UserFlashcardProgress progress;

    @BeforeEach
    void setUp() {
        calculator = new FlashcardScheduleCalculator();
        progress = new UserFlashcardProgress();
        progress.setUserId(1L);
        progress.setFlashcardId("VOCAB:10");
        progress.setCardType("VOCAB");
        progress.setSourceId(10L);
    }

    @Test
    void testGreenProgressionInHoChiMinhTimezone() {
        Instant t1 = ZonedDateTime.of(2026, 5, 10, 14, 30, 0, 0, VN_ZONE).toInstant();
        LocalDate d1 = ZonedDateTime.ofInstant(t1, VN_ZONE).toLocalDate();

        // 1st consecutive GREEN -> 3 days
        calculator.applyRating(progress, FlashcardColorStatus.GREEN, t1);
        assertEquals("green", progress.getStatus());
        assertEquals(1, progress.getReviewCount());
        assertEquals(1, progress.getCorrectCount());
        assertEquals(0, progress.getWrongCount());
        assertEquals(1, progress.getConsecutiveCorrect());
        assertEquals(d1.plusDays(3).atStartOfDay(VN_ZONE).toInstant(), progress.getNextReviewAt());

        // 2nd consecutive GREEN -> 7 days
        Instant t2 = d1.plusDays(3).atTime(9, 0).atZone(VN_ZONE).toInstant();
        LocalDate d2 = ZonedDateTime.ofInstant(t2, VN_ZONE).toLocalDate();
        calculator.applyRating(progress, FlashcardColorStatus.GREEN, t2);
        assertEquals(2, progress.getConsecutiveCorrect());
        assertEquals(2, progress.getCorrectCount());
        assertEquals(d2.plusDays(7).atStartOfDay(VN_ZONE).toInstant(), progress.getNextReviewAt());

        // 3rd consecutive GREEN -> 14 days
        Instant t3 = d2.plusDays(7).atTime(20, 15).atZone(VN_ZONE).toInstant();
        LocalDate d3 = ZonedDateTime.ofInstant(t3, VN_ZONE).toLocalDate();
        calculator.applyRating(progress, FlashcardColorStatus.GREEN, t3);
        assertEquals(3, progress.getConsecutiveCorrect());
        assertEquals(3, progress.getCorrectCount());
        assertEquals(d3.plusDays(14).atStartOfDay(VN_ZONE).toInstant(), progress.getNextReviewAt());

        // 4th consecutive GREEN -> 30 days
        Instant t4 = d3.plusDays(14).atTime(8, 0).atZone(VN_ZONE).toInstant();
        LocalDate d4 = ZonedDateTime.ofInstant(t4, VN_ZONE).toLocalDate();
        calculator.applyRating(progress, FlashcardColorStatus.GREEN, t4);
        assertEquals(4, progress.getConsecutiveCorrect());
        assertEquals(4, progress.getCorrectCount());
        assertEquals(d4.plusDays(30).atStartOfDay(VN_ZONE).toInstant(), progress.getNextReviewAt());

        // 5th+ consecutive GREEN -> still 30 days
        Instant t5 = d4.plusDays(30).atTime(10, 0).atZone(VN_ZONE).toInstant();
        LocalDate d5 = ZonedDateTime.ofInstant(t5, VN_ZONE).toLocalDate();
        calculator.applyRating(progress, FlashcardColorStatus.GREEN, t5);
        assertEquals(5, progress.getConsecutiveCorrect());
        assertEquals(5, progress.getCorrectCount());
        assertEquals(d5.plusDays(30).atStartOfDay(VN_ZONE).toInstant(), progress.getNextReviewAt());
    }

    @Test
    void testYellowResetsConsecutiveCorrectAndSchedulesOneDayLaterVn() {
        Instant t1 = ZonedDateTime.of(2026, 5, 10, 10, 0, 0, 0, VN_ZONE).toInstant();
        calculator.applyRating(progress, FlashcardColorStatus.GREEN, t1);
        assertEquals(1, progress.getConsecutiveCorrect());

        Instant t2 = ZonedDateTime.of(2026, 5, 13, 22, 45, 0, 0, VN_ZONE).toInstant();
        calculator.applyRating(progress, FlashcardColorStatus.YELLOW, t2);

        assertEquals("yellow", progress.getStatus());
        assertEquals(2, progress.getReviewCount());
        assertEquals(1, progress.getCorrectCount());
        assertEquals(0, progress.getWrongCount());
        assertEquals(0, progress.getConsecutiveCorrect());
        Instant expectedNext = LocalDate.of(2026, 5, 14).atStartOfDay(VN_ZONE).toInstant();
        assertEquals(expectedNext, progress.getNextReviewAt());
    }

    @Test
    void testRedSchedulesTenMinutesLaterAndIncrementsWrongCount() {
        Instant t1 = ZonedDateTime.of(2026, 5, 10, 10, 0, 0, 0, VN_ZONE).toInstant();
        calculator.applyRating(progress, FlashcardColorStatus.GREEN, t1);
        assertEquals(1, progress.getConsecutiveCorrect());

        Instant t2 = ZonedDateTime.of(2026, 5, 10, 15, 20, 0, 0, VN_ZONE).toInstant();
        calculator.applyRating(progress, FlashcardColorStatus.RED, t2);

        assertEquals("red", progress.getStatus());
        assertEquals(2, progress.getReviewCount());
        assertEquals(1, progress.getCorrectCount());
        assertEquals(1, progress.getWrongCount());
        assertEquals(0, progress.getConsecutiveCorrect());
        assertEquals(t2.plus(10, ChronoUnit.MINUTES), progress.getNextReviewAt());
        assertEquals(t2, progress.getLastReviewedAt());
    }

    @Test
    void testSwitchingRedToYellowToGreenToRedUpdatesCountsAccurately() {
        Instant t1 = ZonedDateTime.of(2026, 6, 1, 9, 0, 0, 0, VN_ZONE).toInstant();
        calculator.applyRating(progress, FlashcardColorStatus.RED, t1);
        assertEquals("red", progress.getStatus());
        assertEquals(1, progress.getReviewCount());
        assertEquals(0, progress.getCorrectCount());
        assertEquals(1, progress.getWrongCount());
        assertEquals(0, progress.getConsecutiveCorrect());
        assertEquals(t1.plus(10, ChronoUnit.MINUTES), progress.getNextReviewAt());

        Instant t2 = t1.plus(15, ChronoUnit.MINUTES);
        calculator.applyRating(progress, FlashcardColorStatus.YELLOW, t2);
        assertEquals("yellow", progress.getStatus());
        assertEquals(2, progress.getReviewCount());
        assertEquals(0, progress.getCorrectCount());
        assertEquals(1, progress.getWrongCount());
        assertEquals(0, progress.getConsecutiveCorrect());
        assertEquals(LocalDate.of(2026, 6, 2).atStartOfDay(VN_ZONE).toInstant(), progress.getNextReviewAt());

        Instant t3 = ZonedDateTime.of(2026, 6, 2, 8, 30, 0, 0, VN_ZONE).toInstant();
        calculator.applyRating(progress, FlashcardColorStatus.GREEN, t3);
        assertEquals("green", progress.getStatus());
        assertEquals(3, progress.getReviewCount());
        assertEquals(1, progress.getCorrectCount());
        assertEquals(1, progress.getWrongCount());
        assertEquals(1, progress.getConsecutiveCorrect());
        assertEquals(LocalDate.of(2026, 6, 5).atStartOfDay(VN_ZONE).toInstant(), progress.getNextReviewAt());

        Instant t4 = ZonedDateTime.of(2026, 6, 5, 11, 0, 0, 0, VN_ZONE).toInstant();
        calculator.applyRating(progress, FlashcardColorStatus.RED, t4);
        assertEquals("red", progress.getStatus());
        assertEquals(4, progress.getReviewCount());
        assertEquals(1, progress.getCorrectCount());
        assertEquals(2, progress.getWrongCount());
        assertEquals(0, progress.getConsecutiveCorrect());
        assertEquals(t4.plus(10, ChronoUnit.MINUTES), progress.getNextReviewAt());
    }

    @Test
    void testNextDayStartVnBoundary() {
        // 2026-05-10 23:59:59 +07:00 == 2026-05-10 16:59:59Z -> tomorrow in VN is 2026-05-11 00:00:00 +07:00
        Instant beforeMidnightVn = Instant.parse("2026-05-10T16:59:59Z");
        Instant expectedNextForMay10 = ZonedDateTime.of(2026, 5, 11, 0, 0, 0, 0, VN_ZONE).toInstant();
        assertEquals(expectedNextForMay10, calculator.nextDayStartVn(beforeMidnightVn));

        // 2026-05-11 00:00:00 +07:00 == 2026-05-10 17:00:00Z -> tomorrow in VN is 2026-05-12 00:00:00 +07:00
        Instant atMidnightVn = Instant.parse("2026-05-10T17:00:00Z");
        Instant expectedNextForMay11 = ZonedDateTime.of(2026, 5, 12, 0, 0, 0, 0, VN_ZONE).toInstant();
        assertEquals(expectedNextForMay11, calculator.nextDayStartVn(atMidnightVn));
    }

    @Test
    void testApplyRatingNullArgumentsThrow() {
        assertThrows(IllegalArgumentException.class, () -> calculator.applyRating(null, FlashcardColorStatus.GREEN, Instant.now()));
        assertThrows(IllegalArgumentException.class, () -> calculator.applyRating(progress, null, Instant.now()));
    }
}
