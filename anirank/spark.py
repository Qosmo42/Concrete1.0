"""Start the local Spark runtime with matching driver and worker interpreters."""

import os
import sys

import jdk4py
from pyspark.sql import SparkSession

from .settings import SPARK


def session():
    os.environ["PYSPARK_PYTHON"] = sys.executable
    os.environ["JAVA_HOME"] = str(jdk4py.JAVA_HOME)
    os.environ.setdefault("SPARK_LOCAL_IP", SPARK["local_ip"])
    os.environ.setdefault(
        "PYSPARK_SUBMIT_ARGS", f"--driver-memory {SPARK['memory']} pyspark-shell"
    )
    spark = (
        SparkSession.builder.master(SPARK["master"])
        .appName("AniRank")
        .config("spark.sql.shuffle.partitions", SPARK["partitions"])
        .config("spark.ui.enabled", "false")
        .config("spark.ui.showConsoleProgress", "false")
        .config(
            "spark.driver.extraJavaOptions",
            f"-XX:ActiveProcessorCount={SPARK['processors']}",
        )
        .getOrCreate()
    )
    spark.sparkContext.setLogLevel("ERROR")
    return spark
