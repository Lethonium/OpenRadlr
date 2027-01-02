"""
The sleigh bike's extras: gold runners, a Santa's sack of presents on a rack and bells on the bar. The bike under them is
the race bike, whose meshes the client adds (`BASE` in bikeModel.js), so only the extras are built here.
"""
import math

import numpy as np
from bike import BOTH, LEVELS, Bike
from extras import rack
from meshkit import catmull, turn_z, vec


class Sleigh(Bike):
    def __init__(self, fit, level):
        self.fit = {k: np.array(v, float) if isinstance(v, list) and k != "rings" else v for k, v in fit.items()}
        self.L = LEVELS[level]
        self.high = self.L["high"]
        self.parts = {}
        rack(self)
        self.runners()
        self.sack()
        self.bells()

    def runners(self):
        """Gold runners low along both sides, curled up at both ends, a rail on posts above them."""
        f, high = self.fit, self.high
        rear, front, bb, head = f["rear"], f["front"], f["bb"], f["headBot"]
        p = self.piece("frame", BOTH)
        z = 0.24
        at = lambda x, y: vec(x, y, z)
        r, a = rear[0], front[0]
        sides = 14 if high else 8
        line = catmull([at(r - 0.34, 0.24), at(r - 0.44, 0.13), at(r - 0.32, 0.04), at(bb[0], 0.045), at(a, 0.05), at(a + 0.24, 0.1), at(a + 0.36, 0.32), at(a + 0.3, 0.54), at(a + 0.14, 0.6), at(a + 0.06, 0.48), at(a + 0.14, 0.4), at(a + 0.22, 0.46)], 12)
        p.tube(line, [(0, 0.022, 0.018, 3), (0.05, 0.040, 0.034, 3), (0.9, 0.040, 0.034, 3), (1, 0.020, 0.018, 3)], sides, "gold", 110 if high else 64, caps=(True, True))
        rail = catmull([at(r - 0.3, 0.2), at(r - 0.2, 0.19), at(a - 0.05, 0.19), at(a + 0.18, 0.24), at(a + 0.26, 0.36)], 10)
        p.tube(rail, [(0, 0.028, 0.026, 2.4), (1, 0.028, 0.026, 2.4)], sides, "gold", 40 if high else 22, caps=(True, True))
        for x in np.linspace(r - 0.2, a - 0.04, 7):
            if high:
                # turned posts
                post = [(0.0095, 0.0), (0.0095, 0.012), (0.0135, 0.020), (0.0085, 0.032), (0.0110, 0.070), (0.0085, 0.108), (0.0135, 0.120), (0.0095, 0.130), (0.0095, 0.150)]
                stand = np.array([[1, 0, 0, x], [0, 0, 1, 0.04], [0, -1, 0, z], [0, 0, 0, 1]], float)
                p.lathe(post, 10, "goldDark", at=stand)
            else:
                p.rod(at(x, 0.04), at(x, 0.19), 0.0095, 6, "goldDark")
        for start, end, thick in ((at(r, 0.19), vec(r, rear[1], 0.0735), 0.010), (at(bb[0], 0.19), bb + vec(0, -0.022, 0.036), 0.010), (at(a + 0.2, 0.44), head + vec(0.004, -0.02, 0.022), 0.011)):
            p.rod(start, end, thick, 10 if high else 6, "goldDark")
        if high:
            # finials where the curls end
            for end in (line[0], line[-1], rail[-1]):
                ball = [(0.0, -0.022), *[(0.022 * math.sin(t), -0.022 * math.cos(t)) for t in np.linspace(0.25, math.pi - 0.25, 8)], (0.0, 0.022)]
                p.lathe(ball, 14, "gold", at=turn_z(0, end))

    def bells(self):
        """Sleigh bells under the bar, slit and dimpled, and a bow with holly at the stem."""
        cp, high = self.fit["clamp"], self.high
        sides = 18 if high else 10
        p = self.piece("steer", BOTH)
        r = 0.0175
        for z in (0.07, 0.12, 0.17):
            hang = cp + vec(0.01, -0.0335, z)
            turned = np.array([[1, 0, 0, hang[0]], [0, 0, 1, hang[1]], [0, -1, 0, hang[2]], [0, 0, 0, 1]], float)
            arc = np.linspace(0, math.pi, 13 if high else 7)
            profile = [(r * math.sin(t) * (1.06 if high and abs(t - math.pi / 2) < 0.1 else 1), -r * math.cos(t)) for t in arc]
            profile[0], profile[-1] = (0.0, -r), (0.0, r)
            p.lathe(profile, sides, "gold", at=turned)
            p.rod(hang + vec(0, r - 0.002), cp + vec(0.006, -0.006, z), 0.0022, 6, "goldDark")
            if high:
                p.block((0.0030, 0.0040, 0.012), "dark", turn_z(0, hang + vec(0, -r + 0.0016)))
        bow = self.piece("steer", BOTH)
        knot = cp + vec(0.026, -0.022)
        loop = catmull([knot, knot + vec(0.012, 0.016, 0.022), knot + vec(0.010, 0.014, 0.046), knot + vec(0.008, -0.008, 0.044), knot], 6)
        bow.tube(loop, [(0, 0.005, 0.010, 3), (0.5, 0.006, 0.020, 3), (1, 0.005, 0.010, 3)], 8 if high else 5, "santa", 20 if high else 9)
        bow.tube(catmull([knot, knot + vec(0.010, -0.026, 0.012), knot + vec(0.006, -0.058, 0.022)], 5), [(0, 0.004, 0.010, 3), (1, 0.004, 0.018, 3)], 6, "santa", 8 if high else 3, caps=(False, True))
        self.piece("steer").block((0.018, 0.020, 0.020), "santa", turn_z(0, knot), **(dict(bevel=0.005, segments=2) if high else {}))
        for angle in (0.5, -0.9) if high else (0.5,):
            leaf = [(0, 0), (0.010, -0.007), (0.018, -0.005), (0.026, -0.010), (0.038, 0.0), (0.026, 0.010), (0.018, 0.005), (0.010, 0.007)]
            bow.slab(leaf, 0.008, 0.0105, "green", turn_z(angle + 1.4, knot + vec(0.006, 0.004, 0.006)))

    # ---------- the sack

    def sack(self):
        """A stuffed cloth sack lying back on the rack, presents pushing at the cloth and spilling out of its mouth."""
        f, high = self.fit, self.high
        rear = f["rear"]
        top = rear[1] + f["R"] + 0.06
        profile = catmull([vec(*q) for q in ((0, 0), (0.1, 0.005), (0.17, 0.03), (0.205, 0.09), (0.215, 0.17), (0.195, 0.25), (0.145, 0.32), (0.08, 0.37), (0.062, 0.385), (0.072, 0.4), (0.105, 0.43), (0.125, 0.455), (0.115, 0.468))], 4 if high else 1)
        lumps = ((0.4, 0.12, 0.3, 0.35), (2.1, 0.2, 0.26, 0.32), (3.6, 0.1, 0.22, 0.4), (5.0, 0.24, 0.28, 0.3), (1.2, 0.28, 0.2, 0.3), (4.3, 0.06, 0.18, 0.35))

        def shape(x, y, z):
            a = math.atan2(z, x)
            k = 1 + 0.04 * math.sin(6 * a + y * 11) + 0.025 * math.sin(3 * a - y * 7)
            if high:
                # folds gathering towards the neck
                k += 0.055 * math.exp(-(((y - 0.385) / 0.075) ** 2)) * math.sin(17 * a + 9 * y)
            if y < 0.36:
                for angle, height, strength, width in lumps:
                    d = math.atan2(math.sin(a - angle), math.cos(a - angle))
                    k += strength * math.exp(-(d * d) / width**2 - (y - height) ** 2 / 0.004)
            h = y / 0.468
            flop = max(0, y - 0.33)
            return vec(x * k - flop * 0.9, (y * 0.5 if y < 0.05 else y) - flop * flop * 5 - (0 if z > 0 else 0.012 * math.sin(math.pi * h)), z * k * 0.9 - 0.12 * h * h - flop * 1.6)

        tilt = 0.5
        c, s = math.cos(tilt), math.sin(tilt)
        at = vec(rear[0] - 0.12, top + 0.01)

        def place(v):
            x, y, z = v * vec(1.28, 1.25, 1.2)
            return vec(x * c - y * s, x * s + y * c, z) + at

        sides = 68 if high else 24
        p = self.piece("frame")
        # Lathed about its height: outside faces where the profile climbs, seen with the angle running the other way.
        rings = [[place(shape(max(r, 1e-4) * math.cos(-t), y, max(r, 1e-4) * math.sin(-t))) for t in np.arange(sides) / sides * math.tau] for r, y, _ in profile]
        p.rings(rings, "santa", caps=(True, False))
        # the inside of the mouth
        mouth_rim = np.array(rings[-1])
        middle = mouth_rim.mean(axis=0)
        sunk = place(shape(0, 0.43, 0))
        p.rings([mouth_rim, (mouth_rim - middle) * 0.9 + middle * 0.5 + sunk * 0.5], "santaDark", caps=(False, True))
        neck = place(shape(0, 0.385, 0))
        # the drawstring round the neck follows the cloth
        ring = np.array([place(shape(0.070 * math.cos(t), 0.385, 0.070 * math.sin(t))) for t in np.linspace(0, math.tau, 29 if high else 13)])
        p.tube(ring, [(0, 0.020, 0.020, 2), (1, 0.020, 0.020, 2)], 8 if high else 5, "gold", 28 if high else 12, carried=True)
        for first, second in (((0.07, -0.09, 0.09), (0.05, -0.17, 0.1)), ((0, -0.08, 0.11), (-0.03, -0.13, 0.13))):
            p.tube(catmull([neck + vec(0.03, -0.01, 0.07), neck + vec(*first), neck + vec(*second)], 6), [(0, 0.013, 0.013, 2), (0.9, 0.013, 0.013, 2), (1, 0.022, 0.022, 2)], 7 if high else 4, "gold", 10 if high else 4, caps=(True, True))
        mouth = place(shape(0, 0.468, 0))
        presents = ((0.11, 0.11, 0.11, "green", "gold", 0.02, 0.02, 0, 0.9, 0.3), (0.08, 0.14, 0.08, "blue", "white", -0.05, 0.05, -0.05, 0.3, -0.4), (0.09, 0.07, 0.12, "gold", "santa", 0.05, 0.06, -0.08, -0.5, 0.6), (0.07, 0.07, 0.07, "purple", "gold", -0.02, 0.1, 0.04, 1.2, 0.2))
        for w, h, d, paper, ribbon, dx, dy, dz, rz, rx in presents:
            cz, sz, cx, sx = math.cos(rz), math.sin(rz), math.cos(rx), math.sin(rx)
            m = np.eye(4)
            m[:3, :3] = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
            m[:3, 3] = mouth + vec(dx, dy, dz)
            p.block((w, h, d), paper, m, **(dict(bevel=0.0025, segments=2) if high else {}))
            p.block((w + 0.004, h + 0.004, 0.016), ribbon, m)
            p.block((0.016, h + 0.004, d + 0.004), ribbon, m)
            if high:
                # a bow on top: two loops
                for side in (1, -1):
                    bow = [vec(0, h / 2, 0), vec(side * 0.012, h / 2 + 0.016, 0.004), vec(side * 0.026, h / 2 + 0.014, 0.002), vec(side * 0.020, h / 2 + 0.002, 0), vec(0, h / 2, 0)]
                    line = catmull(bow, 4) @ m[:3, :3].T + m[:3, 3]
                    p.tube(line, [(0, 0.003, 0.010, 3), (0.5, 0.003, 0.014, 3), (1, 0.003, 0.010, 3)], 6, ribbon, 12)
        # a striped candy cane
        cane = catmull([mouth + vec(*q) for q in ((-0.06, -0.02, 0.05), (-0.1, 0.12, 0.07), (-0.09, 0.19, 0.08), (-0.04, 0.21, 0.08), (-0.02, 0.17, 0.08))], 10)
        around = 12 if high else 5
        rows = 64 if high else 16
        stripe = lambda i, j: "santa" if i // (4 if high else 2) % 2 else "white"
        p.tube(cane, [(0, 0.022, 0.022, 2), (1, 0.022, 0.022, 2)], around, stripe, rows, caps=(True, True), carried=True)
