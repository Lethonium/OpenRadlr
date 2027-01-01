package com.openradlr.app.peloton;

/** A complete Bike+ reading and the deadline sent to the WebView. */
record PelotonReading(double power, int cadence, int resistance, long expiresAt) {
    static PelotonReading from(String machine, String source, double power, int cadence, int resistance,
            long received, long elapsed, long wallTime) {
        if (!"bike_plus".equals(machine) || !Double.isFinite(power) || power < 0 || cadence < 0
                || resistance < 0 || resistance > 100 || received < 0 || received > elapsed) return null;
        long maxAge = "sensor_data".equals(source) ? 1000 : "metrics_service".equals(source) ? 2500 : 500;
        long remaining = maxAge - (elapsed - received);
        return remaining > 0 ? new PelotonReading(power, cadence, resistance, wallTime + remaining) : null;
    }
}
