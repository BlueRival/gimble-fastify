// Written from https://nodejs.org/api/url.html (the WHATWG URL API) and
// https://fastify.dev/docs/latest/Reference/Routes/#url-building (the characters that mean something in a route path).
import { type TransportOptions, UsageError } from '@gimble/core';

const withoutLastSlash = (path: string) => path.replace(/\/$/, '');

/** The public address. The names and ids that follow it are put in as they are asked for. */
function publicAddress(text: string): URL {
  const url = URL.parse(text);
  if (url === null || !['http:', 'https:'].includes(url.protocol) || url.search !== '' || url.hash !== '') {
    throw new UsageError('Give publicUrl a whole address without a query, such as https://app.example.com/api/crm.');
  }
  return url;
}

/** What browsers and CRMs call the routes, and the path at which the application gets them. */
export function addressesOf({
  publicUrl,
  subpath = null,
}: Pick<TransportOptions<never, never>, 'publicUrl' | 'subpath'>) {
  const { origin, pathname } = publicAddress(publicUrl);
  if (subpath !== null && subpath !== '' && !subpath.startsWith('/')) {
    throw new UsageError('Start subpath with a slash, such as /crm. Use null when the path is the one of publicUrl.');
  }
  const base = origin + withoutLastSlash(pathname);
  const under = (connector: string) => `${base}/${encodeURIComponent(connector)}`;
  return {
    path: withoutLastSlash(subpath ?? pathname),
    signInUrl: (connector: string, id: string) => `${under(connector)}/sign-in/${encodeURIComponent(id)}`,
    returnUrl: (connector: string) => `${under(connector)}/return`,
  };
}

/** Leaves a path as it is when its escaped characters are not text. */
function decoded(path: string): string {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

/** The path as Fastify takes it: decoded, and with two colons for one, which starts the name of a parameter. */
export function literally(path: string): string {
  const plain = decoded(path);
  if (/[*?#%]/.test(plain)) {
    throw new UsageError(`Fastify cannot serve the path ${path}. Give one without *, ?, # and signs such as %2F.`);
  }
  return plain.replaceAll(':', '::');
}

/** Puts `add` after the query that the address has, and leaves the rest of the address as it is. */
export function withValues(url: string, add: Readonly<Record<string, string>>): string {
  const values = new URLSearchParams(Object.entries(add)).toString();
  if (values === '') return url;
  const [address = '', ...fragment] = url.split('#');
  return [`${address}${address.includes('?') ? '&' : '?'}${values}`, ...fragment].join('#');
}
