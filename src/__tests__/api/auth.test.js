const jwt = require("jsonwebtoken");
const h = require("./helpers");

const { app, request } = h;

describe("auth", () => {
  beforeAll(h.connect);
  afterAll(h.disconnect);
  beforeEach(h.clearDb);

  test("GET /healthz is public", async () => {
    const res = await request(app).get("/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  describe("POST /api/v1/auth/register", () => {
    test("creates a user and returns tokens", async () => {
      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({ name: "Alice", email: "alice@example.com", password: "secret123" });
      expect(res.status).toBe(201);
      expect(res.body.user.name).toBe("Alice");
      const payload = jwt.verify(res.body.accessToken, process.env.JWT_SECRET);
      expect(payload.name).toBe("Alice");
      expect(res.body.refreshToken).toBeTruthy();
      expect(res.body.password).toBeUndefined();
    });

    test("stores a hashed password", async () => {
      await request(app)
        .post("/api/v1/auth/register")
        .send({ name: "Alice", email: "alice@example.com", password: "secret123" });
      const user = await h.mongoose.model("User").findOne({ email: "alice@example.com" });
      expect(user.password).not.toBe("secret123");
      expect(await user.comparePassword("secret123")).toBe(true);
    });

    test("ignores role/balance supplied by the client", async () => {
      await request(app).post("/api/v1/auth/register").send({
        name: "Mallory",
        email: "m@example.com",
        password: "secret123",
        role: "admin",
        balance: 1000000,
      });
      const user = await h.mongoose.model("User").findOne({ email: "m@example.com" });
      expect(user.role).not.toBe("admin");
      expect(user.balance).toBe(0);
    });

    test("rejects missing fields", async () => {
      const res = await request(app).post("/api/v1/auth/register").send({ email: "a@b.co" });
      expect(res.status).toBe(400);
    });

    test("rejects short passwords", async () => {
      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({ name: "Alice", email: "alice@example.com", password: "123" });
      expect(res.status).toBe(400);
    });

    test("rejects duplicate emails", async () => {
      const body = { name: "Alice", email: "alice@example.com", password: "secret123" };
      await request(app).post("/api/v1/auth/register").send(body);
      const res = await request(app).post("/api/v1/auth/register").send(body);
      expect(res.status).toBe(400);
    });
  });

  describe("POST /api/v1/auth/login", () => {
    test("logs in with valid credentials", async () => {
      const { credentials } = await h.registerUser();
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: credentials.email, password: credentials.password });
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeTruthy();
      expect(res.body.refreshToken).toBeTruthy();
    });

    test("rejects a wrong password", async () => {
      const { credentials } = await h.registerUser();
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: credentials.email, password: "wrong-password" });
      expect(res.status).toBe(401);
    });

    test("rejects an unknown email", async () => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "nobody@example.com", password: "secret123" });
      expect(res.status).toBe(401);
    });

    test("rejects missing fields", async () => {
      const res = await request(app).post("/api/v1/auth/login").send({});
      expect(res.status).toBe(401);
    });
  });

  describe("JWT authentication middleware", () => {
    const protectedPaths = [
      "/api/v1/tasks",
      "/api/v1/projects",
      "/api/v1/assets",
      "/api/v1/transactions/000000000000000000000000",
    ];

    test.each(protectedPaths)("%s rejects requests without a token", async (path) => {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
    });

    test.each(protectedPaths)("%s rejects a malformed token", async (path) => {
      const res = await request(app).get(path).set(h.bearer("not-a-jwt"));
      expect(res.status).toBe(401);
    });

    test("rejects a token signed with the wrong secret", async () => {
      const token = jwt.sign({ userId: "abc", name: "x" }, "other-secret");
      const res = await request(app).get("/api/v1/tasks").set(h.bearer(token));
      expect(res.status).toBe(401);
    });

    test("rejects an expired token", async () => {
      const token = jwt.sign({ userId: "abc", name: "x" }, process.env.JWT_SECRET, {
        expiresIn: -10,
      });
      const res = await request(app).get("/api/v1/tasks").set(h.bearer(token));
      expect(res.status).toBe(401);
    });

    test("rejects a non-Bearer authorization header", async () => {
      const { accessToken } = await h.registerUser();
      const res = await request(app).get("/api/v1/tasks").set("Authorization", accessToken);
      expect(res.status).toBe(401);
    });

    test("accepts a valid token", async () => {
      const { accessToken } = await h.registerUser();
      const res = await request(app).get("/api/v1/tasks").set(h.bearer(accessToken));
      expect(res.status).toBe(200);
    });
  });

  describe("POST /api/v1/auth/refresh", () => {
    test("requires a refresh token", async () => {
      const res = await request(app).post("/api/v1/auth/refresh").send({});
      expect(res.status).toBe(401);
    });

    test("rejects an invalid refresh token", async () => {
      const res = await request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: "garbage" });
      expect(res.status).toBe(401);
    });

    test("issues a new access token for a valid refresh token", async () => {
      const { refreshToken } = await h.registerUser();
      const res = await request(app).post("/api/v1/auth/refresh").send({ refreshToken });
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeTruthy();
    });

    test("rejects a refresh token revoked by logout", async () => {
      const { accessToken, refreshToken } = await h.registerUser();
      await request(app).post("/api/v1/auth/logout").set(h.bearer(accessToken));
      const res = await request(app).post("/api/v1/auth/refresh").send({ refreshToken });
      expect(res.status).toBe(401);
    });
  });

  describe("POST /api/v1/auth/logout", () => {
    test("requires authentication", async () => {
      const res = await request(app).post("/api/v1/auth/logout");
      expect(res.status).toBe(401);
    });

    test("revokes the stored refresh token", async () => {
      const { accessToken } = await h.registerUser();
      const res = await request(app).post("/api/v1/auth/logout").set(h.bearer(accessToken));
      expect(res.status).toBe(200);
      const { userId } = jwt.decode(accessToken);
      const user = await h.mongoose.model("User").findById(userId);
      expect(user.refreshToken).toBeNull();
    });
  });
});
