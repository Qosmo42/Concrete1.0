from django.db import models


class Dataset(models.Model):
    """One uploaded/processed dataset. Exactly one is active at a time."""
    STATUS = [("queued", "Queued"), ("running", "Running"), ("success", "Success"), ("failed", "Failed"),
              ("superseded", "Superseded")]
    name = models.CharField(max_length=200)
    original_filename = models.CharField(max_length=255, blank=True)
    stored_path = models.CharField(max_length=500, blank=True)
    status = models.CharField(max_length=12, choices=STATUS, default="queued")
    stage = models.CharField(max_length=200, blank=True)
    log = models.TextField(blank=True)
    error = models.TextField(blank=True)
    rows_raw = models.IntegerField(default=0)
    rows_clean = models.IntegerField(default=0)
    date_min = models.DateField(null=True, blank=True)
    date_max = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({self.status})"


class Transaction(models.Model):
    """Cleaned merchandise sale line."""
    invoice_no = models.CharField(max_length=20, db_index=True)
    stock_code = models.CharField(max_length=30, db_index=True)
    description = models.CharField(max_length=300, blank=True)
    quantity = models.IntegerField()
    unit_price = models.FloatField()
    revenue = models.FloatField()
    invoice_datetime = models.DateTimeField()
    date = models.DateField(db_index=True)
    hour = models.SmallIntegerField()
    dow = models.SmallIntegerField()            # 0 = Monday
    customer_id = models.IntegerField(null=True, blank=True, db_index=True)
    country = models.CharField(max_length=60, db_index=True)

    class Meta:
        indexes = [models.Index(fields=["date", "country"])]


class CustomerProfile(models.Model):
    customer_id = models.IntegerField(unique=True)
    country = models.CharField(max_length=60)
    recency = models.IntegerField()
    frequency = models.IntegerField()
    monetary = models.FloatField()
    aov = models.FloatField()
    n_products = models.IntegerField()
    first_purchase = models.DateField()
    last_purchase = models.DateField()
    r_score = models.SmallIntegerField()
    f_score = models.SmallIntegerField()
    m_score = models.SmallIntegerField()
    rfm_segment = models.CharField(max_length=40)
    cluster = models.SmallIntegerField()
    cluster_label = models.CharField(max_length=60, db_index=True)
    pc1 = models.FloatField()
    pc2 = models.FloatField()
    predicted_90d_spend = models.FloatField(null=True, blank=True)


class DailyAnomaly(models.Model):
    date = models.DateField(unique=True)
    revenue = models.FloatField()
    expected = models.FloatField()
    robust_z = models.FloatField()
    iso_score = models.FloatField()
    z_flag = models.BooleanField()
    iso_flag = models.BooleanField()
    is_anomaly = models.BooleanField(db_index=True)
    direction = models.CharField(max_length=6)
    reason = models.CharField(max_length=300, blank=True)
    orders = models.IntegerField(default=0)
    customers = models.IntegerField(default=0)


class InvoiceAnomaly(models.Model):
    invoice_no = models.CharField(max_length=20)
    date = models.DateTimeField()
    customer_id = models.IntegerField(null=True, blank=True)
    country = models.CharField(max_length=60)
    revenue = models.FloatField()
    quantity = models.IntegerField()
    lines = models.IntegerField()
    mean_price = models.FloatField()
    score = models.FloatField()
    x_median = models.FloatField()
    reason = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["-score"]


class ProductStat(models.Model):
    stock_code = models.CharField(max_length=30, unique=True)
    description = models.CharField(max_length=300)
    revenue = models.FloatField()
    quantity = models.IntegerField()
    orders = models.IntegerField()
    customers = models.IntegerField()
    avg_price = models.FloatField()
    abc_class = models.CharField(max_length=1)
    rev_last_90d = models.FloatField()
    rev_prev_90d = models.FloatField()
    growth_pct = models.FloatField(null=True, blank=True)

    class Meta:
        ordering = ["-revenue"]


class AnalysisArtifact(models.Model):
    """JSON blobs produced by the pipeline (metrics, forecasts, cleaning report ...)."""
    key = models.CharField(max_length=60, unique=True)
    data = models.JSONField()
    updated_at = models.DateTimeField(auto_now=True)


class PredictionRecord(models.Model):
    KINDS = [("sales_forecast", "Sales forecast"), ("customer_spend", "Customer spend")]
    kind = models.CharField(max_length=20, choices=KINDS)
    model_name = models.CharField(max_length=40)
    inputs = models.JSONField(default=dict)
    output = models.JSONField(default=dict)
    explanation = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class ChatMessage(models.Model):
    session_key = models.CharField(max_length=64, db_index=True)
    role = models.CharField(max_length=10)       # user | model
    content = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]


class InsightCache(models.Model):
    key = models.CharField(max_length=80, unique=True)
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)


class RealTimeEvent(models.Model):
    """Live/real-time incoming transaction scored immediately without altering the historical dataset."""
    invoice_no = models.CharField(max_length=30)
    stock_code = models.CharField(max_length=30)
    description = models.CharField(max_length=200, blank=True)
    quantity = models.IntegerField()
    unit_price = models.FloatField()
    revenue = models.FloatField()
    event_time = models.DateTimeField(db_index=True)
    customer_id = models.IntegerField(null=True, blank=True)
    country = models.CharField(max_length=60, default="United Kingdom")
    is_anomaly = models.BooleanField(default=False)
    anomaly_score = models.FloatField(default=0.0)
    anomaly_reason = models.CharField(max_length=300, blank=True)
    abc_class = models.CharField(max_length=1, default="C")
    predicted_customer_90d = models.FloatField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-event_time", "-id"]
