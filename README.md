# BFS Banking Assistant

A chat-based banking assistant for a **mock** BFS (Banking and Financial Services) demo built with React, Vite, Express, TypeScript, and the `@google/genai` SDK. It uses deterministic in-memory demo data only: no real accounts, no real money, and no real customer data.

The demo customer is **Uday**. Balances and transactions are shown in Indian Rupees (`INR`) with `₹` and Indian digit grouping, such as `₹1,23,456.78`.

## What it does

- Shows live checking and savings balances in styled sidebar account cards.
- Lists recent mock transactions.
- Searches transactions by keyword, amount range, direction, account, and explicit or relative date ranges.
- Simulates transfers between own accounts or to saved Indian payees.
- Requires an explicit **Confirm transfer** or **Cancel transfer** click before any mock balance changes.
- Gives every visitor an isolated session bank, chat history, and message quota.
- Includes a session-level light/dark theme toggle and a responsive layout.

## Seed data

A fresh session starts with:

- **Everyday Checking:** `₹1,07,128.50`
- **High-Yield Savings:** `₹4,85,250.50`

The deterministic history contains 25 transactions covering salary, rent, groceries, UPI spending, ATM, broadband, fitness, transfers, interest, and an emergency withdrawal. Saved payees are **Aarav Sharma**, **Maharashtra Power**, and **Lakeview Apartments**.

The per-transfer limit is **₹2,00,000**. Validation rejects missing or malformed amounts, zero/negative amounts, insufficient funds, invalid or same accounts, and invalid destinations before a confirmation card can appear.

## Running locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Tests

The automated suite uses `node:test` with a scripted fake Gemini model client (no API key or network calls required):

```bash
npm test
```

## Environment variables

| Variable | Required | Default | Purpose |
|---|---:|---|---|
| `GEMINI_API_KEY` | Yes | none | Gemini API credential (server-side only). |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Gemini model override. |
| `BFS_MAX_MESSAGES` | No | `20` | Per-session user-message cap. |
