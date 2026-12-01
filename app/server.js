import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(root, "public");
const outputRoot = path.join(root, "output");
const projectFile = path.join(root, "project.json");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".mp3": "audio/mpeg", ".mp4": "video/mp4",
  ".srt": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8"
};

function send(res, status, data, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(type.startsWith("application/json") ? JSON.stringify(data) : data);
}

async function body(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 12_000_000) throw new Error("Requête trop volumineuse.");
  }
  return raw ? JSON.parse(raw) : {};
}

function cleanProject(input) {
  if (!input || typeof input !== "object" || !Array.isArray(input.scenes)) throw new Error("Projet invalide.");
  const scenes = input.scenes.map((scene, index) => {
    const id = String(scene.id || `scene-${index + 1}`);
    if (!/^[\p{L}\p{N}-]+$/u.test(id)) throw new Error("Identifiant de scène invalide.");
    return {
      id,
      part: String(scene.part || "").slice(0, 120),
      title: String(scene.title || "").slice(0, 180),
      narration: String(scene.narration || "").slice(0, 4000),
      prompt: String(scene.prompt || "").slice(0, 2000)
    };
  });
  return {
    title: String(input.title || "Netflix : derrière l’écran").slice(0, 160),
    targetSeconds: Math.min(600, Math.max(60, Number(input.targetSeconds) || 180)),
    scenes
  };
}

async function loadProject() {
  return cleanProject(JSON.parse(await readFile(projectFile, "utf8")));
}

async function saveProject(project) {
  const cleaned = cleanProject(project);
  await writeFile(projectFile, `${JSON.stringify(cleaned, null, 2)}\n`, "utf8");
  return cleaned;
}

function apiKeyFrom(input) {
  const key = String(input.apiKey || "").trim();
  if (!key) throw new Error("Ajoutez votre clé API OpenAI dans le champ prévu à cet effet.");
  return key;
}

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function openAiJson(url, key, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(300_000)
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`OpenAI a répondu ${response.status} : ${detail.slice(0, 700)}`);
  }
  return response;
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk.toString(); });
    child.stderr.on("data", chunk => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(stdout.trim()) : reject(new Error(stderr.slice(-2000) || `${command} a échoué (${code}).`)));
  });
}

