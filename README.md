# Netflix : derrière l’écran — Studio

[![Install with Pinokio](https://badges.pinokio.co/install.svg)](https://pinokio.co/resolve?url=https://github.com/enoramenini-afk/netflix-derriere-lecran-studio)

Un studio de montage local qui transforme le scénario fourni en vidéo documentaire 16:9, avec images générées par IA, une narration française unique et une musique de suspense procédurale. Le projet reste modifiable : scénario, titre et prompts sont enregistrés dans `app/project.json`; les images, la voix et la vidéo restent séparées dans `app/output/`.

## Utilisation dans Pinokio

1. Cliquez sur **Installer**, puis **Démarrer le studio**.
2. Saisissez une clé API OpenAI dans le studio. Elle est transmise uniquement aux requêtes de génération et n’est pas écrite sur disque.
3. Modifiez le texte ou les directions visuelles si nécessaire, puis cliquez sur **Enregistrer**.
4. Générez les images, puis la voix off, et enfin exportez le MP4.
5. Téléchargez la vidéo, la voix et le texte depuis les liens d’export.

La génération d’images et de voix utilise le compte API fourni et peut entraîner des frais. Les images sont générées une par une avec le modèle GPT Image, et la voix avec l’API Text-to-Speech. Les voix intégrées sont optimisées principalement pour l’anglais; le français est pris en charge, mais la prononciation peut varier selon la voix choisie. FFmpeg assemble les plans en 1920 × 1080, anime doucement chaque image, mélange la voix à une nappe musicale originale générée par synthèse, puis crée le MP4.

## Montage et fichiers

- `app/project.json` : titre, durée cible, texte de narration et prompts de chaque scène.
- `app/output/assets/` : images PNG générées scène par scène.
- `app/output/narration.mp3` : voix off unique.
- `app/output/narration.txt` : texte de narration exporté.
- `app/output/videos/netflix-derriere-lecran.mp4` : rendu final.

Le bouton **Réinitialiser** recrée les dossiers de travail tout en préservant le scénario, les visuels et les exports.

## API locale

Le serveur écoute sur l’interface locale uniquement. L’URL est affichée par Pinokio après le démarrage. Les exemples ci-dessous utilisent `http://127.0.0.1:3000` comme forme; remplacez-la par l’URL affichée dans votre session.

### JavaScript

```js
const base = "http://127.0.0.1:3000";
const project = await fetch(`${base}/api/project`).then(r => r.json());
project.scenes[0].title = "Ouverture — 1997";
await fetch(`${base}/api/project`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(project)
});
```

### Python

```python
import requests

base = "http://127.0.0.1:3000"
project = requests.get(f"{base}/api/project").json()
project["scenes"][0]["title"] = "Ouverture — 1997"
requests.put(f"{base}/api/project", json=project).raise_for_status()
```

### cURL

```sh
curl http://127.0.0.1:3000/api/project
curl -X POST http://127.0.0.1:3000/api/generate-image \
  -H "Content-Type: application/json" \
  -d '{"apiKey":"VOTRE_CLE_API","sceneId":"ouverture-1997"}'
curl -X POST http://127.0.0.1:3000/api/generate-voice \
  -H "Content-Type: application/json" \
  -d '{"apiKey":"VOTRE_CLE_API"}'
curl -X POST http://127.0.0.1:3000/api/export \
  -H "Content-Type: application/json" \
  --data-binary @app/project.json
```

Les réponses de génération contiennent les chemins des fichiers créés. Ne partagez pas votre clé API dans une URL ou un dépôt de code. Les routes de génération ne conservent pas la clé.
