import AxeBuilder from '@axe-core/playwright';
import WebSocket from 'ws';

import { expect, openHydrated, test } from './fixtures';
import { holdFrom, steerFrom } from '../../components/Fly/controls';
import { createHub, maxConnections, renewAhead } from '../../utils/live/hub';
import {
  codeLife,
  createKey,
  maxPitch,
  readCode,
  readServerMessage,
  worldCentre,
  worldReach,
} from '../../utils/live/protocol';
import { qrCode } from '../../utils/live/qr';

import type { Page } from '@playwright/test';
import type { Hub } from '../../utils/live/hub';

/* ------------------------------------------------------------------
   The live layer (utils/live): the rules it keeps, checked on the hub
   itself with a clock of our own, then a phone and a desktop meeting
   through the site's real socket.
   ------------------------------------------------------------------ */

type Message = Record<string, unknown> & { t: string };

/** A socket with nobody at the other end: what the hub said to it, and whether it hung up */
function client(hub: Hub, life?: number) {
  const said: Message[] = [];
  const state = { closed: 0, buffered: 0 };
  const connection = hub.connect(
    {
      send: (data) => said.push(JSON.parse(data)),
      close: (code) => {
        state.closed = code ?? 1000;
      },
      get bufferedAmount() {
        return state.buffered;
      },
    },
    life
  );
  return {
    said,
    state,
    raw: connection.receive,
    say: (message: unknown) => connection.receive(JSON.stringify(message)),
    hangUp: connection.closed,
    last: () => said[said.length - 1],
    kinds: () => said.map(({ t }) => t),
  };
}

/** A hub on a clock the test moves */
function clocked() {
  const clock = { t: 1_000 };
  const hub = createHub({ now: () => clock.t, timers: false });
  const pass = (ms: number) => {
    clock.t += ms;
    hub.tick();
  };
  return { hub, pass };
}

const ship = (hub: Hub) => {
  const key = createKey();
  const visitor = client(hub);
  visitor.say({ t: 'roam', key });
  return { ...visitor, key, at: (...p: number[]) => visitor.say({ t: 'at', p }) };
};

test.describe('the sector', () => {
  test('visitors get each other’s position, heading and a made-up name, and nothing else', () => {
    const { hub, pass } = clocked();
    const [one, two] = [ship(hub), ship(hub)];
    one.at(1, 2, 3, 0.5, 0.1);
    two.at(-4, 5, -6, 0, 0);
    pass(100);

    const seen = two.last() as { t: string; s: unknown[][] };
    expect(Object.keys(seen).sort()).toEqual(['at', 'gone', 's', 't']);
    expect(seen.s).toEqual([[expect.stringMatching(/^[\w-]{8}$/), 100, 1, 2, 3, 0.5, 0.1]]);
    // Never the key a visitor carries on with, which would let someone else be them
    expect(JSON.stringify([one.said, two.said])).not.toContain(one.key);
    expect(JSON.stringify([one.said, two.said])).not.toContain(two.key);

    // Standing still says nothing; leaving is told
    const before = two.said.length;
    pass(100);
    expect(two.said).toHaveLength(before);
    one.hangUp();
    pass(100);
    expect(two.last()).toMatchObject({ s: [], gone: [seen.s[0][0]] });
  });

  test('a ship is held to the world and to the speed ships can fly', () => {
    const { hub, pass } = clocked();
    const [cheat, witness] = [ship(hub), ship(hub)];
    const where = () => {
      const { s } = witness.last() as unknown as { s: [string, ...number[]][] };
      return s[0].slice(2) as number[];
    };
    cheat.at(9e5, 0, 0, 50, 9);
    pass(100);
    const [x, y, z, yaw, pitch] = where();
    const [cx, cy, cz] = worldCentre;
    expect(Math.hypot(x - cx, y - cy, z - cz)).toBeLessThanOrEqual(worldReach + 0.1);
    expect(Math.abs(yaw)).toBeLessThanOrEqual(Math.PI);
    expect(pitch).toBeLessThanOrEqual(maxPitch);

    // Across the world in a tenth of a second: it gets as far as a ship could
    pass(100);
    cheat.at(-9e5, 0, 0, 0, 0);
    pass(100);
    expect(Math.hypot(where()[0] - x, where()[1] - y, where()[2] - z)).toBeLessThan(50);
  });

  test('a visitor back on a new connection is the same ship', () => {
    const { hub, pass } = clocked();
    const [one, two] = [ship(hub), ship(hub)];
    one.at(1, 0, 0, 0, 0);
    two.at(2, 0, 0, 0, 0);
    pass(100);
    const again = client(hub);
    again.say({ t: 'roam', key: one.key });
    expect(one.state.closed).toBeTruthy();
    // It is told of everyone afresh, and nobody hears of a departure
    pass(100);
    expect(again.last()).toMatchObject({
      t: 'ships',
      s: [[expect.any(String), 200, 2, 0, 0, 0, 0]],
    });
    again.say({ t: 'at', p: [1.5, 0, 0, 0, 0] });
    pass(100);
    const heard = two.said.filter(({ t }) => t === 'ships') as unknown as {
      s: string[][];
      gone: string[];
    }[];
    expect(new Set(heard.flatMap(({ s }) => s.map(([id]) => id))).size).toBe(1);
    expect(heard.flatMap(({ gone }) => gone)).toEqual([]);
  });
});

