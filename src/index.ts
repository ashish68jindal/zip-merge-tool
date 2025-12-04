import { processZips } from "./streamCompare";
import { mergeWithCodePush } from "./mergeWithCodePush";

const zipA = "./zipA.zip";
const zipB = "./zipB.zip";
const outMerged = "./zipC.zip";

(async () => {
  try {
    console.log("Starting streaming merge...");
    // await processZips(zipA, zipB, outMerged);
    await mergeWithCodePush(zipA, zipB, outMerged);
    console.log("Done.");
  } catch (e) {
    console.error("Error:", e);
    process.exit(1);
  }
})();
