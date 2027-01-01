package com.openradlr.app.peloton;

import static org.junit.Assert.*;

import org.junit.Test;

public class PelotonReadingTest {
    @Test public void bikePlusSampleKeepsZeroAndActualResistance() {
        PelotonReading reading = PelotonReading.from("bike_plus", "grupetto_native", 0, 0, 34, 900, 1000, 6000);
        assertNotNull(reading);
        assertEquals(0, reading.power(), 0);
        assertEquals(0, reading.cadence());
        assertEquals(34, reading.resistance());
        assertEquals(6400, reading.expiresAt());
    }

    @Test public void expiredAndFutureSamplesAreInvalid() {
        assertNull(PelotonReading.from("bike_plus", "usb", 125, 80, 31, 500, 1000, 6000));
        assertNull(PelotonReading.from("bike_plus", "usb", 125, 80, 31, 1001, 1000, 6000));
    }

    @Test public void missingMetricsAndDifferentEquipmentAreInvalid() {
        assertNull(PelotonReading.from("bike_plus", "usb", Double.NaN, 80, 31, 900, 1000, 6000));
        assertNull(PelotonReading.from("bike_plus", "usb", 125, -1, 31, 900, 1000, 6000));
        assertNull(PelotonReading.from("bike_plus", "usb", 125, 80, -1, 900, 1000, 6000));
        assertNull(PelotonReading.from("bike", "usb", 125, 80, 31, 900, 1000, 6000));
    }

    @Test public void providerSourcesHaveTheirOwnExpiryLimits() {
        assertEquals(6100, PelotonReading.from("bike_plus", "sensor_data", 125, 80, 31, 100, 1000, 6000).expiresAt());
        assertEquals(7600, PelotonReading.from("bike_plus", "metrics_service", 125, 80, 31, 100, 1000, 6000).expiresAt());
    }
}
