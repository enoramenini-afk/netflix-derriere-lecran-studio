import { mkdir, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
for (const dir of ["output/assets", "output/videos"]) {
  await mkdir(path.join(root, dir), { recursive: true });
}
try {
  await access(path.join(root, "project.json"));
} catch {
  console.log("Le projet sera initialisé au premier lancement.");
}
console.log("Dossiers de travail prêts.");
