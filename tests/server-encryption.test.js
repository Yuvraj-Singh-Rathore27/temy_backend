import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { auth, closeAll, connectUsers, pool, registerUser, resetDatabase, startServer } from './helpers.js';

let server;
let request;
let alice;
let bob;
let carol;
let chat;

const send = (user, conversationId, body) => request.post(`/api/conversations/${conversationId}/messages`).set(auth(user.token)).send({ body }).expect(201);
const stored = async (id) => (await pool.query('SELECT body FROM messages WHERE id = ?', [id]))[0][0].body;

before(async () => {
  await resetDatabase();
  server = await startServer();
  request = server.request;
  alice = await registerUser(request, { name: 'Alice Server' });
  bob = await registerUser(request, { name: 'Bob Server' });
  carol = await registerUser(request, { name: 'Carol Outside' });
  chat = await connectUsers(request, alice, bob);
});

after(async () => {
  await server.close();
  await closeAll();
});

describe('server-side message encryption', () => {
  test('the database holds only ciphertext; any signed-in device reads the text', async () => {
    const { body } = await send(alice, chat.id, 'quarterly révenue plan');
    assert.equal(body.message.body, 'quarterly révenue plan');
    assert.equal(body.message.e2ee, null);
    const raw = await stored(body.message.id);
    assert.match(raw, /^enc:v1:/);
    assert.ok(!raw.includes('quarterly'));

    // No device id or keys: a brand-new device only needs the login.
    const history = (await request.get(`/api/conversations/${chat.id}/messages`).set(auth(bob.token)).expect(200)).body.messages;
    assert.equal(history.find((m) => m.id === body.message.id).body, 'quarterly révenue plan');
    const conversation = (await request.get(`/api/conversations/${chat.id}`).set(auth(bob.token)).expect(200)).body.conversation;
    assert.equal(conversation.lastMessage.body, 'quarterly révenue plan');
  });

  test('search compares decrypted text, ignoring case and accents, for participants only', async () => {
    const found = (await request.get('/api/messages/search').query({ q: 'REVENUE' }).set(auth(bob.token)).expect(200)).body.messages;
    assert.deepEqual(found.map((m) => m.body), ['quarterly révenue plan']);
    assert.equal((await request.get('/api/messages/search').query({ q: 'revenue' }).set(auth(carol.token)).expect(200)).body.messages.length, 0);
  });

  test('replies, edits and forwards stay readable, and are stored encrypted', async () => {
    const original = (await send(alice, chat.id, 'draft one')).body.message;
    const reply = (await request.post(`/api/conversations/${chat.id}/messages`).set(auth(bob.token)).send({ body: 'ok', replyToId: original.id }).expect(201)).body.message;
    assert.equal(reply.replyTo.body, 'draft one');

    const edited = (await request.patch(`/api/messages/${original.id}`).set(auth(alice.token)).send({ body: 'draft two' }).expect(200)).body.message;
    assert.equal(edited.body, 'draft two');
    assert.match(await stored(original.id), /^enc:v1:/);

    const forwarded = (await request.post(`/api/messages/${original.id}/forward`).set(auth(alice.token)).send({ conversationIds: [chat.id] }).expect(201)).body.messages[0];
    assert.equal(forwarded.body, 'draft two');
    assert.match(await stored(forwarded.id), /^enc:v1:/);
  });

  test('text saved before encryption still reads; a damaged value gives empty text', async () => {
    const message = (await send(alice, chat.id, 'to be replaced')).body.message;
    await pool.query('UPDATE messages SET body = ? WHERE id = ?', ['written long ago', message.id]);
    const read = async () => (await request.get(`/api/conversations/${chat.id}/messages`).set(auth(bob.token)).expect(200)).body.messages.find((m) => m.id === message.id).body;
    assert.equal(await read(), 'written long ago');

    await pool.query('UPDATE messages SET body = ? WHERE id = ?', ['enc:v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAA', message.id]);
    assert.equal(await read(), '');
  });
});
