# Hush 作品集

使用 Node.js 22 或更新版本。站点由项目资料自动生成静态 HTML，支持 Web、微信小程序、移动 App、桌面应用、工程与研究项目。

## 本地查看

```sh
npm run dev
```

访问 http://127.0.0.1:4173/ 。服务已启动时，修改资料后执行 `npm run build` 并刷新页面即可。

## 可视化管理后台

```sh
npm run admin
```

打开 http://127.0.0.1:4180/ 。可以在项目库中新建、编辑和筛选项目，上传并调整截图顺序，配置小程序码、功能录屏、架构图和首页推荐。已展示项目保存后会自动重建本地网站，页面中的「导出部署包」生成 `dist/`。

管理后台提供三个导入入口。

- **GitHub 仓库**读取 `content/site.json` 对应账户的公开仓库，匹配 AI 相关项目并排除已有项目、Fork 和归档仓库。选择后创建草稿。
- **本机目录**扫描指定路径，读取常见项目清单和 README，提取项目名称、描述、技术栈和 GitHub 地址。
- **Mac 项目清单**可跨机器导入。将 `scripts/scan-local.mjs` 复制到 Mac，运行下方命令，再把生成的 `projects.json` 导入后台。

```sh
node scan-local.mjs ~/github --output projects.json
```

也可以在作品集目录直接运行 `npm run scan:local -- <项目目录> --output projects.json`。如需扫描更深的目录，可指定 `--depth 3`。

命令行批量导入支持预览和创建草稿：

```sh
npm run import:github
npm run import:github -- --apply
npm run import:local -- projects.json
npm run import:local -- projects.json --apply
```

GitHub 导入使用公开 API，遇到限流时可以稍后重试，也可在本机环境设置 `GH_TOKEN`。项目导入后可编辑资料和素材，再选择展示。

## 新增一个项目

例如创建一个移动 App 项目草稿。

```sh
npm run project:new -- my-app --name "我的 App" --format app --category product
```

1. 编辑 `content/projects/my-app.json`，填写项目介绍、技术栈、个人贡献和发布状态。
2. 把真实截图、录屏、架构图或小程序码放进 `assets/projects/my-app/`，在 JSON 里填写文件名。
3. 资料准备完成后执行：

   ```sh
   npm run project:publish -- my-app
   ```

项目会进入作品目录、搜索结果和对应分类，生成 `work/my-app.html` 详情页。首页项目数量也会自动更新。

`npm run project:draft -- my-app` 可以将项目移回草稿。项目代码与素材仍保留在本地。

## 配置项目

| 字段 | 用途 |
| --- | --- |
| `id` | 项目唯一 ID，同时作为文件名和详情页地址 |
| `visibility` | `draft` 为草稿，`published` 为作品集内展示 |
| `release` | 项目实际状态，如 `public`、`unpublished`、`restricted`、`unconfirmed` |
| `name`、`description` | 项目名称与简介 |
| `format` | `web`、`miniapp`、`app`、`desktop`、`engineering` |
| `category` | `product`、`agent`、`research` |
| `tagline`、`role`、`tags` | 可选，一句话定位、个人职责与技术标签 |
| `overview`、`highlights` | 可选，完整项目介绍及亮点 |
| `homepage`、`repository`、`links` | 可选，线上地址、GitHub 和商店或下载地址 |
| `screenshots` | 可选，图片文件与说明。卡片显示前三张，详情页显示所有图片 |
| `miniProgram`、`demoVideo`、`architecture` | 可选，小程序码、录屏与架构资料 |
| `related` | 可选，相关项目 ID 数组 |
| `updated` | 可选，最近更新日期 `YYYY-MM-DD` |
| `order` | 可选，推荐排序权重，数值较小的项目先展示 |
| `featured` | 可选，首页代表作品所属分组与排序 |

下面是项目素材与首页推荐字段的示例。把它们添加到对应的项目 JSON 中即可。

```json
{
  "screenshots": [
    { "file": "home.webp", "caption": "产品首页" },
    { "file": "editor.webp", "caption": "核心功能界面" },
    { "file": "result.webp", "caption": "结果页面" }
  ],
  "demoVideo": { "file": "demo.mp4", "poster": "home.webp" },
  "featured": { "group": "product", "order": 30 }
}
```

微信小程序可设置 `miniProgram: { "qr": "qr.png", "searchName": "我的小程序" }`，二维码自动进入扫码弹层和详情页。App 商店可通过 `links: [{ "label": "App Store", "url": "https://apps.apple.com/..." }]` 添加。工程项目的架构资料可参考 `content/projects/steward.json`。

`content/site.json` 集中维护站点信息、作品形态、领域、发布状态及首页推荐分组。新增项目通过自身的 `featured` 字段加入首页。未发布的本地项目也可以选择 `visibility: "published"`，同时保留 `release: "unpublished"`。

## 校验与部署

```sh
npm run check
npm run build
npm run export
```

`check` 检查项目 ID、分类、链接、素材文件和关联项目。`build` 刷新本地网页。`export` 生成 `dist/` 静态部署目录，包含已展示项目的页面、素材及站点样式和脚本。部署时上传 `dist/` 内的内容。

## 发布到 GitHub 公共仓库

在日常编辑作品集的目录执行：

```sh
npm run export:repo
```

生成的 `public-repo/` 包含构建源码、管理后台、已展示的项目资料、其引用的素材和可直接部署的 `dist/`。处于草稿状态的资料、未被展示项目引用的素材、扫描清单等仅保留在日常编辑目录。项目一旦设置为 `visibility: "published"`，其项目资料和引用的素材就会公开，其中也包括尚未正式发布的作品。

每次执行该命令都会重新生成 `public-repo/` 的文件，并保留该目录中的 Git 历史和远程仓库设置。日常编辑应在原工作目录完成。将 `public-repo/` 作为独立 Git 仓库使用。

首次发布时，在 GitHub 创建一个空的公共仓库，以 `H3108/hush-portfolio` 为例：

```sh
cd public-repo
git init -b main
git add .
git commit -m "Publish Hush portfolio"
git remote add origin https://github.com/H3108/hush-portfolio.git
git push -u origin main
```

以后新增或更新作品，在日常编辑目录执行 `npm run export:repo`，进入 `public-repo/` 提交并推送更新。

## VPS 静态部署

在 VPS 上使用 Git 拉取公共仓库，以下以 `/var/www/hush-portfolio` 为例。该路径需要当前用户具有写权限。

```sh
git clone https://github.com/H3108/hush-portfolio.git /var/www/hush-portfolio
```

如果服务器使用 Nginx，在原有 `hush7.online` 站点配置中将站点根目录指向仓库的 `dist/`，保留原来的域名和 HTTPS 配置。

```nginx
root /var/www/hush-portfolio/dist;
index index.html;

location / {
    try_files $uri $uri/ =404;
}
```

```sh
sudo nginx -t
sudo systemctl reload nginx
```

仓库内的 `dist/` 已生成，VPS 只需静态 Web 服务即可运行。管理后台用于本机维护，保持在本地访问。后续部署更新时执行：

```sh
git -C /var/www/hush-portfolio pull --ff-only
```

如果希望在开发电脑验证部署包，可执行 `npm run preview`，访问 http://127.0.0.1:4173/，默认端口与本地开发预览相同。
