# CampusFest Growth Center

Attendee-growth command center: funnel analytics, campaign and task management, and an embedded AI growth copilot (Gemini with tool calls on live data).

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY (free: https://aistudio.google.com/apikey)
npm run dev                  # http://localhost:3000
npm run verify               # 24 metric checks against the original dataset
npm run test:tools           # exercises every copilot tool (no LLM needed)
```

The full documentation (strategy, assumptions, calculations, architecture, deploy steps, limitations) is in the [root README](../README.md).
