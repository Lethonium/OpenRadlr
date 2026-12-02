#!/usr/bin/env python3
"""Bakes footage for a video route (ADR 0030, docs/video-routes.md).

    python3 tools/video-bake.py ride.mp4 --out media/valley \\
        [--height 1080] [--start s] [--duration s] [--crf 22]

Writes <out>/video.mp4 and <out>/frames.json. Every frame of the video holds
the 16:9 picture on the left and a motion strip a quarter as wide on the
right: four grey tiles, top to bottom the motion to the next frame (x, y) and
to the previous frame (x, y), in fractions of the picture, coded as
0.5 + 0.5 * sign(v) * sqrt(|v| / MAX_FLOW). The client warps the neighbouring
frames along it to show frames that were never filmed.

Needs Python 3 with numpy and opencv-python, and ffmpeg/ffprobe on the path.
tools/video-route.mjs turns frames.json and the ride's GPX into the manifest.
"""
import argparse
import base64
import json
import os
import subprocess
import sys

import cv2
import numpy as np

MAX_FLOW = 0.08  # the largest coded motion per frame, as a fraction of the picture
KEY_EVERY = 30   # frames between key frames: how far the client decodes after a jump


def probe_fps(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", path],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    num, den = (out.split("/") + ["1"])[:2]
    return out, int(num) / int(den)


def tiles(flow, size, tile):
    """Two grey tiles (x over y) for a flow field in pixels of `size`; neutral without one."""
    if flow is None:
        return np.full((tile[1] * 2, tile[0]), 128, np.uint8)
    field = cv2.resize(flow, tile, interpolation=cv2.INTER_AREA)
    out = []
    for component, extent in ((field[..., 0], size[0]), (field[..., 1], size[1])):
        v = np.clip(component / extent / MAX_FLOW, -1, 1)
        out.append(np.round(255 * (0.5 + 0.5 * np.sign(v) * np.sqrt(np.abs(v)))).astype(np.uint8))
    return np.vstack(out)


def main():
    parser = argparse.ArgumentParser(description="Bake footage for a video route.")
    parser.add_argument("input")
    parser.add_argument("--out", required=True, help="directory for video.mp4 and frames.json")
    parser.add_argument("--height", type=int, default=1080, help="picture height; the width is 16:9")
    parser.add_argument("--start", type=float, default=0, help="seconds into the footage")
    parser.add_argument("--duration", type=float, help="seconds to bake (default: to the end)")
    parser.add_argument("--crf", type=int, default=22, help="x264 quality, lower is better and larger")
    args = parser.parse_args()

    height = args.height
    width = height * 16 // 9
    if height % 8 or width % 8:
        sys.exit("video-bake: --height must give a 16:9 size divisible by 8 (720, 1080, 1440, 2160)")
    tile = (width // 4, height // 4)
    small = (width // 2, height // 2)  # optical flow is computed at half size
    rate, fps = probe_fps(args.input)
    os.makedirs(args.out, exist_ok=True)
    video = os.path.join(args.out, "video.mp4")

    cut = ["-ss", str(args.start)] + (["-t", str(args.duration)] if args.duration else [])
    fit = f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}"
    decode = subprocess.Popen(
        ["ffmpeg", "-v", "error", *cut, "-i", args.input, "-an", "-vf", fit, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
        stdout=subprocess.PIPE,
    )
    encode = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{width + tile[0]}x{height}", "-r", rate,
         "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", str(args.crf), "-g", str(KEY_EVERY), "-bf", "0",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", video],
        stdin=subprocess.PIPE,
    )
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    size = width * height * 3

    def read():
        data = decode.stdout.read(size)
        return None if len(data) < size else np.frombuffer(data, np.uint8).reshape(height, width, 3)

    def grey(frame):
        return cv2.cvtColor(cv2.resize(frame, small, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)

    current = read()
    if current is None:
        sys.exit("video-bake: no frames in the input")
    current_grey, previous_grey, count = grey(current), None, 0
    while current is not None:
        following = read()
        following_grey = grey(following) if following is not None else None
        forward = dis.calc(current_grey, following_grey, None) if following_grey is not None else None
        backward = dis.calc(current_grey, previous_grey, None) if previous_grey is not None else None
        strip = cv2.cvtColor(np.vstack([tiles(forward, small, tile), tiles(backward, small, tile)]), cv2.COLOR_GRAY2BGR)
        encode.stdin.write(np.hstack([current, strip]).tobytes())
        previous_grey, current, current_grey = current_grey, following, following_grey
        count += 1
        if count % 600 == 0:
            print(f"{count} frames ({count / fps:.0f} s)", file=sys.stderr, flush=True)
    encode.stdin.close()
    if encode.wait() != 0:
        sys.exit("video-bake: ffmpeg failed to encode")

    # Where every frame lies in the file, so the client fetches frames by byte range without an MP4 parser.
    rows = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pos,size,flags", "-of", "json", video],
        capture_output=True, text=True, check=True,
    ).stdout
    samples = [[int(p["pos"]), int(p["size"]), 1 if "K" in p["flags"] else 0] for p in json.loads(rows)["packets"]]
    with open(video, "rb") as f:
        head = f.read(16 << 20)
    at = head.find(b"avcC")
    if at < 0:
        sys.exit("video-bake: no avcC box found in the encoded video")
    avcc = head[at + 4:at - 4 + int.from_bytes(head[at - 4:at], "big")]
    frames = {
        "fps": fps,
        "picture": [width, height],
        "frame": [width + tile[0], height],
        "max_flow": MAX_FLOW,
        "codec": "avc1." + avcc[1:4].hex(),
        "description": base64.b64encode(avcc).decode(),
        "duration": len(samples) / fps,
        "samples": samples,
    }
    with open(os.path.join(args.out, "frames.json"), "w") as f:
        json.dump(frames, f)
    print(f"video-bake: {len(samples)} frames, {os.path.getsize(video) / 1e6:.0f} MB in {video}", file=sys.stderr)


if __name__ == "__main__":
    main()
