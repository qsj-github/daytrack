# 教材 PDF 放置目录

教材 PDF 体积大且有版权，仓库不分发。请将以下四个 PDF 文件放置到本目录
（文件名必须与 `src/data/textbook/*_pdf_page_map.json` 中 `pdfFiles[].file` 一致）：

| 科目 | 文件名 |
| --- | --- |
| 数据结构 | `数据结构.pdf` |
| 操作系统 | `操作系统.pdf` |
| 组成原理 | `计算机组成原理.pdf` |
| 计算机网络 | `计算机网络.pdf` |

## 开发环境

- 直接将 PDF 放入本目录即可，Vite dev server 的 `pdfServerPlugin`（见 `vite.config.ts`）
  会以 `/data/textbooks/<文件名>` 提供带 Range 请求的静态服务。
- 缺失时教材学习页会显示放置指引，不会白屏。

## 生产环境

两种方式任选其一：

1. **服务器托管（推荐）**：将 PDF 上传到服务器（如 `/var/www/daytrack/textbooks/`），
   在 `deploy/nginx/daytrack.conf` 中已预留 `/textbooks/` location；
   前端构建时设置 `VITE_PDF_BASE_URL=https://api.yourdomain.com/textbooks`。
2. **CDN / 对象存储**：将 PDF 上传到 CDN，设置 `VITE_PDF_BASE_URL` 指向对应路径
   （需允许跨域 GET，供 pdfjs 拉取）。

注意：`public/pdfjs-viewer/` 亦需随 `dist/` 一起部署（该目录同样不在 git 中，
构建脚本与部署说明见 `deploy/README.md`）。
