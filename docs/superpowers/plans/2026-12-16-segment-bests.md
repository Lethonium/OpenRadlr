# Segment bests implementation plan

Follow the [design](../specs/2026-12-16-segment-bests-design.md) for #202.

1. Test every bundled marker with an injected ride clock. Cover overlapping
   efforts, wrapping, interruptions and partial rides in `segments.test.js`.
   Implement the timer in `ride/segments.js`.
2. Test a reload, a failed write and merging different devices' bests.
   Add the rider key, the export and the snapshot field. Exercise deletion
   from Your data independently of laps and settings.
3. Test the ticker for each result. Connect the timer to road updates and
   translate the ticker and data controls in all four languages.
4. Ride a marked sprint on the simulator. Check the result after a reload,
   sync two browsers with an account, test the data controls at desktop,
   tablet and phone widths, and run `make check`.
