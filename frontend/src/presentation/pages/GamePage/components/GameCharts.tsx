import React, {useRef, useState} from "react";
import type {Game} from "@/types";
import {roundDurations} from "@/core/roundTimes";
import {useElapsedTime} from "@/core/hooks/useElapsedTime";
import {PlayerPointsChart} from "@/presentation/components/PlayerPointsChart";
import {RoundTimesChart} from "@/presentation/components/RoundTimesChart";
import {PointsOverTimeChart} from "@/presentation/components/PointsOverTimeChart";

const PAGES = ["Points history", "Round times", "Points over time"];
// The space between two pages, so their cards don't touch while swiping
const GAP = 16;

/**
 * The points history, the round times and the points over time as pages you swipe between.
 * Unless live (by default while the game runs), the current round is left out instead of timed.
 */
// How far apart the pages start: one page plus the gap
const stride = (el: HTMLElement) => el.clientWidth + GAP;

export const GameCharts: React.FC<{ game: Game; live?: boolean }> = ({game, live = !game.isFinished}) => {
    const scroller = useRef<HTMLDivElement>(null);
    const [page, setPage] = useState(0);
    // Set while a dot click scrolls the panel, so passing the halfway point late doesn't move the dot back
    const scrollingTo = useRef<number | null>(null);

    // Ticks every second, so the current round's bar grows
    const lastRoundEnd = game.roundEndedAt?.at(-1) ?? game.createdAt;
    const liveMs = useElapsedTime(live ? lastRoundEnd : undefined);
    const timed = roundDurations(game, new Date(lastRoundEnd).getTime() + (liveMs ?? 0));
    const durations = timed && !live ? {...timed, liveMs: null} : timed;

    const goTo = (index: number) => {
        const el = scroller.current;
        // Already there: nothing will scroll, so nothing would end the lock
        if (el && Math.abs(el.scrollLeft - index * stride(el)) >= 1) scrollingTo.current = index;
        el?.scrollTo({left: index * stride(el), behavior: "smooth"});
        setPage(index);
    };

    const pageFromScroll = () => {
        const el = scroller.current;
        if (el && el.clientWidth) setPage(Math.round(el.scrollLeft / stride(el)));
    };

    const onScroll = () => {
        const el = scroller.current;
        // Without scrollend (older Safari), reaching the clicked page ends the click's scroll
        if (el && scrollingTo.current !== null && Math.abs(el.scrollLeft - scrollingTo.current * stride(el)) < 1) {
            scrollingTo.current = null;
            return;
        }
        if (scrollingTo.current === null) pageFromScroll();
    };

    const onScrollEnd = () => {
        scrollingTo.current = null;
        pageFromScroll();
    };

    return (
        <section aria-label="Charts">
            <div ref={scroller}
                 onScroll={onScroll}
                 onScrollEnd={onScrollEnd}
                 style={{columnGap: GAP}}
                 className="flex overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div className="flex w-full shrink-0 snap-start snap-always">
                    <PlayerPointsChart players={game.players} currentRound={game.currentRound}
                                       roundDurations={durations?.rounds}/>
                </div>
                <div className="flex w-full shrink-0 snap-start snap-always">
                    <RoundTimesChart durations={durations}/>
                </div>
                <div className="flex w-full shrink-0 snap-start snap-always">
                    <PointsOverTimeChart players={game.players} durations={durations}/>
                </div>
            </div>

            <div className="flex justify-center">
                {PAGES.map((label, index) => (
                    <button key={label}
                            type="button"
                            aria-label={label}
                            aria-current={page === index ? "true" : undefined}
                            onClick={() => goTo(index)}
                            className="flex items-center justify-center w-11 h-11">
                        <span aria-hidden="true"
                              className={`block w-2 h-2 rounded-full ${page === index ? "bg-accent" : "bg-line"}`}/>
                    </button>
                ))}
            </div>
        </section>
    );
};
