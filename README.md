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

完成后访问服务器的 Web 页面，使用 `admin` 登录，在 WebUI 中配置探针可访问的服务地址和消息地址，再创建探针并复制页面提供的安装命令。域名、HTTPS 和外部网络访问由部署者自行配置。

## 通过 Codex 接入 MCP

部署包含 MCP 的主控和前端后，Codex 可通过实例的 `/mcp` 地址直接查询任务、探针和告警。在启动 Codex 的环境中设置个人 API Token `WATCHTOWER_API_TOKEN`，将示例域名替换为自己的 WatchTower 域名。

```sh
codex mcp add watchtower --url https://watchtower.example.com/mcp --bearer-token-env-var WATCHTOWER_API_TOKEN
```

WatchTower 的前端源码及安装材料采用[双重许可](LICENSE)：非商业用途免费，企业内部业务使用及其他商业用途需取得商业授权。主控与探针以官方二进制制品交付。商业授权请联系 [jasonfeng@fung.tel](mailto:jasonfeng@fung.tel)。
