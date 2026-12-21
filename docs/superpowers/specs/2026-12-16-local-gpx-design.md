# Ride a GPX track solo (#201)

## Start menu

On the Ride tab, **Import GPX** opens the device's file picker. A successful import
selects a new card named after the file. The rider can check the map, profile,
distance and ascent before pressing **Ride**. The card says **Solo** and explains
where it is saved. **Delete route** asks for confirmation.

Show a localised error and keep the previous selection on failure. Limit files to
8 MiB and tracks to 300 m through 100 km, checked before resampling to bound the
work. Require valid track coordinates and at least one elevation. Interpolate gaps
and reuse the CLI's smoothing, grade limits and climb detection.

## Riding

Close a track whose ends are within 200 m. For other tracks, keep the final point
and finish the ride there. Use the same road in the preview and the ride. Generate
scenery locally and use the rider's normal trainer and view controls.

## Privacy

An import belongs to one local rider. Switching riders clears their preview and
loads the next rider's cards. Removing a rider or clearing all their data also
removes their imports. The [storage and simulation decision](../../adr/0048-local-gpx-rides.md)
covers account summaries, location data and exports.
