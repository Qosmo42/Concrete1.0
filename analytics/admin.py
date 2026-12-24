from django.contrib import admin

from . import models

for m in (models.Dataset, models.PredictionRecord, models.CustomerProfile, models.DailyAnomaly,
          models.InvoiceAnomaly, models.ProductStat):
    admin.site.register(m)
