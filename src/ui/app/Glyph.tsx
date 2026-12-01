import { BowlFoodIcon, CloudFogIcon, CloudRainIcon, DropIcon, FanIcon, ListChecksIcon, MoonStarsIcon } from "@phosphor-icons/react/dist/ssr";
import type { ComponentType } from "react";

type IconProps = { weight?: "fill"; size?: number };
// One icon in a soft tinted circle, the way Xenia marks its rows.
export function Glyph({ icon: Icon, tone = "plain" }: { icon: ComponentType<IconProps>; tone?: "plain" | "warm" }) {
  return <span className={`ap-glyph ap-glyph-${tone}`} aria-hidden="true"><Icon weight="fill" size={18} /></span>;
}

const JOB_ICONS: Record<string, ComponentType<IconProps>> = { water: DropIcon, ventilation: FanIcon, misting: CloudFogIcon, "feeding-plan": BowlFoodIcon };
// The icon for a job, by its template; the farmer's own jobs get rain or a moon for those warnings, else a checklist.
export function jobIcon(templateId?: string | null, when?: string | null) {
  return (templateId && JOB_ICONS[templateId]) || (when === "rain" ? CloudRainIcon : when === "cold" ? MoonStarsIcon : ListChecksIcon);
}
