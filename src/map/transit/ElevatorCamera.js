import { Box3, Quaternion, Ray, Vector3 } from 'three';

// 在车站自身的坐标系里求肩部到镜头的线段与井壁的首次相交位置。
// 步行时遮住角色的轿厢和玻璃都在井道内。仅限制镜头，保留真实墙体、列车、站台与玩家碰撞。
export function createElevatorCameraLimit(stations, halfWidth) {
  const half = halfWidth + 0.19;
  const shaft = new Box3(new Vector3(-half, 0, -half), new Vector3(half, 0, half));
  const ray = new Ray();
  const hit = new Vector3();
  return function limitCameraDistance(x, y, z, dx, dy, dz, limit) {
    for (const station of stations) {
      const { groundEntry, platformFloorY, outward, along } = station;
      const ox = x - groundEntry.x;
      const oz = z - groundEntry.z;
      const reach = limit + 2 * half;
      if (ox * ox + oz * oz > reach * reach || y > platformFloorY + 5.4 + limit || y < groundEntry.y - limit) continue;

      shaft.min.y = groundEntry.y - 0.18;
      shaft.max.y = platformFloorY + 5.4;
      ray.origin.set(ox * outward.x + oz * outward.z, y, ox * along.x + oz * along.z);
      ray.direction.set(dx * outward.x + dz * outward.z, dy, dx * along.x + dz * along.z);
      if (shaft.containsPoint(ray.origin)) {
        // 贴墙转身时肩部可能已经进入预留边距。只限制继续朝井道内部的方向。
        if (ray.origin.x * ray.direction.x + ray.origin.z * ray.direction.z < 0) limit = Math.min(limit, 0.48);
      } else if (ray.intersectBox(shaft, hit)) {
        limit = Math.min(limit, Math.max(0.48, hit.distanceTo(ray.origin)));
      }
    }
    return limit;
  };
}

// 玩家下车时已在站台，但肩后镜头可能隔着整节车厢看人。开门时车厢的移动碰撞
// 会暂时解除，镜头仍要避开玻璃与车门。使用列车的实时姿态，只缩短步行镜头的距离。
export function createStationCameraLimit(stations, halfWidth, trains, dimensions) {
  const byElevator = createElevatorCameraLimit(stations, halfWidth);
  const side = dimensions.halfWidth + 0.34;
  const length = dimensions.carPitch * 0.5 + 0.12;
  const roof = dimensions.roofTopY + 0.2;
  const cabin = new Box3(new Vector3(-side, -0.2, -length), new Vector3(side, roof, length));
  const radius = Math.hypot(dimensions.totalLength * 0.5 + 1, roof, side);
  const shoulder = new Vector3(), hit = new Vector3();
  const inverse = new Quaternion(), ray = new Ray();
  return function limitCameraDistance(x, y, z, dx, dy, dz, distance) {
    let limit = byElevator(x, y, z, dx, dy, dz, distance);
    shoulder.set(x, y, z);
    const reach = radius + limit;
    for (const train of trains) {
      const cars = train.cars;
      if (shoulder.distanceToSquared(cars[Math.floor(cars.length / 2)].position) > reach * reach) continue;
      for (const car of cars) {
        inverse.copy(car.quaternion).invert();
        ray.origin.subVectors(shoulder, car.position).applyQuaternion(inverse);
        ray.direction.set(dx, dy, dz).applyQuaternion(inverse);
        if (cabin.containsPoint(ray.origin)) {
          if (ray.origin.x * ray.direction.x < 0) limit = Math.min(limit, 0.48);
        } else if (ray.intersectBox(cabin, hit)) {
          limit = Math.min(limit, Math.max(0.48, hit.distanceTo(ray.origin)));
        }
      }
    }
    return limit;
  };
}
