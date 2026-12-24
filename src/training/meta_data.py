import numpy as np
import torch


def _val(item, key, default=np.nan):
    try:
        return float(item[key])
    except (KeyError, TypeError, ValueError):
        return float(default)


def dataset_from_record(
    record,
    start=0,
    end=None,
    thrust_min=None,
    thrust_max=None,
    thrust_offset=46000.0,
    thrust_scale=100000.0,
):
    if end is None:
        end = len(record)
    end = min(int(end), len(record))
    start = max(1, int(start))
    rows = []
    for t in range(start, end):
        prev = record[t - 1]
        cur = record[t]
        h = _val(cur, "height_out")
        if thrust_min is not None and h < float(thrust_min):
            continue
        if thrust_max is not None and h > float(thrust_max):
            continue
        row = [
            _val(prev, "x"),
            _val(prev, "y"),
            _val(prev, "z"),
            _val(prev, "vx") / 10.0,
            _val(prev, "vy") / 10.0,
            _val(prev, "vz") / 10.0,
            _val(prev, "imur"),
            _val(prev, "imup"),
            _val(prev, "imuy"),
            _val(cur, "outr"),
            _val(cur, "outp"),
            0.0,
            _val(cur, "x"),
            _val(cur, "y"),
            _val(cur, "z"),
            _val(cur, "vx") / 10.0,
            _val(cur, "vy") / 10.0,
            _val(cur, "vz") / 10.0,
            _val(cur, "imur"),
            _val(cur, "imup"),
            _val(cur, "imuy"),
            (h - float(thrust_offset)) / float(thrust_scale),
        ]
        if not np.all(np.isfinite(row)):
            continue
        rows.append(row)
    if not rows:
        return np.zeros((0, 22), dtype=np.float32)
    return np.asarray(rows, dtype=np.float32)


def append_dataset(mdm, env_id, data):
    data = np.asarray(data, dtype=np.float32)
    if data.ndim != 2 or data.shape[1] != 22:
        raise ValueError("expected dataset with 22 columns")
    n = len(data)
    data_minus1 = np.concatenate([np.zeros((1, 22), dtype=np.float32), data[:-1]], 0)
    data_minus2 = np.concatenate(
        [np.zeros((2, 22), dtype=np.float32), data[:-2]], 0
    )
    xr = np.concatenate([data[:, 6:7], data_minus1[:, 6:7], data_minus2[:, 6:7], data[:, 9:10]], 1)
    xp = np.concatenate([data[:, 7:8], data_minus1[:, 7:8], data_minus2[:, 7:8], data[:, 10:11]], 1)
    xvx = np.concatenate(
        [
            data[:, 3:4],
            data_minus1[:, 3:4],
            data_minus2[:, 3:4],
            data[:, 7:8],
            data_minus1[:, 7:8],
            data_minus2[:, 7:8],
            data[:, 10:11],
        ],
        1,
    )
    xvy = np.concatenate(
        [
            data[:, 4:5],
            data_minus1[:, 4:5],
            data_minus2[:, 4:5],
            data[:, 6:7],
            data_minus1[:, 6:7],
            data_minus2[:, 6:7],
            data[:, 9:10],
        ],
        1,
    )
    xvz = np.concatenate(
        [data[:, 5:6], data_minus1[:, 5:6], data_minus2[:, 5:6], data[:, 21:22]], 1
    )
    mdm.ml_r.append_data_bulk(env_id, np.concatenate([xr, data[:, 18:19]], 1))
    mdm.ml_p.append_data_bulk(env_id, np.concatenate([xp, data[:, 19:20]], 1))
    mdm.ml_vx.append_data_bulk(env_id, np.concatenate([xvx, data[:, 15:16]], 1))
    mdm.ml_vy.append_data_bulk(env_id, np.concatenate([xvy, data[:, 16:17]], 1))
    mdm.ml_vz.append_data_bulk(env_id, np.concatenate([xvz, data[:, 17:18]], 1))
    return n


def save_compact_checkpoint(mdm, path):
    entries = []
    for learner in mdm.learners:
        hyper = {
            "env_count": learner.env_count,
            "env_complexity": learner.env_complexity,
            "in_dim": learner.in_dim,
            "out_dim": learner.out_dim,
        }
        dataset = np.zeros(
            (learner.env_count, 0, learner.in_dim + learner.out_dim),
            dtype=np.float32,
        )
        entries.append(
            [
                hyper,
                [
                    learner.p_model.output_params(),
                    learner.phi_mean.detach().cpu(),
                    learner.phi_std.detach().cpu(),
                    dataset,
                    0,
                    np.zeros(learner.env_count, dtype=np.int32),
                ],
            ]
        )
    torch.save(entries, path)


def load_dataset(path):
    data = np.load(path)
    if data.ndim != 2 or data.shape[1] != 22:
        raise ValueError("dataset must have shape (N, 22): " + str(path))
    return data.astype(np.float32)
