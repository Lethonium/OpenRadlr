package com.openradlr.app.peloton;

import java.io.IOException;
import java.net.Socket;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.LongSupplier;

/** Runs one cancellable socket away from the AfferFree telemetry handler. */
final class PelotonDirConLease implements AutoCloseable {
    private static final long UPDATE_INTERVAL_MS = 500;
    private final Socket socket;
    private final AtomicReference<byte[]> target = new AtomicReference<>();
    private final LongSupplier now;
    private final BooleanSupplier foreground;
    private volatile long deadline;
    private volatile boolean simulating;

    PelotonDirConLease(LongSupplier now, BooleanSupplier foreground, long deadline) {
        this(new Socket(), now, foreground, deadline);
    }

    PelotonDirConLease(Socket socket, LongSupplier now, BooleanSupplier foreground, long deadline) {
        this.socket = socket;
        this.now = now;
        this.foreground = foreground;
        this.deadline = deadline;
    }

    void deadline(long deadline) { this.deadline = deadline; }
    void follow(byte[] command) { target.set(command); }
    boolean simulating() { return simulating; }

    private boolean active() { return !socket.isClosed() && foreground.getAsBoolean() && now.getAsLong() < deadline; }

    void run(Runnable ready, Consumer<String> stopped) {
        String reason = "dirConConnection";
        try (socket) {
            if (!active()) return;
            var session = new PelotonDirConSession(PelotonDirConWire.connect(socket), this::active);
            session.acquire();
            if (!active()) return;
            ready.run();
            byte[] sent = null;
            long nextWrite = 0;
            while (active()) {
                // Consume permission-loss messages before considering a newer target.
                session.poll();
                if (now.getAsLong() < nextWrite) continue;
                byte[] command = target.getAndSet(null);
                if (command == null || Arrays.equals(sent, command)) continue;
                simulating = true;
                session.simulate(command);
                sent = command;
                nextWrite = now.getAsLong() + UPDATE_INTERVAL_MS;
            }
            reason = "stale";
        } catch (PelotonDirConSession.Failure failure) {
            reason = failure.reason;
        } catch (IOException ignored) {
            // Closing the socket interrupts a pending read or write.
        } finally {
            stopped.accept(reason);
        }
    }

    @Override public void close() {
        target.set(null);
        try { socket.close(); } catch (IOException ignored) {}
    }
}
