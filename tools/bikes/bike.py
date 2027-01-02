"""
The bike every type starts from: a race bike, built part by part in Blender on the fit of `bikeGeometry`. The other
types (`kinds.py`) change its numbers and replace the parts that differ.

Each part is a list of pieces; a piece is stored once with its copies (spokes, teeth, chain links, the other side).
Colours are names of slots, the client's `bikeModel.js` gives them a colour and a finish.
"""
import math

import numpy as np
from meshkit import Piece, along, belt, catmull, lengths, letters, stand, turn_z, unit, vec

BOTH = ((0, 0, 0, 0, 0), (0, 0, 0, 0, 1))
CHAIN_PITCH = 0.0127

LEVELS = {
    "mid": dict(high=False, round=48, tyre=8, tube=12, steps=10, small=8, bar=8, bar_rings=26, cells=0),
    "high": dict(high=True, round=96, tyre=14, tube=20, steps=18, small=14, bar=14, bar_rings=0, cells=18),
}


def round_z(count, start=0.0):
    """Copies turned evenly about z."""
    return tuple((0, 0, 0, start + k / count * math.tau, 0) for k in range(count))


def pitch_radius(teeth):
    return CHAIN_PITCH / 2 / math.sin(math.pi / teeth)


class Bike:
    """The chain runs `CHAIN_Z` to the right, on the big ring and sprocket `CHAIN_SPROCKET` (the largest is 0)."""

    CHAIN_Z = 0.046
    SPROCKETS = (30, 27, 24, 21, 19, 17, 16, 15, 14, 13, 12, 11)
    CHAIN_SPROCKET = 7
    SPROCKET_GAP = 0.0035
    """From the hub down to the pulleys of the rear derailleur."""
    GUIDE, TENSION = (0.014, -0.066), (0.044, -0.141)
    ROTOR_Z = -0.0525
    """The tyre's half width, the rim's outer edge below the tread, the rim's depth and its half widths, outside in."""
    TYRE = 0.0145
    RIM_OUT = 0.027
    RIM_DEPTH = 0.047
    RIM_HALF = (0.0125, 0.0142, 0.0148, 0.0118, 0.0072, 0.0036)
    RIM_MARKS = True
    """Half the hubs' widths, and how far the stays and the fork blades give way to a wider tyre."""
    HUB_REAR, HUB_FRONT = 0.0605, 0.0565
    WIDER = 0.0
    """How far the bar's drops lean out."""
    FLARE = 0.0
    BOTTLES = ((0.43, 0.067), (0.44, 0.062))
    SPOKE = "spoke"
    DOWN = ((0, 0.056, 0.070, 3.4), (0.13, 0.055, 0.058, 3.2), (0.32, 0.055, 0.047, 2.9), (0.8, 0.054, 0.044, 2.7), (0.93, 0.062, 0.041, 2.5), (1, 0.085, 0.036, 2.3))
    TOP = ((0, 0.056, 0.026, 2.4), (0.08, 0.036, 0.029, 2.6), (0.5, 0.030, 0.034, 3), (0.88, 0.036, 0.036, 2.7), (1, 0.058, 0.034, 2.4))
    SEAT = ((0, 0.052, 0.068, 3), (0.16, 0.046, 0.046, 2.7), (0.45, 0.044, 0.033, 2.5), (0.9, 0.044, 0.031, 2.4), (1, 0.045, 0.032, 2.4))
    COLLAR = (0.050, 0.037)
    TOP_AT_HEAD = 0.030
    LETTERS = 0.029
    ARM = "dark"
    FORK, FORK_MARK = "frame", "accent"
    DISC = True
    """The fork blades, and where the spokes start on the hubs."""
    BLADE = ((0, 0.034, 0.018, 2.5), (0.07, 0.050, 0.026, 2.5), (0.16, 0.046, 0.020, 2.6), (0.4, 0.040, 0.0140, 2.5), (0.8, 0.029, 0.0115, 2.5), (1, 0.023, 0.0115, 2.5))
    FLANGE_REAR = FLANGE_FRONT = 0.0205

    def __init__(self, fit, level):
        self.fit = {k: np.array(v, float) if isinstance(v, list) and k != "rings" else v for k, v in fit.items()}
        self.L = LEVELS[level]
        self.high = self.L["high"]
        self.parts = {}
        self.frame()
        self.drivetrain()
        self.seat()
        self.wheel("frontWheel", False)
        self.wheel("rearWheel", True)
        self.steering()
        self.crank()
        self.pedal()

    def piece(self, part, copies=((0, 0, 0, 0, 0),)):
        made = Piece(copies)
        self.parts.setdefault(part, []).append(made)
        return made

    # ---------- frame

    def frame(self):
        f, L = self.fit, self.L
        bb, sd, ax, up = f["bb"], f["sd"], f["ax"], f["up"]
        sides, steps = L["tube"], L["steps"]
        p = self.piece("frame")
        # head tube: an hourglass, deeper at the lower bearing
        top, bottom = f["headTop"] + up * 0.010, f["headBot"] + ax * 0.008
        p.tube([top, bottom], [(0, 0.045, 0.041, 2.3), (0.35, 0.046, 0.037, 2.3), (0.7, 0.052, 0.040, 2.3), (1, 0.056, 0.049, 2.2)], sides, "accent", steps)
        p.lathe([(0.0, -0.003), (0.0222, -0.003), (0.0222, 0.0), (0.0195, 0.003), (0.0, 0.003)], sides + 4, "dark", at=stand(top, up))
        # down tube: a cut-off wing profile, flaring into the head tube and the bottom bracket
        down = [bb + vec(0.004, 0.002), f["headBot"] + up * 0.040]
        down_stations = self.DOWN
        p.tube(down, down_stations, sides, "frame", steps)
        # top tube, flat and wide, flaring at both ends
        p.tube([f["seatTop"] - sd * 0.022, f["headTop"] + ax * self.TOP_AT_HEAD], self.TOP, sides, "frame", steps)
        # seat tube, hollowed behind for the wheel
        p.tube([bb, f["seatTop"] + sd * 0.010], self.SEAT, sides, "frame", steps, caps=(False, True))
        # the seat clamp's collar
        deep, wide = self.COLLAR
        p.tube([f["seatTop"] - sd * 0.004, f["seatTop"] + sd * 0.014], [(0, deep - 0.0025, wide - 0.0025, 2.4), (0.12, deep, wide, 2.4), (0.88, deep, wide, 2.4), (1, deep - 0.004, wide - 0.004, 2.4)], sides, "accent", caps=(False, True))
        self.shell()
        self.stays(bb + (f["seatTop"] - bb) * 0.84)
        self.trim(p, down)
        for place, tube, side in zip(self.BOTTLES, ("headBot", "seatTop"), (1, -1)):
            self.bottle(bb, f[tube], *place, side)
        # rear brake, flat on the chain stay
        angle = math.atan2(0.055, 0.31)
        self.caliper("frame", turn_z(-angle, f["rear"] + vec(0.083, 0.022, self.ROTOR_Z)))

    def shell(self):
        """Bottom bracket shell and bearing cups."""
        L, bb = self.L, self.fit["bb"]
        b = self.piece("frame", BOTH)
        b.lathe([(0.0285, 0.0), (0.0285, 0.030), (0.0265, 0.0335), (0.0235, 0.0345), (0.0235, 0.0395), (0.0145, 0.0405)], L["round"] // 2, ["frame", "frame", "frame", "dark", "dark"], at=turn_z(0, bb))

    def stays(self, high_end):
        """Chain stays, seat stays (from `high_end` on the seat tube) and dropouts, the left ones mirrored."""
        f, L = self.fit, self.L
        bb, rear, sides, steps = f["bb"], f["rear"], L["tube"], L["steps"]
        stay = self.piece("frame", BOTH)
        line = catmull([bb + vec(-0.002, 0.002, 0.026), bb + vec(-0.075, 0.008, 0.0335 + self.WIDER * 0.4), bb + (rear - bb) * 0.512 + vec(0, -0.005, 0.046 + self.WIDER * 0.4), bb + (rear - bb) * 0.744 + vec(0, -0.001, 0.0605), rear + vec(0.004, -0.001, 0.0665)], 8)
        stay.tube(line, [(0, 0.044, 0.020, 2.6), (0.22, 0.039, 0.0125, 2.8), (0.6, 0.027, 0.013, 2.6), (0.85, 0.022, 0.0115, 2.5), (1, 0.021, 0.011, 2.5)], sides - 4 if self.high else 8, "frame", steps, caps=(False, True))
        line = catmull([high_end + vec(0.004, 0, 0.007), high_end + vec(-0.030, -0.030, 0.0205 + self.WIDER), high_end + (rear - high_end) * 0.45 + vec(0.004, 0, 0.040 + self.WIDER * 0.5), rear + (high_end - rear) * 0.2 + vec(0, 0, 0.0605), rear + vec(0.006, 0.012, 0.0665)], 8)
        stay.tube(line, [(0, 0.034, 0.014, 2.4), (0.15, 0.024, 0.0105, 2.6), (0.6, 0.0175, 0.010, 2.6), (1, 0.017, 0.010, 2.5)], sides - 4 if self.high else 8, "frame", steps, caps=(False, True))
        stay.rod(rear + vec(0, 0, 0.0605), rear + vec(0, 0, 0.0728), 0.0135, L["small"], "frame", 0.0015)
        stay.rod(rear + vec(0, 0, 0.0728), rear + vec(0, 0, 0.0742), 0.0075, L["small"], "dark", 0.0006)
        if self.high:
            stay.bolt(rear + vec(0, 0, 0.0742), (0, 0, 1), 0.005, "steel")

    def trim(self, p, down):
        """Lettering and bands in the trim colour."""
        sides, bb, sd, down_stations = self.L["tube"], self.fit["bb"], self.fit["sd"], self.DOWN
        # the trim: lettering on both sides of the down tube, or a plain band where nobody could read it
        if self.high:
            self.lettering(down, down_stations)
            for share in (0.25, 0.30):
                p.tube([bb + sd * share * 0.9, bb + sd * (share * 0.9 + 0.014)], [(0, self.SEAT[2][1] + 0.0012, self.SEAT[2][2] + 0.0015, 2.5), (1, self.SEAT[2][1] + 0.0012, self.SEAT[2][2] + 0.0012, 2.5)], sides, "accent")
        else:
            a, c = (down[0] + (down[1] - down[0]) * t for t in (0.36, 0.72))
            p.tube([a, c], [(0, self.DOWN[2][1] + 0.0015, self.DOWN[2][2] + 0.0015, 2.9), (1, self.DOWN[3][1] + 0.0022, self.DOWN[3][2] + 0.0022, 2.75)], sides, "accent", 3)

    def lettering(self, line, stations):
        """OPENRADLR on both sides of the down tube, laid on its curved wall."""
        a, b = line
        long = np.linalg.norm(b - a)
        t = unit(b - a)
        n = vec(-t[1], t[0])
        keys = np.array(stations)
        points, faces = letters("OPENRADLR", self.LETTERS, 6)
        for side in (1, -1):
            out = []
            for x, y in points:
                share = 0.56 + side * x / long
                i = min(np.searchsorted(keys[:, 0], share, side="right") - 1, len(keys) - 2)
                f = np.clip((share - keys[i, 0]) / (keys[i + 1, 0] - keys[i, 0]), 0, 1)
                depth, width, power = keys[i, 1:] + (keys[i + 1, 1:] - keys[i, 1:]) * f * f * (3 - 2 * f)
                z = width / 2 * (1 - min(abs(2 * y / depth), 0.99) ** power) ** (1 / power) + 0.0007
                out.append(a + t * share * long + n * y + vec(0, 0, side * z))
            self.piece("frame").add(out, faces, "accent")

    def bottle(self, a, b, share, lift, side):
        """A bottle in its cage beside the tube from `a` to `b`, `lift` from its middle line."""
        L = self.L
        t = unit(b - a)
        out = vec(-t[1], t[0]) * side
        foot = a + (b - a) * share + out * lift - t * 0.095
        p = self.piece("frame")
        r = 0.0365
        if self.high:
            profile = [(0, 0), (0.030, 0), (r - 0.001, 0.003), (r, 0.008), (r, 0.098), (r - 0.0035, 0.103), (r - 0.0035, 0.114), (r, 0.119), (r, 0.140), (r - 0.004, 0.152), (0.0275, 0.158), (0.0305, 0.1585), (0.0315, 0.161), (0.0315, 0.171), (0.028, 0.176), (0.013, 0.182), (0.011, 0.184), (0.011, 0.190), (0.0135, 0.192), (0.0125, 0.201), (0.006, 0.203), (0, 0.203)]
            slots = ["bottle"] * 10 + ["dark"] * 7 + ["tape"] * 4
        else:
            profile = [(0, 0), (r - 0.001, 0.002), (r, 0.008), (r, 0.140), (0.0285, 0.157), (0.0315, 0.160), (0.0315, 0.171), (0.012, 0.183), (0.0125, 0.201), (0, 0.203)]
            slots = ["bottle"] * 4 + ["dark"] * 3 + ["tape"] * 2
        p.lathe(profile, L["round"] // 4 + (4 if self.high else 0), slots, at=stand(foot, t))
        # the cage: a spine on the tube and two arms round the bottle
        arms = self.piece("frame", BOTH)
        reach = r + 0.0015
        spine = foot - out * reach
        self.piece("frame").tube([spine - t * 0.002, spine + t * 0.125], [(0, 0.004, 0.022, 4), (1, 0.004, 0.016, 4)], 8, "carbon", caps=(True, True))
        for start, rise in ((0.030, 0.050), (0.100, 0.022)) if self.high else ((0.055, 0.045),):
            line = []
            for k in range(13):
                turn = k / 12 * 2.35
                line.append(foot + t * (start + rise * math.sin(k / 12 * math.pi / 2)) - out * reach * math.cos(turn) + vec(0, 0, reach * math.sin(turn)))
            # The arm's flat side lies on the bottle: its rings are set by hand, along the bottle and away from it.
            rings = []
            for k in range(0, 13, 1 if self.high else 2):
                away = unit(line[k] - foot - t * ((line[k] - foot) @ t))
                wide = 0.0085 - 0.0035 * k / 12
                rings.append([line[k] + away * u + t * v for u, v in ((0, -wide), (0.0026, -wide * 0.7), (0.0026, wide * 0.7), (0, wide))])
            arms.rings([ring[::-1] for ring in rings], "carbon")
        self.piece("frame").slab([(-0.004, -0.014), (0.030, -0.018), (0.034, 0), (0.030, 0.018), (-0.004, 0.014)], -0.003, -0.0005, "carbon", at=self.basis(spine, out, vec(0, 0, side), t))

    @staticmethod
    def basis(at, x, y, z):
        m = np.eye(4)
        m[:3, :3] = np.array([x, y, z]).T
        if np.linalg.det(m[:3, :3]) < 0:
            m[:3, 1] *= -1
        m[:3, 3] = at
        return m

    def caliper(self, part, at):
        """A flat-mount brake caliper along +x, its slot over the rotor at z = 0."""
        p = self.piece(part)
        outline = [(-0.030, -0.013), (0.030, -0.013), (0.034, -0.007), (0.026, 0.006), (0.010, 0.014), (-0.014, 0.014), (-0.030, 0.004)]
        if not self.high:
            p.slab(outline, -0.015, 0.011, "dark", at)
            return
        p.slab(outline, -0.0165, -0.003, "dark", at, 0.0035, 2)
        p.slab(outline, 0.003, 0.0125, "dark", at, 0.003, 2)
        p.slab([(-0.016, 0.002), (0.014, 0.002), (0.010, 0.0165), (-0.012, 0.0165)], -0.004, 0.004, "alloy", at, 0.001)
        for x in (-0.006, 0.006):
            p.bolt((at @ [x, 0.002, -0.0165, 1])[:3], at[:3, :3] @ vec(0, 0, -1), 0.0045, "steel")

    # ---------- chain and derailleurs

    def drivetrain(self):
        f, L = self.fit, self.L
        bb, rear = f["bb"], f["rear"]
        big = pitch_radius(f["rings"][0])
        guide, tension = rear + vec(*self.GUIDE), rear + vec(*self.TENSION)
        pulley = pitch_radius(12)
        line = belt([(bb, big, 1), (rear, pitch_radius(self.SPROCKETS[self.CHAIN_SPROCKET]), 1), (guide, pulley, -1), (tension, pulley, 1)])
        self.chain(line)
        self.rear_derailleur(guide, tension, pulley)
        if len(f["rings"]) > 1:
            self.front_derailleur(big)

    def chain(self, line):
        """The chain along a closed line: links, or a band."""
        line = line + vec(0, 0, self.CHAIN_Z)
        if self.high:
            count = 2 * round(lengths(line)[-1] / CHAIN_PITCH / 2)
            at = along(line, np.arange(count + 1) / count)
            spots = [(*((a + b) / 2), math.atan2(b[1] - a[1], b[0] - a[0]), 0) for a, b in zip(at, at[1:])]
            half = CHAIN_PITCH / 2
            outline = [(-half - 0.0028, -0.0028), (-half, -0.0041), (-0.002, -0.0030), (0.002, -0.0030), (half, -0.0041), (half + 0.0028, -0.0028), (half + 0.0028, 0.0028), (half, 0.0041), (0.002, 0.0030), (-0.002, 0.0030), (-half, 0.0041), (-half - 0.0028, 0.0028)]
            for first, near, slot in ((0, 0.0019, "chain"), (1, 0.0012, "steel")):
                link = self.piece("frame", tuple(spots[first::2]))
                for side in (1, -1):
                    link.slab(outline, *sorted((side * near, side * (near + 0.0009))), slot, hidden=-side)
                if first:
                    for x in (-half, half):
                        link.lathe([(0.0038, -0.0012), (0.0038, 0.0012)], 6, "chain", at=turn_z(0, (x, 0, 0)))
        else:
            chain = self.piece("frame")
            keep = [0]
            for i in range(1, len(line) - 1):
                back, ahead = unit(line[i] - line[keep[-1]]), unit(line[i + 1] - line[i])
                if back @ ahead < math.cos(0.16) or (np.linalg.norm(line[i] - line[keep[-1]]) > 0.35):
                    keep.append(i)
            ring = line[keep]
            tangents = [unit(ring[(i + 1) % len(ring)] - ring[i - 1]) for i in range(len(ring))]
            chain.rings([[c + np.cross(vec(0, 0, 1), t) * n + vec(0, 0, z) for n, z in ((0.0037, -0.0028), (0.0037, 0.0028), (-0.0037, 0.0028), (-0.0037, -0.0028))] for c, t in zip(ring, tangents)], "chain", caps=(False, False), closed=True)

    def rear_derailleur(self, guide, tension, pulley):
        """Hanger, body, motor and the cage with its two pulleys."""
        L, rear = self.L, self.fit["rear"]
        d = self.piece("frame")
        knuckle = rear + vec(-0.004, -0.030, 0.066)
        d.slab([(-0.008, -0.034), (0.006, -0.034), (0.012, 0.0), (-0.010, 0.0)], 0.0625, 0.0685, "dark", turn_z(0, rear))
        bevel = dict(bevel=0.003, segments=2) if self.high else {}
        d.rod(knuckle + vec(0, 0, -0.004), knuckle + vec(0, 0, 0.013), 0.0105, L["small"], "dark", 0.002)
        arm = guide - knuckle
        d.slab([(-0.012, -0.011), (np.linalg.norm(arm[:2]) + 0.008, -0.010), (np.linalg.norm(arm[:2]) + 0.010, 0.008), (-0.006, 0.013)], -0.006, 0.012, "dark", turn_z(math.atan2(arm[1], arm[0]), knuckle), **bevel)
        d.block((0.036, 0.022, 0.020), "black", turn_z(-0.9, guide + vec(-0.016, 0.010, self.CHAIN_Z + 0.019)), **bevel)
        d.rod(guide + vec(0, 0, self.CHAIN_Z + 0.006), guide + vec(0, 0, self.CHAIN_Z + 0.022), 0.0125, L["small"], "dark", 0.002)
        long = np.linalg.norm(tension - guide)
        down = math.atan2(*(tension - guide)[1::-1])
        outline = [(-0.010, -0.006), (-0.004, -0.0115), (long * 0.5, -0.0075), (long + 0.004, -0.0115), (long + 0.011, 0.0), (long + 0.004, 0.0115), (long * 0.5, 0.0055), (-0.004, 0.0115), (-0.010, 0.006)]
        for z in (-0.0062, 0.0048):
            d.slab(outline, z, z + 0.0016, "carbon", turn_z(down, guide + vec(0, 0, self.CHAIN_Z)))
        for hub in (guide, tension):
            if self.high:
                wheel = self.piece("frame", tuple((*hub[:2], self.CHAIN_Z, k / 12 * math.tau, 0) for k in range(12)))
                wheel.teeth(12, pulley, 0.008, 0, 0.0022, "black")
                d.bolt(hub + vec(0, 0, self.CHAIN_Z + 0.0064), (0, 0, 1), 0.0045, "steel")
            d.rod(hub + vec(0, 0, self.CHAIN_Z - 0.0055), hub + vec(0, 0, self.CHAIN_Z + 0.0055), 0.009 if self.high else pulley - 0.002, L["small"], "black")

    def front_derailleur(self, big):
        """A cage over the big ring, its body on the seat tube."""
        bb = self.fit["bb"]
        bevel = dict(bevel=0.003, segments=2) if self.high else {}
        cage = self.piece("frame")
        for z in (0.0385, 0.0515):
            outer = [(math.cos(a) * r, math.sin(a) * r) for r, run in ((big + 0.0045, np.linspace(1.50, 2.12, 7)), (big + 0.021, np.linspace(2.08, 1.56, 7))) for a in run]
            cage.slab(outer[::-1], z, z + 0.0014, "alloy" if self.high else "dark", turn_z(0, bb))
        over = bb + (big + 0.019) * vec(math.cos(1.9), math.sin(1.9))
        cage.block((0.012, 0.003, 0.0145), "alloy", turn_z(0.33, over + vec(0, 0.001, self.CHAIN_Z - 0.0003)))
        cage.block((0.040, 0.026, 0.022), "dark", turn_z(0.28, over + vec(0.004, 0.012, 0.030)), **bevel)
        if self.high:
            cage.bolt(over + vec(0.004, 0.012, 0.041), (0, 0, 1), 0.004, "steel")

    # ---------- saddle and post (its origin is the saddle's top, it slides in the seat tube)

    def seat(self):
        f, L = self.fit, self.L
        sd = f["sd"]
        p = self.piece("saddle")
        # the shell: rings across, from the tail to the nose; a channel runs along its middle
        columns = 15 if self.high else 7
        rows = (1 - np.cos(np.linspace(0, math.pi, 24 if self.high else 11))) / 2
        half_width = lambda t: np.interp(t, [0, 0.01, 0.03, 0.10, 0.25, 0.40, 0.55, 0.75, 0.94, 0.98, 1], [0.022, 0.038, 0.050, 0.065, 0.0715, 0.060, 0.040, 0.0245, 0.0195, 0.015, 0.006])
        rings = []
        for t in rows:
            x = -0.140 + 0.255 * t
            w = half_width(t)
            # The tail kicks up a little, the nose drops.
            crown = 0.002 - 0.030 * max(0, t - 0.85) ** 1.5 * 3 + 0.05 * max(0, 0.18 - t) ** 1.5 - 0.0035 * math.sin(math.pi * np.clip((t - 0.15) / 0.7, 0, 1))
            ease = 1 - (max(0, 0.05 - t) / 0.05) ** 2 * 0.9 - (max(0, t - 0.95) / 0.05) ** 2 * 1.1
            crown -= 0.008 * (max(0, 0.03 - t) / 0.03) ** 2 + 0.008 * (max(0, t - 0.97) / 0.03) ** 2
            top = []
            for u in np.sin(np.linspace(-1, 1, columns) * math.pi / 2):
                fall = 0.010 * abs(u) ** 2.4 + 0.012 * max(0, abs(u) - 0.72) / 0.28
                groove = 0.0075 * math.exp(-((u * w) / 0.0085) ** 2) * float(np.interp(t, [0.05, 0.2, 0.8, 0.95], [0, 1, 1, 0]))
                top.append((u * w, crown - fall - groove))
            skirt = crown - 0.023 - 0.013 * ease
            under = [(w * 0.97, skirt), (w * 0.72, skirt - 0.001), (0, skirt + 0.004), (-w * 0.72, skirt - 0.001), (-w * 0.97, skirt)]
            rings.append([vec(x, y, z) for z, y in top + under])
        top_count = columns
        p.rings([r[::-1] for r in rings], lambda i, j: "carbon" if 1 <= (len(rings[0]) - 1 - j) - top_count + 1 <= 4 and (len(rings[0]) - 1 - j) >= top_count else "saddle")
        self.rails()
        self.post(p)
        self.tail_light(p, sd * -0.16 + vec(-0.0275, 0))

    def rails(self):
        rails = self.piece("saddle", BOTH)
        line = catmull([vec(0.082, -0.030, 0.008), vec(0.060, -0.040, 0.015), vec(0.030, -0.0475, 0.021), vec(-0.055, -0.0475, 0.022), vec(-0.085, -0.040, 0.027), vec(-0.112, -0.022, 0.036)], 6)
        rails.tube(line, [(0, 0.007, 0.007, 2), (1, 0.007, 0.007, 2)], 8 if self.high else 5, "carbon", 20 if self.high else 9)

    def post(self, p):
        """The post and the clamp that holds the rails."""
        sd, L = self.fit["sd"], self.L
        head = sd * -0.050 + vec(0.004, 0)
        p.tube([sd * -0.052, sd * -0.37], [(0, 0.026, 0.021, 2.3), (0.06, 0.033, 0.0225, 2.4), (1, 0.033, 0.0225, 2.4)], L["tube"], "carbon", caps=(True, True))
        bevel = dict(bevel=0.0025, segments=2) if self.high else {}
        p.block((0.038, 0.009, 0.052), "dark", turn_z(0, head + vec(0, 0.0065)), **bevel)
        p.block((0.034, 0.008, 0.050), "dark", turn_z(0, head + vec(0, -0.003)), **bevel)
        if self.high:
            for x in (-0.0125, 0.0125):
                p.rod(head + vec(x, -0.014), head + vec(x, 0.013), 0.0024, 8, "steel")

    def tail_light(self, p, lamp):
        if self.high:
            p.block((0.016, 0.046, 0.024), "black", turn_z(-0.28, lamp + vec(0.004, 0)), 0.003, 2)
            p.block((0.006, 0.038, 0.018), "tail", turn_z(-0.28, lamp + vec(-0.005, -0.001)), 0.002, 2)
        else:
            p.block((0.016, 0.046, 0.024), "black", turn_z(-0.28, lamp + vec(0.004, 0)))
            p.block((0.006, 0.040, 0.020), "tail", turn_z(-0.28, lamp + vec(-0.005, -0.001)))

    # ---------- wheels (the hub at the origin)

    def wheel(self, part, rear):
        f, L = self.fit, self.L
        R, seg = f["R"], L["round"]
        fold = 12
        turning = round_z(fold)
        p = self.piece(part, turning)
        # tyre: tread and side walls; rim: a deep, rounded carbon profile
        n = L["tyre"]
        spread = 2.55
        arc = [(-spread + 2 * spread * k / n) for k in range(n + 1)]
        self.knobs(part)
        p.lathe([(R - self.TYRE + self.TYRE * math.cos(a), self.TYRE * math.sin(a)) for a in arc], seg, ["tread" if abs(arc[k] + arc[k + 1]) / 2 < 0.95 else "wall" for k in range(n)], fold)
        out, nose = R - self.RIM_OUT, R - self.RIM_OUT - self.RIM_DEPTH
        deep, w = self.RIM_DEPTH, self.RIM_HALF
        side = [(out + 0.003, w[0]), (out + 0.0025, w[1]), (out - deep * 0.213, w[2]), (out - deep * 0.574, w[3]), (nose + deep * 0.149, w[4]), (nose + deep * 0.032, w[5])] if self.high else [(out + 0.003, w[1]), (out - deep * 0.3, w[2]), (nose + deep * 0.17, w[4])]
        p.lathe([*side, (nose, 0), *[(r, -z) for r, z in side[::-1]]], seg, "rim", fold)
        self.hub(part, rear)
        self.lacing(part, rear, nose)
        # the valve, and a light mark on the rim's sides
        valve = self.piece(part)
        angle = math.pi / f["spokes"]
        d = vec(math.cos(angle), math.sin(angle))
        valve.rod(d * (nose + 0.002), d * (nose - 0.020), 0.0027, 8 if self.high else 5, "dark")
        if self.high:
            valve.rod(d * (nose - 0.020), d * (nose - 0.027), 0.0016, 6, "alloy")
            if self.RIM_MARKS:
                self.rim_marks(part, out)
        if self.DISC:
            self.rotor(part)
        if rear:
            self.cassette(part)

    def knobs(self, part):
        """A tyre's knobs; a race tyre has none."""

    def hub(self, part, rear):
        """Flanges, shell and end caps."""
        half = self.HUB_REAR if rear else self.HUB_FRONT
        left, right = (-0.034, 0.0175) if rear else (-0.034, 0.034)
        shell = [(0.0, -half), (0.0095, -half), (0.0105, -half + 0.006), (0.0125, left - 0.006), (0.0215, left - 0.0025), (0.0215, left + 0.0025), (0.0130, left + 0.009), (0.0115, (left + right) / 2), (0.0130, right - 0.009), (0.0215, right - 0.0025), (0.0215, right + 0.0025), (0.0125, right + 0.006), (0.0105, half - 0.006), (0.0095, half), (0.0, half)]
        hub_seg = 24 if self.high else 12
        hub = self.piece(part, round_z(6))
        hub.lathe(shell, hub_seg, ["alloy", "alloy", *["black"] * 10, "alloy", "alloy"], 6)

    def lacing(self, part, rear, nose):
        """Bladed spokes, straight-pulled and crossing: four make the pattern, leading and trailing on each side."""
        f = self.fit
        left, right = (-0.034, 0.0175) if rear and self.DISC else (-0.034, 0.034)
        reach = self.FLANGE_REAR if rear else self.FLANGE_FRONT
        spokes = self.piece(part, round_z(f["spokes"] // 4))
        for k in range(4):
            drive, lead = k % 2 == 0, 1 if k < 2 else -1
            a = k / f["spokes"] * math.tau
            hub_angle = a + lead * (1.15 if rear or not drive else 0.95)
            start = vec(reach * math.cos(hub_angle), reach * math.sin(hub_angle), right if drive else left)
            end = vec((nose - 0.0) * math.cos(a), (nose - 0.0) * math.sin(a), 0.0012 if drive else -0.0012)
            if self.high:
                spokes.tube([start, end], [(0, 0.0024, 0.0024, 2), (0.06, 0.0024, 0.0016, 2), (0.9, 0.0024, 0.0016, 2), (1, 0.0024, 0.0024, 2)], 4, self.SPOKE)
                spokes.rod(end - unit(end - start) * 0.011, end + unit(end - start) * 0.002, 0.0021, 6, "alloy")
            else:
                spokes.tube([start, end], [(0, 0.0032, 0.0024, 2), (1, 0.0032, 0.0024, 2)], 3, self.SPOKE)

    def rim_marks(self, part, out):
        """Three pairs of light bars on each rim wall."""
        marks = self.piece(part, tuple((0, 0, 0, k / 3 * math.tau, m) for k in range(3) for m in (0, 1)))
        # Between the wall's two points the surface is a cone: the marks lie on it.
        wall = lambda r: np.interp(r, [out - self.RIM_DEPTH * 0.574, out - self.RIM_DEPTH * 0.213], [self.RIM_HALF[3], self.RIM_HALF[2]]) + 0.0005
        for a0, a1 in ((0.30, 0.62), (0.64, 0.67)):
            # The rim has flat segments: the marks follow the same corners.
            grid = [(a, r) for a in np.linspace(a0, a1, max(2, round((a1 - a0) * 96 / math.tau) * 2)) for r in (out - self.RIM_DEPTH * 0.51, out - self.RIM_DEPTH * 0.245)]
            points = [(r * math.cos(a), r * math.sin(a), wall(r)) for a, r in grid]
            marks.add(points, [[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(len(points) // 2 - 1)], "mark")

    def rotor(self, part):
        L = self.L
        if self.high:
            band = self.piece(part, round_z(L["cells"]))
            band.holed(L["cells"], 0.0655, 0.0800, self.ROTOR_Z, 0.0018, 0.0038, "rotor")
            arms = self.piece(part, round_z(6))
            arms.slab([(0.021 * math.cos(-0.30), 0.021 * math.sin(-0.30)), (0.021 * math.cos(0.10), 0.021 * math.sin(0.10)), (0.045, 0.0125), (0.0665 * math.cos(0.42), 0.0665 * math.sin(0.42)), (0.0665 * math.cos(0.27), 0.0665 * math.sin(0.27)), (0.045, 0.0035)], self.ROTOR_Z - 0.0009, self.ROTOR_Z + 0.0009, "dark")
            centre = self.piece(part, round_z(6))
            centre.lathe([(0.012, self.ROTOR_Z - 0.0035), (0.0195, self.ROTOR_Z - 0.0035), (0.0205, self.ROTOR_Z - 0.002), (0.0225, self.ROTOR_Z - 0.0015), (0.0225, self.ROTOR_Z + 0.0015), (0.012, self.ROTOR_Z + 0.0015)], 24, "dark", 6)
        else:
            band = self.piece(part, round_z(12))
            band.lathe([(0.064, self.ROTOR_Z - 0.001), (0.080, self.ROTOR_Z - 0.001), (0.080, self.ROTOR_Z + 0.001), (0.064, self.ROTOR_Z + 0.001)], 36, "rotor", 12)
            arms = self.piece(part, round_z(6))
            arms.slab([(0.012, -0.007), (0.034, -0.002), (0.066, 0.014), (0.063, 0.024), (0.034, 0.010), (0.012, 0.007)], self.ROTOR_Z - 0.001, self.ROTOR_Z + 0.001, "dark")

    def cassette(self, part):
        first = self.CHAIN_Z - self.CHAIN_SPROCKET * self.SPROCKET_GAP
        for k, teeth in enumerate(self.SPROCKETS):
            z, r = first + k * self.SPROCKET_GAP, pitch_radius(teeth)
            slot = "cog" if k % 2 else "cogDark"
            inner = max(0.016, pitch_radius(self.SPROCKETS[k + 1]) - 0.007) if k + 1 < len(self.SPROCKETS) else 0.012
            if self.high:
                self.piece(part, round_z(teeth)).teeth(teeth, r, inner if k else 0.040, z, 0.0018, slot, back=k == 0)
            else:
                ring = self.piece(part, round_z(3))
                ring.lathe([(r, z - 0.0009), (r, z + 0.0009), (inner, z + 0.0009)], 24, slot, 3)
        core = self.piece(part, round_z(6))
        end = first + 11 * self.SPROCKET_GAP
        core.lathe([(0.0165, 0.018), (0.0165, end), (0.0175, end + 0.001), (0.0160, end + 0.0022), (0.0100, end + 0.0022)], 24 if self.high else 12, "cogDark", 6)

    # ---------- steering (fork, stem, bars), turned about the steering axis

    def steering(self):
        f = self.fit
        self.fork()
        self.stem()
        self.bars(f["clamp"])
        self.cockpit(f["clamp"])

    def fork(self):
        f, L = self.fit, self.L
        ax, front = f["ax"], f["front"]
        sides, steps = L["tube"], L["steps"]
        crown = f["headBot"] + ax * 0.020
        p = self.piece("steer")
        p.tube([f["headBot"] + ax * 0.0095, crown + ax * 0.013], [(0, 0.056, 0.050, 2.2), (0.45, 0.058, 0.064, 2.5), (0.8, 0.055, 0.068, 2.6), (1, 0.044, 0.058, 2.6)], sides, self.FORK, 7 if self.high else 4, caps=(True, True))
        p.tube([f["headBot"] + ax * 0.0075, f["headBot"] + ax * 0.0100], [(0, 0.0545, 0.0475, 2.2), (1, 0.0545, 0.0475, 2.2)], sides, "dark")
        blades = self.piece("steer", BOTH)
        line = catmull([crown - ax * 0.002 + vec(0, 0, 0.014), crown + ax * 0.016 + vec(0, 0, 0.0340 + self.WIDER * 0.8), crown + (front - crown) * 0.30 + f["fwd"] * 0.004 + vec(0, 0, 0.0485 + self.WIDER * 0.5), crown + (front - crown) * 0.72 + f["fwd"] * 0.004 + vec(0, 0, 0.0610), front + vec(0, 0.004, 0.0635)], 8)
        blades.tube(line, self.BLADE, sides - 2 if self.high else 10, self.FORK, steps, caps=(True, True))
        blades.rod(front + vec(0, 0, 0.0568), front + vec(0, 0, 0.0702), 0.0130, L["small"], self.FORK, 0.0015)
        blades.rod(front + vec(0, 0, 0.0702), front + vec(0, 0, 0.0716), 0.0075, L["small"], "dark", 0.0006)
        if self.high:
            blades.bolt(front + vec(0, 0, 0.0716), (0, 0, 1), 0.005, "steel")
            # trim on the blades' outer side
            if self.DISC:
                self.fork_marks(line)
        if self.DISC:
            self.caliper("steer", turn_z(math.atan2(*(crown - front)[1::-1]) , front + unit(crown - front) * 0.083 - f["fwd"] * 0.022 + vec(0, 0, self.ROTOR_Z)))

    def stem(self):
        """Spacers, stem and its bolts."""
        f, L = self.fit, self.L
        up, clamp, steerer, sides = f["up"], f["clamp"], f["steererTop"], L["tube"]
        p = self.piece("steer")
        base, top = f["headTop"] + up * 0.013, steerer - up * 0.020
        rise = top - base
        count = 3 if self.high else 1
        for k in range(count):
            p.rod(base + rise * (k / count), base + rise * ((k + 0.985) / count), 0.0188, sides, "dark" if k != 1 else "accent", 0.0012 if self.high else 0)
        p.rod(top, steerer + up * 0.018, 0.0192, sides, "black", 0.002)
        p.rod(steerer + up * 0.018, steerer + up * 0.0215, 0.0165, sides, "dark", 0.0012)
        if self.high:
            p.bolt(steerer + up * 0.0215, up, 0.0042, "steel")
        reach = clamp - steerer
        p.tube([steerer - up * 0.001, clamp - unit(reach) * 0.008], [(0, 0.033, 0.034, 3), (0.5, 0.029, 0.029, 3), (1, 0.033, 0.038, 3.4)], sides, "black", 8 if self.high else 3)
        d = unit(reach)
        side = vec(-d[1], d[0])
        p.lathe([(0.0160, -0.0215), (0.0205, -0.0215), (0.0215, -0.0200), (0.0215, 0.0200), (0.0205, 0.0215), (0.0160, 0.0215)] if self.high else [(0.016, -0.0215), (0.0212, -0.0215), (0.0212, 0.0215), (0.016, 0.0215)], L["round"] // 4, "black", at=turn_z(0, clamp))
        if self.high:
            for s in (1, -1):
                for z in (-0.013, 0.013):
                    p.rod(clamp + side * s * 0.0195 + d * -0.004 + vec(0, 0, z), clamp + side * s * 0.0195 + d * 0.011 + vec(0, 0, z), 0.0044, 8, "black", 0.0008)
                    p.bolt(clamp + side * s * 0.0195 + d * 0.011 + vec(0, 0, z), d, 0.0031, "steel")
            for z in (-0.007, 0.007):
                p.bolt(steerer - d * 0.0185 + up * 0.004 * (1 if z > 0 else -1) + vec(0, 0, z), -d, 0.003, "steel")

    def fork_marks(self, line):
        """A light bar down the outer side of each fork blade."""
        marks = self.piece("steer", BOTH)
        shares = np.linspace(0.42, 0.66, 7)
        mid = along(line, shares)
        t = unit(mid[-1] - mid[0])
        n = unit(np.cross(vec(0, 0, 1), t))
        points = []
        for c, s in zip(mid, shares):
            width = np.interp(s, [0.4, 0.8], [0.0140, 0.0115]) / 2 + 0.0006
            points += [c + n * o + vec(0, 0, width) for o in (-0.0045, 0.0045)]
        marks.add(points, [[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] if t[1] < 0 else [2 * i + 2, 2 * i + 3, 2 * i + 1, 2 * i] for i in range(6)], self.FORK_MARK)

    def bars(self, clamp):
        f, L = self.fit, self.L
        half, flare = f["barW"] / 2, self.FLARE
        at = lambda x, y, z: clamp + vec(x, y, z)
        top = self.piece("steer", BOTH)
        top.tube([at(0, 0, 0), at(0, 0, 0.092)], [(0, 0.0318, 0.0318, 2), (0.45, 0.0318, 0.0318, 2), (0.95, 0.0255, 0.0255, 2), (1, 0.0255, 0.0255, 2)], L["bar"], "carbon", 8 if self.high else 3, carried=True)
        side = self.piece("steer", BOTH)
        line = catmull([at(0, 0, 0.088), at(0, 0, half - 0.025), at(0.045, 0.004, half - 0.004), at(0.085, -0.012, half), at(0.102, -0.06, half + flare * 0.4), at(0.075, -0.115, half + flare * 0.8), at(0.02, -0.122, half + flare), at(-0.035, -0.118, half + flare)], 10)
        if self.high:
            # The tape's turns: each lies over the one before, so the radius climbs and drops, winding round the bar.
            pitch = 0.0115
            wrap = lambda share, metres, angle: 0.965 + 0.075 * (((metres / pitch + angle) % 1) ** 0.8)
            rings = round(lengths(line)[-1] / pitch * 3)
            side.tube(line, [(0, 0.030, 0.030, 2), (1, 0.030, 0.030, 2)], L["bar"], "tape", rings, caps=(True, True), carried=True, shape=wrap)
            # the finishing strip and the plug in the end
            top.rod(at(0, 0, 0.083), at(0, 0, 0.091), 0.0152, L["bar"], "dark", 0.0006)
            end, before = line[-1], line[-2]
            top.rod(end, end + unit(end - before) * 0.005, 0.0150, L["bar"], "dark", 0.002)
        else:
            side.tube(line, [(0, 0.031, 0.031, 2), (1, 0.031, 0.031, 2)], L["bar"], "tape", L["bar_rings"], caps=(True, True), carried=True)
        # hoods: a soft body from the bar to the horn, then the lever's pivot, blade and shift paddles
        hood = catmull([at(0.044, 0.001, half - 0.003), at(0.070, 0.006, half), at(0.100, 0.0165, half + 0.0005), at(0.122, 0.033, half + 0.0005), at(0.132, 0.053, half)], 8)
        side.tube(hood, [(0, 0.030, 0.029, 2.2), (0.16, 0.036, 0.0335, 2.4), (0.5, 0.038, 0.0320, 2.6), (0.74, 0.036, 0.0300, 2.5), (0.90, 0.0325, 0.0275, 2.3), *(((0.94, 0.0295, 0.0250, 2.2), (0.97, 0.0235, 0.0200, 2.1)) if self.high else ()), (0.99, 0.0140, 0.0120, 2), (1, 0.005, 0.005, 2)], L["bar"] + 2, "hood", 14 if self.high else 6, caps=(True, True))
        lever = catmull([at(0.116, 0.014, half + 0.001), at(0.137, -0.006, half + 0.002), at(0.143, -0.040, half + 0.003 + flare * 0.3), at(0.131, -0.080, half + 0.005 + flare * 0.55), at(0.111, -0.108, half + 0.008 + flare * 0.75)], 8)
        side.tube(lever, [(0, 0.020, 0.022, 3), (0.18, 0.013, 0.021, 3), (0.5, 0.0075, 0.018, 3), (0.9, 0.0065, 0.0155, 3), (1, 0.004, 0.009, 2.5)], 10 if self.high else 6, "carbon", 14 if self.high else 6, caps=(True, True))
        if self.high:
            side.slab([(-0.006, -0.018), (0.006, -0.020), (0.0075, 0.014), (-0.005, 0.018)], -0.0025, 0.0025, "dark", turn_z(-0.12, at(0.122, -0.020, half + 0.0105)), 0.0015, 2)
            side.slab([(-0.005, -0.014), (0.005, -0.015), (0.006, 0.011), (-0.005, 0.013)], -0.0025, 0.0025, "dark", turn_z(-0.25, at(0.117, -0.048, half + 0.0115 + flare * 0.35)), 0.0015, 2)
            side.bolt(at(0.121, 0.006, half + 0.0125), (0, 0, 1), 0.0038, "steel")

    def cockpit(self, clamp):
        """The bike computer ahead of the stem and the head lamp under the bar."""
        p = self.piece("steer")
        self.computer(p, clamp, clamp + vec(0.078, 0.021))
        self.head_lamp(p, clamp + vec(0.026, -0.035, -0.06))
        p.block((0.016, 0.022, 0.012), "dark", turn_z(0, clamp + vec(0.002, -0.017, -0.06)))

    def computer(self, p, clamp, unit_at):
        bevel = dict(bevel=0.0035, segments=3) if self.high else {}
        tilt = 0.10
        flat = turn_z(tilt, unit_at)
        p.block((0.086, 0.014, 0.050), "black", flat, **bevel)
        screen = lambda x0, x1, z0, z1, y, slot: p.add([(x0, y, z0), (x0, y, z1), (x1, y, z1), (x1, y, z0)], [[0, 1, 2, 3]], slot, flat)
        screen(-0.030, 0.036, -0.0205, 0.0205, 0.0075, "screen")
        if self.high:
            # four rows of data, the middle one in colour
            for k, x in enumerate((0.022, 0.006, -0.010)):
                for z in (-0.0105, 0.0085):
                    screen(x - 0.004, x + 0.005, z - 0.0065, z + 0.0065, 0.0078, "readout" if k != 1 else "zone")
            screen(-0.0265, -0.0195, -0.0170, 0.0170, 0.0078, "zone")
            for z in (-0.012, 0.012):
                p.rod((flat @ [-0.037, 0.0065, z, 1])[:3], (flat @ [-0.037, 0.0082, z, 1])[:3], 0.003, 8, "dark")
        p.tube([clamp + vec(0.012, -0.004), unit_at + vec(-0.015, -0.010), unit_at + vec(0.004, -0.0075)], [(0, 0.007, 0.018, 3), (1, 0.006, 0.026, 3)], 8, "dark", caps=(True, True))

    def head_lamp(self, p, lamp, size=1):
        """A lamp whose lens is at `lamp`, shining ahead."""
        body = [(0.0, -0.052), (0.014, -0.052), (0.0185, -0.046), (0.0190, -0.012), (0.0215, -0.006), (0.0215, 0.001), (0.0185, 0.001), (0.0180, -0.001)] if self.high else [(0.0, -0.052), (0.019, -0.048), (0.0215, 0.0), (0.018, 0.0)]
        p.lathe([(r * size, z) for r, z in body], 20 if self.high else 10, "dark", at=stand(lamp, (1, 0, 0)))
        p.lathe([(0.0182 * size, -0.0008), (0.011 * size, 0.0012), (0, 0.0018)], 20 if self.high else 10, "lens", at=stand(lamp, (1, 0, 0)))

    # ---------- crankset (turning about the bottom bracket) and pedals

    def crank(self):
        f, L = self.fit, self.L
        long = f["crankLen"]
        for i, teeth in enumerate(f["rings"]):
            z, r = self.CHAIN_Z - i * 0.0072, pitch_radius(teeth)
            if self.high:
                self.piece("crank", round_z(teeth)).teeth(teeth, r, r - 0.0125, z, 0.0034, "ring" if i == 0 else "cog")
            else:
                ring = self.piece("crank", round_z(4))
                ring.lathe([(r - 0.0125, z - 0.0017), (r + 0.0012, z - 0.0017), (r + 0.0012, z + 0.0017), (r - 0.0125, z + 0.0017), (r - 0.0125, z - 0.0017)], 48, "ring" if i == 0 else "cog", 4)
        big = pitch_radius(f["rings"][0])
        # the spider's four arms, broad at the axle, and the bolts at their ends
        spider = self.piece("crank", tuple((0, 0, 0, a, 0) for a in (0.62, 2.20, 3.76, 5.34)))
        bevel = dict(bevel=0.0018, segments=2) if self.high else {}
        spider.slab([(0.006, -0.018), (0.040, -0.0115), (big - 0.018, -0.0095), (big - 0.009, -0.012), (big - 0.009, 0.012), (big - 0.018, 0.0095), (0.040, 0.0115), (0.006, 0.018)], self.CHAIN_Z + 0.002, self.CHAIN_Z + 0.0085, "dark", **bevel)
        if self.high:
            spider.bolt((big - 0.0145, 0, self.CHAIN_Z + 0.0085), (0, 0, 1), 0.0045, "steel")
            spider.rod((big - 0.0145, 0, self.CHAIN_Z - 0.0105), (big - 0.0145, 0, self.CHAIN_Z), 0.0045, 8, "alloy")
        # the arms: hollow-forged, slimmer towards the pedal and leaning out
        p = self.piece("crank")
        sides = L["tube"]
        for side in (1, -1):
            x = side
            line = catmull([vec(-x * 0.012, 0, side * 0.0625), vec(x * 0.03, 0, side * 0.0655), vec(x * long * 0.55, 0, side * 0.0745), vec(x * (long + 0.012), 0, side * 0.0795)], 6)
            slot = self.ARM
            p.tube(line, [(0, 0.022, 0.014, 2.4), (0.05, 0.036, 0.020, 2.6), (0.2, 0.040, 0.0200, 2.8), (0.6, 0.028, 0.0160, 2.8), (0.94, 0.0265, 0.0135, 2.6), (1, 0.014, 0.0090, 2.2)], sides, slot, L["steps"] if self.high else 7, caps=(True, True))
            if self.high:
                p.bolt((0, 0, side * 0.0735), (0, 0, side), 0.0095, "alloy")
                p.bolt((x * long, 0, side * 0.0855), (0, 0, side), 0.0055, "steel")
        p.rod((0, 0, -0.066), (0, 0, 0.066), 0.0142, sides, "alloy")
        p.rod((0, 0, 0.040), (0, 0, 0.058), 0.021, sides, "dark", 0.002)

    def pedal(self):
        """The right pedal, its axle pointing inwards; the client mirrors it for the left."""
        p = self.piece("pedal")
        n = 7 if self.high else 4
        nose = [(0.046 + 0.012 * math.sin(a), -0.021 * math.cos(a)) for a in np.linspace(0, math.pi, n)]
        # A plan seen from above (x ahead, z to the right), turned to lie flat.
        plan = [(-0.040, -0.024), (-0.028, -0.032), (0.010, -0.032), *nose, (0.010, 0.032), (-0.028, 0.032), (-0.040, 0.024)]
        flat = self.basis(vec(), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0))
        bevel = dict(bevel=0.003, segments=2) if self.high else {}
        p.slab(plan, -0.0065, 0.0055, "carbon", flat, **bevel)
        p.slab([(x * 0.62 - 0.002, z * 0.86) for x, z in plan], -0.0105, -0.006, "alloy" if not self.high else "steel", flat, **(dict(bevel=0.0012) if self.high else {}))
        p.rod((0, 0, -0.040), (0, 0, 0.033), 0.0078, self.L["small"], "dark", 0.001)
        p.rod((0, 0, -0.0300), (0, 0, -0.0355), 0.0105, self.L["small"], "steel", 0.0008)
        if self.high:
            # the jaw that holds the cleat, and its tension screw
            p.block((0.012, 0.013, 0.046), "dark", turn_z(0.25, (-0.040, 0.004, 0)), 0.003, 2)
            p.bolt((-0.046, 0.001, 0), (-1, 0, 0), 0.003, "steel")
