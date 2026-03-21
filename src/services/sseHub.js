export class SseHub {
  constructor() {
    this.clients = new Set();
  }

  addClient(response) {
    this.clients.add(response);
    response.write(`event: connected\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString() })}\n\n`);

    response.on('close', () => {
      this.clients.delete(response);
    });
  }

  broadcast(eventName, payload) {
    const body = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;

    for (const client of this.clients) {
      client.write(body);
    }
  }
}
