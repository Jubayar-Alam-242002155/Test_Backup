[← Back to the README](../../README.md)

# Start GitVault when the PC turns on

GitVault only makes backups while it is running. This guide makes it start by itself on Linux, macOS and Windows.

Finish the [setup](../../README.md#setup) first and check that GitVault works. Stop it with **Ctrl+C**, then follow the part for your system, **inside the `GitVault` folder** (`cd ~/GitVault`). GitVault then runs in the background, without a terminal, and restarts itself if it crashes.

## Linux

1. Create the service. Paste the whole block at once; it fills in your folder and Node.js path by itself:

   ```bash
   mkdir -p ~/.config/systemd/user
   cat > ~/.config/systemd/user/gitvault.service <<EOF
   [Unit]
   Description=GitVault

   [Service]
   WorkingDirectory=$PWD
   ExecStart="$(command -v node)" scripts/start.mjs
   Restart=on-failure
   RestartSec=10
   KillMode=mixed
   TimeoutStopSec=60

   [Install]
   WantedBy=default.target
   EOF
   ```

2. Turn it on:

   ```bash
   systemctl --user daemon-reload
   systemctl --user enable --now gitvault
   ```

3. Let it start when the PC turns on, even before you log in:

   ```bash
   sudo loginctl enable-linger "$USER"
   ```

✅ **Check:** `systemctl --user status gitvault` shows `active (running)`. Restart the PC and open http://localhost:8080 again.

| To | Run |
|---|---|
| Stop it for now | `systemctl --user stop gitvault` |
| Start it | `systemctl --user start gitvault` |
| See the log | `journalctl --user -u gitvault -f` |
| Turn automatic start off | `systemctl --user disable --now gitvault` |

## macOS

1. Create the launch agent. Paste the whole block at once; it fills in your folder and the paths by itself:

   ```bash
   mkdir -p ~/Library/LaunchAgents ~/Library/Logs
   cat > ~/Library/LaunchAgents/gitvault.plist <<EOF
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0">
   <dict>
     <key>Label</key><string>gitvault</string>
     <key>WorkingDirectory</key><string>$PWD</string>
     <key>ProgramArguments</key>
     <array>
       <string>$(command -v node)</string>
       <string>scripts/start.mjs</string>
     </array>
     <key>EnvironmentVariables</key>
     <dict><key>PATH</key><string>$PATH</string></dict>
     <key>RunAtLoad</key><true/>
     <key>KeepAlive</key>
     <dict><key>SuccessfulExit</key><false/></dict>
     <key>ExitTimeOut</key><integer>60</integer>
     <key>StandardOutPath</key><string>$HOME/Library/Logs/gitvault.log</string>
     <key>StandardErrorPath</key><string>$HOME/Library/Logs/gitvault.log</string>
   </dict>
   </plist>
   EOF
   ```

2. Turn it on:

   ```bash
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/gitvault.plist
   ```

It starts each time you **log in** to your Mac.

✅ **Check:** http://localhost:8080 opens. Restart the Mac, log in, and check again.

| To | Run |
|---|---|
| Stop it for now | `launchctl stop gitvault` |
| Start it | `launchctl start gitvault` |
| See the log | `tail -f ~/Library/Logs/gitvault.log` |
| Turn automatic start off | `launchctl bootout gui/$(id -u)/gitvault`, then `rm ~/Library/LaunchAgents/gitvault.plist` |

## Windows 10 / 11

There are two parts: GitVault starts with Ubuntu, and Ubuntu starts with Windows.

1. In the **Ubuntu window**, do all three steps of the [Linux](#linux) part above.
2. In a **normal PowerShell window** (not as Administrator), run this single command:

   ```powershell
   Set-Content -Encoding Ascii -Path "$([Environment]::GetFolderPath('Startup'))\gitvault.vbs" -Value 'CreateObject("WScript.Shell").Run "wsl.exe -d Ubuntu --exec sleep infinity", 0, False'
   ```

   It adds a small file to your Windows Startup folder that opens Ubuntu invisibly. Ubuntu needs this because Windows shuts it down when nothing is using it, even if GitVault is running.

It starts each time you **log in** to Windows.

✅ **Check:** restart the PC, log in, wait about 30 seconds and open http://localhost:8080.

- **If it doesn't open:** run `wsl -l -v` in PowerShell. If your Ubuntu has another name, such as `Ubuntu-24.04`, use that name in the command above and run it again.
- **Stop, start and logs:** use the commands in the Linux table, in the Ubuntu window.
- **Turn automatic start off:** press **Win + R**, type `shell:startup`, press Enter and delete `gitvault.vbs`. Also run the "turn off" command from the Linux table.

## Good to know

- **The PC was off or asleep at backup time?** GitVault catches up once when it runs again.
- **SSH key with a passphrase:** nobody is there to type it in the background, so backups can fail with an authentication error. Use a GitHub token, a git credential manager, or an SSH key without a passphrase used only for backups.
- **You moved the GitVault folder or changed your Node.js version?** Turn automatic start off, then follow this guide again, because it stores both paths.
