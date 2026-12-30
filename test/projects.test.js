const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");

const { app, request } = h;

describe("/api/v1/projects", () => {
  let token;
  before(h.connect);
  after(h.disconnect);
  beforeEach(async () => {
    await h.clearDb();
    ({ accessToken: token } = await h.registerUser());
  });

  const create = (body = { name: "Phoenix", description: "Rebuild" }) =>
    request(app).post("/api/v1/projects").set(h.bearer(token)).send(body);

  test("POST creates a project", async () => {
    const res = await create({ name: "Phoenix", description: "Rebuild", scope: ["api"] });
    assert.equal(res.status, 201);
    assert.equal(res.body.project.name, "Phoenix");
    assert.equal(res.body.project.status, "pending");
    assert.deepEqual(res.body.project.scope, ["api"]);
  });

  test("POST requires name and description", async () => {
    const res = await create({ name: "only name" });
    assert.equal(res.status, 400);
  });

  test("GET lists projects", async () => {
    await create();
    const res = await request(app).get("/api/v1/projects").set(h.bearer(token));
    assert.equal(res.status, 200);
    assert.equal(res.body.projects.length, 1);
  });

  test("GET /:id returns details, 404 when missing", async () => {
    const { body } = await create();
    const ok = await request(app)
      .get(`/api/v1/projects/${body.project._id}`)
      .set(h.bearer(token));
    assert.equal(ok.status, 200);
    assert.equal(ok.body.project.name, "Phoenix");

    const missing = await request(app)
      .get("/api/v1/projects/000000000000000000000000")
      .set(h.bearer(token));
    assert.equal(missing.status, 404);
  });

  test("PATCH /:id updates; invalid status is rejected", async () => {
    const { body } = await create();
    const url = `/api/v1/projects/${body.project._id}`;
    const ok = await request(app).patch(url).set(h.bearer(token)).send({ status: "in-progress" });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.project.status, "in-progress");

    const bad = await request(app).patch(url).set(h.bearer(token)).send({ status: "nope" });
    assert.ok(bad.status >= 400, `got ${bad.status}`);
  });

  test("DELETE /:id removes the project", async () => {
    const { body } = await create();
    const url = `/api/v1/projects/${body.project._id}`;
    const res = await request(app).delete(url).set(h.bearer(token));
    assert.equal(res.status, 200);
    const again = await request(app).get(url).set(h.bearer(token));
    assert.equal(again.status, 404);
  });
});
