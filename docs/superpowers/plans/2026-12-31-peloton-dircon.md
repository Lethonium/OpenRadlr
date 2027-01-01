# Peloton Bike+ DirCon implementation plan

- [x] Discover FTMS and read the trainer's capabilities against Grupetto on
  the Bike+ over `127.0.0.1:8081`.
- [x] Prepare an Android preview probe with JVM tests for the observed protocol,
  telemetry-only devices, invalid replies and the exact read-only request sequence.
- [x] Implement the native FTMS session against an injected fake DirCon server.
  Separate TCP acknowledgements from unsolicited FTMS results and match each
  result to the pending procedure. Cover timeouts, errors, lost ownership and
  socket closure while acquisition is pending. A fast enable/disable sequence
  must not leave the last command queued.
- [x] Connect the existing Peloton ride opt-in and simulated-grade path to that
  session, retaining the current AfferFree telemetry adapter. Reuse
  `encodeSimulationParameters` and the existing grade and physics inputs. Cover
  positive and negative grade, intensity, and releasing on every ride exit
  path. Keep ride and workout command dispatch tied to the active native
  lease. Verify that discovery and reconnects leave the lease idle.
- [ ] Validate the local preview with the rider's explicit approval before
  requesting a real FTMS control session.
- [ ] Add ERG as a separate user action after validating the simulation path.
  Reuse `encodeSetTargetPower` and enforce the trainer's advertised watt range
  and step before encoding.
