"""
The city bike and the touring bike: a step-through frame, upright bars, mudguards, a rack, a basket, a hub gear behind a
chain guard, V-brakes, a sprung saddle and a stand. The touring bike is the slimmer one, in steel and leather.
"""
import math

import numpy as np
from bike import BOTH, Bike, pitch_radius, round_z
from extras import rack
from meshkit import belt, catmull, letters, stand, turn_z, unit, vec


class City(Bike):
    CHAIN_Z = 0.040
    SPROCKET = 19
    TYRE = 0.020
    RIM_OUT = 0.034
    RIM_DEPTH = 0.020
    RIM_HALF = (0.0105, 0.0118, 0.0122, 0.0112, 0.0085, 0.0045)
    RIM_MARKS = False
    WIDER = 0.0055
    DISC = False
    SPOKE = "steel"
    ARM = "alloy"
    FLANGE_REAR = 0.033
    SEAT = ((0, 0.044, 0.050, 2.2), (0.16, 0.040, 0.040, 2), (0.45, 0.038, 0.038, 2), (0.9, 0.038, 0.038, 2), (1, 0.038, 0.038, 2))
    COLLAR = (0.044, 0.044)
    BLADE = ((0, 0.030, 0.018, 2.2), (0.07, 0.038, 0.023, 2.3), (0.16, 0.036, 0.021, 2.2), (0.4, 0.033, 0.019, 2), (0.8, 0.025, 0.0155, 2), (1, 0.020, 0.0125, 2))
    """The two swan-necked tubes' sizes, the head tube's, the metal of the stem and the bar, the saddle's half widths."""
    SWAN, UPPER = 0.050, 0.034
    HEAD = 0.046
    METAL = "black"
    SADDLE = (0.030, 0.062, 0.096, 0.103, 0.070, 0.042, 0.030, 0.012)
    SADDLE_DEEP = 0.040
    GUARD = 0.030
    """A mudguard's inner radius over the wheel's."""

    # ---------- frame

    def swan(self, reach, angles):
        """Points round the front wheel, `reach` from its hub: the tubes keep clear of wheel and mudguard."""
        return [self.fit["front"] + reach * vec(math.cos(math.radians(a)), math.sin(math.radians(a))) for a in angles]

    def frame(self):
        f, L = self.fit, self.L
        bb, sd, ax, up, rear = f["bb"], f["sd"], f["ax"], f["up"], f["rear"]
        sides, steps = L["tube"], L["steps"]
        p = self.piece("frame")
        top, bottom = f["headTop"] + up * 0.010, f["headBot"] + ax * 0.008
        h = self.HEAD
        p.tube([top, bottom], [(0, h + 0.004, h + 0.004, 2), (0.07, h, h, 2), (0.5, h - 0.002, h - 0.002, 2), (0.92, h + 0.001, h + 0.001, 2), (1, h + 0.006, h + 0.006, 2)], sides, "accent", steps)
        p.lathe([(0.0, -0.002), (h / 2 + 0.003, -0.002), (h / 2 + 0.003, 0.002), (h / 2 - 0.003, 0.006), (0.0, 0.006)], sides, "steel", at=stand(top, up))
        clear = f["R"] + self.GUARD + 0.013
        big, thin = self.SWAN, self.UPPER
        down = catmull([f["headBot"] + up * 0.052, *self.swan(clear + big / 2 + 0.003, (141, 155, 168)), bb + vec(0.085, 0.022), bb], 8)
        p.tube(down, [(0, big * 1.25, big * 0.8, 2), (0.08, big, big * 0.92, 2), (0.85, big, big * 0.92, 2), (1, big * 1.05, big * 1.1, 2)], sides, "frame", 30 if self.high else 15)
        high_up = catmull([f["headTop"] + ax * 0.040, *self.swan(clear + big + thin / 2 + 0.036, (136, 149)), bb + sd * 0.30], 8)
        p.tube(high_up, [(0, thin * 1.35, thin * 0.95, 2), (0.1, thin, thin, 2), (0.92, thin, thin, 2), (1, thin * 1.3, thin * 0.95, 2)], sides, "frame", 24 if self.high else 14)
        p.tube([bb, f["seatTop"] + sd * 0.010], self.SEAT, sides, "frame", 8 if self.high else 3, caps=(False, True))
        deep, wide = self.COLLAR
        p.tube([f["seatTop"] - sd * 0.004, f["seatTop"] + sd * 0.014], [(0, deep - 0.0025, wide - 0.0025, 2), (0.12, deep, wide, 2), (0.88, deep, wide, 2), (1, deep - 0.004, wide - 0.004, 2)], sides, "accent", caps=(False, True))
        if self.high:
            # a brace between the two tubes, and bands on the seat tube
            a, b = down[len(down) // 2 - 4], high_up[len(high_up) // 2 + 2]
            p.rod(a, b, 0.0095, 14, "frame")
            size = self.SEAT[2][1]
            for share in (0.30, 0.345):
                p.tube([bb + sd * share, bb + sd * (share + 0.016)], [(0, size + 0.0016, size + 0.0016, 2), (1, size + 0.0016, size + 0.0016, 2)], sides, "accent")
            p.bolt(f["seatTop"] + sd * 0.005 + vec(-deep / 2 - 0.001, 0), vec(-1, 0, 0), 0.0045, "steel")
        self.shell()
        self.stays(f["seatTop"] - sd * 0.040)
        self.mudguard("frame", rear, 0.10 * math.pi, 1.08 * math.pi, 0.0725)
        self.brake("frame", rear, math.atan2(*(f["seatTop"] - sd * 0.040 - rear)[1::-1]), 0.017)
        rack(self)
        self.prop()

    def mudguard(self, part, hub, first, last, side):
        """A domed strip over the wheel from angle `first` to `last`, on wire stays from the hub."""
        f, high = self.fit, self.high
        r, half = f["R"] + self.GUARD, 0.027
        across = np.linspace(math.pi / 2, -math.pi / 2, 11 if high else 5)
        rings = []
        for a in np.linspace(first, last, 46 if high else 17):
            out = vec(math.cos(a), math.sin(a))
            outer = [hub + out * (r + 0.011 * math.cos(b)) + vec(0, 0, half * math.sin(b)) for b in across]
            inner = [hub + out * (r - 0.0016 + 0.010 * math.cos(b)) + vec(0, 0, half * 0.94 * math.sin(b)) for b in across[::-1]]
            rings.append(outer + inner)
        self.piece(part).rings(rings, "frame")
        wires = self.piece(part, BOTH)
        sweep = last - first
        for a in (last - 0.06, last - sweep * 0.22) if high else (last - 0.06,):
            wires.rod(hub + vec(0, 0.004, side), hub + vec(math.cos(a) * (r + 0.002), math.sin(a) * (r + 0.002), half), 0.0021, 7 if high else 4, "steel")
        if high:
            # a line in the trim colour along its crest, and a rubber flap at its end
            crest = [(a, z) for a in np.linspace(first + 0.02, last - 0.02, 46) for z in (0.0035, -0.0035)]
            strip = self.piece(part)
            strip.add([hub + vec(math.cos(a), math.sin(a)) * (r + 0.0116) + vec(0, 0, z) for a, z in crest], [[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(45)], "accent")
            a = last
            at = hub + vec(math.cos(a), math.sin(a)) * (r + 0.004)
            strip.block((0.003, 0.055, 0.046), "dark", turn_z(a, at + vec(-math.sin(a), math.cos(a)) * 0.024), 0.0012)

    def brake(self, part, hub, angle, beside):
        """A V-brake: an arm on each side from its stud to above the tyre, the pad on the rim, the cable across."""
        f, high = self.fit, self.high
        R = f["R"]
        rim = R - self.RIM_OUT - self.RIM_DEPTH * 0.45
        frame = turn_z(angle, hub)
        place = lambda radius, y, z: (frame @ [radius, y, z, 1])[:3]
        p = self.piece(part, BOTH)
        arm = catmull([place(rim - 0.030, beside, 0.041), place(rim + 0.006, beside, 0.044), place(R + 0.014, beside, 0.042), place(R + 0.058, beside, 0.033)], 5)
        rings, size = [], 0.0075
        for i, c in enumerate(arm):
            w = size * (1.15 - 0.45 * i / (len(arm) - 1))
            rings.append([c + frame[:3, 1] * y + vec(0, 0, z) for y, z in ((-w, -0.0045), (w, -0.0045), (w, 0.0045), (-w, 0.0045))])
        p.rings(rings[:: 1 if high else 5] if high else [rings[0], rings[5], rings[10], rings[-1]], "dark")
        p.rod(place(rim - 0.030, beside - 0.016, 0.041), place(rim - 0.030, beside + 0.006, 0.041), 0.0075, 12 if high else 6, "steel")
        flat = frame.copy()
        flat[:3, 3] = place(rim, beside, self.RIM_HALF[2] + 0.006)
        p.block((0.011, 0.060, 0.010), "hood", flat, **(dict(bevel=0.003, segments=2) if high else {}))
        p.rod(place(rim, beside, self.RIM_HALF[2] + 0.008), place(rim, beside, 0.042), 0.0035, 8 if high else 4, "steel")
        if high:
            p.bolt(place(rim - 0.030, beside + 0.006, 0.041), frame[:3, 1], 0.004, "steel")
            across = self.piece(part)
            across.rod(place(R + 0.055, beside, -0.036), place(R + 0.055, beside, 0.036), 0.0014, 6, "steel")
            across.rod(place(R + 0.055, beside, -0.018), place(R + 0.055, beside, 0.018), 0.0045, 8, "hood", 0.001)

    def prop(self):
        """The stand, folded up under the left chain stay."""
        f = self.fit
        p = self.piece("frame")
        top, foot = f["bb"] + vec(-0.085, -0.018, -0.046), f["rear"] + vec(0.105, -0.062, -0.082)
        p.tube([top, foot], [(0, 0.016, 0.014, 2.4), (1, 0.011, 0.011, 2)], 12 if self.high else 6, "black", 3, caps=(True, True))
        t = unit(foot - top)
        p.rod(foot - t * 0.012, foot + t * 0.014, 0.0085, 12 if self.high else 6, "hood", 0.002 if self.high else 0)
        p.block((0.034, 0.020, 0.030), "black", turn_z(0.15, top + vec(0.004, 0.006, 0.006)), **(dict(bevel=0.003, segments=2) if self.high else {}))

    # ---------- drivetrain

    def drivetrain(self):
        f = self.fit
        bb, rear = f["bb"], f["rear"]
        ring, cog = pitch_radius(f["rings"][0]), pitch_radius(self.SPROCKET)
        self.chain(belt([(bb, ring, 1), (rear, cog, 1)]))
        # the guard: round the chainring's upper front and along the chain's upper run
        r = ring + 0.017
        arc = [bb + r * vec(math.cos(a), math.sin(a)) for a in np.linspace(-0.35, math.pi / 2 + 0.06, 20 if self.high else 9)]
        back = [rear + vec(0.030, 0.060), rear + vec(-0.012, 0.055), rear + vec(-0.030, 0.042), rear + vec(-0.012, 0.030)]
        inner = [bb + (ring - 0.013) * vec(math.cos(a), math.sin(a)) for a in np.linspace(2.5, -0.35, 20 if self.high else 9)]
        outline = [tuple(q[:2]) for q in (*arc, *back, bb + vec(-0.135, 0.050), *inner)]
        p = self.piece("frame")
        z = 0.0496
        p.slab(outline, z, z + 0.0022, "frame", None, **(dict(bevel=0.0008) if self.high else {}))
        if self.high:
            points, faces = letters("OPENRADLR", 0.0155, 1)
            a, b = bb + vec(-0.05, 0.073), rear + vec(0.03, 0.045)
            t = unit(a - b)
            n = vec(-t[1], t[0])
            middle = (a + b) / 2 + vec(0, 0, z + 0.0026)
            p.add([middle + t * x + n * y for x, y in points], faces, "accent")
            for q in (rear + vec(0.004, 0.044), bb + vec(-0.085, 0.0665)):
                p.bolt(q + vec(0, 0, z + 0.0022), (0, 0, 1), 0.0035, "steel")

    def cassette(self, part):
        """One sprocket: the gears are in the hub."""
        r = pitch_radius(self.SPROCKET)
        if self.high:
            self.piece(part, round_z(self.SPROCKET)).teeth(self.SPROCKET, r, 0.018, self.CHAIN_Z, 0.0024, "cog")
        else:
            ring = self.piece(part, round_z(3))
            ring.lathe([(0.014, self.CHAIN_Z - 0.0012), (r, self.CHAIN_Z - 0.0012), (r, self.CHAIN_Z + 0.0012), (0.014, self.CHAIN_Z + 0.0012)], 24, "cog", 3)

    def hub(self, part, rear):
        if not rear:
            return super().hub(part, rear)
        seg = 30 if self.high else 12
        half = self.HUB_REAR
        shell = [(0, -half), (0.0095, -half), (0.0105, -half + 0.008), (0.022, -0.042), (0.0345, -0.0385), (0.0345, -0.0335), (0.0285, -0.029), (0.0280, 0.0), (0.0285, 0.027), (0.0345, 0.0315), (0.0345, 0.0355), (0.0200, 0.0375), (0.0150, 0.045), (0.0095, half), (0, half)]
        return self.piece(part, round_z(6)).lathe(shell, seg, ["steel", "steel", *["alloy"] * 9, "dark", "steel", "steel"], 6)

    # ---------- saddle

    def seat(self):
        """A broad saddle on two coil springs."""
        high = self.high
        p = self.piece("saddle")
        keys = [0, 0.02, 0.10, 0.28, 0.50, 0.72, 0.94, 1]
        columns = 15 if high else 7
        rings = []
        for t in (1 - np.cos(np.linspace(0, math.pi, 24 if high else 10))) / 2:
            x, w = -0.165 + 0.275 * t, np.interp(t, keys, self.SADDLE)
            crown = 0.007 + 0.016 * max(0, 0.30 - t) - 0.06 * max(0, t - 0.86) - 0.010 * (max(0, 0.04 - t) / 0.04) ** 2
            thin = 1 - 0.55 * (max(0, t - 0.94) / 0.06) ** 2 - 0.5 * (max(0, 0.03 - t) / 0.03) ** 2
            top = []
            for u in np.sin(np.linspace(-1, 1, columns) * math.pi / 2):
                top.append((u * w, crown - self.SADDLE_DEEP * 0.55 * abs(u) ** 2.6))
            skirt = crown - self.SADDLE_DEEP * thin - 0.004
            under = [(w * 0.96, skirt), (w * 0.7, skirt + 0.004), (0, skirt + 0.007), (-w * 0.7, skirt + 0.004), (-w * 0.96, skirt)]
            rings.append([vec(x, y, z) for z, y in top + under][::-1])
        p.rings(rings, lambda i, j: "black" if 0 < j < 4 else "saddle")
        self.saddle_trim(p)
        self.rails()
        self.post(p)
        spring = self.piece("saddle", BOTH)
        foot, tall, turns = vec(-0.112, -0.083, 0.052), 0.052, 4 if high else 3
        count = turns * (12 if high else 6)
        coil = np.array([foot + vec(0.0135 * math.cos(k / count * turns * math.tau), tall * k / count, 0.0135 * math.sin(k / count * turns * math.tau)) for k in range(count + 1)])
        spring.tube(coil, [(0, 0.0052, 0.0052, 2), (1, 0.0052, 0.0052, 2)], 7 if high else 4, "steel", count, carried=True)
        for y in (-0.085, -0.031):
            spring.rod(vec(-0.112, y, 0.052), vec(-0.112, y + 0.003, 0.052), 0.0175, 14 if high else 8, "dark")
        spring.tube(catmull([vec(-0.112, -0.084, 0.052), vec(-0.075, -0.080, 0.036), vec(-0.030, -0.054, 0.022)], 4), [(0, 0.007, 0.007, 2), (1, 0.007, 0.007, 2)], 8 if high else 5, "steel", 8 if high else 4)

    def saddle_trim(self, p):
        """What the saddle has on it; the touring bike's leather has rivets."""

    # ---------- steering

    def steering(self):
        super().steering()
        f = self.fit
        crown = f["headBot"] + f["ax"] * 0.020
        self.mudguard("steer", f["front"], 0.20 * math.pi, 0.93 * math.pi, 0.0700)
        self.brake("steer", f["front"], math.atan2(*(crown - f["front"])[1::-1]), -0.024)

    def stem(self):
        """A quill: up out of the head tube, then forward to the bar."""
        f, high = self.fit, self.high
        up, clamp, steerer = f["up"], f["clamp"], f["steererTop"]
        sides = 16 if high else 8
        p = self.piece("steer")
        p.rod(f["headTop"] + up * 0.010, f["headTop"] + up * 0.026, 0.0205, sides, "steel", 0.003)
        p.tube([f["headTop"], steerer - up * 0.004], [(0, 0.0265, 0.0265, 2), (1, 0.0265, 0.0265, 2)], sides, self.METAL, 2)
        reach = clamp - steerer
        p.tube(catmull([steerer - up * 0.030, steerer, steerer + reach * 0.5 + up * 0.002, clamp], 6), [(0, 0.0285, 0.0285, 2), (0.4, 0.032, 0.030, 2.2), (1, 0.027, 0.032, 2.6)], sides, self.METAL, 14 if high else 5, caps=(True, True))
        p.lathe([(0.0125, -0.022), (0.0180, -0.022), (0.0195, -0.020), (0.0195, 0.020), (0.0180, 0.022), (0.0125, 0.022)], 20 if high else 10, self.METAL, at=turn_z(0, clamp))
        if high:
            p.bolt(steerer + up * 0.012, up, 0.0050, "steel")
            p.bolt(clamp + vec(-0.006, -0.020), vec(0, -1, 0), 0.0042, "steel")

    def bars(self, clamp):
        """A swept bar with grips, levers, their cables and a bell."""
        f, high = self.fit, self.high
        half = f["barW"] / 2
        sides = 14 if high else 7
        at = lambda x, y, z: clamp + vec(x, y, z)
        p = self.piece("steer", BOTH)
        a, b = at(-0.092, 0.05, half - 0.032), at(-0.222, 0.05, half - 0.002)
        d = unit(b - a)
        long = np.linalg.norm(b - a)
        line = catmull([at(0, 0, 0), at(0.03, 0.02, 0.1), at(-0.02, 0.05, half * 0.75), a, a + d * long * 0.5, b - d * 0.002], 9)
        p.tube(line, [(0, 0.0254, 0.0254, 2), (0.25, 0.0222, 0.0222, 2), (1, 0.0222, 0.0222, 2)], sides, "alloy", 30 if high else 11, carried=True)
        if high:
            profile = [(0.0115, 0), (0.0175, 0), (0.0185, 0.002), (0.0185, 0.006)]
            for k in range(13):
                z = 0.009 + k * 0.0088
                swell = 0.0012 * math.sin(math.pi * k / 12)
                profile += [(0.0158 + swell, z), (0.0172 + swell, z + 0.0020), (0.0172 + swell, z + 0.0058), (0.0158 + swell, z + 0.0075)]
            profile += [(0.0185, long - 0.007), (0.0185, long - 0.002), (0.0160, long), (0, long)]
            p.lathe(profile, 16, "tape", at=stand(a, d))
            p.rod(a - d * 0.030, a - d * 0.002, 0.0178, 16, "dark", 0.002)
        else:
            p.rod(a, b, 0.0172, 8, "tape")
        # the lever: its body on the bar ahead of the grip, the blade in front of the fingers
        pivot = a - d * 0.042 + vec(0.004, -0.012, 0.006)
        p.block((0.040, 0.018, 0.022), "dark", turn_z(0.05, pivot), **(dict(bevel=0.004, segments=2) if high else {}))
        blade = catmull([pivot + vec(0.010, -0.002, 0.008), at(-0.085, 0.020, half - 0.012), at(-0.150, 0.008, half + 0.004), at(-0.208, 0.012, half + 0.010)], 6)
        p.tube(blade, [(0, 0.012, 0.010, 3), (0.3, 0.013, 0.007, 3), (0.9, 0.013, 0.006, 3), (1, 0.015, 0.009, 2)], 8 if high else 5, "alloy", 14 if high else 5, caps=(True, True), carried=True)
        if high:
            cable = catmull([pivot + vec(0.018, 0, -0.002), at(0.055, 0.030, half - 0.11), at(0.088, -0.015, 0.085), at(0.060, -0.110, 0.030), f["headTop"] + vec(0.036, -0.030, 0.012)], 7)
            p.tube(cable, [(0, 0.0046, 0.0046, 2), (1, 0.0046, 0.0046, 2)], 6, "hood", 26, carried=True)
        # the bell on the left, its dome up
        bell = self.piece("steer")
        seat = at(-0.012, 0.064, -half * 0.62)
        dome = [(0.0195 * math.cos(t), 0.0165 * math.sin(t)) for t in np.linspace(0, math.pi / 2, 8 if high else 4)]
        dome[-1] = (0, 0.0165)
        bell.lathe([(0, 0), (0.0155, 0), (0.0195, 0), *dome[1:]], 20 if high else 9, ["dark", "dark", *["steel"] * (len(dome) - 1)], at=stand(seat, (0, 1, 0)))
        bell.rod(seat + vec(0, -0.018), seat, 0.006, 8, "dark")

    def cockpit(self, clamp):
        """The head lamp on a bracket from the head tube, and the basket before the bar."""
        f = self.fit
        p, lamp = self.piece("steer"), f["lamp"]
        self.head_lamp(p, lamp, 0.86)
        on_axis = f["headBot"] + f["ax"] * ((lamp[1] - f["headBot"][1]) / f["ax"][1])
        p.tube([on_axis + vec(0.012, 0), lamp + vec(-0.046, 0)], [(0, 0.012, 0.022, 3), (1, 0.010, 0.016, 3)], 6, "dark", caps=(True, True))
        self.basket(clamp + vec(0.17, -0.03))

    def basket(self, rim):
        """A woven basket, `rim` the middle of its upper edge."""
        high = self.high
        deep, long, wide = 0.20, 0.118, 0.168
        stakes = 30 if high else 16
        samples = stakes * 2 if high else 16

        def spot(share, y, out=0.0):
            """A point of the outline at `share` of the way round, `y` from the rim down; the basket narrows to its foot."""
            a = share * math.tau
            c, s = math.cos(a), math.sin(a)
            small = 1 - 0.16 * (-y / deep)
            k = 2 / 4.5
            return rim + vec((math.copysign(abs(c) ** k, c) * long * small + c * out), y, (math.copysign(abs(s) ** k, s) * wide * small + s * out))

        p = self.piece("steer")

        def strand(y, thick, slot, weave=0.0, phase=0.0, tall=None):
            rings = []
            tall = tall or thick
            for i in range(samples):
                share = i / samples
                out = weave * math.cos(math.pi * (i + phase)) if weave else 0.0
                c, side = spot(share, y, out), spot(share, y, out + 0.01)
                n = unit(side - c)
                rings.append([c + n * u + vec(0, v) for u, v in ((thick, 0), (0, tall), (-thick, 0), (0, -tall))])
            p.rings(rings[::-1], slot, caps=(False, False), closed=True)

        rows = 15 if high else 6
        for k in range(rows):
            y = -deep + 0.010 + (deep - 0.022) * k / (rows - 1)
            strand(y, 0.0030 if high else 0.0048, "wicker", 0.0030 if high else 0, k % 2, 0.0062 if high else 0.0075)
        strand(-0.002, 0.0070, "wickerDark", 0.0016 if high else 0, 0)
        strand(-deep + 0.002, 0.0062, "wickerDark")
        for k in range(stakes):
            share = (k + 0.25) / stakes
            p.rod(spot(share, -deep), spot(share, -0.002), 0.0026 if high else 0.0032, 5 if high else 3, "wickerDark")
        floor = [spot(k / 20, -deep) for k in range(20)]
        p.add([*floor, *[q + vec(0, 0.006) for q in floor]], [list(range(20)), list(range(20, 40))[::-1]], "wickerDark")
        # straps to the bar and stays down to the axle
        held = self.piece("steer", BOTH)
        held.rod(spot(0.62, -deep + 0.004) * vec(1, 1, 0) + vec(0, 0, 0.095), self.fit["front"] + vec(0, 0.012, 0.0715), 0.0030, 7 if high else 4, "black")
        held.rod(rim + vec(-long, -0.030, 0.052), rim + vec(-0.160, 0.030, 0.052), 0.0042, 8 if high else 4, "black")
        if high:
            held.block((0.0035, 0.060, 0.020), "strap", turn_z(0.0, rim + vec(-long - 0.007, -0.022, 0.052)), 0.001)
            held.block((0.0050, 0.016, 0.026), "steel", turn_z(0.0, rim + vec(-long - 0.008, -0.030, 0.052)), 0.001)

    # ---------- pedals

    def pedal(self):
        """A flat pedal: two rubber treads in a metal cage."""
        high = self.high
        p = self.piece("pedal")
        for x in (-0.030, 0.030):
            p.block((0.026, 0.021, 0.074), "hood", turn_z(0, (x, 0, 0)), **(dict(bevel=0.003, segments=2) if high else {}))
            if high:
                for z in np.linspace(-0.028, 0.028, 5):
                    for y in (0.0108, -0.0108):
                        p.block((0.020, 0.0025, 0.006), "hood", turn_z(0, (x, y, z)))
        for z in (-0.041, 0.041):
            p.block((0.094, 0.016, 0.005), "steel", turn_z(0, (0, 0, z)), **(dict(bevel=0.002, segments=1) if high else {}))
        p.rod((0, 0, -0.044), (0, 0, 0.040), 0.0075, self.L["small"], "dark", 0.001)
        if high:
            for x in (-0.0475, 0.0475):
                p.block((0.003, 0.010, 0.030), "amber", turn_z(0, (x, 0, 0)), 0.001)


class Touring(City):
    TYRE = 0.018
    RIM_OUT = 0.031
    RIM_DEPTH = 0.018
    WIDER = 0.0045
    SWAN, UPPER = 0.038, 0.028
    HEAD = 0.042
    METAL = "alloy"
    SEAT = ((0, 0.040, 0.046, 2.2), (0.16, 0.034, 0.034, 2), (0.45, 0.033, 0.033, 2), (0.9, 0.033, 0.033, 2), (1, 0.033, 0.033, 2))
    COLLAR = (0.039, 0.039)
    SADDLE = (0.034, 0.064, 0.086, 0.088, 0.056, 0.032, 0.024, 0.012)
    SADDLE_DEEP = 0.046

    def saddle_trim(self, p):
        if not self.high:
            return
        # copper rivets along the tail and at the nose
        for x, y, z in [(-0.146 + 0.010 * (abs(z) / 0.05) ** 2, 0.0118 - 0.006 * (abs(z) / 0.05) ** 2, z) for z in (-0.050, -0.030, -0.010, 0.010, 0.030, 0.050)] + [(0.092, 0.0035, -0.008), (0.092, 0.0035, 0.008)]:
            p.lathe([(0.0052, -0.003), (0.0052, 0.0006), (0.0030, 0.0020), (0, 0.0024)], 10, "copper", at=stand((x, y, z), (0.05, 1, 0)))
