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

## The flood rule

On since 2026-12-31, in the Cloudflare dashboard under dontbemichael.com, Security, Security rules, as "Relay flood limit": it blocks
an address for 10 seconds after 100 requests in 10 seconds. The free plan allows one such rule, and it can look at the path only, so it
covers `/v1/`, which only the relay uses. The website isn't behind Cloudflare. A blocked call never reaches the program.

Tried that day from one address: before, 530 calls in 14 seconds and none refused. After, 418 of 570 refused, from about the 91st call,
and a calm 20 calls all let through. It let the caller in again within 13 seconds.

## The free plan and the paid one

The relay runs on the free plan, which can't cost anything: 100,000 requests a day, over all offices together. Past that, people outside can't
connect until midnight UTC. Everyone on an office's own network is unaffected.

Someone connected makes 22 to 29 small messages a minute. Cloudflare bills 20 of those as one request, but doesn't say whether the free
limit counts them that way too. So the free plan covers **at least 7 people working 8 hours outside, and perhaps 140**. Usage is in the dashboard under
Compute, Durable Objects.

**Buy the paid plan ($5 a month) once a day passes 50,000 requests there,** or before promising the relay to more than a handful of people. Then,
the same day, under Billing, Spend Management:

1. A spending limit of $5 for Workers and $10 for Durable Objects. At the limit Cloudflare stops new connections until the next billing
   month or until it is raised. It can be passed by a little, and the $5 plan comes on top.
2. Under Billable Usage, a budget alert at $10.

Section 2.2.1(j) of Cloudflare's agreement rules out VPN and similar proxy services. This only joins two copies of our own app,
and the owner decided on 2026-12-29 not to ask them for now.

## What it can and can't do

- It sees the internet addresses of both computers, when they connect and how much they send.
- It can't read or change anything, or pose as either side: each computer checks the other's key itself.
- If it is down or lies, people outside the office can't connect. Everyone on the office's own network still can.

The tests run this same file against a stand in for Cloudflare: `test/office-relay.test.cjs`.
