"""Fixed-shape inference entry points for the Can visual policy."""

from torch import nn


class FixedCenterCrop(nn.Module):
    """Equivalent eval path for the checkpoint's one centered 76x76 crop."""

    def forward_in(self, x):
        return x[..., 4:80, 4:80]

    def forward_out(self, x):
        return x


class VisionEncoder(nn.Module):
    def __init__(self, policy):
        super().__init__()
        self.normalizer = policy.normalizer
        self.encoder = policy.obs_encoder
        # torchvision center_crop calls Python round() on a traced shape tensor.
        for key in ("agentview_image", "robot0_eye_in_hand_image"):
            crop = self.encoder.obs_randomizers[key]
            if (
                list(crop.input_shape) != [3, 84, 84]
                or crop.crop_height != 76
                or crop.crop_width != 76
                or crop.num_crops != 1
                or crop.pos_enc
            ):
                raise ValueError(f"Unexpected center crop configuration for {key}")
            self.encoder.obs_randomizers[key] = FixedCenterCrop()

    def forward(
        self, agentview_image, robot0_eye_in_hand_image, robot0_eef_pos, robot0_eef_quat, robot0_gripper_qpos
    ):
        obs = dict(
            agentview_image=agentview_image,
            robot0_eye_in_hand_image=robot0_eye_in_hand_image,
            robot0_eef_pos=robot0_eef_pos,
            robot0_eef_quat=robot0_eef_quat,
            robot0_gripper_qpos=robot0_gripper_qpos,
        )
        frames = {k: x.flatten(0, 1) for k, x in self.normalizer.normalize(obs).items()}
        return self.encoder(frames).reshape(1, 274)


class NoisePredictor(nn.Module):
    def __init__(self, policy):
        super().__init__()
        self.unet = policy.model

    def forward(self, sample, timestep, global_cond):
        return self.unet(sample, timestep, global_cond=global_cond)
