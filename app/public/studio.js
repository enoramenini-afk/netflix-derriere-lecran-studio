const state = { project: null, toastTimer: null };
const $ = selector => document.querySelector(selector);
const esc = value => String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.classList.remove("show"), 4200);
}

function setBusy(button, label) {
  const original = button.innerHTML;
  button.disabled = true;
  button.dataset.original = original;
  button.innerHTML = `<span class="spinner">◌</span> ${label}`;
}

function clearBusy(button) {
  button.disabled = false;
  if (button.dataset.original) button.innerHTML = button.dataset.original;
}

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Erreur ${response.status}`);
  return data;
}

function readForm() {
  state.project.title = $("#projectTitle").value.trim() || "Netflix : derrière l’écran";
  state.project.targetSeconds = Math.max(60, Math.min(600, Number($("#targetMinutes").value || 3) * 60));
  document.querySelectorAll(".scene-card").forEach(card => {
    const scene = state.project.scenes.find(item => item.id === card.dataset.id);
    if (!scene) return;
    scene.title = card.querySelector(".scene-title").value;
    scene.narration = card.querySelector(".scene-narration").value;
    scene.prompt = card.querySelector(".scene-prompt").value;
  });
  return state.project;
}

function render() {
  $("#projectTitle").value = state.project.title;
  $("#targetMinutes").value = Math.round(state.project.targetSeconds / 60);
  const parts = new Map();
  state.project.scenes.forEach(scene => {
    if (!parts.has(scene.part)) parts.set(scene.part, []);
    parts.get(scene.part).push(scene);
  });
  $("#sceneCount").textContent = `${state.project.scenes.length} scènes · ${[...parts.keys()].filter(name => name.startsWith("Partie")).length} parties`;
  const sections = [...parts.entries()].map(([part, scenes], partIndex) => {
    const cards = scenes.map((scene, index) => {
      const image = scene.hasImage ? `/output/assets/${encodeURIComponent(scene.id)}.png?v=${Date.now()}` : "";
      const imageMarkup = image ? `<img src="${image}" alt="Visuel de ${esc(scene.title)}">` : `<span class="placeholder">VISUEL IA</span>`;
      const ready = Boolean(scene.hasImage);
      return `<article class="scene-card" data-id="${esc(scene.id)}"><div class="scene-thumb">${imageMarkup}<span class="scene-number">${String(index + 1).padStart(2, "0")}</span></div><div class="scene-content"><input class="scene-title" aria-label="Titre de scène" value="${esc(scene.title)}"><textarea class="scene-narration" aria-label="Narration de scène">${esc(scene.narration)}</textarea><label class="prompt-label">DIRECTION VISUELLE · MODIFIABLE</label><textarea class="scene-prompt" aria-label="Prompt du visuel">${esc(scene.prompt)}</textarea></div><div class="scene-tools"><button class="button button-secondary image-button" data-id="${esc(scene.id)}">✦ Générer l’image</button><span class="scene-status ${ready ? "ready" : ""}">${ready ? "Image prête" : "En attente"}</span></div></article>`;
    }).join("");
    return `<section class="part"><header class="part-heading"><h3>${esc(part)}</h3><span>${String(partIndex + 1).padStart(2, "0")} / ${String(parts.size).padStart(2, "0")}</span></header><div class="scene-list">${cards}</div></section>`;
  });
  $("#parts").innerHTML = sections.join("");
  $("#deliverables").hidden = !state.project.hasVideo;
  if (state.project.hasVideo) $("#videoLink").href = `/output/videos/netflix-derriere-lecran.mp4?v=${Date.now()}`;
  $("#saveState").textContent = "Projet prêt";
  document.querySelectorAll(".image-button").forEach(button => button.addEventListener("click", () => generateImage(button.dataset.id, button)));
}

async function save() {
  const project = readForm();
  await request("/api/project", { method: "PUT", body: JSON.stringify(project) });
  $("#saveState").textContent = "Enregistré";
  toast("Modifications enregistrées dans le projet local.");
}

async function generateImage(id, button) {
  const key = $("#apiKey").value.trim();
  if (!key) return toast("Ajoutez votre clé API OpenAI avant la génération.");
  try {
    setBusy(button, "Génération…");
    await request("/api/project", { method: "PUT", body: JSON.stringify(readForm()) });
    await request("/api/generate-image", { method: "POST", body: JSON.stringify({ apiKey: key, sceneId: id }) });
    const project = await request("/api/project");
    state.project = project;
    render();
    toast("Visuel généré et ajouté au montage.");
  } catch (error) {
    toast(error.message);
    clearBusy(button);
  }
}

async function generateAllImages(button) {
  const key = $("#apiKey").value.trim();
  if (!key) return toast("Ajoutez votre clé API OpenAI avant la génération.");
  const project = readForm();
  try {
    await request("/api/project", { method: "PUT", body: JSON.stringify(project) });
    setBusy(button, "Images 1/…");
    for (let index = 0; index < project.scenes.length; index += 1) {
      button.innerHTML = `<span class="spinner">◌</span> Images ${index + 1}/${project.scenes.length}`;
      await request("/api/generate-image", { method: "POST", body: JSON.stringify({ apiKey: key, sceneId: project.scenes[index].id }) });
    }
    state.project = await request("/api/project");
    render();
    toast("Tous les visuels sont prêts.");
  } catch (error) {
    toast(error.message);
  } finally { clearBusy(button); }
}

async function generateVoice(button) {
  const key = $("#apiKey").value.trim();
  if (!key) return toast("Ajoutez votre clé API OpenAI avant la génération.");
  try {
    setBusy(button, "Voix en cours…");
    await request("/api/project", { method: "PUT", body: JSON.stringify(readForm()) });
    await request("/api/generate-voice", { method: "POST", body: JSON.stringify({ apiKey: key }) });
    toast("La narration française est prête.");
  } catch (error) { toast(error.message); }
  finally { clearBusy(button); }
}

async function exportVideo(button) {
  try {
    setBusy(button, "Montage en cours…");
    const result = await request("/api/export", { method: "POST", body: JSON.stringify(readForm()) });
    state.project = await request("/api/project");
    render();
    toast(`Vidéo exportée · ${Math.round(result.seconds / 60)} min · 1920 × 1080.`);
  } catch (error) { toast(error.message); }
  finally { clearBusy(button); }
}

async function init() {
  try {
    state.project = await request("/api/project");
    render();
    $("#saveButton").addEventListener("click", () => save().catch(error => toast(error.message)));
    $("#imagesButton").addEventListener("click", event => generateAllImages(event.currentTarget));
    $("#voiceButton").addEventListener("click", event => generateVoice(event.currentTarget));
    $("#exportButton").addEventListener("click", event => exportVideo(event.currentTarget));
    $("#showKey").addEventListener("click", () => {
      const field = $("#apiKey");
      field.type = field.type === "password" ? "text" : "password";
      $("#showKey").textContent = field.type === "password" ? "Afficher" : "Masquer";
    });
    document.addEventListener("input", event => {
      if (event.target.matches(".scene-title,.scene-narration,.scene-prompt,#projectTitle,#targetMinutes")) $("#saveState").textContent = "Modifications non enregistrées";
    });
  } catch (error) { toast(error.message); }
}

init();