async function serveFile(res, base, relative) {
  const resolved = path.resolve(base, relative);
  if (!resolved.startsWith(`${path.resolve(base)}${path.sep}`)) return send(res, 403, { error: "Chemin interdit." });
  try {
    const data = await readFile(resolved);
    send(res, 200, data, mime[path.extname(resolved).toLowerCase()] || "application/octet-stream");
  } catch {
    send(res, 404, { error: "Fichier introuvable." });
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${host}:${port}`);
    if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true, app: "netflix-derriere-lecran" });

    if (req.method === "GET" && url.pathname === "/api/project") {
      const project = await loadProject();
      project.scenes = await Promise.all(project.scenes.map(async scene => {
        try {
          await stat(path.join(outputRoot, "assets", `${scene.id}.png`));
          const meta = JSON.parse(await readFile(path.join(outputRoot, "assets", `${scene.id}.meta.json`), "utf8"));
          scene.hasImage = meta.promptHash === digest(scene.prompt);
        }
        catch { scene.hasImage = false; }
        return scene;
      }));
      try {
        await stat(path.join(outputRoot, "narration.mp3"));
        const narration = project.scenes.map(scene => scene.narration.trim()).filter(Boolean).join("\n\n");
        const meta = JSON.parse(await readFile(path.join(outputRoot, "narration.meta.json"), "utf8"));
        project.hasVoice = meta.narrationHash === digest(narration);
      }
      catch { project.hasVoice = false; }
      try { await stat(path.join(outputRoot, "videos", "netflix-derriere-lecran.mp4")); project.hasVideo = true; }
      catch { project.hasVideo = false; }
      return send(res, 200, project);
    }

    if (req.method === "PUT" && url.pathname === "/api/project") {
      return send(res, 200, await saveProject(await body(req)));
    }

    if (req.method === "POST" && url.pathname === "/api/generate-image") {
      const input = await body(req);
      const project = await loadProject();
      const scene = project.scenes.find(item => item.id === input.sceneId);
      if (!scene) return send(res, 404, { error: "Scène introuvable." });
      const key = apiKeyFrom(input);
      const prompt = `${scene.prompt}\n\nVisual treatment for a French educational documentary trailer about Netflix: cinematic, credible editorial image, rich deep blacks and signature crimson-red accents, sophisticated lighting. Wide 16:9 composition. Do not add lettering, captions, logos, watermarks or recognizable copyrighted characters.`;
      const response = await openAiJson("https://api.openai.com/v1/images/generations", key, {
        model: "gpt-image-2.5-sunburst", prompt, size: "1536x1024", quality: "low", output_format: "png"
      });
      const result = await response.json();
      const encoded = result.data?.[0]?.b64_json;
      if (!encoded) throw new Error("Aucune image n’a été renvoyée par le service.");
      await mkdir(path.join(outputRoot, "assets"), { recursive: true });
      await writeFile(path.join(outputRoot, "assets", `${scene.id}.png`), Buffer.from(encoded, "base64"));
      await writeFile(path.join(outputRoot, "assets", `${scene.id}.meta.json`), JSON.stringify({ promptHash: digest(scene.prompt) }), "utf8");
      return send(res, 200, { ok: true, image: `/output/assets/${scene.id}.png` });
    }

    if (req.method === "POST" && url.pathname === "/api/generate-voice") {
      const input = await body(req);
      const project = await loadProject();
      const narration = project.scenes.map(scene => scene.narration.trim()).filter(Boolean).join("\n\n");
      if (!narration) throw new Error("Le scénario ne contient pas de narration.");
      if (narration.length > 4096) throw new Error("La narration dépasse 4 096 caractères. Raccourcissez-la avant de générer la voix.");
      const response = await openAiJson("https://api.openai.com/v1/audio/speech", apiKeyFrom(input), {
        model: "gpt-4o-mini-tts", voice: "marin", input: narration,
        instructions: "Speak in French with clear, natural pronunciation. Use one consistent mature, warm, low voice, measured cinematic documentary-trailer delivery and subtle suspense. Articulate every word clearly; do not imitate any identifiable performer."
      });
      await mkdir(outputRoot, { recursive: true });
      await writeFile(path.join(outputRoot, "narration.mp3"), Buffer.from(await response.arrayBuffer()));
      await writeFile(path.join(outputRoot, "narration.meta.json"), JSON.stringify({ narrationHash: digest(narration) }), "utf8");
      return send(res, 200, { ok: true, audio: "/output/narration.mp3", characters: narration.length });
    }

    if (req.method === "POST" && url.pathname === "/api/export") {
      const project = await saveProject(await body(req));
      for (const scene of project.scenes) {
        try { await stat(path.join(outputRoot, "assets", `${scene.id}.png`)); }
        catch { throw new Error(`Générez d’abord l’image de la scène « ${scene.title} ».`); }
      }
      const voicePath = path.join(outputRoot, "narration.mp3");
      await stat(voicePath).catch(() => { throw new Error("Générez d’abord la voix off française."); });
      const currentNarration = project.scenes.map(scene => scene.narration.trim()).filter(Boolean).join("\n\n");
      const voiceMeta = JSON.parse(await readFile(path.join(outputRoot, "narration.meta.json"), "utf8").catch(() => "{}"));
      if (voiceMeta.narrationHash !== digest(currentNarration)) throw new Error("La narration a changé. Regénérez la voix off avant l’export.");
      const audioDuration = Number(await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", voicePath]));
      if (!Number.isFinite(audioDuration) || audioDuration <= 0) throw new Error("Impossible de lire la durée de la voix off.");
      const total = Math.max(project.targetSeconds, audioDuration + 4);
      const weights = project.scenes.map(scene => Math.max(1, scene.narration.trim().split(/\s+/).filter(Boolean).length));
      const weightTotal = weights.reduce((sum, value) => sum + value, 0);
      const args = ["-y", "-hide_banner", "-loglevel", "error"];
      const durations = weights.map(weight => total * weight / weightTotal);
      for (const [index, scene] of project.scenes.entries()) {
        try {
          const meta = JSON.parse(await readFile(path.join(outputRoot, "assets", `${scene.id}.meta.json`), "utf8"));
          if (meta.promptHash !== digest(scene.prompt)) throw new Error();
        } catch { throw new Error(`L’image de « ${scene.title} » est absente ou sa direction visuelle a changé. Regénérez-la.`); }
        args.push("-loop", "1", "-framerate", "1", "-t", durations[index].toFixed(3), "-i", path.join(outputRoot, "assets", `${scene.id}.png`));
      }
      const audioInput = project.scenes.length;
      args.push("-i", voicePath);
      const musicInput = audioInput + 1;
      const music = `aevalsrc=0.12*sin(2*PI*55*t)+0.045*sin(2*PI*82.41*t+0.4*sin(2*PI*0.08*t))+0.025*sin(2*PI*110*t+0.3*sin(2*PI*0.05*t)):s=44100:d=${total.toFixed(3)}`;
      args.push("-f", "lavfi", "-i", music);
      const filters = [];
      project.scenes.forEach((scene, index) => {
        const d = durations[index].toFixed(3);
        const frames = Math.max(30, Math.round(durations[index] * 30));
        filters.push(`[${index}:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,zoompan=z='min(zoom+0.08/${frames},1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=30:s=1920x1080:fps=30,fade=t=in:st=0:d=0.8,fade=t=out:st=${Math.max(0, durations[index] - 0.8).toFixed(3)}:d=0.8,setsar=1,format=yuv420p[v${index}]`);
      });
      filters.push(`${project.scenes.map((_, index) => `[v${index}]`).join("")}concat=n=${project.scenes.length}:v=1:a=0[video]`);
      filters.push(`[${musicInput}:a]lowpass=f=650,volume=0.16,afade=t=out:st=${Math.max(0, total - 4).toFixed(3)}:d=4[music]`);
      filters.push(`[${audioInput}:a]adelay=1800|1800,volume=1.0[voice]`);
      filters.push(`[voice][music]amix=inputs=2:duration=longest:dropout_transition=2,alimiter=limit=0.92[audio]`);
      await mkdir(path.join(outputRoot, "videos"), { recursive: true });
      args.push("-filter_complex", filters.join(";"), "-map", "[video]", "-map", "[audio]", "-t", total.toFixed(3), "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", path.join(outputRoot, "videos", "netflix-derriere-lecran.mp4"));
      await run("ffmpeg", args);
      await writeFile(path.join(outputRoot, "narration.txt"), project.scenes.map(scene => `${scene.part} — ${scene.title}\n${scene.narration}`).join("\n\n"), "utf8");
      return send(res, 200, { ok: true, video: "/output/videos/netflix-derriere-lecran.mp4", seconds: total, width: 1920, height: 1080 });
    }

    if (req.method === "GET" && url.pathname.startsWith("/output/")) return serveFile(res, outputRoot, decodeURIComponent(url.pathname.slice("/output/".length)));
    if (req.method === "GET") return serveFile(res, publicRoot, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1)));
    return send(res, 405, { error: "Méthode non autorisée." });
  } catch (error) {
    return send(res, 400, { error: error.message || "Une erreur est survenue." });
  }
});

server.listen(port, host, () => console.log(`Netflix : derrière l’écran Studio prêt sur http://${host}:${port}`));
