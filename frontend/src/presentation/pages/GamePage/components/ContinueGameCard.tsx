import React, {useState} from "react";
import {Button} from "@/presentation/components/Button";
import {Input} from "@/presentation/components/input";
import {MAX_WIN_CONDITION, validateRaisedWinCondition} from "@/core/scores";

interface ContinueGameCardProps {
    topScore: number;
    isPending: boolean;
    onContinue: (winCondition: number) => Promise<void> | void;
    onError: (message: string) => void;
}

const STEP = 500;

/**
 * The next round number of STEP above the top score, e.g. 1500 for 1045
 */
function suggestedWinCondition(topScore: number): number {
    return Math.min(MAX_WIN_CONDITION, (Math.floor(topScore / STEP) + 1) * STEP);
}

/**
 * After a win: raise the win condition beyond everyone's score to keep playing (issue #89)
 */
export const ContinueGameCard: React.FC<ContinueGameCardProps> = ({topScore, isPending, onContinue, onError}) => {
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState("");

    const open = () => {
        setValue(String(suggestedWinCondition(topScore)));
        setEditing(true);
    };

    const submit = async () => {
        const winCondition = Number(value);
        const error = validateRaisedWinCondition(winCondition, topScore);
        if (error) {
            onError(error);
            return;
        }
        await onContinue(winCondition);
    };

    if (!editing) {
        return (
            <button
                type="button"
                onClick={open}
                className="w-full min-h-12 flex items-center justify-between gap-3 px-4 rounded-xl bg-surface border border-line hover:border-accent/45 text-left text-fg text-[15px] font-semibold transition-colors"
            >
                <span>Keep playing</span>
                <span className="text-sm font-medium text-fg-muted">Raise the win condition</span>
            </button>
        );
    }

    return (
        <form
            className="p-3 rounded-xl bg-surface border border-accent/30 space-y-2"
            onSubmit={(e) => {
                e.preventDefault();
                void submit();
            }}
        >
            <label htmlFor="raise-win-condition" className="block text-fg text-sm font-semibold">
                New win condition
                <span className="block text-xs font-medium text-fg-muted">
                    Above the top score of {topScore}. The game continues with the next round.
                </span>
            </label>
            <div className="flex items-center gap-2">
                <Input
                    id="raise-win-condition"
                    type="number"
                    inputMode="numeric"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    // No min/max/step: the browser would block the form silently, validateRaisedWinCondition explains instead
                    className="flex-1 min-w-0 h-12 text-center font-extrabold"
                />
                <Button type="button" size="md" colorscheme="subtle" variant="outline" className="h-12"
                        onClick={() => setEditing(false)}>Cancel</Button>
                <Button type="submit" size="md" colorscheme="accent" variant="solid" className="h-12"
                        disabled={isPending}>Continue</Button>
            </div>
        </form>
    );
};
