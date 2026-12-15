import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"
import { Search, Darkmode } from "./.quartz/plugins"
import SiteNavigation from "./components/SiteNavigation"

const config = await loadQuartzConfig()
export default config
export const layout = await loadQuartzLayout({ defaults: { header: [SiteNavigation, Search({}), Darkmode()] } })
