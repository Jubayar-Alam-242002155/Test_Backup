import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { lanAddresses, mdnsName, type AuthService } from '@gitvault/core';
import { HttpError } from './errors';
import { readCookie, SESSION_COOKIE } from './http';

export function requestId(_req: Request, res: Response, next: NextFunction): void {
  const id = randomBytes(6).toString('hex');
  res.locals.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}

/** Decides which Host names GitVault answers to. */
export type HostPolicy = (host: string) => boolean;

export interface HostPolicyOptions {
  /** Host names from GITVAULT_ALLOWED_HOSTS (or localhost:<port>,127.0.0.1:<port>). */
  allowedHosts: string[];
  /** GITVAULT_LAN: also accept this PC's private LAN addresses and <hostname>.local on `port`. */
  lan?: { port: number; addresses?: () => string[]; mdnsName?: string | null } | undefined;
}

/**
 * Fixed names plus, with LAN access on, this computer's own LAN addresses. Those are re-read
 * every few seconds, so GitVault keeps working when the PC gets a new address (other Wi-Fi, DHCP).
 * Only IP literals that belong to this PC and its own .local name are added: a DNS-rebinding page
 * sends its own domain as the Host, which is still refused.
 */
export function hostPolicy(opts: HostPolicyOptions): HostPolicy {
  const fixed = new Set(opts.allowedHosts.map((h) => h.toLowerCase()));
  const lan = opts.lan;
  if (!lan) return (host) => fixed.has(host.toLowerCase());
  const read = lan.addresses ?? (() => lanAddresses().map((a) => a.ip));
  const mdns = lan.mdnsName === undefined ? mdnsName() : lan.mdnsName;
  let cache = { at: 0, hosts: new Set<string>() };
  const lanHosts = () => {
    const now = Date.now();
    if (now - cache.at > 5_000) {
      const hosts = new Set(read().map((ip) => `${ip}:${lan.port}`));
      if (mdns) hosts.add(`${mdns}:${lan.port}`);
      cache = { at: now, hosts };
    }
    return cache.hosts;
  };
  return (host) => {
    const h = host.toLowerCase();
    return fixed.has(h) || lanHosts().has(h);
  };
}

/** DNS-rebinding protection: only answer to the host names GitVault is meant to be reached by. */
export function hostCheck(allows: HostPolicy) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const host = (req.headers.host ?? '').toLowerCase();
    if (!allows(host)) return next(new HttpError(400, 'BAD_HOST', 'This host name is not allowed.'));
    next();
  };
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** CSRF protection (with SameSite=Strict cookies): state-changing requests must come from GitVault's own origin. */
export function originCheck(allows: HostPolicy) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!MUTATING.has(req.method)) return next();
    const origin = req.headers.origin;
    let host: string | null = null;
    try {
      host = origin ? new URL(origin).host.toLowerCase() : null;
    } catch { /* invalid origin */ }
    if (!host || !allows(host)) return next(new HttpError(403, 'FORBIDDEN', 'Request origin not allowed.'));
    next();
  };
}

/** JSON-only API: other content types are refused on state-changing requests. */
export function jsonOnly(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATING.has(req.method)) return next();
  const type = req.headers['content-type'];
  const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;
  if (hasBody && !(type ?? '').toLowerCase().startsWith('application/json')) {
    return next(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send JSON.'));
  }
  next();
}

export function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

export function loadSession(auth: AuthService) {
  return (req: Request, res: Response, next: NextFunction) => {
    void auth.validateSession(readCookie(req, SESSION_COOKIE)).then((session) => {
      if (session) res.locals.session = session;
      next();
    }, next);
  };
}

const PUBLIC_PATHS = new Set(['/api/health', '/api/auth/status', '/api/auth/setup', '/api/auth/login']);

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  // baseUrl + path: inside the /api router, req.path has the mount prefix stripped.
  if (PUBLIC_PATHS.has(req.baseUrl + req.path) || res.locals.session) return next();
  next(new HttpError(401, 'UNAUTHENTICATED', 'Please log in.'));
}
