import { hostname, networkInterfaces, type NetworkInterfaceInfo } from 'node:os';

/** True for IPv4 addresses that only exist inside a home or office network (RFC 1918). */
export function isPrivateIPv4(ip: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([a, b, Number(m[3]), Number(m[4])].some((n) => n > 255)) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export interface LanAddress {
  /** Interface name, e.g. wlp2s0 or eth0. */
  iface: string;
  ip: string;
}

/**
 * This computer's private IPv4 addresses on the local network: the addresses a phone on the
 * same Wi-Fi can open. Loopback, IPv6 and public addresses are left out.
 * Docker and VM bridges (docker0, br-*, virbr*, veth*) come last: a phone can't reach them.
 */
export function lanAddresses(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): LanAddress[] {
  const virtual = /^(docker|br-|virbr|veth|vmnet|vboxnet|lxc|lxd|cni|flannel|tailscale|zt)/;
  const found: LanAddress[] = [];
  for (const [iface, infos] of Object.entries(interfaces)) {
    for (const info of infos ?? []) {
      if (info.family === 'IPv4' && !info.internal && isPrivateIPv4(info.address)) found.push({ iface, ip: info.address });
    }
  }
  return found.sort((x, y) => Number(virtual.test(x.iface)) - Number(virtual.test(y.iface)));
}

/** "<hostname>.local": the name phones and laptops can use where mDNS (Bonjour/Avahi) is running. */
export function mdnsName(name = hostname()): string | null {
  const clean = name.trim().toLowerCase().replace(/\.local$/, '');
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(clean) ? `${clean}.local` : null;
}
