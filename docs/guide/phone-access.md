[← Back to the README](../../README.md)

# Open GitVault on your phone

Check your backups, start one or change a job from a phone.

GitVault can be used from a phone (or a laptop) on the **same Wi-Fi or home network** as the PC it runs on, for checking backups, starting one, or changing a job. It is off by default.

1. In `.env`, set:
   ```bash
   GITVAULT_LAN=true
   ```
   and remove any `GITVAULT_BIND_HOST=127.0.0.1` line (older `.env` files have one; it keeps GitVault on this computer only).
2. Restart: `Ctrl+C`, then `npm start`. The start message lists the addresses to type on the phone:
   ```text
     This computer:  http://localhost:8080
     Phone (Wi-Fi):  http://192.168.1.101:8080   wlp2s0
                     http://my-pc.local:8080     name, if your network supports it
   ```
3. Open that address on the phone and log in with your GitVault password.

✅ **Check:** the Overview page opens on the phone. If it doesn't load:
- The phone must be on the same network (not mobile data, not a guest Wi-Fi).
- Allow the port in the PC's firewall. Ubuntu: `sudo ufw allow 8080/tcp`. Windows asks the first time: choose *Private networks*.
- **Windows with WSL2:** Ubuntu has its own private network inside Windows, so by default a phone can't reach GitVault there. This guide is for GitVault running directly on Linux or macOS.
- The PC's address can change (DHCP). GitVault follows the change by itself; run `npm start` again to see the new address, or give the PC a fixed address in your router.

⚠️ With this on, **anyone on the network can reach the login page**, and the connection is plain HTTP (no padlock), so someone on the same Wi-Fi could read the traffic. Use it at home or on a network you trust, never on café or hotel Wi-Fi. Login attempts are still limited (5 failures → 15 min lockout), and GitVault only answers to this PC's own addresses, not to other host names. Docker installs publish on `127.0.0.1` only; this setting is for the Node.js install.
