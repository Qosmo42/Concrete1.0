import * as THREE from "three";
import type { LandmarkManifest, ObservationLens } from "../types";
import {
  METRES_TO_UNITS,
  PartCollector,
  createLandmarkMaterials,
  getMaterialRuntimeMeta,
  type LandmarkMaterialBank
} from "./materials";
import { SHAOCHENG_BUILDERS } from "./shaocheng";
import { JINJIANG_BUILDERS } from "./jinjiang";
import { TIANFU_BUILDERS } from "./tianfu";
import { SCITECH_BUILDERS } from "./scitech";
import { MOUNTAIN_BUILDERS } from "./mountain";
import { WESTMOUNT_BUILDERS } from "./westmount";
import { EASTGATE_BUILDERS } from "./eastgate";
import { AXIS_BUILDERS } from "./axis_landmarks";
import { EXTENDED_CHENGDU_BUILDERS } from "./extended_chengdu";

export type { LandmarkMaterialBank } from "./materials";
export { createLandmarkMaterials };

export interface LandmarkSceneEntry {
  id: string;
  landmark: LandmarkManifest;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  localHeight: number;
}

const ALL_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  ...SHAOCHENG_BUILDERS,
  ...JINJIANG_BUILDERS,
  ...TIANFU_BUILDERS,
  ...SCITECH_BUILDERS,
  ...MOUNTAIN_BUILDERS,
  ...WESTMOUNT_BUILDERS,
  ...EASTGATE_BUILDERS,
  ...AXIS_BUILDERS,
  ...EXTENDED_CHENGDU_BUILDERS
};

function buildFallbackLandmark(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  const [w, d] = landmark.footprintSize;
  const h = Math.max(8, landmark.height);
  parts.addFoundationSkirt(landmark, "rect", w, d, "warmStone");
  parts.addBoxBase("limestone", w * 0.88, h * 0.2, d * 0.88, 0, 0, 0);
  parts.addBoxBase("glass", w * 0.65, h * 0.72, d * 0.65, 0, h * 0.2, 0);
  parts.addBoxBase("limestone", w * 0.7, h * 0.08, d * 0.7, 0, h * 0.92, 0);
  return parts;
}

export function buildAllLandmarks(
  landmarks: LandmarkManifest[],
  materials: LandmarkMaterialBank
): {
  root: THREE.Group;
  hitGroup: THREE.Group;
  entries: Map<string, LandmarkSceneEntry>;
  updateAppearance(nightFactor: number, timeSec: number, lensMode: ObservationLens): void;
} {
  const root = new THREE.Group();
  root.name = "landmarks-root";

  const hitGroup = new THREE.Group();
  hitGroup.name = "landmarks-hit-root";

  const entries = new Map<string, LandmarkSceneEntry>();
  const hitMaterial = new THREE.MeshBasicMaterial({
    visible: false,
    side: THREE.DoubleSide
  });

  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();
  const tmpCenter = new THREE.Vector3();

  for (const landmark of landmarks) {
    const builder = ALL_BUILDERS[landmark.id] ?? buildFallbackLandmark;
    const parts = builder(landmark);
    const group = parts.buildGroup(landmark, materials);
    root.add(group);

    // Compute local bounding box in scene units (from y >= 0 building parts, ignoring deep foundation skirt)
    tmpBox.makeEmpty();
    for (const child of group.children) {
      if (child instanceof THREE.Mesh && child.geometry.boundingBox) {
        tmpBox.union(child.geometry.boundingBox);
      }
    }

    if (tmpBox.isEmpty()) {
      const fw = landmark.footprintSize[0] * METRES_TO_UNITS;
      const fd = landmark.footprintSize[1] * METRES_TO_UNITS;
      const fh = landmark.height * METRES_TO_UNITS;
      tmpBox.set(
        new THREE.Vector3(-fw * 0.5, 0, -fd * 0.5),
        new THREE.Vector3(fw * 0.5, fh, fd * 0.5)
      );
    }

    // Clamp hit box bottom at y = -0.04 so raycasting focuses cleanly above ground
    tmpBox.min.y = Math.max(tmpBox.min.y, -0.04);
    tmpBox.getSize(tmpSize);
    tmpBox.getCenter(tmpCenter);

    const isOuterRegional = landmark.region === "westmount" || landmark.region === "eastgate";
    const minW = isOuterRegional ? 0.95 : 0.36;
    const minH = isOuterRegional ? 0.42 : 0.22;
    const pad = isOuterRegional ? 1.12 : 1.04;
    const hitW = Math.max(tmpSize.x * pad, minW);
    const hitH = Math.max(tmpSize.y * pad, minH);
    const hitD = Math.max(tmpSize.z * pad, minW);

    const hitGeo = new THREE.BoxGeometry(hitW, hitH, hitD);
    hitGeo.translate(tmpCenter.x, tmpCenter.y, tmpCenter.z);
    hitGeo.computeBoundingBox();
    hitGeo.computeBoundingSphere();

    const hitMesh = new THREE.Mesh(hitGeo, hitMaterial);
    hitMesh.name = `hit-${landmark.id}`;
    hitMesh.position.copy(group.position);
    hitMesh.rotation.y = group.rotation.y;
    hitMesh.userData = { landmarkId: landmark.id };
    hitGroup.add(hitMesh);

    entries.set(landmark.id, {
      id: landmark.id,
      landmark,
      group,
      hitMesh,
      localHeight: landmark.height * METRES_TO_UNITS
    });
  }

  const runtimeMeta = getMaterialRuntimeMeta(materials);

  const updateAppearance = (
    nightFactor: number,
    timeSec: number,
    lensMode: ObservationLens
  ): void => {
    if (runtimeMeta) {
      runtimeMeta.updateAppearance(nightFactor, timeSec, lensMode);
      return;
    }
    const n = THREE.MathUtils.clamp(nightFactor, 0, 1);
    const dimFactor = lensMode === "metro" || lensMode === "greenway" ? 0.72 : 1.0;
    materials.emissiveWarm.emissiveIntensity = n * 1.15 * dimFactor;
    materials.emissiveCool.emissiveIntensity = n * 0.85 * dimFactor;
    materials.emissiveTwin.uniforms.uNight.value = n;
    materials.emissiveTwin.uniforms.uTime.value = timeSec;
    materials.emissiveTwin.uniforms.uLensDim.value = dimFactor;
  };

  return {
    root,
    hitGroup,
    entries,
    updateAppearance
  };
}

