module.exports = {
  run: [{
    method: "shell.run",
    params: {
      path: "app",
      message: [
        "node setup.js"
      ]
    }
  }, {
    method: "log",
    params: {
      text: "Les dossiers techniques sont prêts. Le scénario, les images et les exports ont été conservés."
    }
  }]
}
