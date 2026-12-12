import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {ApiClient, ApiError} from "./client";
import {UserModel} from "@/core/models/UserModel";

const user = {id: "1", username: "Tim", fullTag: "Tim#4523", createdAt: "2026-01-01"};

function mockFetch(status: number, body: unknown = {}) {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), {status}));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

let assign: ReturnType<typeof vi.fn>;

beforeEach(() => {
    assign = vi.fn();
    vi.stubGlobal("location", {...window.location, pathname: "/lobby", assign});
    UserModel.getInstance().setUser(user);
});

afterEach(() => {
    vi.unstubAllGlobals();
    UserModel.getInstance().clearUser();
    localStorage.clear();
    ApiClient.setSessionId("");
});

describe("ApiClient.request", () => {
    it("sends cookies and the session header", async () => {
        const fetchMock = mockFetch(200, user);
        ApiClient.setSessionId("abc");

        await ApiClient.getCurrentUser();

        const [, init] = fetchMock.mock.calls[0];
        expect(init.credentials).toBe("include");
        expect(init.headers["x-session-id"]).toBe("abc");
    });

    it("throws the server's error message", async () => {
        mockFetch(400, {message: "Score must be divisible by 5"});

        await expect(ApiClient.submitScore("g", 7)).rejects.toThrow("Score must be divisible by 5");
    });

    it("falls back to the HTTP status when the error body is not JSON", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Not Found</html>", {status: 404})));

        await expect(ApiClient.getCurrentUser()).rejects.toMatchObject({message: "HTTP 404", status: 404});
    });

    it("throws an ApiError carrying the status", async () => {
        mockFetch(403, {message: "nope"});

        const error = await ApiClient.login("Tim#1").catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({status: 403, message: "nope"});
    });

    it("expires the local session and redirects to login on 401", async () => {
        mockFetch(401, {message: "Not authenticated"});

        await expect(ApiClient.listLobbies()).rejects.toThrow("Not authenticated");

        expect(UserModel.getInstance().getCurrentUser()).toBeNull();
        expect(UserModel.getInstance().getLastFullTag()).toBe("Tim#4523");
        expect(assign).toHaveBeenCalledWith("/");
    });

    it("does not log out on 401 from the login endpoints (wrong password)", async () => {
        mockFetch(401, {message: "Invalid username or password"});

        await expect(ApiClient.login("Tim", "wrong")).rejects.toThrow("Invalid username or password");

        expect(UserModel.getInstance().getCurrentUser()).toEqual(user);
        expect(assign).not.toHaveBeenCalled();
    });

    it("posts the password to /users/secure", async () => {
        const fetchMock = mockFetch(200, {...user, hasPassword: true});

        await expect(ApiClient.secureAccount("secret1")).resolves.toMatchObject({hasPassword: true});

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toMatch(/\/users\/secure$/);
        expect(init.method).toBe("POST");
        expect(JSON.parse(init.body)).toEqual({password: "secret1"});
    });

    it("posts admin history edits with the target player", async () => {
        const fetchMock = mockFetch(200, {});

        await ApiClient.updateHistoryScoreForPlayer("g1", "p2", 1, 50);

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toMatch(/\/api\/games\/g1\/updateHistoryScoreForPlayer$/);
        expect(init.method).toBe("POST");
        expect(JSON.parse(init.body)).toEqual({playerId: "p2", roundIndex: 1, newScore: 50});
    });

    // Issue #88: continue an unfinished game from the history
    it("posts a resume request for the lobby", async () => {
        const fetchMock = mockFetch(200, {lobby: {id: "l1", gameId: "g1"}, playerId: "1"});

        const result = await ApiClient.resumeLobby("l1");

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toMatch(/\/api\/lobbies\/l1\/resume$/);
        expect(init.method).toBe("POST");
        expect(result.lobby.gameId).toBe("g1");
    });

    it("returns an empty object for 204 responses", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, {status: 204})));

        await expect(ApiClient.leaveLobby("l")).resolves.toEqual({});
    });
});
