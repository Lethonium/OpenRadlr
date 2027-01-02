"""The gravel bike: the race bike with wide, knobbed tyres, a flared bar, one chainring and bags."""
import math

import numpy as np
from bike import Bike, round_z
from meshkit import unit, vec


class Gravel(Bike):
    SPROCKETS = (44, 38, 33, 28, 24, 21, 19, 17, 15, 13, 11, 10)
    GUIDE, TENSION = (0.016, -0.072), (0.054, -0.160)
    TYRE = 0.022
    RIM_OUT = 0.040
    RIM_DEPTH = 0.031
    RIM_HALF = (0.0128, 0.0146, 0.0150, 0.0128, 0.0080, 0.0040)
    RIM_MARKS = False
    FORK, FORK_MARK = "accent", "frame"
    WIDER = 0.0075
    FLARE = 0.035
    LETTERS = 0.027
    DOWN = ((0, 0.058, 0.070, 2.9), (0.13, 0.057, 0.060, 2.8), (0.32, 0.056, 0.050, 2.6), (0.8, 0.055, 0.047, 2.5), (0.93, 0.063, 0.043, 2.4), (1, 0.085, 0.037, 2.3))

    def frame(self):
        super().frame()
        self.top_tube_bag()

    def seat(self):
        super().seat()
        self.saddle_bag()

    def knobs(self, part):
        """Blocks on the tread, in two staggered rows, and shoulder blocks beside them."""
        R, T = self.fit["R"], self.TYRE
        count = 84 if self.high else 42
        p = self.piece(part, round_z(count))
        step = math.tau / count * R
        rows = ((0.17, 0.0, 0.0038), (-0.17, 0.5, 0.0038), (0.62, 0.5, 0.0034), (-0.62, 0.0, 0.0034)) if self.high else ((0.30, 0.0, 0.0062), (-0.30, 0.5, 0.0062))
        for lean, late, half in rows:
            turn = late * step / R
            out = vec(math.cos(lean), 0, math.sin(lean))
            at = np.eye(4)
            at[:3, :3] = np.array([vec(0, 1, 0), vec(-math.sin(lean), 0, math.cos(lean)), out]).T
            at[:3, 3] = vec(R - T, 0, 0) + out * T
            c, s = math.cos(turn), math.sin(turn)
            spin = np.array([[c, -s, 0, 0], [s, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])
            long = step * 0.31
            slant = 0.0012 * np.sign(lean)
            p.slab([(-long, -half + slant), (long, -half - slant), (long * 0.9, half - slant), (-long * 0.9, half + slant)], -0.001, 0.0016, "tread", spin @ at, hidden=-1)

    def bag(self, part, line, stations, straps=()):
        """A stuffed bag along `line`, its zip and its straps."""
        sides = 20 if self.high else 10
        self.piece(part).tube(line, stations, sides, "bag", 22 if self.high else 7, caps=(True, True))
        keys = np.array(stations)
        for share in straps:
            size = [np.interp(share, keys[:, 0], keys[:, k]) for k in (1, 2, 3)]
            a, b = (line[0] + (line[-1] - line[0]) * (share + d) for d in (-0.035, 0.035))
            self.piece(part).tube([a, b], [(0, size[0] + 0.004, size[1] + 0.004, size[2]), (1, size[0] + 0.004, size[1] + 0.004, size[2])], sides, "dark", caps=(True, True))

    def top_tube_bag(self):
        f = self.fit
        front, back = f["headTop"] + f["ax"] * self.TOP_AT_HEAD, f["seatTop"] - f["sd"] * 0.022
        t = unit(back - front)
        up = vec(t[1], -t[0])
        start = front + t * 0.048 + up * 0.045
        self.bag("frame", np.array([start, start + t * 0.175 - up * 0.012]), [(0, 0.040, 0.026, 3), (0.05, 0.058, 0.040, 3.4), (0.45, 0.060, 0.046, 3.6), (0.85, 0.050, 0.040, 3.4), (1, 0.030, 0.022, 3)], (0.2, 0.72) if self.high else ())
        if self.high:
            zip_at = start + up * 0.010 + t * 0.012
            self.piece("frame", ((0, 0, 0, 0, 0), (0, 0, 0, 0, 1))).rod(zip_at + vec(0, 0, 0.0210), zip_at + t * 0.14 - up * 0.010 + vec(0, 0, 0.0215), 0.0016, 6, "mark")

    def saddle_bag(self):
        line = np.array([vec(-0.060, -0.078), vec(-0.300, -0.052)])
        self.bag("saddle", line, [(0, 0.050, 0.036, 2.6), (0.06, 0.066, 0.050, 2.8), (0.5, 0.098, 0.088, 3), (0.9, 0.118, 0.112, 3.2), (1, 0.090, 0.084, 3)], (0.34, 0.78) if self.high else (0.6,))
        if self.high:
            # a reflecting tab on its back
            t = unit(line[1] - line[0])
            self.piece("saddle").rod(line[1] + t * -0.001, line[1] + t * 0.002, 0.014, 14, "mark", 0.0008)
