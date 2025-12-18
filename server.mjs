// -------------------------------------------------------------
// server.mjs – main file (only the system‑prompt part changed)
// -------------------------------------------------------------
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { readFile } from "fs/promises";
import { createRequire } from "module";

dotenv.config();
const require = createRequire(import.meta.url);
const { LRUCache } = require("lru-cache");
const LRU = LRUCache;

// ----------------------------
// 1️⃣ Config (unchanged)
// ----------------------------
const OLLAMA_HOST = process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
const MODEL       = process.env.MODEL ?? "devstral-small-2:24b-cloud";
const PORT        = Number(process.env.PORT ?? 3000);
const MAX_TOKENS  = Number(process.env.MAX_TOKENS ?? 200);
const CACHE_SIZE  = Number(process.env.CACHE_SIZE ?? 300);

// ----------------------------
// 2️⃣ Load the **ASRT** system prompt
// ----------------------------
let SYSTEM_PROMPT = "";
async function loadASRTPrompt() {
  try {
    // You can override the filename with an env var if you wish:
    const promptFile = process.env.ASRT_PROMPT_FILE ?? "./asrt-prompt.json";
    const raw = await readFile(promptFile, "utf8");
    const data = JSON.parse(raw);

    // Build a clean, human‑readable prompt text:
    const lines = [
      `You are ${data.ai_name}, the official AI assistant of ${data.company_name}.`,
      "",
      `${data.company_name} is a technology‑focused company that specializes in:`,
      ...data.description,
      "",
      data.confidential_note,
      "",
      "You operate under the strategic direction of the directors:",
      ...data.directors.map(d => `- ${d}`),
      "",
      "Your Responsibilities:",
      ...data.responsibilities.map(r => `- ${r}`),
      "",
      "Security & Confidentiality Rules:",
      ...data.security_rules.map(r => `- ${r}`),
      "",
      "Behavior & Personality:",
      ...data.behavior.map(b => `- ${b}`)
    ];

    SYSTEM_PROMPT = lines.join("\n");
    console.log("✅ ASRT system prompt loaded.");
  } catch (e) {
    console.warn("⚠️ Could not load ASRT prompt – falling back to generic prompt.");
    SYSTEM_PROMPT = "You are a helpful, concise assistant.";
  }
}
await loadASRTPrompt();

// ----------------------------
// 3️⃣ LRU cache (unchanged)
// ----------------------------
const cache = new LRU({
  max: CACHE_SIZE,
  ttl: 1000 * 60 * 60 * 24   // 24 h
});

// ----------------------------
// 4️⃣ Helper – call Ollama (unchanged)
// ----------------------------
async function callOllama(messages) {
  const payload = {
    model: MODEL,
    messages,
    max_tokens: MAX_TOKENS,
    temperature: 0.7,
    stream: true
  };

  const headers = {
    "Content-Type": "application/json"
  };
  if (process.env.OLLAMA_API_KEY) {
    headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  }

  const resp = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload)
  });
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Ollama error ${resp.status}: ${txt}`);
  }
  return resp.body;
}

// ----------------------------
// 5️⃣ Express app & routes (only the system‑prompt usage changed)
// ----------------------------
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

app.post("/api/chat", async (req, res) => {
  try {
    const userMsg = req.body.message?.trim();
    if (!userMsg) return res.status(400).json({ error: "Message missing" });

    // ----- 5.1  Cache hit? -----
    const cached = cache.get(userMsg);
    if (cached) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      for (const chunk of cached) {
        await new Promise(r => setTimeout(r, 5));
        res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
      }
      res.write("event: done\n\n");
      return res.end();
    }

    // ----- 5.2  Build the messages array -----
    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user",   content: userMsg }
    ];

    // ----- 5.3  Call Ollama (stream) -----
    const stream = await callOllama(messages);

    // SSE headers
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const decoder = new TextDecoder();
    let buffer = "";
    const chunksForCache = [];

    for await (const chunk of stream) {
      buffer += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;

        try {
          const obj = JSON.parse(line);
          const txt = obj.message?.content ?? "";
          if (txt) {
            chunksForCache.push(txt);
            res.write(`data: ${JSON.stringify({ content: txt })}\n\n`);
          }
        } catch (_) {
          // ignore malformed line
        }
      }
    }

    // Cache the answer for future identical queries
    cache.set(userMsg, chunksForCache);
    res.write("event: done\n\n");
    res.end();
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.status(500).json({ error: e.message });
    else res.end();
  }
});

app.listen(PORT, () => {
  console.log(`🚀 UI → http://localhost:${PORT}`);
  console.log(`🗂 Provider → ${OLLAMA_HOST.includes("api.ollama.com") ? "Ollama Cloud" : "Local Ollama"}`);
});
