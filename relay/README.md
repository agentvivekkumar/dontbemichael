# The relay

A very small program on the internet that lets someone work from outside the office. It passes sealed bytes between the
employee's app and the office computer. It can't read them and keeps nothing.

**Online since 2026-12-29** at `https://relay.dontbemichael.com`, in the Cloudflare account that holds dontbemichael.com.
No paid plan was bought for it. The app knows that address (`RELAY_URL` in `src/shared/buildFeatures.ts`), and copies already out there keep
using it, so it must go on answering.

## Changing it

In this folder run `npx wrangler deploy`, signed in to that account. It asks for few permissions with
`npx wrangler login --scopes account:read user:read workers:write workers_scripts:write workers_routes:write zone:read`. Run
`npx wrangler logout` afterwards. People who are connected are not cut off.

## Before customers use it

All in the Cloudflare dashboard:

1. A rate limiting rule for `relay.dontbemichael.com`: block an address after 100 requests in 10 seconds. The limit inside the
   program is loose, and a rule stops a flood before it counts as use.
2. The paid Workers plan ($5 a month). On the free plan, people outside can't connect once 100,000 requests are used in a day.
3. A spending limit and a notification for unusual use.

Section 2.2.1(j) of Cloudflare's agreement rules out VPN and similar proxy services. This only joins two copies of our own app,
and the owner decided on 2026-12-29 not to ask them for now.

## What it can and can't do

- It sees the internet addresses of both computers, when they connect and how much they send.
- It can't read or change anything, or pose as either side: each computer checks the other's key itself.
- If it is down or lies, people outside the office can't connect. Everyone on the office's own network still can.

The tests run this same file against a stand in for Cloudflare: `test/office-relay.test.cjs`.
