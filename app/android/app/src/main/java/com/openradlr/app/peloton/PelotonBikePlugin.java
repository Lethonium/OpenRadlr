package com.openradlr.app.peloton;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Bundle;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.RemoteException;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import androidx.annotation.RequiresApi;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.openradlr.app.BuildConfig;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.afferfree.client.IAfferFree;
import org.afferfree.client.IMetricsListener;

/** One AfferFree subscription and an optional, foreground resistance lease. */
@RequiresApi(26)
@CapacitorPlugin(name = "PelotonBike", permissions = @Permission(alias = "resistance",
        strings = "com.spop.poverlay.permission.CONTROL_BIKE_RESISTANCE"))
public final class PelotonBikePlugin extends Plugin {
    private static final String TAG = "PelotonBike";
    private static final String GRUPETTO = "com.spop.poverlay";
    private static final String STANDALONE = "org.afferfree";
    private static final String READ_PERMISSION = GRUPETTO + ".permission.AFFERFREE";
    private static final String EQUIPMENT = "org.afferfree.client.EQUIPMENT";
    private static final String USB = "org.afferfree.client.USB";
    private static final long BIND_TIMEOUT_MS = 5000;
    private static final long RETRY_MS = 2000;
    private static final long LEASE_HEARTBEAT_MS = 1500;
    private static final int DIRCON_MIN_CADENCE = 25;

    private HandlerThread thread;
    private Handler worker;
    private ExecutorService dirConWorker;
    private Context context;
    private Session session;
    private volatile boolean foreground;

    @Override public void load() {
        context = getContext().getApplicationContext();
        thread = new HandlerThread(TAG);
        thread.start();
        worker = new Handler(thread.getLooper());
        dirConWorker = Executors.newSingleThreadExecutor(action -> new Thread(action, "PelotonDirCon"));
    }

    @PluginMethod public void availability(PluginCall call) {
        worker.post(() -> call.resolve(new JSObject().put("available", findProvider() != null)));
    }

    @PluginMethod public void probeDirCon(PluginCall call) {
        if (!BuildConfig.BUNDLED_PREVIEW || !foreground) {
            call.reject("DirCon diagnostics require the foreground preview", "PELOTON_DIRCON");
            return;
        }
        try {
            var capabilities = PelotonDirConProbe.readLocal();
            var result = new JSObject()
                    .put("simulation", capabilities.simulation())
                    .put("resistance", capabilities.resistance());
            var power = capabilities.erg();
            if (power != null) {
                result.put("erg", new JSObject()
                        .put("minimumWatts", power.minimumWatts())
                        .put("maximumWatts", power.maximumWatts())
                        .put("stepWatts", power.stepWatts()));
            }
            call.resolve(result);
        } catch (IOException e) {
            call.reject("Could not read the local DirCon trainer", "PELOTON_DIRCON", e);
        }
    }

