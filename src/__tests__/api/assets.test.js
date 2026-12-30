const fs = require("fs");
const path = require("path");
const h = require("./helpers");

const { app, request } = h;
const uploadDir = path.join(process.cwd(), "images", "assets");

describe("/api/v1/assets", () => {
  let token;
  const createdFiles = [];
  let createdDir = false;

  beforeAll(async () => {
    await h.connect();
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
      createdDir = true;
    }
  });
  afterAll(async () => {
    for (const f of createdFiles) fs.rmSync(f, { force: true });
    if (createdDir) fs.rmSync(path.join(process.cwd(), "images"), { recursive: true, force: true });
    await h.disconnect();
  });
  beforeEach(async () => {
    await h.clearDb();
    ({ accessToken: token } = await h.registerUser());
  });

  const track = (res) => {
    if (res.body.asset?.image) createdFiles.push(path.resolve(res.body.asset.image));
    return res;
  };

  const upload = async (fields = { name: "Laptop", type: "device" }) => {
    const req = request(app).post("/api/v1/assets").set(h.bearer(token));
    for (const [k, v] of Object.entries(fields)) req.field(k, v);
    return track(await req.attach("image", Buffer.from("fake-image"), "pic.png"));
  };

  test("POST creates an asset with an uploaded image", async () => {
    const res = await upload({ name: "Laptop", type: "device", condition: "7" });
    expect(res.status).toBe(201);
    expect(res.body.asset.name).toBe("Laptop");
    expect(res.body.asset.condition).toBe(7);
    expect(res.body.asset.image).toMatch(/images[\\/]assets[\\/]image-/);
  });

  test("GET lists assets", async () => {
    await upload();
    const res = await request(app).get("/api/v1/assets").set(h.bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.assets).toHaveLength(1);
  });

  test("GET /:id returns an asset, 404 when missing", async () => {
    const { body } = await upload();
    const ok = await request(app).get(`/api/v1/assets/${body.asset._id}`).set(h.bearer(token));
    expect(ok.status).toBe(200);
    expect(ok.body.asset.name).toBe("Laptop");

    const missing = await request(app)
      .get("/api/v1/assets/000000000000000000000000")
      .set(h.bearer(token));
    expect(missing.status).toBe(404);
  });

  test("PATCH /:id updates an asset", async () => {
    const { body } = await upload();
    const res = track(
      await request(app)
        .patch(`/api/v1/assets/${body.asset._id}`)
        .set(h.bearer(token))
        .field("name", "Desktop")
        .attach("image", Buffer.from("fake-2"), "pic2.png"),
    );
    expect(res.status).toBe(200);
    expect(res.body.asset.name).toBe("Desktop");
  });

  test("DELETE /:id removes an asset", async () => {
    const { body } = await upload();
    const url = `/api/v1/assets/${body.asset._id}`;
    const res = await request(app).delete(url).set(h.bearer(token));
    expect(res.status).toBe(200);
    const again = await request(app).get(url).set(h.bearer(token));
    expect(again.status).toBe(404);
  });
});
