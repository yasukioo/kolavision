# KolaView 宣传网站

滚动驱动的单页三维场景：云端 → 穿云 → 大地与城市 → 海面与舰船 → 水下潜艇 → KolaVision 平台。
全部由代码生成（Three.js + React + Vite），不含外部模型或贴图。

## 本地运行

```bash
npm install
npm run dev        # 开发
npm run build      # 生成 dist/
npm run preview    # 预览 dist/
```

网址后加 `?p=0.8` 可直接打开到某一进度（0–1）。

## 发布到 GitHub Pages

1. 在 GitHub 新建一个空仓库（不要勾选 README）。
2. `git remote add origin https://github.com/<用户名>/<仓库名>.git`
3. 仓库 Settings → Pages → Source 选 **GitHub Actions**。
4. `git push -u origin main`

`.github/workflows/deploy.yml` 会自动构建并发布到 `https://<用户名>.github.io/<仓库名>/`。

## 常改的地方

| 内容 | 文件 |
| --- | --- |
| 文案、章节时间、联系方式与仓库链接（`LINKS`） | `src/content.ts` |
| 镜头路径与飞机动作 | `src/engine/timeline.ts` |
| 天空、雾、水下颜色 | `src/engine/uniforms.ts` |
