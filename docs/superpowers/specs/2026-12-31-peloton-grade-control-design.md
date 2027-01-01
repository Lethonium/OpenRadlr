# Peloton Bike+ hill simulation

Use the native Grupetto subscription already carrying Bike+ telemetry. For a
foreground road ride, the rider may opt in from the HUD or Training menu after
pedalling. The existing Climb feel slider controls the intensity. The device
reports actual and target resistance separately. The physical knob takes over and
the off action releases the target immediately.

Reuse road mass, rolling resistance, air density, drag and drafting. Use the
manual starting resistance as the reference for a flat road and map relative
load to resistance levels. Bound the changes in the native worker and wait for
the bike's acknowledgement. A stale sample, paused ride, inactive app or lost
connection revokes control. Control remains off after recovery.

Only the bundled debug APK exposes the capability. Test the model and lease
with fakes, then package the APK for a separately approved device trial.
