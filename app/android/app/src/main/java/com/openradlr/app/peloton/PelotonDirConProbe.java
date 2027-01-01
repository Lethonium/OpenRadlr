package com.openradlr.app.peloton;

import static com.openradlr.app.peloton.PelotonDirConWire.*;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Reads the FTMS capabilities advertised by Grupetto over local DirCon. */
final class PelotonDirConProbe {
    private static final int READ = 0x01;
    private static final int WRITE = 0x02;
    private static final int NOTIFY = 0x04;
    private static final int INDICATE = 0x08;
    private static final int TARGET_RESISTANCE = 1 << 2;
    private static final int TARGET_POWER = 1 << 3;
    private static final int SIMULATION = 1 << 13;

    private static final UUID FTMS = bluetoothUuid("1826");
    private static final UUID FEATURE = bluetoothUuid("2acc");
    private static final UUID POWER_RANGE = bluetoothUuid("2ad8");

    record PowerRange(int minimumWatts, int maximumWatts, int stepWatts) {}
    record Capabilities(boolean simulation, boolean resistance, PowerRange erg) {}

    private final PelotonDirConWire wire;

    private PelotonDirConProbe(PelotonDirConWire wire) { this.wire = wire; }

    static Capabilities readLocal() throws IOException {
        try (Socket socket = new Socket()) {
            return discover(PelotonDirConWire.connect(socket));
        }
    }

    static Capabilities probe(InputStream input, OutputStream output) throws IOException {
        return discover(new PelotonDirConWire(input, output, null));
    }

    static Capabilities discover(PelotonDirConWire wire) throws IOException {
        return new PelotonDirConProbe(wire).capabilities();
    }

    private Capabilities capabilities() throws IOException {
        requireFtms();
        Map<UUID, Integer> properties = characteristics();
        if (!hasProperties(properties, FEATURE, READ)) throw new IOException("Missing FTMS feature characteristic");
        ByteBuffer feature = read(FEATURE, 8);
        int targets = feature.getInt(4);
        int controlPoint = properties.getOrDefault(CONTROL_POINT, 0);
        // Grupetto maps FTMS indications to notifications over DirCon.
        if ((controlPoint & WRITE) == 0 || (controlPoint & (NOTIFY | INDICATE)) == 0) {
            return new Capabilities(false, false, null);
        }
        PowerRange power = (targets & TARGET_POWER) != 0 && hasProperties(properties, POWER_RANGE, READ)
                ? powerRange() : null;
        boolean simulation = (targets & SIMULATION) != 0 && hasProperties(properties, MACHINE_STATUS, NOTIFY);
        return new Capabilities(simulation, (targets & TARGET_RESISTANCE) != 0, power);
    }

    private void requireFtms() throws IOException {
        ByteBuffer reply = exchange(DISCOVER_SERVICES, null);
        if (reply.remaining() % UUID_BYTES != 0) throw new IOException("Invalid DirCon service list");
        while (reply.hasRemaining()) {
            if (FTMS.equals(readUuid(reply))) return;
        }
        throw new IOException("DirCon does not advertise FTMS");
    }

    private Map<UUID, Integer> characteristics() throws IOException {
        ByteBuffer reply = exchange(DISCOVER_CHARACTERISTICS, FTMS);
        if (reply.remaining() < UUID_BYTES || !FTMS.equals(readUuid(reply))
                || reply.remaining() % (UUID_BYTES + 1) != 0) {
            throw new IOException("Invalid DirCon FTMS characteristic list");
        }
        Map<UUID, Integer> properties = new HashMap<>();
        while (reply.hasRemaining()) {
            if (properties.put(readUuid(reply), Byte.toUnsignedInt(reply.get())) != null) {
                throw new IOException("Duplicate DirCon FTMS characteristic");
            }
        }
        return properties;
    }

    private PowerRange powerRange() throws IOException {
        ByteBuffer reply = read(POWER_RANGE, 6);
        int minimum = reply.getShort();
        int maximum = reply.getShort();
        int step = Short.toUnsignedInt(reply.getShort());
        if (minimum < 0 || minimum > maximum || step == 0) throw new IOException("Invalid FTMS target power range");
        return new PowerRange(minimum, maximum, step);
    }

    private ByteBuffer read(UUID characteristic, int bytes) throws IOException {
        ByteBuffer reply = exchange(READ_CHARACTERISTIC, characteristic);
        if (reply.remaining() != UUID_BYTES + bytes || !characteristic.equals(readUuid(reply))) {
            throw new IOException("Invalid DirCon FTMS characteristic value");
        }
        return reply.slice().order(ByteOrder.LITTLE_ENDIAN);
    }

    private ByteBuffer exchange(int operation, UUID target) throws IOException {
        int sequence = wire.send(operation, target, new byte[0]);
        Packet packet = wire.read(TIMEOUT_MS);
        if (packet == null) throw new IOException("DirCon discovery timed out");
        return packet.response(operation, sequence);
    }

    private static boolean hasProperties(Map<UUID, Integer> properties, UUID characteristic, int expected) {
        return (properties.getOrDefault(characteristic, 0) & expected) == expected;
    }

}
