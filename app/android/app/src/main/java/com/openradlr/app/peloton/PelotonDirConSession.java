package com.openradlr.app.peloton;

import static com.openradlr.app.peloton.PelotonDirConWire.*;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.UUID;
import java.util.function.BooleanSupplier;

/** One FTMS controller on an already connected DirCon socket. */
final class PelotonDirConSession {
    private static final int REQUEST_CONTROL = 0x00;
    private static final int SIMULATE = 0x11;
    private static final int PROCEDURE_RESULT = 0x80;
    private static final int CONTROL_PERMISSION_LOST = 0xff;
    private static final int MAX_SIMULATION_GRADE = 300; // hundredths of one percent
    private static final int MAX_PROCEDURE_FRAMES = 16;

    static final class Failure extends IOException {
        final String reason;
        Failure(String reason) { super(reason); this.reason = reason; }
    }

    private final PelotonDirConWire wire;
    private final BooleanSupplier active;

    PelotonDirConSession(PelotonDirConWire wire, BooleanSupplier active) {
        this.wire = wire;
        this.active = active;
    }

    PelotonDirConProbe.Capabilities acquire() throws IOException {
        var capabilities = PelotonDirConProbe.discover(wire);
        if (!capabilities.simulation()) throw new Failure("dirConUnsupported");
        subscribe(MACHINE_STATUS);
        subscribe(CONTROL_POINT);
        procedure(new byte[] { REQUEST_CONTROL });
        return capabilities;
    }

    static boolean validSimulation(byte[] command) {
        if (command.length != 7 || command[0] != SIMULATE) return false;
        int grade = (short) (Byte.toUnsignedInt(command[3]) | (command[4] << 8));
        // OpenRadlr folds the force delta into grade. The other fields stay neutral.
        return command[1] == 0 && command[2] == 0 && command[5] == 40 && command[6] == 51
                && Math.abs(grade) <= MAX_SIMULATION_GRADE;
    }

    void simulate(byte[] command) throws IOException {
        if (!validSimulation(command)) throw new Failure("unavailable");
        procedure(command);
    }

    void poll() throws IOException {
        Packet packet = wire.read(100);
        if (packet == null) return;
        if (notification(packet) != null) throw new IOException("Unexpected FTMS indication");
    }

    private void subscribe(UUID uuid) throws IOException {
        int sequence = send(SUBSCRIBE, uuid, new byte[] { 1 });
        for (int frames = 0; frames < MAX_PROCEDURE_FRAMES; frames++) {
            Packet packet = receive();
            if (packet.operation() == NOTIFICATION) {
                if (notification(packet) != null) throw new IOException("Unexpected FTMS indication");
            } else {
                checkEcho(packet, SUBSCRIBE, sequence, uuid);
                return;
            }
        }
        throw new IOException("DirCon notification subscription not acknowledged");
    }

    private void procedure(byte[] command) throws IOException {
        int sequence = send(WRITE_CHARACTERISTIC, CONTROL_POINT, command);
        boolean acknowledged = false;
        boolean accepted = false;
        for (int frames = 0; frames < MAX_PROCEDURE_FRAMES; frames++) {
            Packet packet = receive();
            if (packet.operation() == NOTIFICATION) {
                ByteBuffer response = notification(packet);
                if (response == null) continue;
                if (accepted || response.remaining() != 3 || Byte.toUnsignedInt(response.get()) != PROCEDURE_RESULT
                        || response.get() != command[0]) {
                    throw new IOException("Mismatched FTMS procedure result");
                }
                if (response.get() != 1) throw new Failure("dirConRejected");
                accepted = true;
            } else {
                if (acknowledged) throw new IOException("Duplicate DirCon acknowledgement");
                checkEcho(packet, WRITE_CHARACTERISTIC, sequence, CONTROL_POINT);
                acknowledged = true;
            }
            if (acknowledged && accepted) return;
        }
        throw new IOException("FTMS procedure not confirmed");
    }

    private int send(int operation, UUID characteristic, byte[] value) throws IOException {
        if (!active.getAsBoolean()) throw new Failure("stale");
        return wire.send(operation, characteristic, value);
    }

    private Packet receive() throws IOException {
        Packet packet = wire.read(TIMEOUT_MS);
        if (packet == null) throw new IOException("DirCon timed out");
        return packet;
    }

    private static void checkEcho(Packet packet, int operation, int sequence, UUID uuid) throws IOException {
        ByteBuffer payload = packet.response(operation, sequence);
        if (!uuid.equals(packet.characteristic()) || payload.hasRemaining()) {
            throw new IOException("Unexpected DirCon characteristic acknowledgement");
        }
    }

    private static ByteBuffer notification(Packet packet) throws IOException {
        if (packet.operation() != NOTIFICATION || packet.sequence() != 0 || packet.result() != 0) {
            throw new IOException("Unexpected DirCon trainer message");
        }
        UUID characteristic = packet.characteristic();
        ByteBuffer value = packet.payload().slice();
        if (MACHINE_STATUS.equals(characteristic) && value.hasRemaining()
                && Byte.toUnsignedInt(value.get(0)) == CONTROL_PERMISSION_LOST) {
            throw new Failure("dirConReleased");
        }
        return CONTROL_POINT.equals(characteristic) ? value : null;
    }
}
