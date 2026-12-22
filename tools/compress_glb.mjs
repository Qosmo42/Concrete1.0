// node tools/compress_glb.mjs in.glb uit.glb  (meshopt, behoudt namen en UV's van de drukzones)
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(process.argv[2]);
await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
console.log(doc.getRoot().listNodes().map((n) => n.getName() + ":" + (n.getMesh()?.listPrimitives()[0].listSemantics().length ?? 0)).join(" "));
await io.write(process.argv[3], doc);
