# 43. Share one audio mixer across rides

Date: 2026-12-16 · Status: proposed

## Context

Workout beeps owned an audio context per workout. Ride sounds, world sounds and
radio need independent levels under the same mute control. Browsers can block
audio started after the asynchronous join.

## Decision

Start one Web Audio context from a user gesture. Its ride, world, radio and cues
inputs feed a master gain. The mixer follows the active rider's storage (ADR 0028).
A ride owns its sources and stops them when it ends. Speech synthesis has a
separate output and follows master volume and mute.

## Consequences

World and radio sources can connect to the same graph later. Trainer state and
server ticks drive synthesis independently of rendering. Without Web Audio the
ride, visual feedback and workout vibration still work. No network messages change.
