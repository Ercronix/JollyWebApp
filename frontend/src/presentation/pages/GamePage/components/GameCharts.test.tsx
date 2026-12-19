import {afterEach, describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import {GameCharts} from "./GameCharts";
import type {Game, Player} from "@/types";

const player = (userId: string, name: string, pointsHistory: number[]): Player => ({
    userId, name, pointsHistory, totalScore: pointsHistory.reduce((a, b) => a + b, 0),
    currentRoundScore: 0, hasSubmitted: false, createdAt: "2026-01-01",
});

const game: Game = {
    id: "g1",
    players: [player("a", "Anna", [10, 20]), player("b", "Bob", [5, 15])],
    currentDealer: "a",
    currentRound: 3,
    createdAt: "2026-01-01T12:00:00.000Z",
    roundEndedAt: ["2026-01-01T12:04:00.000Z", "2026-01-01T12:06:00.000Z"],
    isFinished: false,
    winner: null,
    winCondition: 1000,
};

// Issue #48: the round times sit next to the points history
describe("GameCharts", () => {
    const originalScrollTo = HTMLElement.prototype.scrollTo;
    afterEach(() => {
        HTMLElement.prototype.scrollTo = originalScrollTo;
    });

    it("shows the points history, the round times and the points over time side by side", () => {
        render(<GameCharts game={game}/>);

        expect(screen.getByText("Points History")).toBeTruthy();
        expect(screen.getByText("Round Times")).toBeTruthy();
        expect(screen.getByText("Points Over Time")).toBeTruthy();
        expect(screen.getByRole("button", {name: "Points over time"})).toBeTruthy();
    });

    // Regression: issue #65 a fast swipe on a phone flung past the next chart, since mandatory
    // snapping alone lets momentum skip snap points; each page must stop the scroll
    it("stops a swipe at every page", () => {
        const {container} = render(<GameCharts game={game}/>);
        const pages = Array.from(container.querySelector(".snap-x")!.children);

        expect(pages).toHaveLength(3);
        for (const page of pages) expect(page.classList).toContain("snap-always");
    });

    // Issue #67: the history shows games nobody will finish, whose current round must not keep running
    it("leaves out the current round when not live", () => {
        const {container} = render(<GameCharts game={game} live={false}/>);

        expect(container.querySelectorAll("rect[data-round]")).toHaveLength(2);
        expect(container.querySelector("[data-live]")).toBeNull();
    });

    it("labels the page dots and marks the first as current", () => {
        render(<GameCharts game={game}/>);

        expect(screen.getByRole("button", {name: "Points history"}).getAttribute("aria-current")).toBe("true");
        expect(screen.getByRole("button", {name: "Round times"}).getAttribute("aria-current")).toBeNull();
    });

    it("switches to the round times on clicking its dot", () => {
        const scrollTo = vi.fn();
        HTMLElement.prototype.scrollTo = scrollTo;
        render(<GameCharts game={game}/>);

        fireEvent.click(screen.getByRole("button", {name: "Round times"}));

        expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({left: expect.any(Number)}));
        expect(screen.getByRole("button", {name: "Round times"}).getAttribute("aria-current")).toBe("true");
    });

    // Regression: the smooth scroll after a dot click passed the halfway point late, so the
    // active dot jumped back to the first page before settling on the second
    it("keeps the clicked dot current while the panel scrolls to it", () => {
        HTMLElement.prototype.scrollTo = vi.fn();
        const {container} = render(<GameCharts game={game}/>);
        const scroller = container.querySelector(".snap-x") as HTMLElement;
        Object.defineProperty(scroller, "clientWidth", {value: 390});
        const roundTimes = screen.getByRole("button", {name: "Round times"});

        fireEvent.click(roundTimes);
        scroller.scrollLeft = 100;
        fireEvent.scroll(scroller);

        expect(roundTimes.getAttribute("aria-current")).toBe("true");
    });

    it("follows the swipe again once the scroll has ended", () => {
        HTMLElement.prototype.scrollTo = vi.fn();
        const {container} = render(<GameCharts game={game}/>);
        const scroller = container.querySelector(".snap-x") as HTMLElement;
        Object.defineProperty(scroller, "clientWidth", {value: 390});

        fireEvent.click(screen.getByRole("button", {name: "Round times"}));
        // The second page starts one page plus the gap in
        scroller.scrollLeft = 390 + parseFloat(scroller.style.columnGap);
        fireEvent(scroller, new Event("scrollend"));
        scroller.scrollLeft = 0;
        fireEvent.scroll(scroller);

        expect(screen.getByRole("button", {name: "Points history"}).getAttribute("aria-current")).toBe("true");
    });

    // Browsers without scrollend (older iOS Safari) must not leave the dots stuck after a click
    it("follows the swipe again once the panel reaches the clicked page", () => {
        HTMLElement.prototype.scrollTo = vi.fn();
        const {container} = render(<GameCharts game={game}/>);
        const scroller = container.querySelector(".snap-x") as HTMLElement;
        Object.defineProperty(scroller, "clientWidth", {value: 390});

        fireEvent.click(screen.getByRole("button", {name: "Round times"}));
        // The second page starts one page plus the gap in
        scroller.scrollLeft = 390 + parseFloat(scroller.style.columnGap);
        fireEvent.scroll(scroller);
        scroller.scrollLeft = 0;
        fireEvent.scroll(scroller);

        expect(screen.getByRole("button", {name: "Points history"}).getAttribute("aria-current")).toBe("true");
    });

    it("still follows the swipe after clicking the current page's dot", () => {
        HTMLElement.prototype.scrollTo = vi.fn();
        const {container} = render(<GameCharts game={game}/>);
        const scroller = container.querySelector(".snap-x") as HTMLElement;
        Object.defineProperty(scroller, "clientWidth", {value: 390});

        fireEvent.click(screen.getByRole("button", {name: "Points history"}));
        scroller.scrollLeft = 300;
        fireEvent.scroll(scroller);

        expect(screen.getByRole("button", {name: "Round times"}).getAttribute("aria-current")).toBe("true");
    });

    // Regression: issue #92 while swiping, two charts touched with no gap between them
    it("keeps a gap between the pages and scrolls past it on clicking a dot", () => {
        const scrollTo = vi.fn();
        HTMLElement.prototype.scrollTo = scrollTo;
        const {container} = render(<GameCharts game={game}/>);
        const scroller = container.querySelector(".snap-x") as HTMLElement;
        Object.defineProperty(scroller, "clientWidth", {value: 390});
        const gap = parseFloat(scroller.style.columnGap);

        expect(gap).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole("button", {name: "Points over time"}));

        expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({left: 2 * (390 + gap)}));
    });

    it("finds the page from the scroll position with the gap", () => {
        HTMLElement.prototype.scrollTo = vi.fn();
        const {container} = render(<GameCharts game={game}/>);
        const scroller = container.querySelector(".snap-x") as HTMLElement;
        Object.defineProperty(scroller, "clientWidth", {value: 390});
        const gap = parseFloat(scroller.style.columnGap);

        scroller.scrollLeft = 2 * (390 + gap);
        fireEvent.scroll(scroller);

        expect(screen.getByRole("button", {name: "Points over time"}).getAttribute("aria-current")).toBe("true");
    });
});
