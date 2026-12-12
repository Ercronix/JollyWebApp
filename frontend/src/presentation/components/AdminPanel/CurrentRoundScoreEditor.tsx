import React, {useState} from "react";
import {Button} from "@/presentation/components/Button";
import {Input} from "@/presentation/components/input";
import type {Player} from "@/types";
import {isScoreInput, parseScore, toggleSign, validateScore} from "@/core/scores";
import {useToast} from "@/presentation/components/Toast/useToast";

interface CurrentRoundScoreEditorProps {
    player: Player;
    onSave: (score: number) => void;
    onCancel: () => void;
}

/**
 * Inline editor for correcting a score the player already submitted this round (admin mode)
 */
export const CurrentRoundScoreEditor: React.FC<CurrentRoundScoreEditorProps> = ({player, onSave, onCancel}) => {
    const toast = useToast();
    const [value, setValue] = useState(String(player.currentRoundScore));

    const handleChange = (next: string) => {
        if (isScoreInput(next)) setValue(next);
    };

    const handleSave = () => {
        const error = validateScore(parseScore(value));
        if (error) {
            toast.error(error);
            return;
        }
        onSave(parseScore(value));
    };

    return (
        <div className="flex items-center gap-2 pb-1.5 pt-1">
            <Input
                type="text"
                value={value}
                onChange={(e) => handleChange(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter") handleSave();
                    if (e.key === "Escape") onCancel();
                }}
                inputMode="numeric"
                enterKeyHint="done"
                autoFocus
                aria-label={`Corrected score for ${player.name}`}
                className="flex-1 min-w-0 h-11 text-center"
            />
            <button
                type="button"
                aria-label="Toggle minus"
                onClick={() => handleChange(toggleSign(value))}
                className="w-11 h-11 flex-none rounded-xl border border-line-strong text-fg text-xl font-bold"
            >
                ±
            </button>
            <Button size="sm" colorscheme="subtle" variant="outline" className="h-11"
                    onClick={onCancel} aria-label={`Cancel editing ${player.name}'s score`}>
                Cancel
            </Button>
            <Button size="sm" colorscheme="accent" variant="solid" className="h-11"
                    onClick={handleSave} disabled={!value}
                    aria-label={`Save corrected score for ${player.name}`}>
                Save
            </Button>
        </div>
    );
};
