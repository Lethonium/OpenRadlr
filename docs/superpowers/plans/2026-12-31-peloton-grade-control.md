# Peloton Bike+ hill simulation implementation plan

Design: [Peloton Bike+ hill simulation](../specs/2026-12-31-peloton-grade-control-design.md).

- Archive the verified telemetry-only APK and its source commit.
- Test the shared road-load model, the acknowledgement and rate limits, and the
  WebView's opt-in and release paths with simulated readings.
- Add the Android permission and a foreground lease on the AfferFree listener.
- Add the rider controls and actual and target resistance readouts.
- Run CI, Android unit tests and the local visual checks. Package the opt-in
  bundled debug APK and leave the installed Bike+ APK available for regular use.
