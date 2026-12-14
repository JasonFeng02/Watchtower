# WatchTower

WatchTower 是分布式网络拨测与服务质量观测平台，帮助你持续检查不同地点的网络连通性和服务表现，及时发现故障并了解影响范围。

你可以管理分布式探针和拨测任务，检查 Ping、HTTP、DNS、证书、WebSocket、下载与网站访问质量，查看历史趋势，配置告警，并通过状态页面展示服务状态。

社区版本默认配额为 3 个探针、20 个任务、最短任务间隔 60 秒，每个任务最多绑定 3 个探针。

正在化缘公共云版本的机房资源，用于官方Status Page。

正在化缘探针的资源，用于探测社区呼声最高的站点并用于Status Page。

有意者欢迎邮箱联系jasonfeng1113@gmail.com并备注来意
## 部署与升级

在 Linux amd64 服务器上以 root 执行以下命令。首次安装会询问管理员密码，后续执行同一命令自动升级并保留数据和配置。

```sh
bash -c "$(curl -fsSL https://raw.githubusercontent.com/JasonFeng02/Watchtower/main/install.sh)"
```

新安装默认在 443 端口提供 HTTPS，80 端口跳转到 HTTPS，NATS 在 4222 端口使用 TLS。安装器根据服务器主机名和本机 IP 签发独立的 Web 与 NATS 证书。使用域名访问时，在安装命令末尾加 `-- install --server-base-url https://monitor.example.com/api/v1`，将域名替换为浏览器和探针实际使用的地址。

从可信渠道将安装时显示的 CA 证书（默认位于 `/data/watchtower/tls/public/ca.crt`）加入浏览器和探针主机的系统信任库。在 Debian 或 Ubuntu 上，可将这份公钥证书保存为 `/usr/local/share/ca-certificates/watchtower.crt` 并运行 `update-ca-certificates`。随后用 `admin` 登录，在系统设置中填写探针可达的消息地址，例如 `tls://monitor.example.com:4222`，再创建探针并复制安装命令。

可用 `--tls-cert /path/fullchain.pem --tls-key /path/server.key` 提供 Web 证书和匹配的无口令私钥。NATS 使用本次安装的 CA。安装器升级时复用已有证书。仅在明确需要明文服务的隔离环境首次安装时使用 `--insecure-http`，此时 HTTP 访问与明文 NATS 均开放，探针安装和 OTA 下载仍使用 HTTPS。

## 通过 Codex 接入 MCP

部署包含 MCP 的主控和前端后，Codex 可通过实例的 `/mcp` 地址直接查询任务、探针和告警。在启动 Codex 的环境中设置个人 API Token `WATCHTOWER_API_TOKEN`，将示例域名替换为自己的 WatchTower 域名。

```sh
codex mcp add watchtower --url https://watchtower.example.com/mcp --bearer-token-env-var WATCHTOWER_API_TOKEN
```

WatchTower 的前端源码及安装材料采用[双重许可](LICENSE)：非商业用途免费，企业内部业务使用及其他商业用途需取得商业授权。主控与探针以官方二进制制品交付。商业授权请联系 [jasonfeng@fung.tel](mailto:jasonfeng@fung.tel)。
