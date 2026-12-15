// Unit tests: Playwright Test (runs in Node.js, no browser) – course folder completion (backend/src/services/folder-progress.js)
// A folder needs 43 items: 3 documents + 10 assessments (4 quizzes, 4 assignments, midterm, final),
// each with its paper and best/average/worst student samples (10 x 4 = 40).
import { expect, test } from "@playwright/test";
import { ASSESSMENT_SLOTS, DOCUMENT_TYPES, REQUIRED_ITEMS, SAMPLE_LEVELS } from "../../../backend/src/config/folder.js";
import { folderProgress } from "../../../backend/src/services/folder-progress.js";

function emptyFolder() {
  return { documents: [], assessments: [] };
}

function completeFolder() {
  return {
    documents: DOCUMENT_TYPES.map((documentType) => ({ documentType })),
    assessments: ASSESSMENT_SLOTS.map(({ assessmentType, sequenceNumber }) => ({
      assessmentType,
      sequenceNumber,
      fileId: `paper-${assessmentType}-${sequenceNumber}`, // the paper itself is uploaded
      samples: SAMPLE_LEVELS.map((performanceLevel) => ({ performanceLevel })),
    })),
  };
}

test.describe("Folder completion percentage", () => {
  test("ATC-06 an empty folder is 0% complete with all 43 items missing (lower boundary)", () => {
    expect(REQUIRED_ITEMS).toBe(43);
    const progress = folderProgress(emptyFolder());
    expect(progress.percent).toBe(0);
    expect(progress.completed).toBe(0);
    expect(progress.missing).toHaveLength(43);
    expect(progress.missing).toContain("Course Description File (CDF)");
    expect(progress.missing).toContain("Final examination worst sample");
  });

  test("ATC-07 a folder with all 43 items is 100% complete; removing one sample drops it below 100% (upper boundary)", () => {
    const full = folderProgress(completeFolder());
    expect(full).toMatchObject({ completed: 43, required: 43, percent: 100, missing: [] });

    const oneMissing = completeFolder();
    oneMissing.assessments[0].samples.pop(); // Quiz 1 worst sample removed
    const progress = folderProgress(oneMissing);
    expect(progress.completed).toBe(42);
    expect(progress.percent).toBe(97);
    expect(progress.missing).toEqual(["Quiz 1 worst sample"]);

    // Samples may be uploaded before the paper: the paper only counts once its file is uploaded
    const paperMissing = completeFolder();
    paperMissing.assessments[0].fileId = null;
    expect(folderProgress(paperMissing).missing).toEqual(["Quiz 1 paper"]);
  });
});
