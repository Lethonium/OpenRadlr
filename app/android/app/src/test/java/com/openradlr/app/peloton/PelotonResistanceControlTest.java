package com.openradlr.app.peloton;

import static org.junit.Assert.*;

import org.junit.Test;

public class PelotonResistanceControlTest {
    private static PelotonResistanceControl.Sample sample(int actual, int target, int rpm, long expiry) {
        return new PelotonResistanceControl.Sample(actual, target, rpm, expiry, true);
    }

    @Test public void itChangesByOnePointAndWaitsForTheEcho() {
        var control = new PelotonResistanceControl(sample(30, 30, 80, 500), 0);
        assertNull(control.next(80, sample(30, 30, 80, 1400), 999));
        assertEquals(Integer.valueOf(31), control.next(80, sample(30, 30, 80, 1500), 1000));
        control.sent(31, 1000);
        control.heartbeat(1800);
        assertNull(control.next(80, sample(30, 30, 80, 2300), 2000));
        assertEquals(Integer.valueOf(32), control.next(80, sample(31, 31, 80, 2300), 2000));
    }

    @Test public void theRidersKnobWinsEvenWhenAWriteIsPending() {
        var control = new PelotonResistanceControl(sample(32, 32, 80, 500), 0);
        control.sent(33, 1000);
        assertEquals("override", control.reason(sample(34, 34, 80, 1600), 1200));
    }

    @Test public void aMissingEchoReleasesTheTarget() {
        var control = new PelotonResistanceControl(sample(30, 30, 80, 500), 0);
        control.sent(31, 1000);
        control.heartbeat(2200);
        assertEquals("override", control.reason(sample(30, 30, 80, 2900), 2600));
    }

    @Test public void staleTelemetryOrAStoppedRiderReleasesControl() {
        var control = new PelotonResistanceControl(sample(30, 30, 80, 500), 0);
        assertEquals("stale", control.reason(sample(30, 30, 80, 500), 500));
        assertEquals("stopped", control.reason(sample(30, 30, 0, 1000), 500));
    }

    @Test public void aSuspendedWebViewCannotKeepAResistanceLease() {
        var control = new PelotonResistanceControl(sample(30, 30, 80, 500), 0);
        assertEquals("stale", control.reason(sample(30, 30, 80, 1800), 1500));
    }

    @Test public void unpluggedTelemetryAndProviderRefusalsHaveDifferentStartReasons() {
        assertEquals("stale", PelotonResistanceControl.startBlockReason(null, 0));
        assertEquals("provider", PelotonResistanceControl.startBlockReason(
                new PelotonResistanceControl.Sample(31, 31, 64, 500, false), 0));
        assertEquals("stopped", PelotonResistanceControl.startBlockReason(sample(31, 31, 19, 500), 0));
        assertEquals("settling", PelotonResistanceControl.startBlockReason(sample(31, 34, 64, 500), 0));
        assertNull(PelotonResistanceControl.startBlockReason(sample(31, 31, 64, 500), 0));
    }

    @Test public void theBridgeAcceptsOnlyAnIntegralInRangeJsonNumber() {
        assertEquals(Integer.valueOf(29), PelotonResistanceControl.parseTarget(29));
        assertEquals(Integer.valueOf(29), PelotonResistanceControl.parseTarget(29L));
        assertEquals(Integer.valueOf(29), PelotonResistanceControl.parseTarget(29.0));
        assertNull(PelotonResistanceControl.parseTarget(29.1));
        assertNull(PelotonResistanceControl.parseTarget("29"));
        assertNull(PelotonResistanceControl.parseTarget(Double.NaN));
        assertNull(PelotonResistanceControl.parseTarget(101));
    }

    @Test public void theKnownGrupettoReleaseHasAReadOnlyG700Endpoint() {
        assertEquals("grupettoG700", PelotonResistanceControl.providerBlock("g700", "v0.0.93", 95));
        assertEquals("grupettoG700", PelotonResistanceControl.providerBlock("PLTN-ATR01", "v0.0.93", 95));
        assertNull(PelotonResistanceControl.providerBlock("PLTN-TTR01", "v0.0.93", 95));
        assertNull(PelotonResistanceControl.providerBlock("g700", "v0.0.94", 96));
    }

    @Test public void commandsStayWithinTheArmingEnvelopeAndSupportedRange() {
        var control = new PelotonResistanceControl(sample(30, 30, 80, 500), 0);
        for (int step = 1; step <= 12; step++) {
            long now = step * 1000L;
            control.heartbeat(now);
            var sample = sample(29 + step, 29 + step, 80, now + 500);
            assertEquals(Integer.valueOf(30 + step), control.next(100, sample, now));
            control.sent(30 + step, now);
        }
        control.heartbeat(13000);
        assertNull(control.next(100, sample(42, 42, 80, 13500), 13000));
        var atLimit = new PelotonResistanceControl(sample(100, 100, 80, 500), 0);
        assertNull(atLimit.next(110, sample(100, 100, 80, 1500), 1000));
    }
}