test.describe('a hostile client', () => {
  const rubbish: [name: string, raw: unknown][] = [
    ['not JSON', 'hello'],
    ['bytes', new Uint8Array([1, 2, 3])],
    ['nothing', ''],
    ['null', 'null'],
    ['a list', '[]'],
    ['an unknown kind', '{"t":"chat","text":"hi"}'],
    ['a kind from the prototype', '{"t":"constructor"}'],
    ['words for a position', '{"t":"at","p":["a",0,0,0,0]}'],
    ['infinity for a position', '{"t":"at","p":[1e999,0,0,0,0]}'],
    ['too few numbers', '{"t":"at","p":[0,0,0]}'],
    ['too many numbers', '{"t":"at","p":[0,0,0,0,0,0]}'],
    ['a key that isn’t one', '{"t":"roam","key":"<script>"}'],
    ['a second start', JSON.stringify({ t: 'roam', key: createKey() })],
    ['the phone’s controls without a phone', '{"t":"peer","m":{"t":"stick","s":[1,0,0,0,0,0]}}'],
    ['more than anyone has to say', `{"t":"ping","pad":"${'x'.repeat(20_000)}"}`],
  ];
  for (const [name, raw] of rubbish) {
    test(`is cut off for ${name}, and nobody else notices`, () => {
      const { hub, pass } = clocked();
      const [good, other, bad] = [ship(hub), ship(hub), ship(hub)];
      bad.raw(raw);
      expect(bad.state.closed).toBe(1008);
      good.at(1, 1, 1, 0, 0);
      other.at(0, 0, 0, 0, 0);
      pass(100);
      expect(good.state.closed).toBe(0);
      expect(other.last()).toMatchObject({
        t: 'ships',
        s: [[expect.any(String), 100, 1, 1, 1, 0, 0]],
      });
    });
  }

  test('is cut off for flooding, for silence and for never saying what it wants', () => {
    const { hub, pass } = clocked();
    const [flood, quiet, idle] = [ship(hub), ship(hub), client(hub)];
    for (let i = 0; i < 150; i++) flood.at(i, 0, 0, 0, 0);
    expect(flood.state.closed).toBe(1008);
    pass(6_000);
    expect(idle.state.closed).toBeTruthy();
    expect(quiet.state.closed).toBe(0);
    pass(26_000);
    expect(quiet.state.closed).toBeTruthy();
    expect(hub.counts()).toEqual({ connections: 0, rooms: 0, waiting: 0 });
  });

  test('can’t fill the server past its limit, or make it queue without end', () => {
    const { hub, pass } = clocked();
    const crowd = Array.from({ length: maxConnections }, () => client(hub));
    expect(crowd.every(({ state }) => !state.closed)).toBe(true);
    const late = client(hub);
    expect(late.kinds()).toEqual(['full']);
    expect(late.state.closed).toBeTruthy();
    crowd.forEach(({ hangUp }) => hangUp());

    // A client that has stopped reading misses beats, then is let go
    const [slow, other] = [ship(hub), ship(hub)];
    slow.state.buffered = 100_000;
    other.at(1, 0, 0, 0, 0);
    pass(100);
    expect(slow.kinds()).toEqual(['welcome']);
    slow.state.buffered = 1_000_000;
    slow.say({ t: 'ping' });
    expect(slow.state.closed).toBeTruthy();
  });
});

