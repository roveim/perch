# Perch 官网维护说明

- 公开官网：https://perch.rove.im/ 。源码在本目录；扩展源码在仓库根目录。官网发布和扩展送审是两条独立流程。
- 本目录不属于扩展，打包扩展 ZIP 时要排除 `website/`、`.github/` 和测试文件。
- `index.html` 是默认英文首页，`en.html` 保留英文直达链接，`zh.html` 是中文首页；其他语言由 `render-home-locales.py` 按 `home-locales.json` 在发布时生成。隐私、更新记录和安装说明各有中英文页。
- 截图只用示例数据，不放真实浏览记录。
- 预览：在本目录运行 `python3 -m http.server 8000`。

## 发布

- 推送代码不会发布官网。在 GitHub Actions 手动运行 “Publish Perch website”，且只能从 `main` 运行：`check` 只校验文件，`verify` 验证 Cloudflare 权限，`publish` 才上线。
- 需要仓库 Secret `PERCH_PAGES_API_TOKEN` 和变量 `CLOUDFLARE_ACCOUNT_ID`。不要把凭据写进仓库。
- 工作流只发布明确清单里的文件；新增或改名公开文件时，要同步更新清单并先运行 `check`。
