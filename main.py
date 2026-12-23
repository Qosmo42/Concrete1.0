
from pathlib import Path
import subprocess
import sys


PROJECT_ROOT = Path(__file__).resolve().parent
SRC_DIR = PROJECT_ROOT / "src"


PIPELINE_STAGES = [
    ("Data Ingestion", "ingestion.py"),
    ("Data Profiling", "profiling.py"),
    ("Pandera Validation", "validation.py"),
    ("SQL Quality Checks", "sql_validation.py"),
    ("Data Quality Scorecard", "scorecard.py"),
    ("Data Transformation", "transformations.py"),
    ("Monthly Consumption Analytics", "analytics.py"),
]


def run_pipeline():
    """Execute the core smart-meter data quality pipeline."""

    print("=" * 55)
    print("SMART METER DATA QUALITY PIPELINE")
    print("=" * 55)

    for stage_name, script_name in PIPELINE_STAGES:

        script_path = SRC_DIR / script_name

        if not script_path.exists():
            raise FileNotFoundError(
                f"Pipeline script not found: {script_path}"
            )

        print(f"\nStarting: {stage_name}")
        print("-" * 55)

        try:
            subprocess.run(
                [sys.executable, str(script_path)],
                cwd=PROJECT_ROOT,
                check=True
            )

            print(f"Completed: {stage_name}")

        except subprocess.CalledProcessError as error:
            print(f"\nPipeline stopped during: {stage_name}")
            print(f"Exit code: {error.returncode}")
            sys.exit(error.returncode)

    print("\n" + "=" * 55)
    print("CORE PIPELINE COMPLETED SUCCESSFULLY")
    print("=" * 55)


if __name__ == "__main__":
    run_pipeline()
