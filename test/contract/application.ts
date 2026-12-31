import fastify from 'fastify';

/** A Fastify application for a test. It listens on a free port of this computer when it is told to. */
export function application() {
  // With this, close() ends the connections that a client keeps open.
  const app = fastify({ forceCloseConnections: true });
  return {
    app,
    listen: async () => app.listen({ port: 0, host: '127.0.0.1' }),
    close: async () => {
      await app.close();
    },
  };
}
