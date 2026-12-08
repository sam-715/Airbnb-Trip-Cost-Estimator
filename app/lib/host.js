/*
 * Helpers for deciding whether a MongoDB connection string points at a local
 * host. Shared by the demo server startup and the seed script so neither can
 * accidentally write to a remote or production database.
 */

'use strict';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', 'mongo'];

// Extract the first host from a MongoDB connection string, without the scheme,
// credentials, port, path, or query.
function parseHost(mongoUrl) {
  const withoutScheme = String(mongoUrl).replace(/^mongodb(\+srv)?:\/\//i, '');
  const afterCreds = withoutScheme.includes('@')
    ? withoutScheme.slice(withoutScheme.indexOf('@') + 1)
    : withoutScheme;
  const hostPart = afterCreds.split(/[/?]/)[0];
  const firstHost = hostPart.split(',')[0];
  // Handle a bracketed IPv6 host, otherwise drop the port.
  if (firstHost.startsWith('[')) {
    return firstHost.slice(1, firstHost.indexOf(']'));
  }
  return firstHost.split(':')[0];
}

function isLocalHost(mongoUrl) {
  return LOCAL_HOSTS.includes(parseHost(mongoUrl));
}

module.exports = { LOCAL_HOSTS, parseHost, isLocalHost };
