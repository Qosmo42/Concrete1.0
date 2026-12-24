import { Injectable } from '@nestjs/common';
import {
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

@Injectable()
export class StorageService {
  private readonly s3: S3Client;
  public readonly bucket: string;

  constructor() {
    this.bucket = process.env.MINIO_BUCKET || 'omnidesk-assets';
    this.s3 = new S3Client({
      region: 'us-east-1',
      endpoint: process.env.S3_ENDPOINT || 'http://127.0.0.1:9100',
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.MINIO_ROOT_USER || 'omnidesk',
        secretAccessKey: process.env.MINIO_ROOT_PASSWORD || 'omnidesk_minio_pass',
      },
    });
  }

  async ping(): Promise<boolean> {
    await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket }));
    return true;
  }

  async putTextObject(key: string, content: string, contentType = 'text/plain; charset=utf-8') {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: Buffer.from(content, 'utf-8'),
        ContentType: contentType,
      }),
    );
    return `s3://${this.bucket}/${key}`;
  }

  async putBufferObject(key: string, body: Buffer, contentType = 'application/octet-stream') {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
    return `s3://${this.bucket}/${key}`;
  }

  async getBufferObject(key: string): Promise<Buffer> {
    const res = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw new Error(`Empty S3 object: ${key}`);
    return Buffer.from(bytes);
  }
}