test.describe('pairing', () => {
  const host = (hub: Hub, code = '', key = createKey()) => {
    const desktop = client(hub);
    desktop.say({ t: 'host', key, code });
    return { ...desktop, key, code: (desktop.last() as unknown as { code: string }).code };
  };
  const meet = (hub: Hub, key: string) => {
    const desktop = client(hub);
    desktop.say({ t: 'meet', key });
    return desktop;
  };
  const join = (hub: Hub, code: string, key = '') => {
    const phone = client(hub);
    phone.say({ t: 'join', code, key });
    return phone;
  };
  const stick = { t: 'peer', m: { t: 'stick', s: [1, 0.5, -0.25, 1, 0, 1] } };

  test('a code introduces one phone, once', () => {
    const { hub } = clocked();
    const desktop = host(hub);
    expect(readCode(desktop.code)).toBe(desktop.code);
    const phone = join(hub, desktop.code);
    expect([desktop.last(), phone.last()]).toEqual([{ t: 'paired' }, { t: 'paired' }]);
    phone.say(stick);
    expect(desktop.last()).toEqual(stick);

    const second = join(hub, desktop.code);
    expect(second.kinds()).toEqual(['nobody']);
    expect(second.state.closed).toBeTruthy();
    phone.hangUp();
    expect(desktop.last()).toEqual({ t: 'left' });
  });

  test('a code runs out, and a wrong one is one guess a connection', () => {
    const { hub, pass } = clocked();
    const desktop = host(hub);
    const wrong = join(hub, desktop.code === 'AAAAAA' ? 'BBBBBB' : 'AAAAAA');
    expect(wrong.kinds()).toEqual(['nobody']);
    expect(wrong.state.closed).toBeTruthy();
    for (let waited = 0; waited <= codeLife; waited += 10_000) {
      desktop.say({ t: 'ping' });
      pass(10_000);
    }
    expect(desktop.kinds()).toContain('expired');
    expect(join(hub, desktop.code).kinds()).toEqual(['nobody']);
  });

  test('a desktop may post its code on other servers, and nobody else may', () => {
    const [here, there] = [clocked().hub, clocked().hub];
    const desktop = host(here);
    // The same code on a server that hasn't seen it, and again on this one
    const posted = host(there, desktop.code, desktop.key);
    expect(posted.last()).toEqual({ t: 'code', code: desktop.code });
    const newer = host(here, desktop.code, desktop.key);
    expect(desktop.state.closed).toBeTruthy();
    // Somebody else's key doesn't take it over
    const thief = host(here, desktop.code);
    expect(thief.kinds()).toEqual(['full']);
    expect(thief.state.closed).toBeTruthy();
    expect(join(here, desktop.code).last()).toEqual({ t: 'paired' });
    expect(newer.last()).toEqual({ t: 'paired' });
  });

  test('they meet again under a key, on new connections', () => {
    const { hub, pass } = clocked();
    const key = createKey();
    const phone = join(hub, '', key);
    expect(phone.kinds()).toEqual(['nobody']);
    const desktop = meet(hub, key);
    // The key is never shown as a code
    expect(desktop.last()).toEqual({ t: 'code', code: '' });
    expect(join(hub, '', key).last()).toEqual({ t: 'paired' });
    pass(100);
    expect(desktop.last()).toEqual({ t: 'paired' });
  });

  test('each end may only send its own kinds, within bounds', () => {
    const bad = (from: 'phone' | 'desktop', m: unknown) => {
      const { hub } = clocked();
      const desktop = host(hub);
      const phone = join(hub, desktop.code);
      const [sender, receiver] = from === 'phone' ? [phone, desktop] : [desktop, phone];
      sender.say({ t: 'peer', m });
      return { sender, receiver };
    };
    for (const [from, m] of [
      ['phone', { t: 'feel', k: 'bump', s: 1 }],
      ['phone', { t: 'view', state: 'flying', dock: 'about' }],
      ['phone', { t: 'stick', s: [1, 0, 0, 0, 0, 9] }],
      ['phone', { t: 'stick', s: [1, 0, 0, 0, 0, 0, 0] }],
      ['phone', { t: 'text', text: 'hello' }],
      ['desktop', { t: 'stick', s: [1, 0, 0, 0, 0, 0] }],
      ['desktop', { t: 'view', state: 'flying', dock: 'https://example.com' }],
      ['desktop', { t: 'key', key: 'short' }],
    ] as const) {
      const { sender, receiver } = bad(from, m);
      expect(sender.state.closed, JSON.stringify(m)).toBe(1008);
      expect(receiver.last(), JSON.stringify(m)).toEqual({ t: 'left' });
    }
    // Out of range is held to it; anything else in the message is left behind
    const { receiver } = bad('phone', { t: 'stick', s: [1, 50, -50, 2, 0, 0], extra: 'hello' });
    expect(receiver.last()).toEqual({ t: 'peer', m: { t: 'stick', s: [1, 1, -1, 1, 0, 0] } });
  });

  test('connections are warned before the platform ends them', () => {
    const { hub, pass } = clocked();
    const life = 300_000;
    const desktop = client(hub, life);
    desktop.say({ t: 'meet', key: createKey() });
    for (let t = 0; t < life - renewAhead - 10_000; t += 10_000) {
      pass(10_000);
      desktop.say({ t: 'ping' });
    }
    expect(desktop.kinds()).not.toContain('renew');
    pass(11_000);
    expect(desktop.kinds()).toContain('renew');
    expect(desktop.state.closed).toBe(0);
  });

  test('browsers read what the server says as strictly', () => {
    for (const raw of [
      '{"t":"ships","at":1,"s":[["<b>",0,0,0,0,0,0]],"gone":[]}',
      '{"t":"ships","at":1,"s":[["abcdefgh",0,1e999,0,0,0,0]],"gone":[]}',
      '{"t":"ships","at":1,"s":[],"gone":["a very long name indeed"]}',
      '{"t":"code","code":"<img src=x>"}',
      '{"t":"signal","d":{"type":"answer","sdp":"nonsense"}}',
    ]) {
      expect(readServerMessage(raw, 'host'), raw).toBeNull();
    }
  });
});

