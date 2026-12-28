import { describe, expect, it } from 'vitest';
import type { NetworkInterfaceInfo } from 'node:os';
import { isPrivateIPv4, lanAddresses, mdnsName } from '../src/net/lan';

const v4 = (address: string, internal = false) => ({ address, family: 'IPv4', internal, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }) as NetworkInterfaceInfo;
const v6 = (address: string) => ({ address, family: 'IPv6', internal: false, netmask: 'ffff:ffff:ffff:ffff::', mac: '00:00:00:00:00:00', cidr: null, scopeid: 0 }) as NetworkInterfaceInfo;

describe('LAN addresses', () => {
  it('private IPv4 ranges only', () => {
    for (const ip of ['10.0.0.4', '172.16.0.1', '172.31.255.254', '192.168.0.105']) expect(isPrivateIPv4(ip)).toBe(true);
    for (const ip of ['127.0.0.1', '172.15.0.1', '172.32.0.1', '8.8.8.8', '192.169.0.1', '169.254.1.1', '192.168.0.256', 'fe80::1', 'x']) expect(isPrivateIPv4(ip)).toBe(false);
  });

  it('lists Wi-Fi/Ethernet addresses first, virtual bridges last, and skips loopback, IPv6 and public ones', () => {
    const list = lanAddresses({
      lo: [v4('127.0.0.1', true)],
      docker0: [v4('172.17.0.1')],
      wlp2s0: [v4('192.168.0.105'), v6('fe80::1')],
      eth0: [v4('203.0.113.9')],
    });
    expect(list).toEqual([{ iface: 'wlp2s0', ip: '192.168.0.105' }, { iface: 'docker0', ip: '172.17.0.1' }]);
  });

  it('mDNS name from the host name', () => {
    expect(mdnsName('My-PC')).toBe('my-pc.local');
    expect(mdnsName('studio.local')).toBe('studio.local');
    expect(mdnsName('bad_name')).toBeNull();
  });
});
