# WatchTower

WatchTower 是分布式网络拨测与服务质量观测平台，帮助你持续检查不同地点的网络连通性和服务表现，及时发现故障并了解影响范围。

你可以管理探针和拨测任务，检查 Ping、HTTP、DNS、证书、WebSocket、下载与网站访问质量，查看历史趋势，配置告警，并通过状态页面展示服务状态。

非商业部署和商业部署使用同一版本的 `watchtower-fe` 和 `watchtower-server` 官方镜像。默认配额为 1 个探针、20 个任务、最短任务间隔 60 秒，每个任务最多绑定 1 个探针。主控根据导入的授权证书调整配额，并决定是否启用 IPAM。

## 部署与升级

在 Linux amd64 服务器上以 root 执行以下命令。首次安装会询问管理员密码，后续执行同一命令自动升级并保留数据和配置。

```sh
bash -c "$(curl -fsSL https://raw.githubusercontent.com/JasonFeng02/Watchtower/main/install.sh)"
```

完成后访问服务器的 Web 页面，使用 `admin` 登录，在 WebUI 中配置探针可访问的服务地址和消息地址，再创建探针并复制页面提供的安装命令。域名、HTTPS 和外部网络访问由部署者自行配置。

WatchTower 的前端源码及安装材料采用[双重许可](LICENSE)：非商业用途免费，企业内部业务使用及其他商业用途需取得商业授权。主控与探针以官方二进制制品交付。商业授权请联系 [jasonfeng@fung.tel](mailto:jasonfeng@fung.tel)。
