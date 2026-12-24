import argparse
from pathlib import Path

import numpy as np

from .meta_data import dataset_from_record


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--records", nargs="+", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--start", type=int, default=0)
    parser.add_argument("--end", type=int, default=None)
    parser.add_argument("--thrust-min", type=float, default=None)
    parser.add_argument("--thrust-max", type=float, default=None)
    parser.add_argument("--prefix", default="dataset")
    args = parser.parse_args(argv)

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    for record_path in args.records:
        record = np.load(record_path, allow_pickle=True)
        data = dataset_from_record(
            record,
            start=args.start,
            end=args.end,
            thrust_min=args.thrust_min,
            thrust_max=args.thrust_max,
        )
        output = output_dir / (
            args.prefix + "_" + Path(record_path).stem + ".npy"
        )
        np.save(output, data)
        print(output, data.shape)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
