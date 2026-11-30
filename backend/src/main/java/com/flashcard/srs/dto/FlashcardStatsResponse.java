package com.flashcard.srs.dto;

import java.util.List;

public class FlashcardStatsResponse {

    private long totalLearned;
    private long greenCount;
    private long yellowCount;
    private long redCount;
    private long dueTodayCount;
    private long reviewedTodayCount;
    private long redYellowCount;
    private List<FlashcardLessonStatDto> lessonStats;

    public FlashcardStatsResponse() {
    }

    public long getTotalLearned() {
        return totalLearned;
    }

    public void setTotalLearned(long totalLearned) {
        this.totalLearned = totalLearned;
    }

    public long getGreenCount() {
        return greenCount;
    }

    public void setGreenCount(long greenCount) {
        this.greenCount = greenCount;
    }

    public long getYellowCount() {
        return yellowCount;
    }

    public void setYellowCount(long yellowCount) {
        this.yellowCount = yellowCount;
    }

    public long getRedCount() {
        return redCount;
    }

    public void setRedCount(long redCount) {
        this.redCount = redCount;
    }

    public long getDueTodayCount() {
        return dueTodayCount;
    }

    public void setDueTodayCount(long dueTodayCount) {
        this.dueTodayCount = dueTodayCount;
    }

    public long getReviewedTodayCount() {
        return reviewedTodayCount;
    }

    public void setReviewedTodayCount(long reviewedTodayCount) {
        this.reviewedTodayCount = reviewedTodayCount;
    }

    public long getRedYellowCount() {
        return redYellowCount;
    }

    public void setRedYellowCount(long redYellowCount) {
        this.redYellowCount = redYellowCount;
    }

    public List<FlashcardLessonStatDto> getLessonStats() {
        return lessonStats;
    }

    public void setLessonStats(List<FlashcardLessonStatDto> lessonStats) {
        this.lessonStats = lessonStats;
    }
}
