# Peloton Bike+ implementation plan

Design: [Peloton Bike+ through Grupetto](../specs/2026-12-31-peloton-afferfree-design.md).

- Preserve the current source, APK and signing identity for an in-place rollback.
- Start the integration branch from the public server's v0.6.0 release.
- Add tests for complete samples, expiry, disconnect and trainer telemetry.
- Add the Android read bridge, the web device adapter and the trainer action.
- Run the client and Android checks. Build the bundled debug APK and verify the
  installed manifest, native provider connection and device panel on the Bike+.
- Hand off the live measurement check to the rider for pedalling.
