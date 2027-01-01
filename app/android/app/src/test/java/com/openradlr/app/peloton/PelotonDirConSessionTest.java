package com.openradlr.app.peloton;

import static org.junit.Assert.*;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.HexFormat;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;

public class PelotonDirConSessionTest {
    private static final String BASE_UUID = "00001000800000805f9b34fb";
    private static final String FTMS = "00001826" + BASE_UUID;
    private static final String FEATURE = "00002acc" + BASE_UUID;
    private static final String CONTROL_POINT = "00002ad9" + BASE_UUID;
    private static final String MACHINE_STATUS = "00002ada" + BASE_UUID;
    private static final String DISCOVERY = "010100000010" + FTMS
            + "010201000043" + FTMS + FEATURE + "01" + CONTROL_POINT + "0e" + MACHINE_STATUS + "04"
            + "010302000018" + FEATURE + "8244000008200000";
    private static final String SUBSCRIPTIONS = "010503000010" + MACHINE_STATUS + "010504000010" + CONTROL_POINT;
    private static final String REQUEST_CONTROL = "010405000011" + CONTROL_POINT + "00";
    private static final String ACQUIRE_ACK = "010405000010" + CONTROL_POINT;
    private static final String ACQUIRE_RESULT = "010600000013" + CONTROL_POINT + "800001";
    private static final String SIMULATION_ACK = "010406000010" + CONTROL_POINT;
    private static final String SIMULATION_RESULT = "010600000013" + CONTROL_POINT + "801101";
    private static final String GRADE_DOWNHILL = "1100009cff2833"; // -1.00%, neutral rolling and drag

    @Test public void correlatesResultsBeforeAndAfterTransportAcknowledgements() throws IOException {
        var sent = new ByteArrayOutputStream();
        var session = open(DISCOVERY + SUBSCRIPTIONS + ACQUIRE_RESULT + ACQUIRE_ACK
                + SIMULATION_ACK + SIMULATION_RESULT, sent, new AtomicBoolean(true));

        assertTrue(session.acquire().simulation());
        session.simulate(hex(GRADE_DOWNHILL));
        assertArrayEquals(hex("010100000000" + "010201000010" + FTMS + "010302000010" + FEATURE
                + "010503000011" + MACHINE_STATUS + "01" + "010504000011" + CONTROL_POINT + "01"
                + REQUEST_CONTROL + "010406000017" + CONTROL_POINT + GRADE_DOWNHILL), sent.toByteArray());
    }

    @Test public void anAcknowledgementAloneCannotAcquireControl() {
        var session = open(DISCOVERY + SUBSCRIPTIONS + ACQUIRE_ACK, new ByteArrayOutputStream(), new AtomicBoolean(true));
        assertThrows(IOException.class, session::acquire);
    }

    @Test public void anIndicationForAnotherOpcodeCannotCompleteAProcedure() throws IOException {
        var session = open(DISCOVERY + SUBSCRIPTIONS + ACQUIRE_RESULT + ACQUIRE_ACK
                + "010600000013" + CONTROL_POINT + "800501", new ByteArrayOutputStream(), new AtomicBoolean(true));
        session.acquire();
        assertThrows(IOException.class, () -> session.simulate(hex(GRADE_DOWNHILL)));
    }

    @Test public void aRejectedControlRequestIsReportedToTheRider() {
        var session = open(DISCOVERY + SUBSCRIPTIONS + "010600000013" + CONTROL_POINT + "800005",
                new ByteArrayOutputStream(), new AtomicBoolean(true));
        assertEquals("dirConRejected", assertThrows(PelotonDirConSession.Failure.class, session::acquire).reason);
    }

    @Test public void aKnobOverrideEndsTheSessionBeforeAnyFurtherTarget() throws IOException {
        var sent = new ByteArrayOutputStream();
        var session = open(DISCOVERY + SUBSCRIPTIONS + ACQUIRE_RESULT + ACQUIRE_ACK
                + "010600000011" + MACHINE_STATUS + "ff", sent, new AtomicBoolean(true));
        session.acquire();
        int afterAcquire = sent.size();
        assertEquals("dirConReleased", assertThrows(PelotonDirConSession.Failure.class, session::poll).reason);
        assertEquals(afterAcquire, sent.size());
    }

    @Test public void cancellationBeforeAcquisitionPreventsAllControlOperations() {
        var sent = new ByteArrayOutputStream();
        var session = open(DISCOVERY, sent, new AtomicBoolean(false));
        assertThrows(PelotonDirConSession.Failure.class, session::acquire);
        assertArrayEquals(hex("010100000000" + "010201000010" + FTMS + "010302000010" + FEATURE), sent.toByteArray());
    }

    @Test public void expiryAfterAcquisitionPreventsAnySimulationCommand() throws IOException {
        var sent = new ByteArrayOutputStream();
        var active = new AtomicBoolean(true);
        var session = open(DISCOVERY + SUBSCRIPTIONS + ACQUIRE_RESULT + ACQUIRE_ACK, sent, active);
        session.acquire();
        int afterAcquire = sent.size();
        active.set(false);
        assertThrows(PelotonDirConSession.Failure.class, () -> session.simulate(hex(GRADE_DOWNHILL)));
        assertEquals(afterAcquire, sent.size());
    }

    @Test public void thePreviewOnlyAcceptsBoundedSimulationPackets() {
        assertTrue(PelotonDirConSession.validSimulation(hex(GRADE_DOWNHILL)));
        assertTrue(PelotonDirConSession.validSimulation(hex("1100002c012833")));
        assertFalse(PelotonDirConSession.validSimulation(hex("1100002d012833")));
        assertFalse(PelotonDirConSession.validSimulation(hex("110000d3fe2833")));
        assertFalse(PelotonDirConSession.validSimulation(hex("11010000002833")));
        assertFalse(PelotonDirConSession.validSimulation(hex("056400")));
    }

    private static PelotonDirConSession open(String replies, ByteArrayOutputStream sent, AtomicBoolean active) {
        var wire = new PelotonDirConWire(new ByteArrayInputStream(hex(replies)), sent, null);
        return new PelotonDirConSession(wire, active::get);
    }

    private static byte[] hex(String value) { return HexFormat.of().parseHex(value); }
}
