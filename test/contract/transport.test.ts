import type { Next, Returned, Started } from '@gimble/core';
import { transportChecks } from '@gimble/core/testkit';
import * as fc from 'fast-check';
import fastify, { type FastifyBaseLogger, type FastifyRequest } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FastifyTransport, type FastifyTransportOptions } from '../../src/index.js';
import { application } from './application.js';

describe('the rules of a transport', () => {
  it.each(transportChecks)('$name', async ({ run }) => {
    await run(async ({ publicUrl, subpath, userId }) => {
      const { app, listen, close } = application();
      const find = async ({ headers }: FastifyRequest) => userId(headers['x-user']?.toString());
      return { transport: new FastifyTransport({ app, publicUrl, subpath, userId: find }), listen, close };
    });
  });
});

/** A logger with more than Fastify asks for. */
class Log implements FastifyBaseLogger {
  readonly level = 'info';
  readonly audit = vi.fn();
  readonly fatal = vi.fn();
  readonly error = vi.fn();
  readonly warn = vi.fn();
  readonly info = vi.fn();
  readonly debug = vi.fn();
  readonly trace = vi.fn();
  readonly silent = vi.fn();
  readonly child = () => this;
}

const publicUrl = 'https://app.example.com/crm';
const opened: ReturnType<typeof application>[] = [];

/** Starts an application with the transport of `make`. The core answers with `next` and notes what it gets. */
async function started(
  make: (app: ReturnType<typeof application>['app']) => Partial<FastifyTransportOptions>,
  next: Next = { url: 'https://login.example.com/', add: {} },
) {
  const { app, listen, close } = application();
  opened.push({ app, listen, close });
  const transport = new FastifyTransport({ app, publicUrl, subpath: null, userId: () => 'user-1', ...make(app) });
  const [starts, returns]: [Started[], Returned[]] = [[], []];
  transport.onSignInStarted(async (arrival) => {
    starts.push(arrival);
    return next;
  });
  transport.onSignInReturned(async (arrival) => {
    returns.push(arrival);
    return next;
  });
  await transport.start();
  const address = await listen();
  return {
    get: async (path: string) => fetch(address + path, { redirect: 'manual' }),
    starts,
    returns,
    transport,
    app,
  };
}

afterEach(async () => {
  for (const { close } of opened.splice(0)) await close();
});

describe('the Fastify transport', () => {
  it('reads the user in a plugin with hooks of its own, under the prefix of the plugin', async () => {
    const { app, listen, close } = application();
    opened.push({ app, listen, close });
    const seen: string[] = [];
    const starts: Started[] = [];
    await app.register(
      async (plugin) => {
        const userId = () => `user-${String(seen.length)}`;
        const transport = new FastifyTransport({ app: plugin, publicUrl, subpath: '', userId });
        transport.onSignInStarted(async (arrival) => {
          starts.push(arrival);
          return Promise.resolve({ refused: true });
        });
        await transport.start();
        // Fastify runs a hook for the routes of its plugin, those that were there first too.
        plugin.addHook('onRequest', async ({ originalUrl }) => {
          seen.push(originalUrl);
          return Promise.resolve();
        });
      },
      { prefix: '/crm' },
    );
    await fetch(`${await listen()}/crm/acme/sign-in/c-1`);
    expect([seen, starts]).toEqual([['/crm/acme/sign-in/c-1'], [{ connector: 'acme', id: 'c-1', userId: 'user-1' }]]);
  });

  it('sends the browser to a page of the application that is given without a host', async () => {
    const { get } = await started(() => ({}), { url: '/settings?tab=crm#links', add: { connectionId: 'c-1' } });
    expect((await get('/crm/acme/return')).headers.get('location')).toBe('/settings?tab=crm&connectionId=c-1#links');
  });

  it('leaves every other address, and every address after stop, to the application', async () => {
    const { get, starts, transport } = await started((app) => {
      app.setNotFoundHandler(async () => Promise.resolve('of the application'));
      return {};
    });
    const others = ['/crm', '/crm/acme', '/crm/acme/sign-in', '/crm/acme/sign-in/c-1/more', '/acme/return'];
    for (const path of others) expect(await (await get(path)).text()).toBe('of the application');
    await transport.stop();
    for (const path of ['/crm/acme/sign-in/c-1', '/crm/acme/return']) {
      expect(await (await get(path)).text()).toBe('of the application');
    }
    expect(starts).toEqual([]);
  });

  it('passes on no values when the CRM gave none', async () => {
    const { get, returns } = await started(() => ({}));
    await get('/crm/acme/return');
    expect(returns).toEqual([{ connector: 'acme', userId: 'user-1', values: {} }]);
  });

  it('serves a path with characters that mean something to Fastify, or that are escaped', async () => {
    const { get, starts, transport } = await started(() => ({ publicUrl: 'https://a.example/x:y/a%20b/caf\u00e9(1)' }));
    await get(new URL(transport.signInUrl('acme', 'c-1')).pathname);
    expect(starts).toHaveLength(1);
  });

  it('fails to start in an application that is listening already', async () => {
    const { app, listen, close } = application();
    opened.push({ app, listen, close });
    await listen();
    const transport = new FastifyTransport({ app, publicUrl, subpath: null, userId: () => undefined });
    await expect(transport.start()).rejects.toThrow('already listening');
  });

  it('takes an application with HTTP/2, and one with a logger of its own', () => {
    // The type check is the test: the types of these two are not those of an application without settings.
    const settings = { publicUrl, subpath: null, userId: () => undefined };
    const over2 = new FastifyTransport({ app: fastify({ http2: true }), ...settings });
    const logged = new FastifyTransport({ app: fastify({ loggerInstance: new Log() }), ...settings });
    expect([over2.returnUrl('acme'), logged.returnUrl('acme')]).toEqual(Array(2).fill(`${publicUrl}/acme/return`));
  });

  it('says what to do when no core uses it', async () => {
    const { app, listen, close } = application();
    opened.push({ app, listen, close });
    await new FastifyTransport({ app, publicUrl, subpath: null, userId: () => undefined }).start();
    const answer = await fetch(`${await listen()}/crm/acme/return`);
    expect([answer.status, await answer.text()]).toEqual([
      500,
      expect.stringContaining('Pass the transport to createCore'),
    ]);
  });

  it('has each route once when it is started again', async () => {
    const { get, starts, transport } = await started(() => ({}));
    await transport.stop();
    await transport.start();
    await get('/crm/acme/sign-in/c-1');
    expect(starts).toHaveLength(1);
  });

  it('gets the values of a CRM whatever they hold', async () => {
    const { get, returns } = await started(() => ({}));
    const values = fc.dictionary(fc.string({ unit: 'grapheme' }), fc.string({ unit: 'grapheme' }), { maxKeys: 4 });
    await fc.assert(
      fc.property(values, async (given) => {
        returns.length = 0;
        await get(`/crm/acme/return?${new URLSearchParams(Object.entries(given)).toString()}`);
        expect(returns[0]?.values).toEqual({ ...given });
      }),
      { seed: 20261230, numRuns: 100 },
    );
  });
});
