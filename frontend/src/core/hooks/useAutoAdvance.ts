import {useEffect, useRef} from "react";
import {useStoredFlag} from "./useStoredFlag";

type Options = {
    enabled: boolean;
    /** True once every player has submitted for the round */
    ready: boolean;
    onAdvance: () => void;
    delayMs?: number;
};

/**
 * Calls onAdvance once `ready` has stayed true for delayMs while enabled.
 * The pending call is cancelled if the round stops being ready (e.g. a reset).
 */
export function useAutoAdvance({enabled, ready, onAdvance, delayMs = 1500}: Options) {
    // Read the latest callback without restarting the timer when its identity changes
    const onAdvanceRef = useRef(onAdvance);
    useEffect(() => {
        onAdvanceRef.current = onAdvance;
    }, [onAdvance]);

    useEffect(() => {
        if (!enabled || !ready) return;
        const timer = setTimeout(() => onAdvanceRef.current(), delayMs);
        return () => clearTimeout(timer);
    }, [enabled, ready, delayMs]);
}

/**
 * The player's auto-advance choice for a game, remembered per game. On until turned off.
 */
export function useAutoAdvanceSetting(gameId: string | undefined) {
    return useStoredFlag(`autoAdvance:${gameId}`, true);
}

/**
 * Whether rounds advance on their own. Never in admin mode: the admin enters the scores and
 * may still correct them once everyone has submitted, so they start the next round manually.
 */
export function isAutoAdvanceActive({setting, isAdminMode}: {setting: boolean; isAdminMode: boolean}) {
    return setting && !isAdminMode;
}
