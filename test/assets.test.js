const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const h = require("./helpers");

const { app, request } = h;
const uploadDir = path.join(process.cwd(), "images", "assets");

describe("/api/v1/assets", () => {
  let token;
  const createdFiles = [];
  let createdDir = false;

  before(async () => {
    await h.connect();
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
      createdDir = true;
    }
  });
  after(async () => {
    for (const f of createdFiles) fs.rmSync(f, { force: true });
    if (createdDir) fs.rmSync(path.join(process.cwd(), "images"), { recursive: true, force: true });
    await h.disconnect();
  });
  beforeEach(async () => {
    await h.clearDb();
    ({ accessToken: token } = await h.registerUser());
  });

  const upload = async (fields = { name: "Laptop", type: "device" }) => {
    const req = request(app).post("/api/v1/assets").set(h.bearer(token));
    for (const [k, v] of Object.entries(fields)) req.field(k, v);
    const res = await req.attach("image", Buffer.from("fake-image"), "pic.png");
    if (res.body.asset?.image) createdFiles.push(path.resolve(res.body.asset.image));
    return res;
  };

  test("POST creates an asset with an uploaded image", async () => {
    const res = await upload({ name: "Laptop", type: "device", condition: "7" });
    assert.equal(res.status, 201);
    assert.equal(res.body.asset.name, "Laptop");
    assert.equal(res.body.asset.condition, 7);
    assert.match(res.body.asset.image, /images[\\/]assets[\\/]image-/);
  });

  test("GET lists assets", async () => {
    await upload();
    const res = await request(app).get("/api/v1/assets").set(h.bearer(token));
    assert.equal(res.status, 200);
    assert.equal(res.body.assets.length, 1);
  });

  test("GET /:id returns an asset, 404 when missing", async () => {
    const { body } = await upload();
    const ok = await request(app).get(`/api/v1/assets/${body.asset._id}`).set(h.bearer(token));
    assert.equal(ok.status, 200);
    assert.equal(ok.body.asset.name, "Laptop");

    const missing = await request(app)
      .get("/api/v1/assets/000000000000000000000000")
      .set(h.bearer(token));
    assert.equal(missing.status, 404);
  });

  test("PATCH /:id updates an asset", async () => {
    const { body } = await upload();
    const res = await request(app)
      .patch(`/api/v1/assets/${body.asset._id}`)
      .set(h.bearer(token))
      .field("name", "Desktop")
      .attach("image", Buffer.from("fake-2"), "pic2.png");
    if (res.body.asset?.image) createdFiles.push(path.resolve(res.body.asset.image));
    assert.equal(res.status, 200);
    assert.equal(res.body.asset.name, "Desktop");
  });

  // KNOWN GAP: src/routes/asset.js (master) defines no DELETE route.
  test("DELETE /:id removes an asset", { todo: true }, async () => {
    const { body } = await upload();
    const url = `/api/v1/assets/${body.asset._id}`;
    const res = await request(app).delete(url).set(h.bearer(token));
    assert.equal(res.status, 200);
  });
});
