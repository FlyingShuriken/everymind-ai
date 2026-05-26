import "@testing-library/jest-dom/vitest";
import { vi, beforeEach, afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
});

// Silence noisy console output during tests
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

// Provide env vars the modules expect — must be set before any import that uses env
process.env.GOOGLE_API_KEY ??= "test-key";
process.env.FIREBASE_STORAGE_BUCKET ??= "test-bucket";
process.env.FIREBASE_SERVICE_ACCOUNT_KEY ??= JSON.stringify({
  type: "service_account",
  project_id: "test",
  private_key_id: "x",
  private_key:
    "-----BEGIN PRIVATE KEY-----\nMIIBVQIBADANBgkqhkiG9w0BAQEFAASCAT8wggE7AgEAAkEAtest\n-----END PRIVATE KEY-----\n",
  client_email: "test@test.iam.gserviceaccount.com",
  client_id: "1",
});
