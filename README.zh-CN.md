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

可用 `--tls-cert /path/fullchain.pem --tls-key /path/server.key` 提供 Web 证书和匹配的无口令私钥。NATS 使用本次安装的 CA。安装器升级时复用已有证书。仅在明确需要明文服务的隔离环境首次安装时使用 `--insecure-http`，此时 HTTP 访问与明文 NATS 均开放，探针安装和 OTA 下载仍使用 HTTPS。

### 多主控与网络选择

内置 NATS 使用每个实例独立的安装 CA。主控通过安装脚本为每个探针下发其专属信任配置。

在同一台机器上依次执行不同主控的部署命令，即可共用宿主网络。每个身份有独立连接、调度器、快照和待上传队列。新增身份需要独立网卡时，在「部署脚本」选择「独立网卡」后复制命令，按提示配置 DHCPv4 或静态地址。重复部署已登记的身份保留原网络。

```sh
sudo watchtower status
sudo watchtower doctor
# 其他测点请使用 status 显示的完整标识
sudo watchtower doctor --controller extra/probe-0123456789abcdef
```



## 通过 Codex 接入 MCP

部署包含 MCP 的主控和前端后，Codex 可通过实例的 `/mcp` 地址直接查询任务、探针和告警。在启动 Codex 的环境中设置个人 API Token `WATCHTOWER_API_TOKEN`，将示例域名替换为自己的 WatchTower 域名。

```sh
codex mcp add watchtower --url https://watchtower.example.com/mcp --bearer-token-env-var WATCHTOWER_API_TOKEN
```

WatchTower 的源码及安装材料采用[双重许可](LICENSE)：非商业用途免费，商业用途需取得商业授权。商业授权请联系 [jasonfeng@fung.tel](mailto:jasonfeng@fung.tel)。
