import boto3
from botocore.config import Config
from tenacity import retry, stop_after_attempt, wait_fixed
from app.core.settings import settings

def _client():
    return boto3.client(
        "s3",
        endpoint_url=settings.S3_ENDPOINT,
        aws_access_key_id=settings.S3_ACCESS_KEY,
        aws_secret_access_key=settings.S3_SECRET_KEY,
        config=Config(signature_version="s3v4"),
        region_name="us-east-1",
    )

@retry(stop=stop_after_attempt(10), wait=wait_fixed(1))
def ensure_bucket():
    s3 = _client()
    buckets = [b["Name"] for b in s3.list_buckets().get("Buckets", [])]
    if settings.S3_BUCKET not in buckets:
        s3.create_bucket(Bucket=settings.S3_BUCKET)

def upload_bytes(key: str, data: bytes, content_type: str = "application/octet-stream"):
    s3 = _client()
    s3.put_object(Bucket=settings.S3_BUCKET, Key=key, Body=data, ContentType=content_type)
