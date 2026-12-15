import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"
import {
  PageTitle,
  Search,
  Darkmode,
  ReaderMode,
  Explorer,
  Spacer,
} from "./.quartz/plugins"
import Flex from "./quartz/components/Flex"
import MobileOnly from "./quartz/components/MobileOnly"

const config = await loadQuartzConfig()
export default config

// Simple three-column layout: left = title, tools, explorer; right = graph, TOC, backlinks (YAML).
export const layout = await loadQuartzLayout({
  defaults: {
    header: [],
    left: [
      PageTitle(),
      MobileOnly(Spacer()),
      Flex({
        components: [
          { Component: Search({}), grow: true },
          { Component: Darkmode() },
          { Component: ReaderMode() },
        ],
      }),
      Explorer({
        title: "Contents",
        filterFn: (node) =>
          node.slugSegment !== "tags" && node.data?.slug !== "index",
        sortFn: (a, b) => {
          const rank: Record<string, number> = {
            learning: 1,
            research: 2,
            "paper-reviews": 3,
            "paper reviews": 3,
            notes: 4,
            about: 5,
          }
          const ra = rank[(a.slugSegment || a.data?.slug || "").toLowerCase()] ?? 99
          const rb = rank[(b.slugSegment || b.data?.slug || "").toLowerCase()] ?? 99
          if (ra !== rb) return ra - rb
          if ((!a.isFolder && !b.isFolder) || (a.isFolder && b.isFolder)) {
            return a.displayName.localeCompare(b.displayName, undefined, {
              numeric: true,
              sensitivity: "base",
            })
          }
          return a.isFolder ? -1 : 1
        },
      }),
    ],
  },
})
