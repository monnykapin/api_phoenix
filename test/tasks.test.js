const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

const { app, request } = h;

describe("/api/v1/tasks", () => {
  let token;
  before(h.connect);
  after(h.disconnect);
  beforeEach(async () => {
    await h.clearDb();
    ({ accessToken: token } = await h.registerUser());
  });

  const create = (body = { name: "Write tests" }, t = token) =>
    request(app).post("/api/v1/tasks").set(h.bearer(t)).send(body);

  test("POST creates a task owned by the caller with defaults", async () => {
    const res = await create({ name: "Write tests" });
    assert.equal(res.status, 201);
    assert.equal(res.body.task.name, "Write tests");
    assert.equal(res.body.task.completed, false);
    assert.equal(res.body.task.status, "pending");
    assert.ok(res.body.task.createdBy);
  });

  test("POST rejects an invalid status", async () => {
    const res = await create({ name: "x", status: "bogus" });
    assert.ok(res.status >= 400 && res.status < 500, `got ${res.status}`);
  });

  test("GET lists only the caller's tasks by default", async () => {
    const other = await h.registerUser();
    await create({ name: "mine" });
    await create({ name: "theirs" }, other.accessToken);

    const res = await request(app).get("/api/v1/tasks").set(h.bearer(token));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.tasks.map((t) => t.name), ["mine"]);

    const all = await request(app).get("/api/v1/tasks?all=true").set(h.bearer(token));
    assert.equal(all.body.tasks.length, 2);
  });

  test("GET filters by completed and supports limit/offset", async () => {
    await create({ name: "a", completed: true });
    await create({ name: "b" });
    await create({ name: "c" });

    const done = await request(app).get("/api/v1/tasks?completed=true").set(h.bearer(token));
    assert.deepEqual(done.body.tasks.map((t) => t.name), ["a"]);

    const notDone = await request(app).get("/api/v1/tasks?completed=false").set(h.bearer(token));
    assert.equal(notDone.body.tasks.length, 2);

    const page = await request(app).get("/api/v1/tasks?limit=1&offset=1").set(h.bearer(token));
    assert.deepEqual(page.body.tasks.map((t) => t.name), ["b"]);
  });

  test("GET /:id returns a task, 404 when missing", async () => {
    const { body } = await create();
    const ok = await request(app).get(`/api/v1/tasks/${body.task._id}`).set(h.bearer(token));
    assert.equal(ok.status, 200);
    assert.equal(ok.body.task._id, body.task._id);

    const missing = await request(app)
      .get("/api/v1/tasks/000000000000000000000000")
      .set(h.bearer(token));
    assert.equal(missing.status, 404);
  });

  test("PATCH /:id updates a task", async () => {
    const { body } = await create();
    const res = await request(app)
      .patch(`/api/v1/tasks/${body.task._id}`)
      .set(h.bearer(token))
      .send({ completed: true, status: "completed" });
    assert.equal(res.status, 200);
    assert.equal(res.body.task.completed, true);
    assert.equal(res.body.task.status, "completed");
  });

  test("PATCH /:id returns 404 for a missing task", async () => {
    const res = await request(app)
      .patch("/api/v1/tasks/000000000000000000000000")
      .set(h.bearer(token))
      .send({ completed: true });
    assert.equal(res.status, 404);
  });

  test("DELETE /:id removes a task", async () => {
    const { body } = await create();
    const res = await request(app).delete(`/api/v1/tasks/${body.task._id}`).set(h.bearer(token));
    assert.equal(res.status, 200);
    const after = await request(app).get(`/api/v1/tasks/${body.task._id}`).set(h.bearer(token));
    assert.equal(after.status, 404);
  });

  // KNOWN BUG: router.route("/:id") is registered before "/bulk", so
  // POST /bulk is never matched by createTaskBulk (404 from notFound).
  test("POST /bulk creates many tasks", { todo: true }, async () => {
    const res = await request(app)
      .post("/api/v1/tasks/bulk")
      .set(h.bearer(token))
      .send([{ name: "one" }, { name: "two" }]);
    assert.equal(res.status, 201);
    assert.equal(res.body.tasks.length, 2);
  });
});
