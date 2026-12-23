from contextlib import asynccontextmanager

import aioboto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.config import settings
from app.exceptions import ClinicError, NotFound


class Storage:
    bucket = settings.s3_bucket

    @asynccontextmanager
    async def client(self):
        try:
            async with aioboto3.Session().client(
                "s3",
                endpoint_url=settings.s3_endpoint,
                aws_access_key_id=settings.s3_user,
                aws_secret_access_key=settings.s3_password,
                region_name="us-east-1",
                config=Config(
                    connect_timeout=3, read_timeout=8, retries={"max_attempts": 2}
                ),
            ) as s3:
                yield s3
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "NoSuchKey":
                raise NotFound() from exc
            raise ClinicError(503, "Ошибка S3") from exc
        except BotoCoreError as exc:
            raise ClinicError(503, "Хранилище недоступно") from exc

    async def ensure_bucket(self):
        async with self.client() as s3:
            try:
                await s3.head_bucket(Bucket=self.bucket)
            except ClientError as exc:
                if exc.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
                    raise
                await s3.create_bucket(Bucket=self.bucket)

    async def upload(self, key, body):
        async with self.client() as s3:
            await s3.put_object(
                Bucket=self.bucket, Key=key, Body=body, ContentType="application/pdf"
            )

    async def download(self, key):
        async with self.client() as s3:
            response = await s3.get_object(Bucket=self.bucket, Key=key)
            async with response["Body"] as stream:
                return await stream.read()

    async def delete(self, key):
        async with self.client() as s3:
            await s3.delete_object(Bucket=self.bucket, Key=key)
