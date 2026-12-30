const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const h = require("./helpers");

const { app, request } = h;

describe("/api/v1/transactions", () => {
  let token;
  let userId;
  before(h.connect);
  after(h.disconnect);
  beforeEach(async () => {
    await h.clearDb();
    ({ accessToken: token } = await h.registerUser());
    userId = jwt.decode(token).userId;
  });

  const add = (body) =>
    request(app).post("/api/v1/transactions").set(h.bearer(token)).send({ userId, ...body });

  test("income increases the balance", async () => {
    const res = await add({ type: "income", amount: 100, description: "salary" });
    assert.equal(res.status, 201);
    assert.equal(res.body.currentBalance, 100);
    assert.equal(res.body.transaction.type, "income");
  });

  test("expense decreases the balance", async () => {
    await add({ type: "income", amount: 100, description: "salary" });
    const res = await add({ type: "expense", amount: 40, description: "food" });
    assert.equal(res.status, 201);
    assert.equal(res.body.currentBalance, 60);
  });

  test("expense exceeding the balance is rejected and balance unchanged", async () => {
    await add({ type: "income", amount: 50, description: "salary" });
    const res = await add({ type: "expense", amount: 80, description: "too much" });
    assert.equal(res.status, 400);
    const user = await h.mongoose.model("User").findById(userId);
    assert.equal(user.balance, 50);
  });

  test("expense with zero balance is rejected", async () => {
    const res = await add({ type: "expense", amount: 1, description: "x" });
    assert.equal(res.status, 400);
  });

  test("validates input", async () => {
    assert.equal((await add({ type: "income", amount: 10 })).status, 400); // no description
    assert.equal((await add({ type: "bogus", amount: 10, description: "x" })).status, 400);
    assert.equal((await add({ type: "income", amount: -5, description: "x" })).status, 400);
  });

  test("unknown user returns 404", async () => {
    const res = await request(app)
      .post("/api/v1/transactions")
      .set(h.bearer(token))
      .send({ userId: "000000000000000000000000", type: "income", amount: 5, description: "x" });
    assert.equal(res.status, 404);
  });

  test("GET /:userId lists transactions with the current balance", async () => {
    await add({ type: "income", amount: 100, description: "salary" });
    await add({ type: "expense", amount: 30, description: "food" });
    const res = await request(app).get(`/api/v1/transactions/${userId}`).set(h.bearer(token));
    assert.equal(res.status, 200);
    assert.equal(res.body.transactions.length, 2);
    assert.equal(res.body.currentBalance, 70);
  });
});
