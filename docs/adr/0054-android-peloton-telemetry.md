# 0054 — Read local Bike+ telemetry through Grupetto

## Context

OpenRadlr and Grupetto can run on the same Android tablet. OpenRadlr's trainer
connection expects a separate Bluetooth peripheral. Grupetto also exposes its
equipment session over the public AfferFree Binder interface.

## Decision

Keep the transport in a native Capacitor plugin and expose a read-only trainer
adapter to the existing WebView ride. Use the MIT-licensed AfferFree 0.3.0 AIDL
contract as source so the app retains its existing minimum SDK. Enable the
adapter on Android 8 and later, using Grupetto's equipment action and its normal
read permission. Preserve the provider's expiry deadline across the bridge.

## Consequences

The current ride protocol carries measured power and cadence without a backend
change. The start panel also shows actual resistance. The Peloton path uses the
foreground WebView ride; background ownership and automatic resistance control
are outside this implementation.
