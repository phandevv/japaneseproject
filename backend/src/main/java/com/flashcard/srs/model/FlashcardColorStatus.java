package com.flashcard.srs.model;

import java.util.Locale;

public enum FlashcardColorStatus {
    GREEN("green"),
    YELLOW("yellow"),
    RED("red");

    private final String code;

    FlashcardColorStatus(String code) {
        this.code = code;
    }

    public String toCode() {
        return code;
    }

    public static FlashcardColorStatus fromString(String val) {
        if (val == null || val.isBlank()) {
            throw new IllegalArgumentException("Status must not be blank");
        }
        String normalized = val.trim().toLowerCase(Locale.ROOT);
        for (FlashcardColorStatus status : values()) {
            if (status.code.equals(normalized)) {
                return status;
            }
        }
        throw new IllegalArgumentException("Invalid flashcard status: " + val + ". Expected green, yellow, or red.");
    }
}
