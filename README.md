# WatchTower

English · [简体中文](README.zh-CN.md)

WatchTower is a distributed network probing and service quality monitoring platform. It continuously checks connectivity and service performance from multiple locations so you can detect outages early and see who is affected.

Manage probes and test schedules, run Ping, HTTP, DNS, certificate, WebSocket, download, and website performance checks, review historical trends, configure alerts, and share service status on a status page.

The community edition includes 3 probes and 20 tasks. The minimum interval is 60 seconds, and each task can use up to 3 probes.

We're looking for donated hosting resources to run the official public cloud status page.

We're also looking for volunteers to host probes that monitor the sites most requested by the community and publish the results on the status page.

To help, email [jasonfeng1113@gmail.com](mailto:jasonfeng1113@gmail.com) and tell us what you'd like to contribute.

## Installation and upgrades

Run the following command as root on a Linux amd64 server. The first installation prompts you for an administrator password. Running the same command again upgrades the installation and preserves your data and configuration.

```sh
bash -c "$(curl -fsSL https://raw.githubusercontent.com/JasonFeng02/Watchtower/main/install.sh)"
```

Use `--tls-cert /path/fullchain.pem --tls-key /path/server.key` to supply a web certificate and its matching unencrypted private key. NATS uses the certificate authority (CA) created for this installation. The installer reuses existing certificates during upgrades. Use `--insecure-http` only for a new installation in an isolated environment that explicitly requires unencrypted connections. It enables plaintext HTTP and NATS. Probe installation and over-the-air (OTA) downloads still use HTTPS.

### Multiple controllers and network options

Each instance uses its own installation CA for the built-in NATS service. The controller supplies each probe with its own trust settings through the installation script.

To share the host network, run each controller's deployment command on the same machine. Each probe identity has a separate connection, scheduler, task snapshot, and upload queue. If a new identity needs a dedicated interface, select **Dedicated interface** in **Deployment script** before copying the command. Follow the prompts to choose DHCPv4 or a static IP address. Reinstalling an existing identity preserves its network settings.

```sh
sudo watchtower status
sudo watchtower doctor
# For other probes, use the full identifier shown by status.
sudo watchtower doctor --controller extra/probe-0123456789abcdef
```

## Connect Codex to WatchTower via MCP

Once you deploy the controller and web interface with MCP support, Codex can query tasks, probes, and alerts through the instance's `/mcp` endpoint. Set `WATCHTOWER_API_TOKEN` to your personal API token in the environment where you launch Codex. Replace the example domain with your WatchTower domain.

```sh
codex mcp add watchtower --url https://watchtower.example.com/mcp --bearer-token-env-var WATCHTOWER_API_TOKEN
```

WatchTower's source code and installation materials are [dual-licensed](LICENSE). Noncommercial use is free. Commercial use requires a commercial license. For licensing inquiries, contact [jasonfeng@fung.tel](mailto:jasonfeng@fung.tel).
