from __future__ import annotations

import math
from dataclasses import dataclass, replace
from typing import Callable, List, Optional, Sequence, Tuple

import numpy as np

from ..config import SafetyConfig
from ..dynamics.meta_regressor import MetaRegressor
from ..dynamics.model_state import ModelState
from .obstacles import ObstacleMap


@dataclass
class _Node:
    state: ModelState
    parent_distance_m: float
    weight: float


def _body_to_world(vec: np.ndarray, yaw_rad: float) -> np.ndarray:
    c, s = math.cos(yaw_rad), math.sin(yaw_rad)
    out = np.array(vec, dtype=float, copy=True)
    out[0] = vec[0] * c - vec[1] * s
    out[1] = vec[0] * s + vec[1] * c
    return out


class CollisionRiskEvaluator:
    def __init__(
        self,
        regressor: MetaRegressor,
        obstacle_map: ObstacleMap,
        cfg: SafetyConfig,
        dt_s: float,
        obstacle_offset_m: Sequence[float] = (0.0, 0.0, 0.0),
        seed: Optional[int] = 0,
    ):
        self.regressor = regressor
        self.obstacle_map = obstacle_map
        self.cfg = cfg
        self.dt_s = float(dt_s)
        self.offset_m = np.asarray(obstacle_offset_m, dtype=float)
        self.rng = np.random.default_rng(seed)

    def _distances_m(self, positions_mm: np.ndarray) -> np.ndarray:
        points = np.asarray(positions_mm, dtype=float).reshape(-1, 3) / 1000.0
        return self.obstacle_map.distance_batch(points + self.offset_m)

    def collision_probability(
        self,
        model_state: ModelState,
        action,
        max_steps: Optional[int] = None,
        n_children: Optional[int] = None,
        action_fn: Optional[Callable[[ModelState], np.ndarray]] = None,
    ) -> Tuple[float, dict]:
        steps = int(self.cfg.collision_horizon_steps if max_steps is None else max_steps)
        branches = int(
            self.cfg.collision_branch_particles
            if n_children is None
            else n_children
        )
        action = np.asarray(action, dtype=float).reshape(2)
        if steps <= 0:
            return 0.0, {"probability": 0.0, "steps": 0}
        radius = float(self.cfg.collision_radius_m)
        total_leaves = float(branches**steps)
        root_distance = float(self._distances_m(model_state.pos_mm.reshape(1, 3))[0])
        if root_distance <= radius:
            return 1.0, {
                "probability": 1.0,
                "total_leaves": total_leaves,
                "collision_weight": total_leaves,
                "initial_distance_m": root_distance,
                "final_active": 1,
            }

        active: List[_Node] = [
            _Node(model_state, root_distance, weight=total_leaves)
        ]
        collision_weight = 0.0

        for step in range(steps):
            if not active:
                break
            if step == 0 or action_fn is None:
                actions = np.tile(action, (len(active), 1))
            else:
                actions = np.vstack(
                    [np.asarray(action_fn(node.state), dtype=float).reshape(2) for node in active]
                )
            states = [node.state for node in active]
            estimate = self.regressor.predict_states(states, actions, self.dt_s)

            next_active: List[_Node] = []
            remaining_after = steps - step - 1
            for i, node in enumerate(active):
                child_weight = node.weight / branches
                mean_roll = float(estimate.roll_deg[i])
                mean_pitch = float(estimate.pitch_deg[i])
                mean_vel = estimate.vel_body_mm_s[i].astype(float)
                sig_roll = max(float(estimate.sigma_roll_deg[i]), 0.0)
                sig_pitch = max(float(estimate.sigma_pitch_deg[i]), 0.0)
                sig_vel = np.maximum(
                    estimate.sigma_vel_body_mm_s[i].astype(float), 0.0
                )
                eps = self.rng.standard_normal((branches, 5))
                child_roll = mean_roll + sig_roll * eps[:, 0]
                child_pitch = mean_pitch + sig_pitch * eps[:, 1]
                child_vel = mean_vel.reshape(1, 3) + sig_vel.reshape(1, 3) * eps[:, 2:5]

                parent_world = _body_to_world(node.state.vel_body_mm_s, node.state.yaw_rad)
                child_world = np.vstack(
                    [
                        _body_to_world(child_vel[j], node.state.yaw_rad)
                        for j in range(branches)
                    ]
                )
                child_pos = node.state.pos_mm.reshape(1, 3) + 0.5 * (
                    parent_world.reshape(1, 3) + child_world
                ) * self.dt_s
                child_dist = self._distances_m(child_pos)

                for j in range(branches):
                    dist = float(child_dist[j])
                    if dist <= radius:
                        collision_weight += child_weight
                        continue
                    if self.cfg.collision_use_pruning and dist > node.parent_distance_m:


                        continue
                    if remaining_after <= 0:
                        continue
                    child_state = replace(
                        node.state,
                        pos_mm=child_pos[j].copy(),
                        hist_roll_deg=np.array(
                            [
                                float(child_roll[j]),
                                node.state.hist_roll_deg[0],
                                node.state.hist_roll_deg[1],
                            ]
                        ),
                        hist_pitch_deg=np.array(
                            [
                                float(child_pitch[j]),
                                node.state.hist_pitch_deg[0],
                                node.state.hist_pitch_deg[1],
                            ]
                        ),
                        hist_vx_mm_s=np.array(
                            [
                                float(child_vel[j, 0]),
                                node.state.hist_vx_mm_s[0],
                                node.state.hist_vx_mm_s[1],
                            ]
                        ),
                        hist_vy_mm_s=np.array(
                            [
                                float(child_vel[j, 1]),
                                node.state.hist_vy_mm_s[0],
                                node.state.hist_vy_mm_s[1],
                            ]
                        ),
                        hist_vz_mm_s=np.array(
                            [
                                float(child_vel[j, 2]),
                                node.state.hist_vz_mm_s[0],
                                node.state.hist_vz_mm_s[1],
                            ]
                        ),
                    )
                    next_active.append(_Node(child_state, dist, child_weight))
            active = next_active

        probability = float(collision_weight / total_leaves)
        return probability, {
            "probability": probability,
            "total_leaves": total_leaves,
            "collision_weight": collision_weight,
            "initial_distance_m": root_distance,
            "final_active": len(active),
        }
