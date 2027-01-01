# 0055 — Scope Peloton hill simulation to a foreground ride

## Context

The Peloton adapter reads Grupetto's local Binder service. Grupetto accepts an
absolute Bike+ resistance percentage and associates its target with a metrics
subscription. The Bike+ API supplies no road-grade command or calibrated
conversion between resistance levels and road force.

## Decision

An explicitly enabled foreground ride converts the established OpenRadlr wheel
load to a change around the rider's starting resistance. The reference is a
flat road at the speed and drafting conditions when the rider arms control.
The existing Climb feel slider scales that change. The Android worker holds an
ephemeral lease after Android permission is granted. It accepts a step of one
point at most once per second, within 12 points of the starting level and within
the device range. It requires fresh readings and the target echo. The rider's
knob takes precedence.

## Consequences

Leaving the ride, pausing, opening another app, losing data or detecting an
override ends the lease. Unsubscribing its listener releases the target through
Grupetto. A new read listener preserves telemetry, and another explicit opt-in
is needed for control. Control is available in the bundled debug build for
physical verification. Actual and reported target resistance remain separate.
