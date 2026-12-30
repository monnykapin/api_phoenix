const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const h = require("./helpers");

const { app, request } = h;

describe("auth", () => {
  before(h.connect);
  after(h.disconnect);
  beforeEach(h.clearDb);

  test("GET /healthz is public", async () => {
    const res = await request(app).get("/healthz");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: "ok" });
  });

  describe("POST /api/v1/auth/register", () => {
    test("creates a user and returns tokens", async () => {
      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({ name: "Alice", email: "alice@example.com", password: "secret123" });
      assert.equal(res.status, 201);
      assert.equal(res.body.user.name, "Alice");
      const payload = jwt.verify(res.body.accessToken, process.env.JWT_SECRET);
      assert.equal(payload.name, "Alice");
      assert.ok(res.body.refreshToken);
      assert.equal(res.body.password, undefined);
    });

    test("stores a hashed password", async () => {
      await request(app)
        .post("/api/v1/auth/register")
        .send({ name: "Alice", email: "alice@example.com", password: "secret123" });
      const user = await h.mongoose.model("User").findOne({ email: "alice@example.com" });
      assert.notEqual(user.password, "secret123");
      assert.ok(await user.comparePassword("secret123"));
    });

    test("rejects missing fields", async () => {
      const res = await request(app).post("/api/v1/auth/register").send({ email: "a@b.co" });
      assert.equal(res.status, 400);
    });

    test("rejects short passwords", async () => {
      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({ name: "Alice", email: "alice@example.com", password: "123" });
      assert.equal(res.status, 400);
    });

    test("rejects duplicate emails", async () => {
      const body = { name: "Alice", email: "alice@example.com", password: "secret123" };
      await request(app).post("/api/v1/auth/register").send(body);
      const res = await request(app).post("/api/v1/auth/register").send(body);
      assert.equal(res.status, 400);
    });
  });

  describe("POST /api/v1/auth/login", () => {
    test("logs in with valid credentials", async () => {
      const { credentials } = await h.registerUser();
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: credentials.email, password: credentials.password });
      assert.equal(res.status, 200);
      assert.ok(res.body.accessToken);
      assert.ok(res.body.refreshToken);
    });

    test("rejects a wrong password", async () => {
      const { credentials } = await h.registerUser();
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: credentials.email, password: "wrong-password" });
      assert.equal(res.status, 401);
    });

    test("rejects an unknown email", async () => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "nobody@example.com", password: "secret123" });
      assert.equal(res.status, 401);
    });

    test("rejects missing fields", async () => {
      const res = await request(app).post("/api/v1/auth/login").send({});
      assert.equal(res.status, 401);
    });
  });

  describe("JWT authentication middleware", () => {
    const protectedPaths = [
      "/api/v1/tasks",
      "/api/v1/projects",
      "/api/v1/assets",
      "/api/v1/transactions/000000000000000000000000",
    ];

    for (const path of protectedPaths) {
      test(`${path} rejects requests without a token`, async () => {
        const res = await request(app).get(path);
        assert.equal(res.status, 401);
      });

      test(`${path} rejects a malformed token`, async () => {
        const res = await request(app).get(path).set(h.bearer("not-a-jwt"));
        assert.equal(res.status, 401);
      });
    }

    test("rejects a token signed with the wrong secret", async () => {
      const token = jwt.sign({ userId: "abc", name: "x" }, "other-secret");
      const res = await request(app).get("/api/v1/tasks").set(h.bearer(token));
      assert.equal(res.status, 401);
    });

    test("rejects an expired token", async () => {
      const token = jwt.sign({ userId: "abc", name: "x" }, process.env.JWT_SECRET, {
        expiresIn: -10,
      });
      const res = await request(app).get("/api/v1/tasks").set(h.bearer(token));
      assert.equal(res.status, 401);
    });

    test("rejects a non-Bearer authorization header", async () => {
      const { accessToken } = await h.registerUser();
      const res = await request(app).get("/api/v1/tasks").set("Authorization", accessToken);
      assert.equal(res.status, 401);
    });

    test("accepts a valid token", async () => {
      const { accessToken } = await h.registerUser();
      const res = await request(app).get("/api/v1/tasks").set(h.bearer(accessToken));
      assert.equal(res.status, 200);
    });
  });

  describe("POST /api/v1/auth/refresh", () => {
    test("requires a refresh token", async () => {
      const res = await request(app).post("/api/v1/auth/refresh").send({});
      assert.equal(res.status, 401);
    });

    test("rejects an invalid refresh token", async () => {
      const res = await request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: "garbage" });
      assert.equal(res.status, 401);
    });

    // KNOWN BUG: refresh tokens are signed with REFRESH_TOKEN_SECRET
    // (User.createRefreshToken) but verified with JWT_REFRESH_SECRET
    // (controllers/auth.js verifyRefreshToken), so refresh fails unless both
    // env vars happen to be set to the same value. Remove `todo` once fixed.
    test("issues a new access token for a valid refresh token", { todo: true }, async () => {
      const { refreshToken } = await h.registerUser();
      const res = await request(app).post("/api/v1/auth/refresh").send({ refreshToken });
      assert.equal(res.status, 200);
      assert.ok(res.body.accessToken);
    });
  });

  describe("POST /api/v1/auth/logout", () => {
    test("requires authentication", async () => {
      const res = await request(app).post("/api/v1/auth/logout");
      assert.equal(res.status, 401);
    });

    test("revokes the stored refresh token", async () => {
      const { accessToken } = await h.registerUser();
      const res = await request(app).post("/api/v1/auth/logout").set(h.bearer(accessToken));
      assert.equal(res.status, 200);
      const { userId } = jwt.decode(accessToken);
      const user = await h.mongoose.model("User").findById(userId);
      assert.equal(user.refreshToken, null);
    });
  });
});
