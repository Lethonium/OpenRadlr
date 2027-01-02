"""
Geometry helpers for the bikes built in Blender (see race_bike.py). Everything is in the game's frame: forward +x,
up +y, the drive side +z. A `Piece` collects faces; Blender bevels the hard parts, shades the whole (sharp edges by
angle, weighted normals) and splits it into triangles. The same piece built for another frame size has the same faces
in the same order, so the difference between two sizes is one vector per point.
"""
import math

import bmesh
import bpy
import numpy as np

SHARP = math.radians(38)
Z = np.array([0.0, 0.0, 1.0])


def vec(x=0.0, y=0.0, z=0.0):
    return np.array([x, y, z], float)


def unit(v):
    return v / np.linalg.norm(v)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


# ---------- curves


def catmull(points, steps):
    """A centripetal Catmull-Rom curve through `points` (as three.js draws it), `steps` samples a span."""
    p = [np.asarray(q, float) for q in points]
    if len(p) == 2:
        return np.array([p[0] + (p[1] - p[0]) * t for t in np.linspace(0, 1, steps + 1)])
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        t = [0.0]
        for a, b in zip(p[i - 1 : i + 2], p[i : i + 3]):
            t.append(t[-1] + max(np.linalg.norm(b - a) ** 0.5, 1e-6))
        for u in np.linspace(t[1], t[2], steps, endpoint=False):
            a1, a2, a3 = (p[i - 1 + k] * (t[k + 1] - u) / (t[k + 1] - t[k]) + p[i + k] * (u - t[k]) / (t[k + 1] - t[k]) for k in range(3))
            b1 = a1 * (t[2] - u) / (t[2] - t[0]) + a2 * (u - t[0]) / (t[2] - t[0])
            b2 = a2 * (t[3] - u) / (t[3] - t[1]) + a3 * (u - t[1]) / (t[3] - t[1])
            out.append(b1 * (t[2] - u) / (t[2] - t[1]) + b2 * (u - t[1]) / (t[2] - t[1]))
    return np.array([*out, p[-2]])


def lengths(line):
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])


def along(line, shares):
    """Points of a polyline at shares (0..1) of its length."""
    far = lengths(line)
    return np.array([np.interp(np.asarray(shares) * far[-1], far, line[:, k]) for k in range(3)]).T


def belt(circles):
    """
    The closed line of a belt round circles `(centre, radius, turn)` in the xy plane, `turn` +1 where it runs
    counterclockwise; dense points, starting where it leaves the first circle.
    """
    runs = []
    for (c1, r1, s1), (c2, r2, s2) in zip(circles, circles[1:] + circles[:1]):
        d = c2[:2] - c1[:2]
        long = np.linalg.norm(d)
        k = s1 * r1 - s2 * r2
        side = np.array([d[1], -d[0]])
        best = None
        for sign in (1, -1):
            # The run's direction t has (c2 - c1) · right(t) = k: both circles are touched on their own side.
            t = (d * math.sqrt(long**2 - k**2) + sign * k * side) / long**2
            right = np.array([t[1], -t[0]])
            miss = abs(d @ right - k)
            if best is None or miss < best[0]:
                best = (miss, c1[:2] + s1 * r1 * right, c2[:2] + s2 * r2 * right)
        runs.append(best[1:])
    line = []
    for i, (start, end) in enumerate(runs):
        line += [start + (end - start) * t for t in np.linspace(0, 1, 40, endpoint=False)]
        centre, radius, turn = circles[(i + 1) % len(circles)]
        out = runs[(i + 1) % len(runs)][0]
        a, b = (math.atan2(*(q - centre[:2])[::-1]) for q in (end, out))
        sweep = (b - a) % math.tau if turn > 0 else -((a - b) % math.tau)
        line += [centre[:2] + radius * np.array([math.cos(a + sweep * t), math.sin(a + sweep * t)]) for t in np.linspace(0, 1, 60, endpoint=False)]
    line.append(line[0])
    return np.array([[x, y, 0] for x, y in line])


# ---------- placing


def turn_z(angle, at=(0, 0, 0)):
    """A transform: turned about z, then moved."""
    c, s = math.cos(angle), math.sin(angle)
    return np.array([[c, -s, 0, at[0]], [s, c, 0, at[1]], [0, 0, 1, at[2]], [0, 0, 0, 1]])


