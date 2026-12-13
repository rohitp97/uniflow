// What mentors might say when they try the machine off-script. Each line was run against the parser
// before the fixes; the comment marks the ones that failed then.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { understand } from '../public/lib/understand.js';

const data = JSON.parse(readFileSync(new URL('../public/data/route.json', import.meta.url)));
const START = 0;
const people = (r) => Object.fromEntries(r.passengers.map((p) => [p.type, p.count]));

const tickets = [
  ['I want to go to Silk Board', 'silk_board', { adult: 1 }],
  ['two tickets to Electronic City please', 'electronic_city', { adult: 2 }],
  ['one adult and two kids to Madiwala', 'madiwala', { adult: 1, child: 2 }],
  ['2 adults 1 child Kudlu Gate', 'kudlu_gate', { adult: 2, child: 1 }],
  ['me and my wife to Silk Board', 'silk_board', { adult: 1, ladies_free: 1 }], // was 1; the wife is a woman by the word, the speaker is not guessed
  ['mujhe aur meri biwi ko Silk Board', 'silk_board', { adult: 1, ladies_free: 1 }],
  ['me and my friend to Silk Board', 'silk_board', { adult: 2 }],
  ['family of four to Electronic City', 'electronic_city', { adult: 4 }],
  ['three people Bommanahalli', 'bommanahalli', { adult: 3 }],
  ['mujhe Silk Board tak jaana hai do log', 'silk_board', { adult: 2 }],
  ['nanage Silk Board ge hogbeku', 'silk_board', { adult: 1 }],
  ['Silk Board ge ibbaru', 'silk_board', { adult: 2 }],
  ['ಎರಡು ಮಕ್ಕಳು ಮಡಿವಾಳ', 'madiwala', { child: 2 }],
  ['Madiwala two half tickets', 'madiwala', { child: 2 }],
  ['one senior citizen Electronic City', 'electronic_city', { senior: 1 }],
  ['St Johns', 'madiwala', { adult: 1 }],
  ['the last stop', 'electronic_city', { adult: 1 }], // was not understood
  ['next stop', 'corporation', { adult: 1 }], // was not understood
  ['agla stop do ticket', 'corporation', { adult: 2 }],
  ['Silk Board, sorry, Bommanahalli', 'bommanahalli', { adult: 1 }],
  ['Electronic City Phase 1', 'electronic_city', { adult: 1 }],
  ['Infosys campus', 'electronic_city', { adult: 1 }],
  ['Forum mall', 'christ', { adult: 1 }],
  ['ten tickets Silk Board', 'silk_board', { adult: 10 }],
  ['twenty five tickets Silk Board', 'silk_board', { adult: 25 }], // was 5
  ['ippattu eradu ticket Silk Board', 'silk_board', { adult: 22 }],
];

for (const [said, stopId, counts] of tickets) {
  test(`ticket: "${said}"`, () => {
    const r = understand(said, data, START);
    assert.equal(r.status, 'ok', JSON.stringify(r));
    assert.equal(r.stopId, stopId);
    assert.deepEqual(people(r), counts);
  });
}

test('"daily pass" sells a pass, never a ticket to Dairy Circle', () => { // was a Dairy Circle ticket
  for (const said of ['daily pass', 'ondu daily pass', 'ek din ka pass', 'one day pass']) {
    const r = understand(said, data, START);
    assert.equal(r.status, 'pass_sale', said);
    assert.equal(r.passType, 'daily', said);
  }
});

test('weekly and monthly passes, with a count', () => {
  assert.deepEqual([understand('weekly pass beku', data, START)].map((r) => [r.status, r.passType, r.count]), [['pass_sale', 'weekly', 1]]);
  assert.deepEqual([understand('two monthly passes', data, START)].map((r) => [r.status, r.passType, r.count]), [['pass_sale', 'monthly', 2]]);
});

test('a passenger who already has a pass is asked to show it', () => {
  for (const said of ['I have a pass', 'pass ide', 'mere paas pass hai', 'monthly pass ide']) {
    assert.equal(understand(said, data, START).status, 'pass_check', said);
  }
});

test('the pass readback goes out in the language the passenger used', () => {
  assert.equal(understand('pass ide', data, START).language, 'kn');
  assert.equal(understand('mere paas pass hai', data, START).language, 'hi');
  assert.equal(understand('pass irukku', data, START).language, 'ta');
  assert.equal(understand('I have a pass', data, START).language, 'en');
});

test('"paas" (near) is still near, not a pass', () => {
  assert.equal(understand('hospital ke paas ek ticket', data, START).status, 'choose');
});

test('asking the fare answers it instead of selling', () => { // was a ticket order
  for (const said of ['what is the fare to Silk Board', 'Silk Board kitna hai', 'Silk Board ge eshtu', 'how much is it to Madiwala']) {
    const r = understand(said, data, START);
    assert.equal(r.status, 'fare', said);
  }
  assert.equal(understand('two tickets to Silk Board, how much', data, START).status, 'ok');
});

test('cancel goes back without a ticket', () => { // was "say it again"
  for (const said of ['cancel', 'beda', 'rehne do', 'venda']) assert.equal(understand(said, data, START).status, 'cancel', said);
});

test('half a name is offered, not issued', () => { // was not understood
  const r = understand('silk', data, START);
  assert.equal(r.status, 'choose');
  assert.equal(r.options[0].stopId, 'silk_board');
});

test('well-known places off the route get the nearest stop', () => { // BTM was not understood
  const r = understand('BTM Layout', data, START);
  assert.equal(r.status, 'off_route');
  assert.equal(r.suggestion, 'madiwala');
  assert.equal(understand('HSR Layout ek ticket', data, START).suggestion, 'bommanahalli');
});

test('big groups are flagged for a head count', () => {
  assert.equal(understand('twenty five tickets Silk Board', data, START).bigGroup, true);
  assert.equal(understand('two tickets Silk Board', data, START).bigGroup, false);
});

test('things that are not requests stay unmatched', () => {
  for (const said of ['ticket', 'hello', 'daily', 'kal office mein meeting tha yaar']) {
    assert.ok(['no_match', 'empty'].includes(understand(said, data, START).status), said);
  }
});