test('the QR code is the one scanners read', () => {
  // This exact pattern was read back by Apple's Vision framework
  const golden = [
    '1fc98f27f 1049e9541 175d9f25d 175851d5d 1752ac15d 105ef5541 1fd55557f 1220c00',
    '17c8e957c 99913a6d 26e35914 1b3271c9e 943248ab 1bf7170b d84ecda 1a0553bec',
    '1bfdca4b1 587df2ed 2fd28536 132bbd37f 27fb3cbb 18332c32d 17d1f5902 100ba4f3c',
    '12e8a85f3 15d7b15 1fc2e4b56 105673f1f 1757e69f8 175971699 1758c6664 1048d3e1c',
    '1fd10a1ea',
  ].join(' ');
  const rows = (qrCode('https://portfolio.lewishadden.com/fly#ABC234') ?? []).map((row) =>
    parseInt(row.map((on) => (on ? 1 : 0)).join(''), 2).toString(16)
  );
  expect(rows.join(' ')).toBe(golden);
  expect(qrCode('x'.repeat(214))).toBeNull();
});

test('leaning the phone steers the same way however it is held', () => {
  const near = (value: number) => expect.closeTo(value, 1);
  // Upright-ish in portrait: the right side dipping turns right, the top coming back climbs
  const upright = holdFrom(50, 0, 0);
  expect(steerFrom(holdFrom(50, 0, 0), upright)).toEqual({ x: near(0), y: near(0) });
  expect(steerFrom(holdFrom(50, 25, 0), upright).x).toBeGreaterThan(0.3);
  expect(steerFrom(holdFrom(70, 0, 0), upright).y).toBeLessThan(-0.5);
  expect(steerFrom(holdFrom(30, 0, 0), upright).y).toBeGreaterThan(0.5);
  // On its side, turned to the left (the screen says 90°): the phone's top is on the
  // left, so raising it is the right side dipping
  const side = holdFrom(0, -40, 90);
  expect(steerFrom(holdFrom(20, -40, 90), side).x).toBeGreaterThan(0.3);
  expect(steerFrom(holdFrom(-20, -40, 90), side).x).toBeLessThan(-0.3);
  expect(steerFrom(holdFrom(0, -60, 90), side).y).toBeLessThan(-0.5);
});