    @PluginMethod public void connect(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.trim().isEmpty() || id.length() > 64) {
            call.reject("Missing Bike+ connection ID", "PELOTON_CONNECTION");
            return;
        }
        worker.post(() -> {
            closeSession();
            session = new Session(id, call);
            session.bind();
        });
    }

    @PluginMethod public void disconnect(PluginCall call) {
        worker.post(() -> {
            if (session != null && session.id.equals(call.getString("id"))) closeSession();
            call.resolve();
        });
    }

    @PluginMethod public void requestResistancePermission(PluginCall call) {
        if (!BuildConfig.BUNDLED_PREVIEW || !foreground) {
            call.resolve(new JSObject().put("granted", false));
        } else if (getPermissionState("resistance") == PermissionState.GRANTED) {
            resistancePermissionResult(call);
        } else {
            requestPermissionForAlias("resistance", call, "resistancePermissionResult");
        }
    }

    @PermissionCallback private void resistancePermissionResult(PluginCall call) {
        call.resolve(new JSObject().put("granted", getPermissionState("resistance") == PermissionState.GRANTED));
    }

    @PluginMethod public void beginResistance(PluginCall call) {
        worker.post(() -> {
            Session.Attempt attempt = selectedAttempt(call);
            String token = call.getString("token");
            if (attempt == null) call.resolve(controlResult("connection"));
            else if (!validToken(token)) call.resolve(controlResult("unavailable"));
            else attempt.begin(token, call);
        });
    }

    @PluginMethod public void followResistance(PluginCall call) {
        worker.post(() -> {
            Session.Attempt attempt = selectedAttempt(call);
            String token = call.getString("token");
            Integer target = PelotonResistanceControl.parseTarget(call.getData().opt("target"));
            String reason = "connection";
            if (attempt != null && attempt.dirCon == null) {
                if (target == null && attempt.hasToken(token)) attempt.release("unavailable", true);
                reason = target != null && attempt.follows(token, target) ? null : attempt.endedReason(token);
            }
            call.resolve(controlResult(reason));
        });
    }

    @PluginMethod public void followSimulation(PluginCall call) {
        worker.post(() -> {
            Session.Attempt attempt = selectedAttempt(call);
            String token = call.getString("token");
            String reason = attempt == null ? "connection"
                    : attempt.followSimulation(token, simulationBytes(call.getArray("parameters")));
            call.resolve(controlResult(reason));
        });
    }

    private static byte[] simulationBytes(JSONArray values) {
        if (values == null || values.length() != 7) return null;
        byte[] command = new byte[7];
        for (int i = 0; i < command.length; i++) {
            if (!(values.opt(i) instanceof Number number)) return null;
            double value = number.doubleValue();
            if (value < 0 || value > 255 || value != Math.rint(value)) return null;
            command[i] = (byte) value;
        }
        return PelotonDirConSession.validSimulation(command) ? command : null;
    }

    private static boolean validToken(String token) { return token != null && !token.isEmpty() && token.length() <= 64; }

    private JSObject controlResult(String reason) {
        return reason == null ? new JSObject() : new JSObject().put("reason", reason);
    }

    @PluginMethod public void releaseResistance(PluginCall call) {
        worker.postAtFrontOfQueue(() -> {
            Session.Attempt attempt = selectedAttempt(call);
            String token = call.getString("token");
            if (attempt != null && validToken(token)) attempt.cancel(token);
            call.resolve();
        });
    }

    private Session.Attempt selectedAttempt(PluginCall call) {
        return session != null && session.id.equals(call.getString("id")) ? session.attempt : null;
    }

    private String controlBlockReason() {
        if (!BuildConfig.BUNDLED_PREVIEW) return "unavailable";
        if (!foreground) return "background";
        return getPermissionState("resistance") == PermissionState.GRANTED ? null : "permission";
    }

    private String currentProviderBlock() {
        try {
            PackageInfo provider = context.getPackageManager().getPackageInfo(GRUPETTO, 0);
            return PelotonResistanceControl.providerBlock(Build.MODEL, provider.versionName, PackageInfoCompat.getLongVersionCode(provider));
        } catch (PackageManager.NameNotFoundException e) {
            return "connection";
        }
    }

    private boolean confirmedTitan() {
        if (!"Peloton".equals(Build.BRAND)) return false;
        try {
            String platform = Settings.Global.getString(context.getContentResolver(), "peloton_platform");
            String variant = Settings.Global.getString(context.getContentResolver(), "peloton_platform_variant");
            return platform != null && "titan".equalsIgnoreCase(platform.trim())
                    && (variant == null || variant.trim().isEmpty() || "titan".equalsIgnoreCase(variant.trim()));
        } catch (SecurityException e) {
            return false;
        }
    }

    @Override protected void handleOnResume() { foreground = true; }

    @Override protected void handleOnPause() {
        foreground = false;
        if (worker != null) worker.postAtFrontOfQueue(() -> {
            if (session != null && session.attempt != null) session.attempt.release("background", true);
        });
    }

    @Override protected void handleOnDestroy() {
        foreground = false;
        if (worker != null) worker.post(() -> {
            closeSession();
            dirConWorker.shutdownNow();
            thread.quitSafely();
        });
    }

    private ResolveInfo exportedService(Intent intent) {
        ResolveInfo result = context.getPackageManager().resolveService(intent, 0);
        return result != null && result.serviceInfo != null && result.serviceInfo.exported ? result : null;
    }

    private boolean standaloneAvailable() {
        return exportedService(new Intent(EQUIPMENT).setPackage(STANDALONE)) != null
                || exportedService(new Intent(USB).setPackage(STANDALONE)) != null;
    }

    private Intent findProvider() {
        if (standaloneAvailable()) return null;
        Intent intent = new Intent(EQUIPMENT).setPackage(GRUPETTO);
        ResolveInfo provider = exportedService(intent);
        if (provider == null || !READ_PERMISSION.equals(provider.serviceInfo.permission)) return null;
        return intent.setComponent(new ComponentName(GRUPETTO, provider.serviceInfo.name));
    }

    private void closeSession() {
        if (session == null) return;
        Session old = session;
        session = null;
        old.close();
    }

    private final class Session {
        private final String id;
        private final Runnable retry = this::bind;
        private PluginCall pending;
        private Attempt attempt;

        private Session(String id, PluginCall pending) {
            this.id = id;
            this.pending = pending;
        }

        private void bind() {
            Intent provider = findProvider();
            if (provider == null || context.checkSelfPermission(READ_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
                unavailable("Grupetto equipment service unavailable", "PELOTON_UNAVAILABLE");
                return;
            }
            Attempt next = new Attempt();
            attempt = next;
            try {
                next.bound = context.bindService(provider, next, Context.BIND_AUTO_CREATE);
                if (next.bound) {
                    worker.postDelayed(next.timeout, BIND_TIMEOUT_MS);
                    return;
                }
            } catch (SecurityException e) {
                Log.d(TAG, "Grupetto binding denied", e);
            }
            next.lost();
        }

        private void unavailable(String message, String code) {
            if (pending != null) {
                pending.reject(message, code);
                pending = null;
                closeSession();
            } else {
                offline();
                worker.postDelayed(retry, RETRY_MS);
            }
        }

        private void offline() {
            notifyListeners("reading", new JSObject().put("id", id).put("offline", true));
        }

        private void close() {
            worker.removeCallbacks(retry);
            if (attempt != null) attempt.close();
            attempt = null;
            if (pending != null) pending.reject("Bike+ connection canceled", "PELOTON_CONNECTION");
            pending = null;
        }

        private final class Attempt implements ServiceConnection {
            private final Runnable timeout = this::lost;
            private final Runnable watchdog = this::watch;
            private IAfferFree api;
            private boolean bound;
            private long lastReceived = -1;
            private IMetricsListener listener;
            private PelotonResistanceControl.Sample sample;
            private PelotonResistanceControl control;
            private PelotonDirConLease dirCon;
            private PluginCall arming;
            private long heartbeatAt;
            private int baseline, targetAtArm;
            private boolean preferDirCon;
            private String controlToken;
            private String endedToken, endedReason;
            private String providerBlock;
            private boolean requested;

            private boolean active() { return session == Session.this && attempt == this; }

            private void subscribe() throws RemoteException {
                listener = new IMetricsListener.Stub() {
                    @Override public void onMetrics(Bundle frame) {
                        worker.post(() -> { if (listener == this) publish(frame); });
                    }
                    @Override public void onDisconnected() {
                        worker.post(() -> {
                            if (!active() || listener != this) return;
                            sample = null;
                            if (standaloneAvailable()) lost();
                            else {
                                release("stale", true);
                                offline();
                            }
                        });
                    }
                };
                api.subscribe(listener);
            }

            @Override public void onServiceConnected(ComponentName name, IBinder binder) {
                worker.post(() -> {
                    if (!active()) return;
                    worker.removeCallbacks(timeout);
                    api = IAfferFree.Stub.asInterface(binder);
                    try {
                        providerBlock = currentProviderBlock();
                        preferDirCon = confirmedTitan();
                        subscribe();
                        Bundle latest = api.getLatest();
                        Log.d(TAG, "Subscribed to Grupetto equipment");
                        if (pending != null) {
                            pending.resolve(new JSObject().put("controlSupported", BuildConfig.BUNDLED_PREVIEW)
                                    .put("controlTransport", preferDirCon ? "dircon" : "afferfree")
                                    .put("controlBlock", preferDirCon ? null : providerBlock));
                            pending = null;
                        }
                        publish(latest);
                    } catch (RemoteException | RuntimeException e) {
                        Log.d(TAG, "Grupetto subscription failed", e);
                        lost();
                    }
                });
            }

            @Override public void onServiceDisconnected(ComponentName name) { worker.post(this::lost); }
            @Override public void onBindingDied(ComponentName name) { worker.post(this::lost); }
            @Override public void onNullBinding(ComponentName name) { worker.post(this::lost); }

            private void publish(Bundle frame) {
                if (!active() || frame == null) return;
                long received = frame.getLong("receivedElapsedRealtimeMs", -1);
                if (received <= lastReceived) return;
                long elapsed = SystemClock.elapsedRealtime(), wall = System.currentTimeMillis();
                PelotonReading reading = PelotonReading.from(frame.getString("machine"), frame.getString("source"),
                        frame.getDouble("watts", Double.NaN), frame.getInt("rpm", -1), frame.getInt("resistance", -1),
                        received, elapsed, wall);
                if (reading == null) return;
                if (lastReceived < 0) Log.d(TAG, "Received a fresh Bike+ reading from Grupetto");
                lastReceived = received;
                if (controlToken != null && (sample == null || !sample.fresh(elapsed))) release("stale", true);
                int target = frame.getInt("targetResistance", -1);
                sample = new PelotonResistanceControl.Sample(reading.resistance(), target, reading.cadence(),
                        elapsed + reading.expiresAt() - wall, !frame.containsKey("targetWatts") && frame.getInt("powerMode", 0) == 0);
                if (controlToken != null) checkControl(elapsed);
                if (!active()) return;
                JSObject event = new JSObject().put("id", id).put("power", reading.power())
                        .put("cadence", reading.cadence()).put("resistance", reading.resistance()).put("expiresAt", reading.expiresAt());
                if (target >= 0 && target <= 100) event.put("targetResistance", target);
                notifyListeners("reading", event);
            }

            private String armBlockReason(String token, long now) {
                if (token.equals(endedToken)) return endedReason;
                if (api == null) return "connection";
                if (!preferDirCon && providerBlock != null) return providerBlock;
                if (controlToken != null) return "unavailable";
                String reason = controlBlockReason();
                if (reason != null) return reason;
                reason = PelotonResistanceControl.startBlockReason(sample, now);
                return preferDirCon && (reason == null || "stopped".equals(reason)) && sample.cadence() < DIRCON_MIN_CADENCE
                        ? "dirConStopped" : reason;
            }

            private void begin(String token, PluginCall call) {
                long now = SystemClock.elapsedRealtime();
                String reason = armBlockReason(token, now);
                if (reason != null) {
                    call.resolve(controlResult(reason));
                    return;
                }
                controlToken = token;
                baseline = sample.actual();
                worker.postDelayed(watchdog, 100);
                if (preferDirCon) {
                    startDirCon(call, now);
                } else {
                    control = new PelotonResistanceControl(sample, now);
                    call.resolve(new JSObject().put("baseline", baseline));
                }
            }

            private boolean hasToken(String token) { return controlToken != null && controlToken.equals(token); }

            private String endedReason(String token) { return endedToken != null && endedToken.equals(token) ? endedReason : "connection"; }

            private void cancel(String token) {
                if (hasToken(token)) release("disabled", true);
                else if (controlToken == null && !token.equals(endedToken)) {
                    // Release can overtake a queued begin on this handler.
                    endedToken = token;
                    endedReason = "disabled";
                }
            }

            private void startDirCon(PluginCall call, long now) {
                heartbeatAt = now;
                targetAtArm = sample.target();
                arming = call;
                var lease = new PelotonDirConLease(SystemClock::elapsedRealtime,
                        () -> foreground, Math.min(heartbeatAt + LEASE_HEARTBEAT_MS, sample.expiry()));
                dirCon = lease;
                dirConWorker.execute(() -> lease.run(() -> worker.post(() -> {
                    if (dirCon != lease || !checkControl(SystemClock.elapsedRealtime())) return;
                    PluginCall pending = arming;
                    arming = null;
                    pending.resolve(new JSObject().put("baseline", baseline).put("transport", "dircon"));
                }), reason -> worker.post(() -> {
                    if (dirCon == lease) release(reason, true);
                })));
            }

            private String followSimulation(String token, byte[] command) {
                if (dirCon == null || !hasToken(token) || arming != null) return endedReason(token);
                if (command == null) {
                    release("unavailable", true);
                    return "unavailable";
                }
                long now = SystemClock.elapsedRealtime();
                if (!checkControl(now)) return endedReason(token);
                heartbeatAt = now;
                dirCon.deadline(Math.min(heartbeatAt + LEASE_HEARTBEAT_MS, sample.expiry()));
                dirCon.follow(command);
                return null;
            }

            private boolean follows(String token, int target) {
                long now = SystemClock.elapsedRealtime();
                if (!hasToken(token) || !checkControl(now)) return false;
                control.heartbeat(now);
                Integer step = control.next(target, sample, now);
                if (step == null) return true;
                try {
                    // A queued oneway callback may trail the provider. Check its current
                    // target before writing so a knob turn wins even in that window.
                    Bundle snapshot = api.getLatest();
                    if (snapshot == null) {
                        release("stale", true);
                        return false;
                    }
                    publish(snapshot);
                    now = SystemClock.elapsedRealtime();
                    if (!hasToken(token) || !checkControl(now)) return false;
                    step = control.next(target, sample, now);
                    if (step == null) return true;
                    requested = true;
                    api.setResistance(step);
                    control.sent(step, now);
                    return true;
                } catch (IllegalStateException e) {
                    Log.d(TAG, "Grupetto rejected resistance", e);
                    release("provider", true);
                    return false;
                } catch (SecurityException e) {
                    release("permission", true);
                    return false;
                } catch (RemoteException e) {
                    release("connection", true);
                    return false;
                } catch (RuntimeException e) {
                    Log.d(TAG, "Could not set resistance", e);
                    release("unavailable", true);
                    return false;
                }
            }

            private boolean checkControl(long now) {
                String reason = controlBlockReason();
                if (reason == null) reason = dirCon == null ? control.reason(sample, now) : dirConBlockReason(now);
                if (reason == null) return true;
                release(reason, true);
                return false;
            }

            private String dirConBlockReason(long now) {
                if (sample == null || now - heartbeatAt >= LEASE_HEARTBEAT_MS) return "stale";
                String reason = sample.blockReason(now);
                if ("stopped".equals(reason)) return "dirConStopped";
                if (reason != null) return reason;
                if (sample.cadence() < DIRCON_MIN_CADENCE) return "dirConStopped";
                if (!dirCon.simulating() && sample.target() != targetAtArm) return "override";
                dirCon.deadline(Math.min(heartbeatAt + LEASE_HEARTBEAT_MS, sample.expiry()));
                return null;
            }

            private void watch() {
                if (controlToken != null && checkControl(SystemClock.elapsedRealtime())) worker.postDelayed(watchdog, 100);
            }

            private void release(String reason, boolean keepReading) {
                if (controlToken == null) return;
                String ended = controlToken;
                endedToken = ended;
                endedReason = reason;
                control = null;
                controlToken = null;
                if (dirCon != null) {
                    dirCon.close();
                    dirCon = null;
                }
                worker.removeCallbacks(watchdog);
                notifyListeners("reading", new JSObject().put("id", id).put("released", ended).put("reason", reason));
                if (arming != null) {
                    arming.resolve(controlResult(reason));
                    arming = null;
                }
                if (!requested || !keepReading) return;
                requested = false;
                // Grupetto associates ownership with this listener identity. Unsubscribing
                // releases its target. A fresh listener carries telemetry without that lease.
                try {
                    api.unsubscribe(listener);
                    subscribe();
                } catch (RemoteException | RuntimeException e) {
                    Log.d(TAG, "Could not renew Grupetto telemetry", e);
                    lost();
                }
            }

            private void lost() {
                if (!active()) return;
                close();
                attempt = null;
                unavailable("Could not connect to Grupetto equipment", "PELOTON_CONNECTION");
            }

            private void close() {
                worker.removeCallbacks(timeout);
                release("connection", false);
                if (api != null) {
                    try { if (listener != null) api.unsubscribe(listener); }
                    catch (RemoteException | RuntimeException e) { Log.d(TAG, "Grupetto subscription already closed", e); }
                    api = null;
                }
                if (bound) {
                    context.unbindService(this);
                    bound = false;
                }
            }
        }
    }
}
