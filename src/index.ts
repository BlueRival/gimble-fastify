// Written from https://fastify.dev/docs/latest/Reference/Routes/, https://fastify.dev/docs/latest/Reference/Reply/,
// https://fastify.dev/docs/latest/Reference/Request/ and https://fastify.dev/docs/latest/Reference/Plugins/.
import {
  type Next,
  type Returned,
  type Started,
  type Transport,
  type TransportOptions,
  UsageError,
} from '@gimble/core';
import type {
  FastifyBaseLogger,
  FastifyInstance,
  FastifyRequest,
  FastifySchema,
  FastifyTypeProviderDefault,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerBase,
  RawServerDefault,
  RouteGenericInterface,
} from 'fastify';
import { addressesOf, literally, withValues } from './addresses.js';

/** `app` is the application, or the instance that a plugin gets, whose hooks know the user. */
export type FastifyTransportOptions<
  Server extends RawServerBase = RawServerDefault,
  Logger extends FastifyBaseLogger = FastifyBaseLogger,
> = TransportOptions<
  FastifyInstance<Server, RawRequestDefaultExpression<Server>, RawReplyDefaultExpression<Server>, Logger>,
  FastifyRequest<
    RouteGenericInterface,
    Server,
    RawRequestDefaultExpression<Server>,
    FastifySchema,
    FastifyTypeProviderDefault,
    object,
    Logger
  >
>;

type Handler<Arrival> = (arrival: Arrival) => Promise<Next>;

/** Holds the one function that the core sets for an event. */
function eventOf<Arrival>(name: string) {
  let set: Handler<Arrival> | undefined;
  return {
    register: (handler: Handler<Arrival>) => {
      if (set !== undefined) throw new UsageError(`${name} has a function already. Make a transport for each core.`);
      set = handler;
    },
    arrive: async (arrival: Arrival): Promise<Next> => {
      if (set === undefined) throw new UsageError(`${name} has no function. Pass the transport to createCore.`);
      return set(arrival);
    },
  };
}

/** The parts of the answer of Fastify that are used here, the same for every kind of server. */
interface Reply {
  readonly code: (status: number) => Reply;
  readonly type: (type: string) => Reply;
  readonly header: (name: string, value: string) => Reply;
  readonly send: (text: string) => Reply;
  readonly redirect: (url: string) => Reply;
}

function answer(reply: Reply, next: Next): Reply {
  if ('refused' in next) return reply.code(404).type('text/plain; charset=utf-8').send('Not Found');
  return reply.header('cache-control', 'no-store').redirect(withValues(next.url, next.add));
}

/** The query as it was sent. How `request.query` reads it depends on the settings of the application. */
const valuesOf = ({ originalUrl }: Pick<FastifyRequest, 'originalUrl'>) =>
  Object.fromEntries(new URLSearchParams(/\?.*/s.exec(originalUrl)?.[0]));

/** Serves the pages for signing in to a CRM in a Fastify 5 application. Pass it to `createCore`. */
export class FastifyTransport<
  Server extends RawServerBase = RawServerDefault,
  Logger extends FastifyBaseLogger = FastifyBaseLogger,
> implements Transport {
  readonly #options: FastifyTransportOptions<Server, Logger>;
  readonly #addresses: ReturnType<typeof addressesOf>;
  readonly #started = eventOf<Started>('onSignInStarted');
  readonly #returned = eventOf<Returned>('onSignInReturned');
  #isAdded = false;
  #isOpen = false;

  readonly onSignInStarted = this.#started.register;
  readonly onSignInReturned = this.#returned.register;

  constructor(options: FastifyTransportOptions<Server, Logger>) {
    this.#options = options;
    this.#addresses = addressesOf(options);
  }

  readonly signInUrl = (connector: string, id: string): string => this.#addresses.signInUrl(connector, id);
  readonly returnUrl = (connector: string): string => this.#addresses.returnUrl(connector);

  /** Adds the routes, which Fastify allows only before the application listens. */
  readonly start = async (): Promise<void> => {
    if (!this.#isAdded) this.#addRoutes();
    [this.#isAdded, this.#isOpen] = [true, true];
    return Promise.resolve();
  };

  readonly stop = async (): Promise<void> => {
    this.#isOpen = false;
    return Promise.resolve();
  };

  #addRoutes(): void {
    const { app, userId } = this.#options;
    const base = `${literally(this.#addresses.path)}/:connector`;
    // Without the setting, Fastify answers a HEAD with the function for GET, and a sign-in would be used up.
    const settings = { exposeHeadRoute: false };
    app.get<{ Params: { connector: string; id: string } }>(`${base}/sign-in/:id`, settings, async (request, reply) => {
      if (!this.#isOpen) {
        reply.callNotFound();
        return reply;
      }
      const { connector, id } = request.params;
      return answer(reply, await this.#started.arrive({ connector, id, userId: await userId(request) }));
    });
    app.get<{ Params: { connector: string } }>(`${base}/return`, settings, async (request, reply) => {
      if (!this.#isOpen) {
        reply.callNotFound();
        return reply;
      }
      const { connector } = request.params;
      const arrival = { connector, userId: await userId(request), values: valuesOf(request) };
      return answer(reply, await this.#returned.arrive(arrival));
    });
  }
}
