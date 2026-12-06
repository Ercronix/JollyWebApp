import React from "react";

interface SwitchProps {
    label: string;
    // Shown instead of the label, which then only names the switch for screen readers and the tooltip
    icon?: React.ReactNode;
    checked: boolean;
    onChange: (checked: boolean) => void;
    className?: string;
}

/**
 * An on/off slider with a label or icon, which is part of the touch target.
 */
export const Switch: React.FC<SwitchProps> = ({label, icon, checked, onChange, className = ""}) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        title={icon ? label : undefined}
        onClick={() => onChange(!checked)}
        className={`min-h-11 flex items-center gap-2.5 text-sm font-bold transition-colors cursor-pointer ${
            checked ? "text-accent" : "text-fg-muted hover:text-fg"
        } ${className}`}
    >
        {icon ?? label}
        <span
            aria-hidden="true"
            className={`w-10 h-6 flex-none p-[3px] rounded-full border transition-colors duration-200 ${
                checked ? "bg-accent border-accent" : "bg-surface-2 border-line-strong"
            }`}
        >
            <span
                className={`block w-4 h-4 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.4)] transition-[translate,background-color] duration-200 ease-out ${
                    checked ? "translate-x-4 bg-accent-ink" : "translate-x-0 bg-fg-muted"
                }`}
            />
        </span>
    </button>
);
