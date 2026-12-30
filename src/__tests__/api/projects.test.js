const h = require("./helpers");

const { app, request } = h;

describe("/api/v1/projects", () => {
  let token;
  beforeAll(h.connect);
  afterAll(h.disconnect);
  beforeEach(async () => {
    await h.clearDb();
    ({ accessToken: token } = await h.registerUser());
  });

  const create = (body = { name: "Phoenix", description: "Rebuild" }) =>
    request(app).post("/api/v1/projects").set(h.bearer(token)).send(body);

  test("POST creates a project", async () => {
    const res = await create({ name: "Phoenix", description: "Rebuild", scope: ["api"] });
    expect(res.status).toBe(201);
    expect(res.body.project.name).toBe("Phoenix");
    expect(res.body.project.status).toBe("pending");
    expect(res.body.project.scope).toEqual(["api"]);
  });

  test("POST requires name and description", async () => {
    const res = await create({ name: "only name" });
    expect(res.status).toBe(400);
  });

  test("GET lists projects", async () => {
    await create();
    const res = await request(app).get("/api/v1/projects").set(h.bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.projects).toHaveLength(1);
  });

  test("GET /:id returns details, 404 when missing", async () => {
    const { body } = await create();
    const ok = await request(app)
      .get(`/api/v1/projects/${body.project._id}`)
      .set(h.bearer(token));
    expect(ok.status).toBe(200);
    expect(ok.body.project.name).toBe("Phoenix");

    const missing = await request(app)
      .get("/api/v1/projects/000000000000000000000000")
      .set(h.bearer(token));
    expect(missing.status).toBe(404);
  });

  test("PATCH /:id updates; invalid status is rejected", async () => {
    const { body } = await create();
    const url = `/api/v1/projects/${body.project._id}`;
    const ok = await request(app).patch(url).set(h.bearer(token)).send({ status: "in-progress" });
    expect(ok.status).toBe(200);
    expect(ok.body.project.status).toBe("in-progress");

    const bad = await request(app).patch(url).set(h.bearer(token)).send({ status: "nope" });
    expect(bad.status).toBeGreaterThanOrEqual(400);
  });

  test("DELETE /:id removes the project", async () => {
    const { body } = await create();
    const url = `/api/v1/projects/${body.project._id}`;
    const res = await request(app).delete(url).set(h.bearer(token));
    expect(res.status).toBe(200);
    const again = await request(app).get(url).set(h.bearer(token));
    expect(again.status).toBe(404);
  });
});
