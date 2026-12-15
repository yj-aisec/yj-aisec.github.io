import type { QuartzComponent, QuartzComponentProps } from "../quartz/components/types"

const entries = [
  ["Learning", "learning"],
  ["Research", "research"],
  ["Paper Reviews", "paper-reviews"],
  ["Notes", "notes"],
  ["About", "about"],
]

const SiteNavigation: QuartzComponent = ({ fileData, cfg }: QuartzComponentProps) => {
  const slug = String(fileData.slug ?? "index")
  const depth = slug.split("/").length - 1
  const base = depth ? Array(depth).fill("..").join("/") : "."
  return (
    <div class="site-navigation">
      <a class="site-brand internal" href={`${base}/`} aria-label={`${cfg.pageTitle} home`}>
        {cfg.pageTitle}
      </a>
      <nav class="site-menu" aria-label="Main navigation">
        {entries.map(([label, target]) => (
          <a class="internal" href={`${base}/${target}.html`} aria-current={slug === target ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
    </div>
  )
}

export default SiteNavigation
