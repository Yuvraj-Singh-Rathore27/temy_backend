import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { auth, closeAll, connectUsers, registerUser, resetDatabase, startServer } from './helpers.js';

let server;
let request;
let alice;
let bob;
let carol;
let chat;

const people = (user, id) => request.get(`/api/messages/${id}/reactions`).set(auth(user.token));

before(async () => {
  await resetDatabase();
  server = await startServer();
  request = server.request;
  alice = await registerUser(request, { name: 'Alice React' });
  bob = await registerUser(request, { name: 'Bob React' });
  carol = await registerUser(request, { name: 'Carol Outside' });
  chat = await connectUsers(request, alice, bob);
});

after(async () => {
  await server.close();
  await closeAll();
});

describe('who reacted to a message', () => {
  test('lists names and emoji, my own reaction first, and only for people in the chat', async () => {
    const message = (await request.post(`/api/conversations/${chat.id}/messages`).set(auth(alice.token)).send({ body: 'react to me' }).expect(201)).body.message;
    await request.put(`/api/messages/${message.id}/reaction`).set(auth(bob.token)).send({ emoji: '😂' }).expect(200);
    await request.put(`/api/messages/${message.id}/reaction`).set(auth(alice.token)).send({ emoji: '❤️' }).expect(200);

    const mine = (await people(alice, message.id).expect(200)).body.reactions;
    assert.deepEqual(mine.map((r) => [r.name, r.emoji]), [['Alice React', '❤️'], ['Bob React', '😂']]);
    const theirs = (await people(bob, message.id).expect(200)).body.reactions;
    assert.equal(theirs[0].name, 'Bob React');
    await people(carol, message.id).expect(404);

    await request.delete(`/api/messages/${message.id}/reaction`).set(auth(alice.token)).expect(200);
    assert.deepEqual((await people(alice, message.id).expect(200)).body.reactions.map((r) => r.name), ['Bob React']);
  });

  test('a photo is hidden from someone that person blocked', async () => {
    const message = (await request.post(`/api/conversations/${chat.id}/messages`).set(auth(alice.token)).send({ body: 'photo privacy' }).expect(201)).body.message;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==', 'base64');
    await request.put('/api/profile/avatar').set(auth(bob.token)).attach('avatar', png, 'b.png').expect(200);
    await request.put(`/api/messages/${message.id}/reaction`).set(auth(bob.token)).send({ emoji: '😂' }).expect(200);
    assert.ok((await people(alice, message.id).expect(200)).body.reactions[0].avatarUrl);
    await request.post('/api/blocks').set(auth(bob.token)).send({ userId: alice.user.id }).expect((res) => assert.ok(res.status < 300));
    assert.equal((await people(alice, message.id).expect(200)).body.reactions[0].avatarUrl, null);
  });
});
