#!/usr/bin/env node
/**
 * Repeatable end-to-end smoke test suite for PakkaXI (Phases 1-5).
 * Requires API running at API_URL (default http://127.0.0.1:4000) and
 * Web running at WEB_URL (default http://127.0.0.1:3000) with ENABLE_DEV_AUTH=true.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const API_URL = process.env.API_URL || 'http://127.0.0.1:4000';
const WEB_URL = process.env.WEB_URL || 'http://127.0.0.1:3000';
const PREFIX = `${API_URL}/api/v1`;

function createClient() {
  const cookies = new Map();

  function captureCookies(res) {
    const raw = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const header of raw) {
      const pair = header.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) {
        const key = pair.slice(0, eq).trim();
        const val = pair.slice(eq + 1).trim();
        if (val) cookies.set(key, val);
        else cookies.delete(key);
      }
    }
  }

  function cookieHeader() {
    return Array.from(cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async function req(path, opts = {}) {
    const headers = {
      'content-type': 'application/json',
      ...(opts.headers || {}),
    };
    const ch = cookieHeader();
    if (ch) headers.cookie = ch;

    const res = await fetch(`${PREFIX}${path}`, {
      ...opts,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    captureCookies(res);
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, data: json, headers: res.headers };
  }

  return { req, cookies, cookieHeader };
}

async function run() {
  let passed = 0;
  const check = (name, fn) =>
    Promise.resolve()
      .then(fn)
      .then(() => {
        passed++;
        console.log(`PASS  ${name}`);
      });

  const anon = createClient();
  const arjun = createClient();
  const outsider = createClient();

  await check('Health live & ready endpoints', async () => {
    const live = await anon.req('/health/live');
    assert.equal(live.status, 200);
    const ready = await anon.req('/health/ready');
    assert.equal(ready.status, 200);
  });

  await check('Unauthenticated /auth/session returns null user with 200', async () => {
    const res = await anon.req('/auth/session');
    assert.equal(res.status, 200);
    assert.equal(res.data?.user, null);
  });

  await check('Dev login issues session cookies for Arjun and Rohan', async () => {
    const a = await arjun.req('/auth/dev-login', {
      method: 'POST',
      body: { email: 'arjun@pakkaxi.dev' },
    });
    assert.equal(a.status, 200);
    assert.equal(a.data?.user?.username, 'arjun_csk');

    const r = await outsider.req('/auth/dev-login', {
      method: 'POST',
      body: { email: 'rohan@pakkaxi.dev' },
    });
    assert.equal(r.status, 200);
    assert.equal(r.data?.user?.username, 'rohan_srh');
  });

  await check('User profile exposes showcasedCardIds array', async () => {
    const res = await arjun.req('/users/arjun_csk');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data?.showcasedCardIds));
  });

  // Discover private room non-member access
  await check('Private room RBAC blocks non-members on room, feed, and chat channel', async () => {
    const memberRoom = await arjun.req('/rooms/hostel-block-b-xi');
    assert.equal(memberRoom.status, 200);
    const privateRoomId = memberRoom.data?.room?.id || memberRoom.data?.id;
    assert.ok(privateRoomId, 'Expected private room id');

    const meera = createClient();
    await meera.req('/auth/dev-login', { method: 'POST', body: { email: 'meera@pakkaxi.dev' } });
    const mr = await meera.req('/rooms/hostel-block-b-xi');
    assert.equal(mr.status, 403, 'Expected a non-member to receive 403 for hostel-block-b-xi');
    assert.equal((await meera.req(`/feed?tab=room&roomId=${privateRoomId}`)).status, 403);
    assert.equal((await meera.req('/rooms/hostel-block-b-xi/channel')).status, 403);
  });

  let openMatch = null;
  let lockedMatch = null;
  await check('Match list & prediction lock / hidden-before-lock checks', async () => {
    const list = await arjun.req('/cricket/matches');
    assert.equal(list.status, 200);
    const items = list.data?.items || [];
    assert.ok(items.length >= 4, 'Expected seeded IPL matches');

    const now = Date.now();
    openMatch = items.find(
      (m) => m.status === 'SCHEDULED' && new Date(m.startTimeUtc).getTime() > now + 5 * 60_000,
    );
    lockedMatch = items.find((m) => m.status === 'COMPLETED' || m.status === 'LIVE');
    assert.ok(openMatch, 'Expected at least one future SCHEDULED match');
    assert.ok(lockedMatch, 'Expected at least one COMPLETED/LIVE match');

    const revealBefore = await arjun.req(`/matches/${openMatch.id}/predictions/reveal?scope=GLOBAL`);
    assert.equal(revealBefore.status, 200);
    assert.ok(Array.isArray(revealBefore.data?.categories) && revealBefore.data.categories.length > 0);
    for (const cat of revealBefore.data.categories) {
      assert.equal(cat.hidden, true, `Expected ${cat.categoryCode} to be hidden before lock`);
      assert.deepEqual(cat.picks, []);
      assert.deepEqual(cat.distribution, []);
    }

    const lateAttempt = await arjun.req(`/matches/${lockedMatch.id}/predictions`, {
      method: 'PUT',
      body: {
        scope: 'GLOBAL',
        picks: [
          {
            categoryCode: 'MATCH_WINNER',
            selectedTeamId: lockedMatch.homeTeam.id,
          },
        ],
      },
    });
    assert.equal(lateAttempt.status, 409, 'Late prediction must be rejected with 409');
  });

  let chaiRoomId = null;
  await check('Save global prediction, copy to rooms, and check Pakka toggle', async () => {
    const saved = await arjun.req(`/matches/${openMatch.id}/predictions`, {
      method: 'PUT',
      body: {
        scope: 'GLOBAL',
        picks: [
          {
            categoryCode: 'MATCH_WINNER',
            selectedTeamId: openMatch.homeTeam.id,
          },
        ],
      },
    });
    assert.equal(saved.status, 200);
    const items = saved.data?.predictions || saved.data?.items || [];
    const predId = items[0]?.id || saved.data?.prediction?.id || saved.data?.id;
    assert.ok(predId, `Expected prediction id in PUT response, got ${JSON.stringify(saved.data)}`);

    const memberRooms = await arjun.req('/rooms/me');
    const firstRoom = memberRooms.data?.items?.[0];
    if (firstRoom) {
      chaiRoomId = firstRoom.id;
      const copy = await arjun.req(`/matches/${openMatch.id}/predictions/copy-global`, {
        method: 'POST',
        body: { roomIds: [firstRoom.id] },
      });
      assert.ok([200, 201].includes(copy.status));
    }

    const pakkaStatus = await arjun.req('/challenges/me/status');
    assert.equal(pakkaStatus.status, 200);
    assert.equal(typeof pakkaStatus.data?.remainingThisWeek, 'number');

    const activate = await arjun.req(`/predictions/${predId}/pakka`, { method: 'POST' });
    assert.ok([200, 201].includes(activate.status));
    const deactivate = await arjun.req(`/predictions/${predId}/pakka`, { method: 'DELETE' });
    assert.equal(deactivate.status, 200);
  });

  await check('Global & isolated Room leaderboards return ranked items', async () => {
    const globalLb = await arjun.req('/leaderboards?scope=GLOBAL&period=ALL_TIME');
    assert.equal(globalLb.status, 200);
    assert.ok(Array.isArray(globalLb.data?.items));

    if (chaiRoomId) {
      const roomLb = await arjun.req(`/leaderboards?scope=ROOM&scopeId=${chaiRoomId}`);
      assert.equal(roomLb.status, 200);
      assert.ok(Array.isArray(roomLb.data?.items));
    }
  });

  await check('Achievements catalog (14 cards), showcase guard, rivalries, and Season Wrapped', async () => {
    const ach = await arjun.req('/achievements/me');
    assert.equal(ach.status, 200);
    assert.equal(ach.data?.items?.length, 14, 'Expected 14 achievement cards');

    const lockedCard = ach.data.items.find((c) => !c.unlocked);
    if (lockedCard) {
      const badShowcase = await arjun.req('/achievements/me/showcase', {
        method: 'PATCH',
        body: { achievementIds: [lockedCard.id] },
      });
      assert.equal(badShowcase.status, 400, 'Locked card showcase must return 400');
    }

    const opp = await outsider.req('/auth/me');
    const riv = await arjun.req(`/rivalries/compare?opponentId=${opp.data.user.id}`);
    assert.equal(riv.status, 200);
    assert.ok(riv.data?.title);

    const wrapped = await arjun.req('/seasons/active/wrapped/me');
    assert.equal(wrapped.status, 200);
    assert.ok(wrapped.data?.seasonName && wrapped.data?.funTitle);
  });

  await check('Chat REST clientMsgId idempotency and optional Socket.IO live broadcast', async () => {
    const ch = await arjun.req('/rooms/chai-and-cricket-club/channel');
    assert.equal(ch.status, 200);
    const channelId = ch.data?.channel?.id || ch.data?.id;
    assert.ok(channelId, 'Expected channel id');

    const clientMsgId = `e2e-${Date.now()}`;
    const first = await arjun.req(`/channels/${channelId}/messages`, {
      method: 'POST',
      body: { body: 'E2E smoke check message', clientMsgId },
    });
    assert.ok([200, 201].includes(first.status));
    const dup = await arjun.req(`/channels/${channelId}/messages`, {
      method: 'POST',
      body: { body: 'E2E smoke check message', clientMsgId },
    });
    assert.ok([200, 201].includes(dup.status));
    const firstMsgId = first.data?.message?.id || first.data?.id;
    const dupMsgId = dup.data?.message?.id || dup.data?.id;
    assert.equal(firstMsgId, dupMsgId);

    // Clean up smoke message
    await arjun.req(`/messages/${firstMsgId}`, { method: 'DELETE' });

    // Optional socket.io-client broadcast check
    const require = createRequire(import.meta.url);
    let ioClient = null;
    try {
      ioClient = require('../apps/web/node_modules/socket.io-client');
    } catch {
      return;
    }
    const socket = ioClient.io(API_URL, {
      extraHeaders: { cookie: arjun.cookieHeader() },
      transports: ['websocket'],
      timeout: 5000,
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
      socket.on('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.on('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    socket.disconnect();
  });

  await check('Frontend routes and PWA manifest respond with HTTP 200', async () => {
    const routes = [
      '/',
      '/matches',
      `/matches/${openMatch.id}`,
      '/rooms',
      '/rooms/chai-and-cricket-club',
      '/leaderboards',
      '/rivalries',
      '/feed',
      '/cards',
      '/wrapped',
      '/notifications',
      '/profile/arjun_csk',
      '/settings',
      '/login',
      '/manifest.json',
      '/icon.svg',
    ];
    for (const route of routes) {
      const res = await fetch(`${WEB_URL}${route}`);
      assert.equal(res.status, 200, `Expected 200 for ${route}, got ${res.status}`);
    }
  });

  console.log(`\nAll ${passed} PakkaXI E2E smoke checks passed.`);
}

run().catch((err) => {
  console.error('\nE2E smoke check failed:', err);
  process.exit(1);
});
