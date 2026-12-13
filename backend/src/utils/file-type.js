const SIGNATURES = [
  { mimeType: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46] },
  { mimeType: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mimeType: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
];

export function detectFileType(buffer) {
  const match = SIGNATURES.find(({ bytes }) => buffer.length >= bytes.length && bytes.every((byte, index) => buffer[index] === byte));
  return match?.mimeType ?? null;
}

export function safeFileName(name) {
  const cleaned = String(name ?? "")
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .replace(/\s+/g, "-")
    .slice(-120);
  return cleaned || "file";
}
