"""What more than one type carries: the rack over the rear wheel."""
from bike import BOTH
from meshkit import catmull, turn_z, vec


def rack(bike, slot="black", half=0.066, lamp=True):
    """A tubular rack on struts from the dropouts, with a tail light behind (`half` its half width)."""
    f, high = bike.fit, bike.high
    rear = f["rear"]
    top = rear[1] + f["R"] + 0.060
    at = lambda x, y, z: vec(rear[0] + x, y, z)
    sides = 10 if high else 5
    p = bike.piece("frame", BOTH)
    rail = catmull([at(0.175, top, 0.0), at(0.172, top, half * 0.55), at(0.145, top, half), at(-0.02, top, half), at(-0.150, top, half), at(-0.185, top, half * 0.6), at(-0.190, top, 0.0)], 5 if high else 2)
    p.tube(rail, [(0, 0.0105, 0.0105, 2), (1, 0.0105, 0.0105, 2)], sides, slot, 30 if high else 12, carried=True)
    for x, foot in ((0.075, 0.004), (-0.085, -0.008)):
        p.rod(rear + vec(foot, 0.018, 0.0725), at(x, top, half), 0.0046, sides, slot)
    stay = f["seatTop"] - f["sd"] * 0.055
    p.tube(catmull([at(0.150, top, half * 0.95), stay + vec(-0.030, 0.004, 0.030), stay + vec(-0.008, 0, 0.018)], 4), [(0, 0.008, 0.008, 2), (1, 0.008, 0.008, 2)], sides, slot, 6 if high else 3)
    middle = bike.piece("frame")
    for x in (0.10, 0.02, -0.06, -0.135) if high else (0.06, -0.08):
        middle.rod(at(x, top, -half), at(x, top, half), 0.0042, sides, slot)
    if not lamp:
        return
    tail = at(-0.197, top - 0.030, 0)
    bevel = dict(bevel=0.004, segments=2) if high else {}
    middle.block((0.016, 0.034, 0.076), "black", turn_z(0, tail + vec(0.004, 0)), **bevel)
    middle.block((0.008, 0.026, 0.066), "tail", turn_z(0, tail + vec(-0.006, 0)), **(dict(bevel=0.003, segments=2) if high else {}))
    if high:
        # the spring clamp lying on the rails
        clip = catmull([at(0.150, top + 0.012, 0.0), at(0.148, top + 0.012, 0.030), at(0.10, top + 0.012, 0.040), at(-0.08, top + 0.011, 0.040), at(-0.115, top + 0.011, 0.028), at(-0.118, top + 0.011, 0.0)], 5)
        p.tube(clip, [(0, 0.005, 0.005, 2), (1, 0.005, 0.005, 2)], 6, "steel", 22, carried=True)
        middle.rod(at(0.150, top + 0.006, -0.036), at(0.150, top + 0.006, 0.036), 0.0055, 10, "steel")
