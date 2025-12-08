import fs from "fs-extra";
import path from "path";

// REAL CODEPUSH INTERNAL SCRIPTS:
// import { generatePackageHashFromZip } from "code-push/script/packageHash";
// import { generateDiffManifestFromTwoZips } from "code-push/script/generateDiffManifest";
// import { updateDiffPackage } from "code-push/script/updateDiffPackage";
import { generatePackageManifestFromZip } from "./hash-utils";
import { PackageDiffer } from "./package-diffing";


/**
 * Real CodePush Merge:
 *
 * zipA = old package
 * zipB = new package
 * zipC = merged output (same way CodePush server builds differential update)
 */
export async function mergeWithCodePush(zipA: string, zipB: string, zipC: string) {
  console.log("Generating manifest diff using CodePush...");

  // Step 1: compute package hashes (CodePush does this)
  const hashA:any = await generatePackageManifestFromZip(zipA);
  const hashB:any = await generatePackageManifestFromZip(zipB);

  console.log("Old hash:", hashA);
  console.log("New hash:", hashB);

  const oldManifest = hashA;
  const newManifest = hashB;

  // If the manifests are identical, no need to merge
  const data=  PackageDiffer.generateDiffArchive(oldManifest, newManifest, zipC)

  console.log("Diff archive generated:", data);


  // // Step 2: Generate diff manifest (CodePush-style)
  // const diffManifest = await generateDiffManifestFromTwoZips(zipA, zipB);

  // console.log("Diff manifest generated:", diffManifest);

  // // Step 3: Create merged zip using CodePush update diff logic
  // await updateDiffPackage(zipA, zipB, diffManifest, zipC);

  console.log("Merged CodePush package created:", zipC);
}
