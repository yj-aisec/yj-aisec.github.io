# Sticky Notes & Thoughts

Personal digital garden and research notebook by **Yeji Cho**, exploring the intersection of AI and security.

🌐 **Live Site**: [https://yj-aisec.github.io](https://yj-aisec.github.io)

## What's Inside

- **Learning** — Concepts, technical foundations, and implementation takeaways
- **Research** — Research problems, methods, experiments, and findings
- **Paper Reviews** — Summaries and critical notes on papers I read
- **Notes** — Questions, hypotheses, ideas, and short reflections

## Built With

- [Quartz v5](https://quartz.jzhao.xyz/) — static site generator for Obsidian digital gardens
- Custom pastel-orange light theme & deep charcoal dark theme
- Graph view, backlinks, full-text search, KaTeX math, syntax highlighting, and Mermaid diagrams
- Automated verification & deployment via GitHub Actions and GitHub Pages

## Local Development

```bash
npm ci
npm run install-plugins
node scripts/verify-public.mjs
npx quartz build --serve
```

> Only explicitly approved public notes and assets are published to this repository.
