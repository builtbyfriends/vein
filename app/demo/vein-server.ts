#!/usr/bin/env bun
// The stand-in from engine.ts, started the way that the real vein-server is.
import { parseArgs } from "node:util";
import { startEngine } from "./engine";

const { values } = parseArgs({ strict: false, options: { port: { type: "string" }, repo: { type: "string" }, config: { type: "string" } } });
startEngine(String(values.repo), await Bun.file(String(values.config)).json(), Number(values.port));
