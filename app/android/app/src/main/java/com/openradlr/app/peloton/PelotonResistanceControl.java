package com.openradlr.app.peloton;

import java.util.Locale;

/** Safety limits use a monotonic clock and the controller's acknowledged target. */
final class PelotonResistanceControl {
    static final int MIN_CADENCE = 20;
    private static final long WRITE_INTERVAL_MS = 1000;
    private static final long ECHO_TIMEOUT_MS = 1500;
    private static final long HEARTBEAT_TIMEOUT_MS = 1500;
    private static final int MAX_CHANGE = 12;

    record Sample(int actual, int target, int cadence, long expiry, boolean available) {
        boolean fresh(long now) { return now < expiry; }
        String blockReason(long now) {
            if (!fresh(now)) return "stale";
            if (cadence < MIN_CADENCE) return "stopped";
            if (target < 0 || target > 100) return "noTarget";
            return available ? null : "provider";
        }
    }

    private final int baseline;
    private int expected;
    private Integer beforeWrite;
    private long wroteAt;
    private long heartbeatAt;

    /** Grupetto 0.0.93 omits the AfferFree controller for its G700 model family. */
    static String providerBlock(String model, String versionName, long versionCode) {
        if (!"v0.0.93".equals(versionName) || versionCode != 95) return null;
        String device = model.toUpperCase(Locale.ROOT);
        return device.contains("G700") || device.startsWith("PLTN-ATR") ? "grupettoG700" : null;
    }

    PelotonResistanceControl(Sample initial, long now) {
        baseline = initial.actual();
        expected = initial.target();
        wroteAt = heartbeatAt = now;
    }

    static String startBlockReason(Sample sample, long now) {
        if (sample == null) return "stale";
        String reason = sample.blockReason(now);
        if (reason != null) return reason;
        return Math.abs(sample.actual() - sample.target()) > 1 ? "settling" : null;
    }

    /** The JavaScript bridge may encode an integral percentage as any JSON number type. */
    static Integer parseTarget(Object value) {
        if (!(value instanceof Number number)) return null;
        double target = number.doubleValue();
        return target >= 0 && target <= 100 && target == Math.rint(target) ? (int) target : null;
    }

    void heartbeat(long now) { heartbeatAt = now; }

    String reason(Sample sample, long now) {
        if (sample == null || now - heartbeatAt >= HEARTBEAT_TIMEOUT_MS) return "stale";
        String reason = sample.blockReason(now);
        if (reason != null) return reason;
        if (sample.target() == expected) {
            beforeWrite = null;
            return null;
        }
        if (beforeWrite != null && sample.target() == beforeWrite && now - wroteAt < ECHO_TIMEOUT_MS) return null;
        return "override";
    }

    Integer next(int goal, Sample sample, long now) {
        if (reason(sample, now) != null || beforeWrite != null || now - wroteAt < WRITE_INTERVAL_MS
                || Math.abs(sample.actual() - expected) > 1) return null;
        int bounded = Math.min(Math.min(100, baseline + MAX_CHANGE), Math.max(Math.max(0, baseline - MAX_CHANGE), goal));
        return bounded == expected ? null : expected + Integer.signum(bounded - expected);
    }

    void sent(int target, long now) {
        beforeWrite = expected;
        expected = target;
        wroteAt = now;
    }
}
