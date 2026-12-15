// Unit test: Playwright Test (runs in Node.js, no browser) – uploaded file type detection by content signature (backend/src/utils/file-type.js)
// Only PDF, PNG and JPEG files are accepted for course folders; the file's bytes decide, not its name.
import { expect, test } from "@playwright/test";
import { detectFileType } from "../../../backend/src/utils/file-type.js";

test.describe("Course folder file type check", () => {
  test("ATC-10 recognises PDF, PNG and JPEG content and rejects other content", () => {
    expect(detectFileType(Buffer.from("%PDF-1.7\n..."))).toBe("application/pdf");
    expect(detectFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))).toBe("image/png");
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]))).toBe("image/jpeg");

    expect(detectFileType(Buffer.from("PK\u0003\u0004 word document"))).toBeNull(); // .docx (zip)
    expect(detectFileType(Buffer.from("plain text file"))).toBeNull();
    expect(detectFileType(Buffer.from([0x25, 0x50]))).toBeNull(); // too short to be a PDF
  });
});
