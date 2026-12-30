const h = require("./helpers");

const { app, request } = h;

describe("/api/v1/tasks", () => {
  let token;
  beforeAll(h.connect);
  afterAll(h.disconnect);
  beforeEach(async () => {
    await h.clearDb();
    ({ accessToken: token } = await h.registerUser());
  });

  const create = (body = { name: "Write tests" }, t = token) =>
    request(app).post("/api/v1/tasks").set(h.bearer(t)).send(body);

  test("POST creates a task owned by the caller with defaults", async () => {
    const res = await create({ name: "Write tests" });
    expect(res.status).toBe(201);
    expect(res.body.task.name).toBe("Write tests");
    expect(res.body.task.completed).toBe(false);
    expect(res.body.task.status).toBe("pending");
    expect(res.body.task.createdBy).toBeTruthy();
  });

  test("POST rejects an invalid status", async () => {
    const res = await create({ name: "x", status: "bogus" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });

  test("GET lists only the caller's tasks by default", async () => {
    const other = await h.registerUser();
    await create({ name: "mine" });
    await create({ name: "theirs" }, other.accessToken);

    const res = await request(app).get("/api/v1/tasks").set(h.bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.tasks.map((t) => t.name)).toEqual(["mine"]);

    const all = await request(app).get("/api/v1/tasks?all=true").set(h.bearer(token));
    expect(all.body.tasks).toHaveLength(2);
  });

  test("GET filters by completed and supports limit/offset", async () => {
    await create({ name: "a", completed: true });
    await create({ name: "b" });
    await create({ name: "c" });

    const done = await request(app).get("/api/v1/tasks?completed=true").set(h.bearer(token));
    expect(done.body.tasks.map((t) => t.name)).toEqual(["a"]);

    const notDone = await request(app).get("/api/v1/tasks?completed=false").set(h.bearer(token));
    expect(notDone.body.tasks).toHaveLength(2);

    const page = await request(app).get("/api/v1/tasks?limit=1&offset=1").set(h.bearer(token));
    expect(page.body.tasks.map((t) => t.name)).toEqual(["b"]);
  });

  test("GET /:id returns a task, 404 when missing", async () => {
    const { body } = await create();
    const ok = await request(app).get(`/api/v1/tasks/${body.task._id}`).set(h.bearer(token));
    expect(ok.status).toBe(200);
    expect(ok.body.task._id).toBe(body.task._id);

    const missing = await request(app)
      .get("/api/v1/tasks/000000000000000000000000")
      .set(h.bearer(token));
    expect(missing.status).toBe(404);
  });

  test("PATCH /:id updates a task", async () => {
    const { body } = await create();
    const res = await request(app)
      .patch(`/api/v1/tasks/${body.task._id}`)
      .set(h.bearer(token))
      .send({ completed: true, status: "completed" });
    expect(res.status).toBe(200);
    expect(res.body.task.completed).toBe(true);
    expect(res.body.task.status).toBe("completed");
  });

  test("PATCH /:id returns 404 for a missing task", async () => {
    const res = await request(app)
      .patch("/api/v1/tasks/000000000000000000000000")
      .set(h.bearer(token))
      .send({ completed: true });
    expect(res.status).toBe(404);
  });

  test("DELETE /:id removes a task", async () => {
    const { body } = await create();
    const res = await request(app).delete(`/api/v1/tasks/${body.task._id}`).set(h.bearer(token));
    expect(res.status).toBe(200);
    const after = await request(app).get(`/api/v1/tasks/${body.task._id}`).set(h.bearer(token));
    expect(after.status).toBe(404);
  });

  test("POST /bulk creates many tasks", async () => {
    const res = await request(app)
      .post("/api/v1/tasks/bulk")
      .set(h.bearer(token))
      .send([{ name: "one" }, { name: "two" }]);
    expect(res.status).toBe(201);
    expect(res.body.tasks).toHaveLength(2);
  });
});
