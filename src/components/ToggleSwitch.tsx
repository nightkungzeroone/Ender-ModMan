interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  tone?: "ember" | "arcane" | "blood";
  size?: "sm" | "md";
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
  tone = "ember",
  size = "md",
}: ToggleSwitchProps) {
  const trackOn =
    tone === "arcane"
      ? "bg-arcane-500 border-arcane-400/70"
      : tone === "blood"
        ? "bg-blood-500 border-blood-400/70"
        : "bg-ember-500 border-ember-400/70";
  const trackSize = size === "sm" ? "h-5 w-9" : "h-6 w-11";
  const thumbSize = size === "sm" ? "size-3.5" : "size-4";
  const thumbShift =
    size === "sm"
      ? checked
        ? "translate-x-4"
        : "translate-x-0.5"
      : checked
        ? "translate-x-5"
        : "translate-x-0.5";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex shrink-0 cursor-pointer items-center rounded-full border transition-colors ${trackSize} ${
        checked ? trackOn : "border-ink-600 bg-ink-800 hover:border-ink-500"
      } ${disabled ? "cursor-not-allowed opacity-45" : ""}`}
    >
      <span
        className={`pointer-events-none block rounded-full shadow transition-transform ${thumbSize} ${thumbShift} ${
          checked ? "bg-ink-950" : "bg-ink-300"
        }`}
      />
    </button>
  );
}