def stand(at, axis):
    """A transform taking +z to `axis`, moved to `at`."""
    w = unit(np.asarray(axis, float))
    u = unit(np.cross(w, vec(1, 0, 0) if abs(w[0]) < 0.9 else vec(0, 1, 0)))
    m = np.eye(4)
    m[:3, :3] = np.array([u, np.cross(w, u), w]).T
    m[:3, 3] = at
    return m


def ring_of(sides, depth, width, power=2.0):
    """A superellipse's points: `power` 2 is an ellipse, more is boxier."""
    angles = np.arange(sides) / sides * math.tau
    c, s = np.cos(angles), np.sin(angles)
    return np.array([np.sign(c) * np.abs(c) ** (2 / power) * depth / 2, np.sign(s) * np.abs(s) ** (2 / power) * width / 2]).T


_bevelled = {}


def bevelled(key, points, faces, width, segments):
    """The points and faces of a hard part after Blender's bevel, kept by `key`."""
    if key not in _bevelled:
        mesh = bpy.data.meshes.new("hard")
        mesh.from_pydata([tuple(p) for p in points], [], faces)
        thing = bpy.data.objects.new("hard", mesh)
        bpy.context.scene.collection.objects.link(thing)
        bevel = thing.modifiers.new("bevel", "BEVEL")
        bevel.width, bevel.segments, bevel.limit_method, bevel.angle_limit = width, segments, "ANGLE", math.radians(40)
        done = thing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        _bevelled[key] = (np.array([v.co[:] for v in done.vertices]), [list(f.vertices) for f in done.polygons])
        bpy.data.objects.remove(thing)
    return _bevelled[key]


# ---------- pieces


