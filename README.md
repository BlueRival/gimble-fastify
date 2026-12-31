# @gimble/fastify

<img src="https://bluerival.com/oss/gimble/_assets/_mascot/icon_center_300.png" alt="The gimble gibbon" width="180" align="right">

[![Release](https://github.com/BlueRival/gimble-fastify/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/gimble-fastify/actions/workflows/release.yml)
[![codecov](https://codecov.io/gh/BlueRival/gimble-fastify/branch/main/graph/badge.svg)](https://codecov.io/gh/BlueRival/gimble-fastify)
[![Quality Gate Status](https://sonarqube.us/api/project_badges/measure?project=BlueRival_gimble-fastify&metric=alert_status)](https://sonarqube.us/summary/new_code?id=BlueRival_gimble-fastify)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/gimble-fastify/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/gimble-fastify)
[![Socket Badge](https://badge.socket.dev/npm/package/@gimble/fastify)](https://badge.socket.dev/npm/package/@gimble/fastify)

**Serves the pages for signing in to a CRM from a Fastify 5 application, for [gimble](https://github.com/BlueRival/gimble).**

[Documentation](https://bluerival.com/oss/gimble/fastify) &middot; [Change log](https://github.com/BlueRival/gimble-fastify/blob/main/CHANGELOG.md)

A customer clicks "Connect my CRM", signs in at the CRM, and has to land back in your application, as the same user, on
the right page. gimble puts one interface in front of many CRM systems. This package adds the two routes that such a
sign-in needs to your [Fastify](https://fastify.dev) application: one that sends the browser to the CRM, and one that
the CRM sends it back to.

## Setup

```sh
npm install @gimble/core @gimble/fastify fastify
```

```js
import { createCore } from '@gimble/core';
import { FastifyTransport } from '@gimble/fastify';
import fastify from 'fastify';

const app = fastify();
await app.register(session);

const core = createCore({
  encryptionKey,
  storage,
  connectors,
  transport: new FastifyTransport({
    app,
    publicUrl: 'https://app.example.com/crm',
    subpath: null,
    userId: (request) => request.session.userId,
  }),
});
await core.start();
await app.listen({ port: 3000 });
```

[The README of gimble](https://github.com/BlueRival/gimble/blob/main/README.md#createcore) says what the other settings
are, and how a sign-in starts.

| Option      | What it is                                                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app`       | The Fastify application, or the instance that a plugin gets.                                                                                                                         |
| `publicUrl` | The address of the routes as a browser sees it. It has no query.                                                                                                                     |
| `subpath`   | The path of the routes in `app`. `null`, the default, means the path of `publicUrl`. Give it when a proxy changes the path, or when `app` is the instance of a plugin with a prefix. |
| `userId`    | Says who sends a request: a text or a number, or `undefined` when nobody is signed in. It can be async.                                                                              |

- `core.start()` adds the routes. Call it before `app.listen()` and `app.ready()`: Fastify takes no new route after
  that, and `core.start()` fails.
- With the settings above, the address to register at a CRM is `https://app.example.com/crm/hubspot/return`, with the
  name of its connector in place of `hubspot`.
- An error, such as one that `userId` throws, goes to the error handler of the application.
- After `core.stop()`, the routes answer with the "not found" handler of the application.
- Fastify cannot serve a path with `*` or with an escaped slash (`%2F`), so `publicUrl` and `subpath` cannot have them.

## A plugin with its own hooks

When only a part of the application knows who is signed in, add the routes in that part. Fastify puts the prefix of the
plugin before every route in it, so `subpath` says what is left of the path:

```js
await app.register(
  async (plugin) => {
    await plugin.register(session);

    const transport = new FastifyTransport({
      app: plugin,
      publicUrl: 'https://app.example.com/crm',
      subpath: '',
      userId: (request) => request.session.userId,
    });
    const core = createCore({ encryptionKey, storage, connectors, transport });
    await core.start();
  },
  { prefix: '/crm' },
);
```

## Behind a proxy that changes the path

A browser opens `https://app.example.com/api/crm/...`, and the proxy takes `/api` away before it passes the request on:

```js
const transport = new FastifyTransport({
  app,
  publicUrl: 'https://app.example.com/api/crm',
  subpath: '/crm',
  userId: (request) => request.session.userId,
});
```

Home page: https://bluerival.com/oss/gimble/fastify

## License

Apache License 2.0. If you need a different license, write to oss@bluerival.com and we will discuss the details.

See [LICENSE](https://github.com/BlueRival/gimble-fastify/blob/main/LICENSE) and [NOTICE](https://github.com/BlueRival/gimble-fastify/blob/main/NOTICE).