/* ----------------- Through the site's own socket ----------------- */

/** The address a page would be given, from a page: the browser checks it as it would for a visitor */
const liveAddress = (page: Page) =>
  page.evaluate(async () => {
    const response = await fetch('/api/live?v=1');
    const { socket } = (await response.json()) as { socket: string };
    const url = new URL(socket, window.location.href);
    url.protocol = url.protocol.replace('http', 'ws');
    return url.href;
  });

/** What the flight stick page says is wrong (Next keeps an alert of its own, for page changes) */
const alertOn = (page: Page) => page.locator('.fly').getByRole('alert');

interface Desk {
  desk: { socket: WebSocket; said: Message[] };
}

/** Plays the desktop's part from a page: opens a socket, says one thing, and keeps what it hears */
async function openDesk(page: Page, address: string, first: Message) {
  await page.evaluate(
    ([url, hello]) =>
      new Promise<void>((resolve, reject) => {
        const socket = new window.WebSocket(url as string);
        const said: Message[] = [];
        (window as unknown as Desk).desk = { socket: socket as unknown as WebSocket, said };
        socket.onmessage = ({ data }) => said.push(JSON.parse(data));
        socket.onerror = () => reject(new Error('no connection'));
        socket.onopen = () => {
          socket.send(JSON.stringify(hello));
          resolve();
        };
      }),
    [address, first] as const
  );
}

const heard = (page: Page) => page.evaluate(() => (window as unknown as Desk).desk.said);
const say = (page: Page, message: Message) =>
  page.evaluate((m) => (window as unknown as Desk).desk.socket.send(JSON.stringify(m)), message);

test.describe('a phone and a desktop', () => {
  test('pair by code, fly, lose each other and meet again', async ({ page, browser, baseURL }) => {
    await page.goto('/fly');
    const address = await liveAddress(page);
    const key = createKey();
    await openDesk(page, address, { t: 'host', key, code: '' });
    await expect.poll(async () => (await heard(page))[0]?.code).toMatch(/^[2-9A-Z]{6}$/);
    const code = (await heard(page))[0].code as string;

    // The phone: another browser altogether, sent here by the QR code
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const phone = await context.newPage();
    const errors: string[] = [];
    phone.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await phone.goto(`/fly#${code}`);
    await expect(phone.getByRole('heading', { name: 'Connected' })).toBeVisible();
    // The code goes no further than this page
    expect(new URL(phone.url()).hash).toBe('');
    await say(page, { t: 'peer', m: { t: 'key', key } });

    await phone.getByRole('button', { name: 'Steer by touch instead' }).tap();
    await expect(phone.getByRole('status')).toHaveText('Connected');
    const sticks = async () =>
      (await heard(page)).flatMap(({ m }) => {
        const inner = m as { t: string; s: number[] } | undefined;
        return inner?.t === 'stick' ? [inner.s] : [];
      });
    const throttle = phone.getByRole('slider', { name: 'Throttle' });
    await throttle.focus();
    await phone.keyboard.down('ArrowUp');
    await expect.poll(async () => (await sticks()).at(-1)?.[3]).toBe(1);
    await phone.keyboard.up('ArrowUp');
    await expect.poll(async () => (await sticks()).at(-1)?.[3]).toBe(0);
    const boost = phone.getByRole('button', { name: 'Boost' });
    await boost.focus();
    await phone.keyboard.down('Space');
    await expect.poll(async () => (await sticks()).at(-1)?.slice(3)).toEqual([1, 0, 1]);
    await phone.keyboard.up('Space');

    // In range of a station, the phone can dock
    await say(page, { t: 'peer', m: { t: 'view', state: 'flying', dock: 'about' } });
    await expect(phone.getByRole('button', { name: 'Dock at About' })).toBeVisible();

    // The desktop's connection goes; it comes back under the key
    await page.evaluate(() => (window as unknown as Desk).desk.socket.close());
    await expect(phone.getByRole('status')).toHaveText('Looking for your computer…');
    await openDesk(page, address, { t: 'meet', key });
    await expect(phone.getByRole('status')).toHaveText('Connected', { timeout: 20_000 });
    await expect.poll(async () => (await sticks()).length).toBeGreaterThan(0);

    // Over is over: no looking for it
    await say(page, { t: 'peer', m: { t: 'over' } });
    await expect(alertOn(phone)).toHaveText('Your computer ended the flight.');
    expect(errors).toEqual([]);
    await context.close();
  });

  test('a code nobody is showing is said to be so, plainly', async ({ page }) => {
    await openHydrated(page, '/fly');
    await page.getByRole('textbox', { name: 'Code' }).fill('abc');
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(alertOn(page)).toContainText('6 letters and numbers');
    await page.getByRole('textbox', { name: 'Code' }).fill('zzz-zzz');
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByRole('status')).toHaveText('Connecting to your computer…');
    await expect(alertOn(page)).toContainText('No computer is waiting', {
      timeout: 40_000,
    });
  });

  test('rubbish down a real socket ends that one and no other', async ({ page }) => {
    await page.goto('/fly');
    const address = await liveAddress(page);
    await openDesk(page, address, { t: 'roam', key: createKey() });
    await expect.poll(async () => (await heard(page))[0]?.t).toBe('welcome');
    const closed = await page.evaluate(
      (url) =>
        Promise.all(
          ['{"t":"chat","text":"hello"}', 'x'.repeat(50_000), '\u0000', '[[[['].map(
            (raw) =>
              new Promise<boolean>((resolve) => {
                const socket = new window.WebSocket(url);
                socket.onopen = () => socket.send(raw);
                socket.onclose = () => resolve(true);
                setTimeout(() => resolve(false), 10_000);
              })
          )
        ),
      address
    );
    expect(closed).toEqual([true, true, true, true]);
    await say(page, { t: 'ping' });
    await expect.poll(async () => (await heard(page)).map(({ t }) => t)).toContain('pong');
  });

  test('another site can’t open the socket', async ({ page }) => {
    await page.goto('/fly');
    const address = await liveAddress(page);
    const refused = await new Promise<boolean>((resolve) => {
      const socket = new WebSocket(address, { origin: 'https://example.com' });
      socket.on('open', () => resolve(false));
      socket.on('error', () => resolve(true));
    });
    expect(refused).toBe(true);
  });
});

