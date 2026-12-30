// Test environment. Must be required before the app / models are loaded.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret";
process.env.JWT_LIFETIME = "1h";
process.env.REFRESH_TOKEN_SECRET = "test-refresh-secret";
process.env.REFRESH_TOKEN_LIFETIME = "7d";
process.env.RATE_LIMIT_MAX = "100000";
process.env.SESSION_SECRET = "test-session-secret";
process.env.GITHUB_CLIENT_ID = "test-client-id";
process.env.GITHUB_CLIENT_SECRET = "test-client-secret";
process.env.GITHUB_CALLBACK_URL = "http://localhost/api/v1/auth/github/callback";

const mongoose = require("mongoose");
const request = require("supertest");
const app = require("../app");

const MONGO_TEST_URL =
  process.env.MONGO_TEST_URL || "mongodb://127.0.0.1:27017/api_phoenix_test";

async function connect() {
  mongoose.set("strictQuery", false);
  await mongoose.connect(MONGO_TEST_URL, { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
}

async function disconnect() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

async function clearDb() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

let counter = 0;
async function registerUser(overrides = {}) {
  counter += 1;
  const body = {
    name: `Test User ${counter}`,
    email: `user${counter}-${Date.now()}@example.com`,
    password: "secret123",
    ...overrides,
  };
  const res = await request(app).post("/api/v1/auth/register").send(body);
  if (res.status !== 201) {
    throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return { ...res.body, credentials: body };
}

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

module.exports = { app, request, mongoose, connect, disconnect, clearDb, registerUser, bearer };
