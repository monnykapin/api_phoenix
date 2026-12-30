const jwt = require("jsonwebtoken");
const h = require("./helpers");

const { app, request } = h;

describe("/api/v1/transactions", () => {
  let token;
  let userId;
  beforeAll(h.connect);
  afterAll(h.disconnect);
  beforeEach(async () => {
    await h.clearDb();
    ({ accessToken: token } = await h.registerUser());
    userId = jwt.decode(token).userId;
  });

  const add = (body) =>
    request(app).post("/api/v1/transactions").set(h.bearer(token)).send({ userId, ...body });

  test("income increases the balance", async () => {
    const res = await add({ type: "income", amount: 100, description: "salary" });
    expect(res.status).toBe(201);
    expect(res.body.currentBalance).toBe(100);
    expect(res.body.transaction.type).toBe("income");
  });

  test("expense decreases the balance", async () => {
    await add({ type: "income", amount: 100, description: "salary" });
    const res = await add({ type: "expense", amount: 40, description: "food" });
    expect(res.status).toBe(201);
    expect(res.body.currentBalance).toBe(60);
  });

  test("expense exceeding the balance is rejected and balance unchanged", async () => {
    await add({ type: "income", amount: 50, description: "salary" });
    const res = await add({ type: "expense", amount: 80, description: "too much" });
    expect(res.status).toBe(400);
    const user = await h.mongoose.model("User").findById(userId);
    expect(user.balance).toBe(50);
  });

  test("expense with zero balance is rejected", async () => {
    const res = await add({ type: "expense", amount: 1, description: "x" });
    expect(res.status).toBe(400);
  });

  test("validates input", async () => {
    expect((await add({ type: "income", amount: 10 })).status).toBe(400); // no description
    expect((await add({ type: "bogus", amount: 10, description: "x" })).status).toBe(400);
    expect((await add({ type: "income", amount: -5, description: "x" })).status).toBe(400);
  });

  test("unknown user returns 404", async () => {
    const res = await request(app)
      .post("/api/v1/transactions")
      .set(h.bearer(token))
      .send({ userId: "000000000000000000000000", type: "income", amount: 5, description: "x" });
    expect(res.status).toBe(404);
  });

  test("GET /:userId lists transactions with the current balance", async () => {
    await add({ type: "income", amount: 100, description: "salary" });
    await add({ type: "expense", amount: 30, description: "food" });
    const res = await request(app).get(`/api/v1/transactions/${userId}`).set(h.bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.transactions).toHaveLength(2);
    expect(res.body.currentBalance).toBe(70);
  });
});
