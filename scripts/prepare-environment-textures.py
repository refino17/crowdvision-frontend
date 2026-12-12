"""Decode original embedded JPEGs and write resized runtime maps to a scratch directory."""
import io
import json
from pathlib import Path
import struct
import sys

from PIL import Image

output = Path(sys.argv[1])
output.mkdir(parents=True, exist_ok=True)
directory = Path(__file__).resolve().parents[1] / "public/models/environment"

for source in sorted(directory.glob("*.glb")):
    glb = source.read_bytes()
    json_size = struct.unpack_from("<I", glb, 12)[0]
    document = json.loads(glb[20:20 + json_size])
    for index, entry in enumerate(document["images"]):
        view = document["bufferViews"][entry["bufferView"]]
        start = 28 + json_size + view.get("byteOffset", 0)
        with Image.open(io.BytesIO(glb[start:start + view["byteLength"]])) as image:
            image.convert("RGB").resize((1024, 1024), getattr(Image, "Resampling", Image).LANCZOS).save(
                output / f"{source.name}-{index}.jpg", quality=88, subsampling=0
            )
