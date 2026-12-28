# The rider as a person: one connected human body, women and men

Part of PR #192 (`feat/cinematic-mode`). The PR does not merge before this is in and the owner is happy with it
(owner, 2026-12-21).

## Intent

The owner hates the look of the rider: it should look more realistic and balanced, above all in Cinematic, and not by
adding triangles. The generative cyclist from the second Cinematic zip "also felt wrong and off". The owner's way in:
don't see it as a rider but as a full person, an avatar. Look at it off the bike, beside the bike and in a T-pose, and
the faults show at once.

They did. Both riders are separate tubes on the same 19 bones: arms plugged onto the torso, thighs poking through the
jersey, the neck a post, the feet not attached to the socks, the face almost blank. Polishing tubes does not fix that.

## Goals

- One connected human body with real proportions, right **as a person first**: T-pose, standing, head close-up and
  beside the bike, before it goes on the bike.
- Women and men, chosen on the Look page, and a build from slim to heavy that shows.
- The new body at every graphics level. Cinematic gets sharper textures, not a rider of its own.
- Everything a rider can wear or earn today still works on it.
- No more triangles than today: a dressed rider without the bike stays at or under 3,750 (today 3,744 for the look
  measured in the test).

## Non-goals

- The bicycle, the classic rider (an earned reward), the penguin's own shape and the vehicles.
- Facial expressions, blinking, moving cloth or hair, and fingers that move one by one.
- Real hands and handlebars in the first-person view (#220). It must keep working with the new hands.
- The missing hardware bench and menu ride of the rest of PR #192. They stay open there, on their own.

## Anti-goals

- **Uncanny.** Where realism turns creepy, cover it or simplify it: sunglasses are the default, and a calm, plain face
  beats a detailed odd one.
- **A body under paint.** Clothes are fabric: no skin detail shows through a jersey, on anyone.
- A woman made from the man's shape or surface detail, or the other way round.
- Losing an earned piece, or changing how a rider looks beyond the new body, without the rider choosing it.

## Approaches

- **A. A real human base mesh (picked by the owner, 2026-12-21).** MakeHuman's base mesh and body shapes, CC0,
  reduced to our triangle count and bound to our 19 bones. Real proportions come with it. Costs: a small download, a
  generator script, and refitting everything the rider wears.
- **B. Sculpt one connected body in code.** No outside asset, full control. But code-built anatomy has looked wrong
  twice, and faces and hands are the hardest part.
- **C. Improve the tubes.** The least work. The second zip is this approach done carefully, and it fails in the same
  places.

## What the test showed

A throwaway test (outside the repo, in `~/.cache/openradlr/person-spike`; renders in
`~/.cache/openradlr/rider-review/s-*.png`) put a man, a woman and a heavy rider on the existing rig.

- It works at 3,716 triangles (3,806 with a ponytail), and `poseRide` holds hands and feet on the bike unchanged.
- Surface detail baked from the full mesh into a normal map is what makes the low triangle count look good.
- One reduced mesh carries every body shape: the shapes only move its points, so the texture layout, bone weights
  and kit painting are shared.
- Painting the kit by position on the *reduced* body gives straight hems and stripes. By position on the full mesh
  they wobble.

The owner is **not happy yet** with the details and with the woman's chest. The test's code is not to be copied in;
its lessons are:

| Seen in the test | What the real build does |
|---|---|
| Woman's chest: first points, then flat, then too stiff | A jersey shape modelled as fabric for each body (see Clothes), approved by the owner on its own |
| Dent at the man's waist | The fabric step fades out around the whole torso instead of stopping at a front/back line |
| Heavy rider broad but no belly | MakeHuman's stomach shapes added to its weight shape, which alone adds only about 6 mm |
| Glum mouth, staring eyes | A slightly relaxed, closed mouth and lids; the irises partly under the upper lid |
| Hair is a painted cap | Hair as a shape of its own with an uneven edge |
| Lenses almost black | Judged in the game's own light and sky, not the test scene |
| Ragged sleeve and leg hems | Edge loops of the mesh placed along the hems, so colour changes on an edge |

## Design

### 1. The body asset

- `tools/person/` holds a generator that downloads MakeHuman's files at a pinned commit, checks their hashes, builds
  the reduced body and writes the asset. Contributors only need it to change the body, like `make routes`.
- The asset holds: triangles, texture layout and bone weights once; then one set of point positions for each body
  (woman, man) and offsets for lean, heavy and the closed grip; the joints of each body; and masks for hair, ears, lips
  and lashes. Budget: 150 kB as transferred, plus one 512 px normal map per body (100 kB each).
- The points are available synchronously (the rig, the 2D sprites, statues and the node tests build riders
  synchronously), as a generated JS module. The normal maps load behind it; until then the body is drawn without.
- MakeHuman is credited in `client/public/js/view3d/NOTICE.md` with its CC0 licence, though CC0 does not ask for it.
- The triangles are spent where one looks: head and hands about half, the rest on the silhouette. The reduction takes
  all body shapes into account, not only the man's.

### 2. The rig

- The 19 bones, their names, `poseRide`, `poseStand`, `poseJoints`, `saddleFor` and `contactPoints` keep their contract,
  so pedalling, clips, statues and seats keep their callers unchanged.
- The rest pose is the arms hanging, from each body's own joint positions; the mesh is modelled with its arms out, and
  the skeleton is bound in that pose. Clips are angles from the rest pose, so they carry over.
- Shoulder, elbow, hip and knee are checked at their extremes: overhead, on the drops, standing on the pedals, deep
  squat, push-up. Where the skin pinches, the weights are corrected in the generator.
- Hands: relaxed, blending to a closed grip (one offset set) on handlebars and dumbbells.
- Weight and height work as today: 1.50–2.05 m and 45–120 kg, blended continuously between lean, average and heavy.

### 3. Clothes

- The body's shape under the kit is a **fabric shape**, made in the generator: skin detail is gone, the jersey spans
  from high point to high point and falls to the waist, shorts are smooth. Woman and man each have their own, and the
  woman's reads like a sports top under a jersey: a soft, natural chest, neither points nor flat.
- Hems (sleeve, shorts, sock, collar) lie on edge loops with a slight step, so cloth has a thickness.
- `kitPainter` keeps its look options and paints by body position instead of flat rectangles: all four kits, all ten
  patterns, sock heights, gloves, zip, back pockets. **Tan lines** (#233, on `main`) keep their strip of original skin at
  each hem.
- One texture per rider: colour, with the roughness in its fourth channel, so skin and fabric shine differently without
  a second texture. The normal map is shared by all riders of a body.
- Texture edge: 256 px on Low and for the cheap far riders, 512 px on Medium and High, 1024 px on Ultra and Cinematic.
  Sixteen full riders at 1024 px are about 90 MB, which only those levels may spend.
- Shoes are part of the generator: a flat sole, a real toe and heel, the sock going in.

### 4. Head

- **Sunglasses**, fitted to each face: a wrap lens with a rim and arms to the ears. Riders who never picked a look
  wear them nine times out of ten (today one in four). Whoever saved a look keeps what they saved.
- **Helmets:** the road helmet is rebuilt with sweeping vents and straps that run past the ears. Aero, cap, lemon,
  Santa hat and antlers are refitted to the new head and smooth-shaded; their designs stay.
- **Hair:** short, long and ponytail stay the three options, and the ponytail stays earned (`bendy`). `long` becomes hair
  tied low at the neck, so a woman's long hair needs nothing unlocked. The moustache is refitted.
- **Face:** the same calm face at all levels, the skin tones as today.

### 5. Choosing the body

- A new look slot `body` with the options `man` and `woman`, first on the Look page's Body tab, always open.
- It is **appended** to `LOOK_SLOTS`. The code grows by one character, inside the server's 48. Old clients ignore it, old
  codes come without it: no protocol change. The Look page therefore orders its slots separately from the code.
- Riders without a saved look, and bots, get woman or man by their id, half and half, drawn after every existing
  field so nothing else about them changes. A moustache is never rolled for a woman; anyone may pick one.
- A saved look or code without `body` stays `man`, the figure closest to today's, until the rider picks. It is not
  guessed.
- Text in all four languages.

### 6. Everything else that uses the rider

| Where | What happens |
|---|---|
| Cheap far riders | Baked from the new body; the jersey tint works as before. One body, a man's build, since they are a few pixels tall |
| Studio and road workouts | Same clips; feet, hands and knees checked on the ground for each exercise |
| Statues | The new body in bronze |
| Penguin | Dressed on the same bones, refitted where the joints moved |
| Shared vehicles, sleigh | Hands and feet checked on each seat |
| My view (first person) | The new forearms and gloves |
| 2D views | Sprites bake from the new rider |
| Look preview | Gains a "beside the bike" stance, so a rider sees their avatar as a person |

### 7. Person views on the workbench

The workbench's `rider` gets the poses `tpose` and `beside`, body and build options, and a head close-up. A script takes
one contact sheet (T-pose, standing, head, beside, riding; woman, man, heavy) for reviews. Every later change to the
rider is judged there first.

## Order of work and the owner's gates

1. Bring `main` into the branch (conflict in `view3d/world.js`; French and Spanish texts missing, which is why CI is
   red). The new rider builds on `main`'s tan lines.
2. Person views on the workbench, with today's rider, as the "before".
3. Generator and bare fabric body for woman and man. **Gate 1:** the owner approves the shape in plain grey, off the
   bike, the woman's chest on its own shots. Nothing is dressed before that.
4. Head, hair, sunglasses, helmets, shoes, kit painting. **Gate 2:** the owner approves the dressed avatars.
5. On the bike and everywhere in the table above; the `body` choice. **Gate 3:** a ride on the owner's Mac in Cinematic
   and a look on the phone.

The old body is removed at the end of step 5, not kept beside the new one.

## Verification

- **Tests (node):** the asset's shape (triangle budget, weights sum to 1, no open edges at shoulder, hip, neck and
  ankle, all bones used); hands and feet reach the bike at every height, weight and body; contact points stay on the
  ground for every clip; every kit, pattern, helmet and hair builds for both bodies; look codes with and without `body`
  read correctly in both directions; rolled looks unchanged apart from `body`, sunglasses and a woman's moustache.
- **Shots:** the contact sheet at gates 1 and 2; one world shot at the end.
- **Speed**, before and after on real devices with the bench: the Mac in Cinematic (forest is already at 34 ms, the
  limit) and the phone on Medium at 60. The rider may cost no measurable frame time. Painting a new rider's kit must
  not cause a hitch when a group comes into reach: at most 4 ms a frame, spread out if it takes longer.

## Left to the builder

- The exact split of triangles, the reduction library, and the asset's encoding within its budget.
- How kit painting is spread over frames.
- Whether the helmet's vents are cut or painted at Low.

## Calls made here, for the owner to overrule

- Saved looks without a body choice stay `man` until picked.
- Bots and riders without a look are half women, half men.
- Sunglasses for nine in ten riders without a saved look.
- `long` hair becomes a low tie; the ponytail stays an earned piece.
- Cheap far riders share one body.

## As built (2026-12-22)

- Body and shapes as designed; ADR 0050. A dressed rider has 3,100 to 3,750 triangles depending on hat and hair.
- Normal maps are about 105 kB each, a little over the 100 planned.
- Riders wear a 64 px kit at once and get 256 px, then the level's size, from the queue: even 256 px takes 20 ms to paint.
- `long` hair is a low bun. The haircut was redone after gate 2 (sideburns, round the ears, a tapered nape).
- The Look page's preview has a "Riding / Standing" switch; standing is beside the bike.
- In the downward dog the hands hang about 40 cm off the ground. So they did on the old rider: the clip needs a fix of its
  own.