test.describe('the flight stick page', () => {
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

  for (const theme of ['dark', 'light'] as const) {
    test(`has no WCAG 2.1 A/AA violations (${theme} theme)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await openHydrated(page, '/fly');
      await page.getByRole('button', { name: 'Connect' }).click();
      await expect(alertOn(page)).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
    });
  }

  test('is only itself: no site round it, no 3D world, and not for search engines', async ({
    page,
    request,
  }) => {
    const asked: string[] = [];
    page.on('request', (sent) => asked.push(sent.url()));
    await page.addInitScript(() => localStorage.removeItem('world'));
    await openHydrated(page, '/fly');
    await expect(page.getByRole('heading', { level: 1, name: 'Flight stick' })).toBeVisible();
    await page.waitForTimeout(2_500);
    await expect(page.locator('canvas, .header, .footer, .boot, .world')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-boot');
    expect(
      asked.filter((url) => /\/static\/(models|skies|basis)|googletagmanager/.test(url))
    ).toEqual([]);
    const html = await (await request.get('/fly')).text();
    expect(html).toContain('content="noindex, nofollow"');
    expect(html).not.toContain('rel="canonical"');
    expect(await (await request.get('/sitemap.xml')).text()).not.toContain('/fly<');
  });
});

test.describe('in free roam', () => {
  test.use({ world: 'on', reducedMotion: 'reduce' });

  test(
    'another visitor is told of, and a phone flies',
    { tag: '@webgl' },
    async ({ page, browser, baseURL }) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await openHydrated(page, '/');
      await page.waitForSelector('.world--ready', { state: 'attached', timeout: 120_000 });
      await page.waitForSelector('html:not([data-boot])', { state: 'attached', timeout: 60_000 });
      await page.getByRole('button', { name: 'Free roam' }).click();
      const hud = page.getByRole('region', { name: 'Explore mode' });
      const visitors = hud.getByRole('switch', { name: 'Other visitors' });
      await expect(visitors).toHaveAttribute('aria-checked', 'true');
      await expect(hud.getByText('Nobody else is here right now.')).toBeVisible();

      // Somebody else sets off
      const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
      const other = await context.newPage();
      await other.goto('/fly');
      const address = await liveAddress(other);
      await openDesk(other, address, { t: 'roam', key: createKey() });
      await say(other, { t: 'at', p: [0, 0, 20, 0, 0] });
      await expect(hud.getByText('One other visitor is here.')).toBeVisible({ timeout: 20_000 });

      // Switched off, we neither see nor are seen
      await visitors.focus();
      await page.keyboard.press('Enter');
      await expect(visitors).toHaveAttribute('aria-checked', 'false');
      await expect(hud.getByText('You fly alone, and nobody sees your ship.')).toBeVisible();
      const gone = async () => (await heard(other)).flatMap((m) => (m.gone as string[]) ?? []);
      await expect.poll(async () => (await gone()).length).toBeGreaterThan(0);

      // F shows a code; a phone uses it, and its throttle moves the ship
      await page.keyboard.press('KeyF');
      const panel = page.getByRole('dialog', { name: 'Fly with your phone' });
      await expect(panel.getByRole('img', { name: /QR code/ })).toBeVisible();
      const code = await panel.locator('.live-panel__code [aria-hidden]').textContent();
      await other.goto('/');
      await other.goto(`/fly#${code?.replace(' ', '')}`);
      await other.getByRole('button', { name: 'Steer by touch instead' }).click();
      await expect(hud.getByText('Phone connected')).toBeVisible();
      await expect(panel).toBeHidden();
      const distance = () => hud.locator('[data-station="contact"] [data-km]').textContent();
      const before = parseInt((await distance()) ?? '', 10);
      await other.getByRole('button', { name: 'Boost' }).focus();
      await other.keyboard.down('Space');
      await expect
        .poll(async () => before - parseInt((await distance()) ?? '', 10), { timeout: 60_000 })
        .toBeGreaterThan(20);
      await other.keyboard.up('Space');

      // Escape closes the panel before it leaves free roam
      await hud.getByRole('button', { name: 'Disconnect' }).focus();
      await page.keyboard.press('Enter');
      await expect(alertOn(other)).toHaveText('Your computer ended the flight.');
      await page.keyboard.press('KeyF');
      await expect(panel).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(hud).toBeVisible();
      expect(errors).toEqual([]);
      await context.close();
    }
  );

  test('a browser asking for privacy is taken at its word', { tag: '@webgl' }, async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'globalPrivacyControl', { value: true })
    );
    const sockets: string[] = [];
    page.on('websocket', (socket) => sockets.push(socket.url()));
    await openHydrated(page, '/');
    await page.waitForSelector('.world--ready', { state: 'attached', timeout: 120_000 });
    await page.waitForSelector('html:not([data-boot])', { state: 'attached', timeout: 60_000 });
    await page.getByRole('button', { name: 'Free roam' }).click();
    const hud = page.getByRole('region', { name: 'Explore mode' });
    const visitors = hud.getByRole('switch', { name: 'Other visitors' });
    await expect(visitors).toHaveAttribute('aria-checked', 'false');
    await expect(hud.getByText('Off, as your browser asks sites not to share.')).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(sockets).toEqual([]);
    // It is a default, not a lock: the switch still works
    await visitors.focus();
    await page.keyboard.press('Enter');
    await expect(hud.getByText('Nobody else is here right now.')).toBeVisible({ timeout: 20_000 });
  });

  test('without a live layer, free roam is as it was', { tag: '@webgl' }, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.route('**/api/live?*', (route) => route.fulfill({ json: { socket: null } }));
    await openHydrated(page, '/');
    await page.waitForSelector('.world--ready', { state: 'attached', timeout: 120_000 });
    await page.waitForSelector('html:not([data-boot])', { state: 'attached', timeout: 60_000 });
    await page.getByRole('button', { name: 'Free roam' }).click();
    const hud = page.getByRole('region', { name: 'Explore mode' });
    await expect(hud).toBeVisible();
    await page.waitForTimeout(2_000);
    await expect(hud.getByRole('switch')).toHaveCount(0);
    await expect(hud.getByRole('button', { name: /phone/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
