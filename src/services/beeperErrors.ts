export type BeeperErrorKind =
  | 'configuration'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'timeout'
  | 'network'
  | 'server'
  | 'unsupported'
  /** The relay, the Bridge or Beeper Desktop behind it isn't available; the message says which. */
  | 'offline';

export class BeeperApiError extends Error {
  readonly kind: BeeperErrorKind;
  readonly status?: number;

  constructor(kind: BeeperErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'BeeperApiError';
    this.kind = kind;
    this.status = status;
  }
}

export function errorForStatus(status: number): BeeperApiError {
  if (status === 401) return new BeeperApiError('unauthorized', 'Beeper rejected the access token', status);
  if (status === 403) return new BeeperApiError('forbidden', 'Beeper denied this action; check the token permissions', status);
  if (status === 404) return new BeeperApiError('notFound', 'The requested Beeper resource was not found', status);
  if (status === 405 || status === 501) return new BeeperApiError('unsupported', 'This Beeper server does not support the requested action', status);
  return new BeeperApiError('server', `Beeper request failed with status ${status}`, status);
}
