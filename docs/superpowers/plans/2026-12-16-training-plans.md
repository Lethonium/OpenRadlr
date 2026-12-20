# Training plans implementation (#206)

1. Test the catalog schema against built-in ERG workouts and translated names.
   Add fixed return, FTP and climbing programs as data.
2. Test scheduling with an injected clock and storage. Cover Monday rollover,
   rescheduling, stale selections, completion, rider isolation and account sync.
3. Exercise the real training control with a fake clock. Count a session only
   after riding all its blocks, including guided workouts.
4. Show the schedule under Goals and ride it from Training. Check all four
   languages, regenerate preloads, inspect phone, tablet and desktop, run make check.
