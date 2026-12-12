"""Bake short-range ambient visibility for both watch shapes. Requires numpy and embreex."""

import json
from pathlib import Path

import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene


def read_meshes(path):
    # In these two GLBs all meshes share a coordinate system and tightly packed accessors.
    data = path.read_bytes()
    end = 20 + int.from_bytes(data[12:16], "little")
    gltf = json.loads(data[20:end])

    def buffer(a, count, kind):
        view = gltf["bufferViews"][a["bufferView"]]
        offset = end + 8 + view.get("byteOffset", 0)
        dtype = {5126: "<f4", 5123: "<u2", 5121: "u1"}[kind]
        return np.frombuffer(data, dtype, count, offset)

    def read(index):
        a = gltf["accessors"][index]
        if "sparse" in a:
            s = a["sparse"]
            values = np.zeros((a["count"], 3), "f")
            ids = buffer(s["indices"], s["count"], s["indices"]["componentType"])
            values[ids] = buffer(s["values"], 3 * s["count"], 5126).reshape(-1, 3)
            return values
        count = a["count"] * (3 if a["type"] == "VEC3" else 1)
        return buffer(a, count, a["componentType"]).reshape(-1, 3)

    for node in gltf["nodes"]:
        if "mesh" not in node:
            continue
        (p,) = gltf["meshes"][node["mesh"]]["primitives"]
        base = p["attributes"]
        morph = p.get("targets", [{}])[0]
        yield (
            node["name"],
            (
                read(base["POSITION"]),
                read(base["NORMAL"]),
                read(p["indices"]),
                read(morph["POSITION"]) if "POSITION" in morph else 0,
                read(morph["NORMAL"]) if "NORMAL" in morph else 0,
            ),
        )


def bake(meshes, receivers, weight):
    scene = EmbreeScene()
    origins, normals = [], []
    for name, (pos, normal, faces, dp, dn) in meshes.items():
        vertices = pos + weight * dp
        TriangleMesh(scene, vertices, faces.astype("i"))
        if name in receivers:
            origins.append(vertices)
            normals.append(normal + weight * dn)

    n = np.concatenate(normals)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-8)
    points = np.concatenate(origins) + n * 0.009
    # Cosine-weighted rays around each vertex normal. Only nearby occluders
    # contribute, so the opposite side of the strap cannot black out the case.
    tangent = np.cross(n, np.eye(3, dtype="f")[np.argmin(abs(n), axis=1)])
    tangent /= np.maximum(np.linalg.norm(tangent, axis=1, keepdims=True), 1e-8)
    bitangent = np.cross(n, tangent)
    hits = np.zeros(len(n))
    # The open tubes of the Ocean Band are deeper than the case recesses.
    reach = np.concatenate(
        [
            np.full(count, 1.55 if name in {"obj_94", "obj_95"} else 0.58, "f")
            for name, count in receivers.items()
        ]
    )
    count = 128
    for k in range(count):
        theta = k * 2.39996323
        r = np.sqrt((k + 0.5) / count)
        direction = n * np.sqrt(1 - r * r) + r * (
            tangent * np.cos(theta) + bitangent * np.sin(theta)
        )
        distance = scene.run(points, direction.astype("f"), query="DISTANCE")
        hits += np.exp(-distance / reach)
    return np.clip(1 - hits / count, 0, 1)


models = Path(__file__).resolve().parents[1] / "public/models"
for model in ["apple-watch-round", "apple-watch-series-8"]:
    meshes = dict(read_meshes(models / (model + ".glb")))
    parts = {"Case", "CrownCap", "CrownWheel", "SideButton", "SportLoop0", "SportLoop1"}
    if model == "apple-watch-round":
        parts = {
            "obj_" + str(i)
            for i in [
                7,
                9,
                11,
                14,
                16,
                17,
                18,
                19,
                26,
                27,
                29,
                30,
                31,
                32,
                *range(34, 41),
                50,
                64,
                *range(71, 98),
            ]
        }
    receivers = {name: len(mesh[0]) for name, mesh in meshes.items() if name in parts}
    values = np.stack([bake(meshes, receivers, w) for w in (0, 1)], axis=1)
    out = models / (model + ".ao")
    out.write_bytes(
        json.dumps(receivers).encode() + b"\n" + np.rint(values * 255).astype("u1").tobytes()
    )
    print(out, len(values), np.percentile(values, [5, 25, 50, 75, 95]))