class Piece:
    """Faces of one part. `copies` are `(x, y, z, angle about z, mirrored in z)`; the data is stored once."""

    def __init__(self, copies=((0, 0, 0, 0, 0),)):
        self.copies = copies
        self.points = []
        self.faces = []
        self.slots = []
        self.kept = []

    def add(self, points, faces, slot, at=None, kept=None):
        points = np.asarray(points, float)
        if at is not None:
            points = points @ at[:3, :3].T + at[:3, 3]
        base = len(self.points)
        self.points += list(points)
        self.faces += [[base + i for i in face] for face in faces]
        self.slots += slot if isinstance(slot, list) else [slot] * len(faces)
        self.kept += kept if kept is not None else [True] * len(faces)

    def rings(self, rings, slot, caps=(True, True), closed=False, at=None):
        """Skins equally long rings of points; `slot` may be a function of the ring and the side."""
        count, sides = len(rings), len(rings[0])
        faces, slots = [], []
        for i in range(count if closed else count - 1):
            for j in range(sides):
                k, n = (i + 1) % count, (j + 1) % sides
                faces.append([i * sides + j, i * sides + n, k * sides + n, k * sides + j])
                slots.append(slot(i, j) if callable(slot) else slot)
        last = (count - 1) * sides
        if caps[0]:
            faces.append(list(range(sides))[::-1])
            slots.append(slot(0, 0) if callable(slot) else slot)
        if caps[1]:
            faces.append([last + j for j in range(sides)])
            slots.append(slot(count - 2, 0) if callable(slot) else slot)
        self.add(np.concatenate(rings), faces, slots, at)

    def tube(self, line, stations, sides, slot, rings=None, caps=(False, False), carried=False, shape=None):
        """
        Sweeps a superellipse along `line`. `stations` are `(share of the length, size in the plane, size across,
        power)`; between them the sizes ease over. `carried` carries the frame along a line that leaves the plane
        (a bar) instead of keeping z across. `shape(share, metres, angle)` scales the radius.
        """
        keys = np.array(stations, float)
        shares = np.unique(np.round(np.concatenate([np.linspace(0, 1, (rings or 2)), keys[:, 0]] if rings else [keys[:, 0]]), 5))
        line = np.asarray(line, float)
        centres = along(line, shares)
        long = lengths(line)[-1]
        step = 1e-3
        tangents = [unit(b - a) for a, b in zip(along(line, np.clip(shares - step, 0, 1)), along(line, np.clip(shares + step, 0, 1)))]
        across = unit(np.cross(tangents[0], vec(0, 1, 0))) if carried else Z
        out = []
        for share, centre, t in zip(shares, centres, tangents):
            b = unit(across - t * (across @ t))
            if carried:
                across = b
            n = np.cross(b, t)
            i = min(np.searchsorted(keys[:, 0], share, side="right") - 1, len(keys) - 2)
            f = smooth((share - keys[i, 0]) / (keys[i + 1, 0] - keys[i, 0]))
            size = keys[i, 1:] + (keys[i + 1, 1:] - keys[i, 1:]) * f
            section = ring_of(sides, *size)
            if shape:
                section = section * np.array([[shape(share, share * long, j / sides)] for j in range(sides)])
            out.append(centre + section[:, :1] * n + section[:, 1:] * b)
        self.rings(out, slot, caps)

    def lathe(self, profile, segments, slot, fold=1, at=None):
        """
        Turns `(radius, z)` about z; outside faces where the profile runs towards +z. Only one of `fold` equal sectors is
        stored, shaded as part of the whole; the piece's copies must make the others.
        """
        count = len(profile)
        points = [(r * math.cos(a), r * math.sin(a), z) for r, z in profile for a in np.arange(segments) / segments * math.tau]
        faces, slots, kept = [], [], []
        for i in range(count - 1):
            for j in range(segments):
                n = (j + 1) % segments
                face = [i * segments + j, i * segments + n, (i + 1) * segments + n, (i + 1) * segments + j]
                if profile[i][0] < 1e-7:
                    face = face[1:]
                elif profile[i + 1][0] < 1e-7:
                    face = face[:3]
                faces.append(face)
                slots.append(slot[i] if isinstance(slot, (list, tuple)) else slot)
                kept.append(j < segments // fold)
        self.add(points, faces, slots, at, kept)

    def rod(self, a, b, radius, sides, slot, chamfer=0.0):
        """A round bar between two points, its ends closed and chamfered."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        long = np.linalg.norm(b - a)
        profile = [(0, 0), (radius - chamfer, 0), (radius, chamfer), (radius, long - chamfer), (radius - chamfer, long), (0, long)]
        if not chamfer:
            profile = [(0, 0), (radius, 0), (radius, long), (0, long)]
        self.lathe(profile, sides, slot, at=stand(a, b - a))

    def slab(self, outline, z0, z1, slot, at=None, bevel=0.0, segments=1, hidden=0):
        """An outline (x, y, counterclockwise) as a plate from z0 to z1, its edges bevelled by Blender; `hidden` leaves the face to that side (+1, -1) out."""
        n = len(outline)
        points = [(x, y, z) for z in (z0, z1) for x, y in outline]
        faces = [list(range(n))[::-1], list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
        if bevel:
            key = (tuple(map(tuple, np.round(outline, 6))), z0, z1, bevel, segments)
            points, faces = bevelled(key, points, faces, bevel, segments)
        kept = [True] * len(faces)
        if hidden:
            kept[0 if hidden < 0 else 1] = False
        self.add(points, faces, slot, at, kept)

    def block(self, size, slot, at=None, bevel=0.0, segments=1):
        x, y, z = (s / 2 for s in size)
        self.slab([(-x, -y), (x, -y), (x, y), (-x, y)], -z, z, slot, at, bevel, segments)

    def bolt(self, at, axis, radius, slot, socket="dark"):
        """A bolt head with a hex socket, looking along `axis`."""
        self.lathe([(radius, -radius * 0.6), (radius, radius * 0.5), (radius * 0.85, radius * 0.7), (radius * 0.55, radius * 0.7), (radius * 0.5, 0), (0, 0)], 6 if radius < 0.0028 else 10, [slot, slot, slot, socket, socket], at=stand(at, axis))

    def teeth(self, count, radius, inner, z, thickness, slot, back=True):
        """One tooth of a sprocket with `count`; the piece's copies make the others. `radius` is the chain's."""
        points, faces = [], []
        shape = [(0.0, -0.0036), (0.3, -0.0036), (0.52, 0.0026), (0.78, 0.0026), (1.0, -0.0036)]
        for side in (-1, 1):
            for share, rise in shape:
                a = share / count * math.tau
                points.append(((radius + rise) * math.cos(a), (radius + rise) * math.sin(a), z + side * thickness / 2 * (0.55 if rise > 0 else 1)))
                points.append((inner * math.cos(a), inner * math.sin(a), z + side * thickness / 2))
        for i in range(4):
            o = 2 * i
            faces.append([10 + o, 12 + o, 13 + o, 11 + o])
            faces.append([o, 2 + o, 12 + o, 10 + o])
            if back:
                faces.append([2 + o, o, 1 + o, 3 + o])
                faces.append([3 + o, 1 + o, 11 + o, 13 + o])
        self.add(points, faces, slot)

    def holed(self, cells, inner, outer, z, thickness, hole, slot):
        """One cell, with a round hole, of a flat ring of `cells`; the piece's copies make the others."""
        half = math.pi / cells
        rim = [(outer, half), (outer, 0), (outer, -half), ((inner + outer) / 2, -half), (inner, -half), (inner, 0), (inner, half), ((inner + outer) / 2, half)]
        middle = (inner + outer) / 2
        points, faces = [], []
        for side in (1, -1):
            zz = z + side * thickness / 2
            points += [(r * math.cos(a), r * math.sin(a), zz) for r, a in rim]
            points += [(middle + hole * math.cos(a), hole * math.sin(a), zz) for a in (math.pi / 4 - k * math.pi / 4 for k in range(8))]
        for k in range(8):
            n = (k + 1) % 8
            faces.append([8 + k, k, n, 8 + n][::-1])
            faces.append([24 + k, 16 + k, 16 + n, 24 + n])
            faces.append([8 + k, 8 + n, 24 + n, 24 + k][::-1])
        for a, b in ((0, 1), (1, 2), (4, 5), (5, 6)):
            faces.append([a, 16 + a, 16 + b, b][::-1])
        self.add(points, faces, slot)

    def shade(self):
        """Blender's triangles and normals: `(points of the corners, normals of the corners, slot of each triangle)`."""
        mesh = bpy.data.meshes.new("piece")
        mesh.from_pydata([tuple(p) for p in self.points], [], self.faces)
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=SHARP)
        thing = bpy.data.objects.new("piece", mesh)
        bpy.context.scene.collection.objects.link(thing)
        weighted = thing.modifiers.new("weighted", "WEIGHTED_NORMAL")
        weighted.keep_sharp = True
        done = thing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        done.calc_loop_triangles()
        normals = np.array([n.vector[:] for n in done.corner_normals])
        corners, shading, slots = [], [], []
        for triangle in done.loop_triangles:
            if not self.kept[triangle.polygon_index] or triangle.area < 1e-12:
                continue
            corners.append(list(triangle.vertices))
            shading.append(normals[list(triangle.loops)])
            slots.append(self.slots[triangle.polygon_index])
        bpy.data.objects.remove(thing)
        bpy.data.meshes.remove(mesh)
        return corners, shading, slots


