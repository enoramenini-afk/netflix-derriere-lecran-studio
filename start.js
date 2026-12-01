module.exports = {
  daemon: true,
  run: [{
    method: "shell.run",
    params: {
      path: "app",
      env: {
        HOST: "127.0.0.1",
        PORT: "{{port}}"
      },
      message: [
        "node server.js"
      ],
      on: [{
        event: "/(http:\/\/[0-9.:]+)/",
        done: true
      }]
    }
  }, {
    method: "local.set",
    params: {
      url: "{{input.event[1]}}"
    }
  }]
}
