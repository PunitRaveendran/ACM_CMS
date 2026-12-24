import { Moon, Sun } from "lucide-react";
import { useTheme } from "../theme";

export default function ThemeToggle({
  className = "",
}: {
  labels?: boolean;
  className?: string;
}) {
  const [theme, toggle] = useTheme();
  const isDark = theme === "dark";

  return (
    <div className={`flex items-center justify-between gap-2 px-1 text-xs text-secondary ${className}`}>
      <span className={!isDark ? "font-semibold text-bone" : "text-secondary"}>Light</span>
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label="Toggle theme"
        onClick={toggle}
        className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border border-hairline bg-surface p-0.5 transition-colors duration-200"
      >
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-full bg-[#0A84FF] text-white transition-transform duration-200 ${
            isDark ? "translate-x-5" : "translate-x-0"
          }`}
        >
          {isDark ? <Moon size={11} /> : <Sun size={11} />}
        </span>
      </button>
      <span className={isDark ? "font-semibold text-bone" : "text-secondary"}>Dark</span>
    </div>
  );
}
