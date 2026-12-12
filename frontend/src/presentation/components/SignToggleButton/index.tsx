import type React from "react";
import {toggleSign} from "@/core/scores";
import {cn} from "@/utils";

interface SignToggleButtonProps {
    // Current value of the score input the button belongs to
    value: string;
    // id of that input: it keeps (or gets) the focus, so the keyboard stays open
    inputId: string;
    onToggle: (value: string) => void;
    className?: string;
}

/**
 * The ± button next to score inputs (mobile number keyboards have no minus key).
 * Toggles the minus on and off without taking the focus from the input.
 */
export const SignToggleButton: React.FC<SignToggleButtonProps> = ({value, inputId, onToggle, className}) => {
    const handleClick = () => {
        onToggle(toggleSign(value));
        document.getElementById(inputId)?.focus();
    };

    return (
        <button
            type="button"
            aria-label="Toggle minus"
            aria-controls={inputId}
            aria-pressed={value.startsWith("-")}
            // Keeps the focus (and the mobile keyboard) in the input
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClick}
            className={cn("flex-none flex items-center justify-center border border-line-strong text-fg font-bold aria-pressed:border-bad/60 aria-pressed:text-bad", className)}
        >
            ±
        </button>
    );
};
