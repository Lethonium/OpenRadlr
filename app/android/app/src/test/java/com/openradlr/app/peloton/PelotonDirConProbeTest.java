package com.openradlr.app.peloton;

import static org.junit.Assert.*;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.HexFormat;
import org.junit.Test;

public class PelotonDirConProbeTest {
    private static final String BASE_UUID = "00001000800000805f9b34fb";
    private static final String FTMS = "00001826" + BASE_UUID;
    private static final String FEATURE = "00002acc" + BASE_UUID;
    private static final String CONTROL_POINT = "00002ad9" + BASE_UUID;
    private static final String MACHINE_STATUS = "00002ada" + BASE_UUID;
    private static final String POWER_RANGE = "00002ad8" + BASE_UUID;

    @Test public void discoversTrainerCapabilitiesUsingOnlyReads() throws IOException {
        var sent = new ByteArrayOutputStream();
        var capabilities = probe(
                "010100000010" + FTMS
                + "010201000054" + FTMS + FEATURE + "01" + CONTROL_POINT + "0e" + POWER_RANGE + "01" + MACHINE_STATUS + "04"
                + "010302000018" + FEATURE + "824400000c200000"
                + "010303000016" + POWER_RANGE + "1900e8030100", sent);

        assertTrue(capabilities.simulation());
        assertTrue(capabilities.resistance());
        assertEquals(new PelotonDirConProbe.PowerRange(25, 1000, 1), capabilities.erg());
        assertArrayEquals(hex("010100000000" + "010201000010" + FTMS
                + "010302000010" + FEATURE + "010303000010" + POWER_RANGE), sent.toByteArray());
    }

    @Test public void telemetryOnlyDeviceDoesNotOfferTrainerControl() throws IOException {
        var capabilities = probe(
                "010100000010" + FTMS
                + "010201000021" + FTMS + FEATURE + "01"
                + "010302000018" + FEATURE + "8244000000000000", new ByteArrayOutputStream());
        assertEquals(new PelotonDirConProbe.Capabilities(false, false, null), capabilities);
    }

    @Test public void advertisedTargetsRequireAControlPointThatCanReply() throws IOException {
        var capabilities = probe(
                "010100000010" + FTMS
                + "010201000032" + FTMS + FEATURE + "01" + CONTROL_POINT + "02"
                + "010302000018" + FEATURE + "824400000c200000", new ByteArrayOutputStream());
        assertEquals(new PelotonDirConProbe.Capabilities(false, false, null), capabilities);
    }

    @Test public void rejectsReplyForAnotherRequest() {
        assertThrows(IOException.class, () -> probe("010101000010" + FTMS, new ByteArrayOutputStream()));
    }

    @Test public void rejectsTruncatedReply() {
        assertThrows(IOException.class, () -> probe("010100000011" + FTMS, new ByteArrayOutputStream()));
    }

    private static PelotonDirConProbe.Capabilities probe(String replies, ByteArrayOutputStream sent) throws IOException {
        return PelotonDirConProbe.probe(new ByteArrayInputStream(hex(replies)), sent);
    }

    private static byte[] hex(String value) { return HexFormat.of().parseHex(value); }
}
