"""``python manage.py run_pipeline [--file path]`` – process a dataset, train models, fill the database."""
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from analytics.models import Dataset
from analytics.services import pipeline_runner


class Command(BaseCommand):
    help = "Clean the Online Retail dataset, train/evaluate all models and load the results into SQLite."

    def add_arguments(self, parser):
        parser.add_argument("--file", default=str(Path(settings.BASE_DIR) / "data" / "Online Retail.xlsx"),
                            help="Path to Online Retail .xlsx/.csv (default: data/Online Retail.xlsx)")

    def handle(self, *args, **opts):
        path = Path(opts["file"]).expanduser()
        if not path.exists():
            raise CommandError(f"Dataset not found: {path}\nDownload 'Online Retail.xlsx' from the UCI repository "
                               "(https://archive.ics.uci.edu/dataset/352/online+retail) and place it in the data/ folder, "
                               "or pass --file.")
        ds = Dataset.objects.create(name=path.stem, original_filename=path.name, stored_path=str(path))
        self.stdout.write(f"Processing {path} ... (a few minutes; reading the Excel file is the slowest step)")
        pipeline_runner.run_dataset(ds.id, str(path))
        ds.refresh_from_db()
        if ds.status != "success":
            raise CommandError(f"Pipeline failed: {ds.error}")
        self.stdout.write(self.style.SUCCESS(f"Done. {ds.rows_clean:,} clean rows, {ds.date_min} -> {ds.date_max}."))
        self.stdout.write(ds.log)
