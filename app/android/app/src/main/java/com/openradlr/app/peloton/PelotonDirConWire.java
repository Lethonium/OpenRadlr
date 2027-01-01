package com.openradlr.app.peloton;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.util.UUID;

/** DirCon request framing and unsolicited notifications over one local TCP connection. */
final class PelotonDirConWire {
    static final int TIMEOUT_MS = 850;
    static final int DISCOVER_SERVICES = 1;
    static final int DISCOVER_CHARACTERISTICS = 2;
    static final int READ_CHARACTERISTIC = 3;
    static final int WRITE_CHARACTERISTIC = 4;
    static final int SUBSCRIBE = 5;
    static final int NOTIFICATION = 6;
    static final int UUID_BYTES = 16;
    static final UUID CONTROL_POINT = bluetoothUuid("2ad9");
    static final UUID MACHINE_STATUS = bluetoothUuid("2ada");

    private static final InetSocketAddress ENDPOINT = new InetSocketAddress("127.0.0.1", 8081);
    private static final int VERSION = 1;
    private static final int MAX_PAYLOAD = 2048;

    private final DataInputStream input;
    private final DataOutputStream output;
    private final Socket socket;
    private int sequence;

    static PelotonDirConWire connect(Socket socket) throws IOException {
        socket.connect(ENDPOINT, TIMEOUT_MS);
        socket.setTcpNoDelay(true);
        return new PelotonDirConWire(socket.getInputStream(), socket.getOutputStream(), socket);
    }

    PelotonDirConWire(InputStream input, OutputStream output, Socket socket) {
        this.input = new DataInputStream(new BufferedInputStream(input));
        this.output = new DataOutputStream(new BufferedOutputStream(output));
        this.socket = socket;
    }

    int send(int operation, UUID target, byte[] value) throws IOException {
        int requestSequence = sequence++ & 0xff;
        output.writeByte(VERSION);
        output.writeByte(operation);
        output.writeByte(requestSequence);
        output.writeByte(0);
        output.writeShort((target == null ? 0 : UUID_BYTES) + value.length);
        if (target != null) {
            output.writeLong(target.getMostSignificantBits());
            output.writeLong(target.getLeastSignificantBits());
        }
        output.write(value);
        output.flush();
        return requestSequence;
    }

    Packet read(int timeout) throws IOException {
        if (socket != null) socket.setSoTimeout(timeout);
        int version;
        try {
            version = input.readUnsignedByte();
        } catch (SocketTimeoutException idle) {
            return null;
        }
        // Once a frame starts, a timeout is a broken frame, even during an idle poll.
        if (socket != null) socket.setSoTimeout(TIMEOUT_MS);
        int operation = input.readUnsignedByte();
        int replySequence = input.readUnsignedByte();
        int result = input.readUnsignedByte();
        int length = input.readUnsignedShort();
        if (version != VERSION || length > MAX_PAYLOAD) throw new IOException("Invalid DirCon frame");
        byte[] payload = new byte[length];
        input.readFully(payload);
        return new Packet(operation, replySequence, result, ByteBuffer.wrap(payload));
    }

    record Packet(int operation, int sequence, int result, ByteBuffer payload) {
        ByteBuffer response(int request, int requestSequence) throws IOException {
            if (operation != request || sequence != requestSequence || result != 0) {
                throw new IOException("Unexpected DirCon response");
            }
            return payload;
        }

        UUID characteristic() throws IOException {
            if (payload.remaining() < UUID_BYTES) throw new IOException("Missing DirCon characteristic");
            return readUuid(payload);
        }
    }

    static UUID bluetoothUuid(String id) { return UUID.fromString("0000" + id + "-0000-1000-8000-00805f9b34fb"); }
    static UUID readUuid(ByteBuffer buffer) { return new UUID(buffer.getLong(), buffer.getLong()); }
}
