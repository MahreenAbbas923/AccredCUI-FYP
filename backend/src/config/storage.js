import { S3Client } from "@aws-sdk/client-s3";
import { env } from "./env.js";

export const storageClient = new S3Client({
  region: env.storage.region,
  endpoint: env.storage.endpoint,
  forcePathStyle: true,
  credentials: { accessKeyId: env.storage.accessKeyId, secretAccessKey: env.storage.secretAccessKey },
});

export const storageBucket = env.storage.bucket;
