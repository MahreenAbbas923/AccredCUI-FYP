import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { SIGNED_URL_SECONDS } from "../config/folder.js";
import { storageBucket, storageClient } from "../config/storage.js";
import { createHttpError } from "../utils/http-error.js";

export async function putObject({ key, body, contentType, checksum }) {
  try {
    await storageClient.send(
      new PutObjectCommand({ Bucket: storageBucket, Key: key, Body: body, ContentType: contentType, Metadata: { sha256: checksum } }),
    );
  } catch (error) {
    console.error(`Storage upload failed for ${key}: ${error.message}`);
    throw createHttpError(502, "The file could not be stored. Please try again.");
  }
}

export async function deleteObject(key) {
  try {
    await storageClient.send(new DeleteObjectCommand({ Bucket: storageBucket, Key: key }));
  } catch (error) {
    console.error(`Storage delete failed for ${key}: ${error.message}`);
  }
}

export function createSignedUrl({ key, fileName, mimeType, disposition }) {
  const encodedName = encodeURIComponent(fileName).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return getSignedUrl(
    storageClient,
    new GetObjectCommand({
      Bucket: storageBucket,
      Key: key,
      ResponseContentType: mimeType,
      ResponseContentDisposition: `${disposition}; filename*=UTF-8''${encodedName}`,
    }),
    { expiresIn: SIGNED_URL_SECONDS },
  );
}
