# Docker 部署

在仓库根目录执行：

```sh
docker compose up -d --build
docker compose ps
docker compose logs --tail=100
```

服务默认监听服务器本机 `127.0.0.1:7717`。在自己的电脑建立隧道后访问：

```sh
ssh -N -L 7717:127.0.0.1:7717 用户名@服务器地址
```

在服务器执行以下命令获取带配对令牌的访问地址，然后在建立隧道的电脑浏览器中打开。该地址具有操作工作区的权限，请勿公开分享：

```sh
docker compose exec -T qywork bun -e 'const c = await Bun.file("/data/container-credentials.json").json(); console.log("http://localhost:7717/#t=" + c.token)'
```

在设置中配置模型接口及 API Key，或登录项目支持的账号。镜像不包含模型凭据。容器中的默认项目目录为 `/workspace`。

## 持久化与维护

- `qywork_qywork-data` 保存配置、会话数据库及配对凭据。
- `qywork_qywork-workspace` 保存项目和生成的 PPT 文件。
- `docker compose restart` 重启服务；`docker compose down` 停止并移除容器，保留数据卷。不要使用 `down -v`，除非需要删除全部数据。
- 更新源码后执行 `docker compose up -d --build`。备份时先停止服务，再备份两个数据卷，保证 SQLite 数据一致。
- 公网访问应使用 HTTPS 反向代理，并转发 `/stream` 的 WebSocket 连接。保留本机端口绑定；如需更改端口，可在 `.env` 中设置 `QYWORK_PORT`。

## 功能范围

镜像提供浏览器界面、后端、Python 文档库及中文字体，可创建和编辑 PPT/Word/Excel。浏览器预览与依赖桌面宿主的自动渲染验收不是同一能力；当前容器不包含 Tauri 桌面宿主。桌面自动化、宿主浏览器控制，以及依赖 Windows Word/WPS 的 PDF 导出和公式刷新不在本部署范围内。模型生成任务需要先配置可用的模型服务。

## Deckivo 本地创作广场

本部署在 `compose.yaml` 中设置 `QYWORK_LOCAL_SQUARE=1`。配对工作台后，从侧栏打开「创作广场」，无需官方账号或模型密钥。所有持有同一工作台令牌的人共享管理权限，均可发布、安装和删除。删除条目不会移除已安装的技能或工作区中的副本。

- 在「PPT 模板」或「优秀案例」中发布 PPTX，最多 80 MiB、100 页。渲染服务使用 LibreOffice 导出预览，特殊字体和动画的显示可能与 PowerPoint 有差异。原件保持不变。
- 「使用模板创作」将文件复制到当前工作区，并将文件名和要求填入对话输入框。补充主题后发送，实际生成需要可用的模型接口。
- 「PPT 技能」接受含名称和说明的 `SKILL.md` 或仅含一项技能的 ZIP，最多 48 MiB。发布后点击安装，技能可在全局技能设置中管理。
- 在「提示词库」填写常用指令，发布后可复制或直接放入对话框。

`/data/square/square.sqlite3` 保存资源、原始文件和预览，随数据卷一起备份。`renderer` 仅接入内部网络，未挂载工作区和数据卷。运行 `docker compose logs --tail 50 renderer` 检查转换服务。反向代理需保留 WebSocket 转发，建议设置 `client_max_body_size 82m` 和 `proxy_read_timeout 120s`。
