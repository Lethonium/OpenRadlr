# Peloton Bike+ through Grupetto

OpenRadlr for Android offers a Peloton Bike+ connection in the smart trainer
panel when the local Grupetto equipment service is available. The rider starts
the connection explicitly. The existing Bluetooth chooser stays available.

Bind to Grupetto using the versioned AfferFree AIDL contract and read the complete
Bike+ sample. Publish watts and cadence through the existing trainer event and
ride telemetry. Keep actual resistance with the sample for the device check.
Reject missing measurements and expire them using the provider's source-specific
age limits. On a sensor disconnect, invalidate the sample and retain the
subscription. On Binder loss, release the old binding and reconnect while the
device is selected. Switching trainers releases the subscription.

This first implementation keeps the Peloton ride in the foreground WebView
path. It exposes read methods only and grants no resistance-control permission.
Local verification uses the bundled debug client with the public OpenRadlr server.
