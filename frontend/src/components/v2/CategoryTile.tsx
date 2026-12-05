import { colorHex, colorSoft } from "../../lib/v2/colors";
import { iconFor } from "../../lib/v2/icons";

/** A category's icon on its soft colour tile. */
export default function CategoryTile({ icon, color, size = 44 }: { icon: string; color: string; size?: number }) {
  const Icon = iconFor(icon);
  return (
    <span
      className="grid shrink-0 place-items-center rounded-[30%]"
      style={{ width: size, height: size, background: colorSoft(color), color: colorHex(color) }}
    >
      <Icon size={Math.round(size * 0.5)} strokeWidth={2.1} />
    </span>
  );
}
