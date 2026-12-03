# 0003: Three adapter kinds

Status: accepted (2026-12-03)

## Decision

An adapter declares one or more kinds: `StoreFeed` (JSON:API documents into the store),
`DocSync` (CRDT updates) and `Presence` (awareness). Supabase and Neon are store feeds.
Hocuspocus is doc sync and presence. Liveblocks and PartyKit support more kinds.

## Consequences

The host can use one adapter for doc sync and a different adapter for the store feed.
