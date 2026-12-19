import { loadEnv } from "../../scripts/env";
loadEnv();
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.APP_MODE = "sandbox";
process.env.APP_ORIGIN = "http://localhost:3000";
