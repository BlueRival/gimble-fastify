const { FastifyTransport } = require('@gimble/fastify');
const fastify = require('fastify');

const transport = new FastifyTransport({
  app: fastify(),
  publicUrl: 'https://app.example.com/crm',
  subpath: null,
  userId: () => undefined,
});
if (transport.returnUrl('acme') !== 'https://app.example.com/crm/acme/return') throw new Error('Wrong address.');
console.log('Loaded with require.');
