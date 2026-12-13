# Piet Mondrian Chat

A React and Express application for a Piet Mondrian-themed chat experience.

## Prerequisites

- Node.js 22 (22.22.2 or later), 24 (24.15.0 or later), or 26 or later
- npm

## Quick start

From the project root, install everything, then build the page and start the server:

```powershell
npm run setup
npm start
```

Open `http://localhost:4000` (or the `PORT` set in `server/.env`; see `server/.env.example`). For development, with the page reloading as you edit, use the steps below.

## Install dependencies

Run these commands from the project root:

```powershell
cd client
npm install
cd ../server
npm install
cd ..
```

## Run the client

In a separate terminal:

```powershell
cd client
npm run dev
```

Open `http://localhost:5173`.

## Run the server

In another terminal:

```powershell
cd server
npm run dev
```

## Add a topic

1. Copy a file in `server/data/topics/`, for example `colour.json`, and give it a new `id` and `title`.
2. Set `layout` to one of the compositions in `client/src/data/layouts.json`.
3. Give the topic and its entries their own `keywords` with weights (most words 2 or 3), and give the topic `sources`.
4. Give every entry at least two `variants` and at least two `chips`.
5. Run `npm test --prefix server` and fix anything it reports. Most mistakes are named with their place, and most also stop the server from starting. `server/test/graph.route.test.js` counts the topics, so raise that count by one.
