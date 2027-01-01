package com.openradlr.app.peloton;

import static org.junit.Assert.*;

import java.io.DataInputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketAddress;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;

public class PelotonDirConLeaseTest {
    @Test public void releasingDuringDiscoveryClosesTheSocketBeforeAcquisition() throws Exception {
        try (var server = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            server.setSoTimeout(2000);
            Socket outgoing = new Socket() {
                @Override public void connect(SocketAddress ignored, int timeout) throws IOException {
                    super.connect(new InetSocketAddress(InetAddress.getLoopbackAddress(), server.getLocalPort()), timeout);
                }
            };
            var ready = new AtomicBoolean();
            var stopped = new AtomicBoolean();
            try (var lease = new PelotonDirConLease(outgoing, () -> 0L, () -> true, 1000)) {
                var thread = new Thread(() -> lease.run(() -> ready.set(true), reason -> stopped.set(true)));
                thread.start();
                try (var peer = server.accept()) {
                    peer.setSoTimeout(2000);
                    var request = new DataInputStream(peer.getInputStream());
                    byte[] discoveryRequest = new byte[6];
                    request.readFully(discoveryRequest);
                    assertArrayEquals(new byte[] { 1, 1, 0, 0, 0, 0 }, discoveryRequest);
                    lease.close();
                    assertEquals(-1, request.read());
                } finally {
                    lease.close();
                    thread.join(TimeUnit.SECONDS.toMillis(2));
                }
                assertFalse(thread.isAlive());
                assertTrue(stopped.get());
                assertFalse(ready.get());
            }
        }
    }
}