_letters = {}


def letters(text, height, cuts):
    """
    `text` in Blender's own font as flat triangles: points (x from its middle, y from its middle) and faces, cut into
    strips across so that it can be laid on a round tube.
    """
    key = (text, height, cuts)
    if key not in _letters:
        curve = bpy.data.curves.new("text", "FONT")
        curve.body, curve.size, curve.shear, curve.offset, curve.resolution_u = text, 1, 0.22, 0.022, 4
        curve.space_character = 1.12
        thing = bpy.data.objects.new("text", curve)
        bpy.context.scene.collection.objects.link(thing)
        mesh = bpy.data.meshes.new_from_object(thing.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        work = bmesh.new()
        work.from_mesh(mesh)
        bmesh.ops.remove_doubles(work, verts=work.verts, dist=1e-4)
        ys = [v.co.y for v in work.verts]
        xs = [v.co.x for v in work.verts]
        low, high = min(ys), max(ys)
        for k in range(1, cuts):
            bmesh.ops.bisect_plane(work, geom=[*work.verts, *work.edges, *work.faces], plane_co=(0, low + (high - low) * k / cuts, 0), plane_no=(0, 1, 0))
        scale = height / (high - low)
        work.verts.index_update()
        points = np.array([((v.co.x - (min(xs) + max(xs)) / 2) * scale, (v.co.y - (low + high) / 2) * scale) for v in work.verts])
        faces = [[v.index for v in (f.verts if f.normal.z > 0 else reversed(f.verts))] for f in work.faces]
        _letters[key] = (points, faces)
        work.free()
        bpy.data.objects.remove(thing)
    return _letters[key]
