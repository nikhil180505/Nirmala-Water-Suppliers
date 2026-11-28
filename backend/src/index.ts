/** Vercel serverless adapter; runtime-server.ts is the persistent-host entry. */
import express from "express";
import { createApp } from "./application";

// Request expiration is enforced in reads and transactionally before an
// offer can be accepted, so this stateless adapter needs no interval worker.
const app = express();
app.use(createApp());

export default app;
