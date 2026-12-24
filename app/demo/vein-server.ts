#!/usr/bin/env bun
// The stand-in from engine.ts, started the way that the real vein-server is.
import { startEngine } from "./engine";
import { argsOf } from "../hub/files";

const { values } = argsOf(Bun.argv.slice(2), ["port", "db", "repo", "config", "allowed-signers", "scratch", "interval", "runner-id", "quarantine-agent"]);
startEngine(String(values.repo), await Bun.file(String(values.config)).json(), Number(values.port));
