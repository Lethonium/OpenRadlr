"""
Builds the bikes in Blender. `build.mjs` runs this in the background with the fits of three frame sizes per type
(`bikeGeometry`) as JSON and writes the meshes it gets back into the client.

    blender --background --factory-startup --python build_bikes.py -- fits.json meshes.json type
"""
import json
import os
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bike import LEVELS  # noqa: E402
from kinds import KINDS  # noqa: E402

PARAMETER = {"frame": "scale", "steer": "scale", "crank": "crank"}
"""What a part grows with: the frame's size or the cranks' length."""


def export(kind, fits, level):
    """The meshes of one level: points at the middle size, and where a part grows with the frame, by how much."""
    small, middle, large = (KINDS[kind](fit, level) for fit in fits)
    spans = {"scale": fits[2]["scale"] - fits[0]["scale"], "crank": (fits[2]["crankLen"] - fits[0]["crankLen"]) / fits[1]["crankLen"]}
    parts = {}
    for name, pieces in middle.parts.items():
        origin = middle.fit["headTop"] if name == "steer" else np.zeros(3)
        out = []
        for i, piece in enumerate(pieces):
            corners, normals, slots = piece.shade()
            base = np.array(piece.points)
            grown = None
            if name in PARAMETER:
                a, b = (np.array(other.parts[name][i].points) for other in (small, large))
                assert a.shape == base.shape == b.shape, f"{kind} {level} {name} {i}: the sizes differ in their points"
                if name == "steer":
                    a, b = a - small.fit["headTop"], b - large.fit["headTop"]
                grown = (b - a) / spans[PARAMETER[name]]
                if np.abs(grown).max() < 1e-6:
                    grown = None
            seen, index, rows = {}, [], []
            for triangle, shading, slot in zip(corners, normals, slots):
                for corner, normal in zip(triangle, shading):
                    key = (corner, slot, *np.round(normal * 127).astype(int))
                    if key not in seen:
                        seen[key] = len(rows)
                        rows.append((corner, slot, key[2:]))
                    index.append(seen[key])
            order = [row[0] for row in rows]
            assert len(rows) < 65536, f"{kind} {level} {name} {i}: too many points"
            out.append({
                "copies": [[round(float(v), 6) for v in copy] for copy in piece.copies],
                "position": np.round((base - origin)[order], 6).ravel().tolist(),
                "delta": None if grown is None else np.round(grown[order], 6).ravel().tolist(),
                "normal": [int(v) for row in rows for v in row[2]],
                "slot": [row[1] for row in rows],
                "index": index,
            })
        parts[name] = out
    return parts


def main():
    source, target, kind = sys.argv[sys.argv.index("--") + 1 :]
    with open(source, encoding="utf-8") as file:
        fits = json.load(file)[kind]
    for thing in list(bpy.data.objects):
        bpy.data.objects.remove(thing)
    with open(target, "w", encoding="utf-8") as file:
        json.dump({level: export(kind, fits, level) for level in LEVELS}, file)


if __name__ == "__main__":
    main()
