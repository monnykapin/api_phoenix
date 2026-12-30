// Integration-test helpers. Env must be set before app/models are loaded.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret";
process.env.JWT_LIFETIME = "1h";
process.env.REFRESH_TOKEN_SECRET = "test-refresh-secret";
process.env.REFRESH_TOKEN_LIFETIME = "7d";
process.env.SESSION_SECRET = "test-session-secret";
process.env.GITHUB_CLIENT_ID = "test-client-id";
process.env.GITHUB_CLIENT_SECRET = "test-client-secret";
process.env.GITHUB_CALLBACK_URL =
  "http://localhost/api/v1/auth/github/callback";

const mongoose = require("mongoose");
const request = require("supertest");
const app = require("../../../app");
const db = require("../db");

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

module.exports = {
  app,
  request,
  mongoose,
  connect: db.connect,
  disconnect: db.disconnect,
  clearDb: db.cleanup,
  registerUser,
  bearer,
};
