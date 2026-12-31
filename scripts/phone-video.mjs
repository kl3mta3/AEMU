import { by, caption, card, go, hold, makeVideo, open, reveal, tap, write } from './video-kit.mjs';
import { fake } from './video-demo.mjs';
import { code, svg } from './video-qr.mjs';

const host = { on: false, port: 4791, listening: null, relay: 'public', runner: '', always: false, folder: 'C:\\Users\\Alex\\AEMU', publicReady: true, hasRelayKey: false, using: '', relayState: 'idle', relayProblem: '', local: ['192.168.1.20'], phones: [], live: [] };

async function before(page) {
  await fake(page, {
    hostGet: () => host,
    hostSet: body => Object.assign(host, body, { listening: 4791 }),
    hostInvite: body => {
      const expires = Date.now() + 600000;
      host.phones = [{ id: 'p1', name: body.name || 'My iPhone', state: 'waiting', expires }];
      return { id: 'p1', name: body.name || 'My iPhone', code, svg, expires };
    }
  });
  return () => {
    host.phones = [{ ...host.phones[0], state: 'paired', added: Date.now(), last: Date.now() }];
    host.live = [{ phone: 'p1', via: 'local' }];
    host.relayState = 'connected';
  };
}

async function perform(page, full, world, joined) {
  const panel = page.locator('#settings');
  await card(page, 'Pair a phone with AEMU', 'Use AEMU on this PC from your pocket.', 3200);
  await open(page);
  await caption(page, 'Phones are added in Settings, under Remote control.', 1200);
  await tap(page, page.locator('#open-settings'));
  await tap(page, page.locator('#settings-tab-remote'));
  await hold(900);
  await caption(page, 'It is off until you turn it on.');
  await tap(page, by(panel, 'Let paired phones control'));
  await panel.getByText('Listening on the local network').waitFor();
  await caption(page, 'If Windows asks, allow AEMU on private networks.', 3000);

  await caption(page, 'The + button adds a phone. Give it a name.');
  await tap(page, panel.locator('.settings-add'));
  await write(page, by(panel, 'Name for the phone'), 'My iPhone');
  await tap(page, panel.getByRole('button', { name: 'Show the pairing code' }));
  await panel.locator('.remote-qr').waitFor();
  await reveal(panel.locator('.remote-qr'), 0.18);
  await caption(page, 'Open AEMU on your phone, choose to connect to a PC, and scan this code.', 5200);
  await caption(page, 'Cannot scan it? Copy the code and paste it into the app instead.');
  await go(page, panel.getByRole('button', { name: 'Copy the code' }));
  await hold(3000);
  await caption(page, 'The code works once, and only for a short time.', 2800);

  joined();
  await tap(page, panel.getByRole('button', { name: 'Done', exact: true }));
  await panel.getByText(/Connected now through/).waitFor({ timeout: 15000 });
  await go(page, panel.getByText(/Connected now through/));
  await caption(page, 'That is it. The phone is paired and connected.', 3600);
  await caption(page, 'On your own network it connects directly. Away from home it still finds its way back, encrypted end to end.', 5000);
  await caption(page, 'Lost the phone? Revoke cuts it off straight away.');
  await go(page, panel.getByRole('button', { name: 'Revoke' }));
  await hold(3000);
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

await makeVideo(perform, 'AEMU-pair-a-phone', { demo: true, before });
