const fs = require("fs");
const os = require("os");
const path = require("path");
const mongoose = require("mongoose");
const request = require("supertest");
const express = require("express");
const axios = require("axios");

const User = require("../models/User");
const posterRoutes = require("../routes/poster");
const { register } = require("../controllers/auth");
const errorHandlerMiddleware = require("../middleware/error-handler");
const db = require("./db");

jest.mock("axios", () => jest.fn());

let userId;
let tmp;
let root;

const app = express();
app.use(express.json());
app.post("/register", register);
app.use((req, res, next) => {
  req.user = { userId };
  next();
});
app.use("/posters", posterRoutes);
app.use(errorHandlerMiddleware);

const loginAs = async (role) => {
  const user = await User.create({
    name: "Tester",
    email: `${new mongoose.Types.ObjectId()}@example.com`,
    role,
  });
  userId = user._id;
};

const waitForScan = async () => {
  for (;;) {
    const { body } = await request(app).get("/posters/scan");
    if (!body.running) return body;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};

beforeAll(() => db.connect());
afterAll(() => db.disconnect());

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "posters-")));
  root = path.join(tmp, "media");
  fs.mkdirSync(path.join(root, "ADN-735"), { recursive: true });
  fs.writeFileSync(path.join(root, "ADN-735", "site.com@ADN-735.mp4"), "");
  fs.mkdirSync(path.join(tmp, "outside", "ABC-001"), { recursive: true });
  fs.symlinkSync(path.join(tmp, "outside"), path.join(root, "link"));
  process.env.MEDIA_ROOT = root;
});

afterEach(async () => {
  delete process.env.MEDIA_ROOT;
  fs.rmSync(tmp, { recursive: true, force: true });
  await db.cleanup();
});

describe("Poster access", () => {
  it("refuses a normal user", async () => {
    await loginAs("normal");
    await request(app).get("/posters/browse").expect(403);
    await request(app).post("/posters/scan").send({ directory: "" }).expect(403);
  });

  it.each(["Admin", "media"])("allows role %s", async (role) => {
    await loginAs(role);
    await request(app).get("/posters/browse").expect(200);
  });

  it("ignores a role sent to register", async () => {
    process.env.JWT_SECRET = "test-access";
    process.env.REFRESH_TOKEN_SECRET = "test-refresh";
    process.env.JWT_LIFETIME = "15m";
    process.env.REFRESH_TOKEN_LIFETIME = "7d";

    await request(app)
      .post("/register")
      .send({
        name: "Sneaky",
        email: "sneaky@example.com",
        password: "password123",
        role: "Admin",
      })
      .expect(201);

    const user = await User.findOne({ email: "sneaky@example.com" });
    expect(user.role).toBe("normal");
  });
});

describe("Poster media folder", () => {
  beforeEach(() => loginAs("media"));

  it("is unavailable without MEDIA_ROOT", async () => {
    delete process.env.MEDIA_ROOT;
    await request(app).get("/posters/browse").expect(503);
  });

  it("hides links that lead outside", async () => {
    const { body } = await request(app).get("/posters/browse").expect(200);
    expect(body.directories).toEqual([{ name: "ADN-735", path: "ADN-735" }]);
    expect(body.parentPath).toBeNull();
  });

  it.each(["..", "../outside", "link", "/"])("rejects %s", async (dir) => {
    await request(app).get("/posters/browse").query({ path: dir }).expect(400);
    await request(app).post("/posters/scan").send({ directory: dir }).expect(400);
  });

  it("requires a directory to scan", async () => {
    await request(app).post("/posters/scan").send({}).expect(400);
  });
});

describe("Poster scan", () => {
  beforeEach(async () => {
    await loginAs("Admin");
    axios.mockImplementation(async () => ({ data: Buffer.from("image") }));
    axios.get = jest.fn(async (url) => ({
      data: url.includes("dvd_id=")
        ? { content_id: "adn00735" }
        : { content_id: "adn00735", title_en: "A & B" },
    }));
  });

  // Lookups are spaced 2s apart, so these take a few seconds
  it("downloads images, writes the NFO and renames inside the folder", async () => {
    await request(app)
      .post("/posters/scan")
      .send({ directory: "", createNfo: true, rename: true, preview: false })
      .expect(202);
    await request(app).post("/posters/scan").send({ directory: "" }).expect(409);

    const result = await waitForScan();
    expect(result.error).toBeNull();

    const movie = path.join(root, "ADN-735");
    expect(fs.readdirSync(movie).sort()).toEqual(
      ["ADN-735.mp4", "ADN-735.nfo", "fanart.jpg", "poster.jpg"].sort(),
    );
    expect(fs.readFileSync(path.join(movie, "ADN-735.nfo"), "utf8")).toContain(
      "<title>A &amp; B</title>",
    );
    expect(fs.readFileSync(path.join(root, ".rename-log.tsv"), "utf8")).toContain(
      "site.com@ADN-735.mp4",
    );
    expect(fs.readdirSync(path.join(tmp, "outside", "ABC-001"))).toEqual([]);

    const later = await request(app)
      .get("/posters/scan")
      .query({ since: result.next });
    expect(later.body.logs).toEqual([]);
  });

  it("only previews renames unless preview is false", async () => {
    await request(app)
      .post("/posters/scan")
      .send({ directory: "ADN-735", rename: true })
      .expect(202);
    await waitForScan();
    expect(
      fs.existsSync(path.join(root, "ADN-735", "site.com@ADN-735.mp4")),
    ).toBe(true);
  });

  it("can be stopped", async () => {
    await request(app).post("/posters/scan").send({ directory: "" }).expect(202);
    await request(app).post("/posters/scan/stop").expect(200);
    const result = await waitForScan();
    expect(result.stopped).toBe(true);
  });
});
