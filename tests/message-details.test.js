import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { auth, closeAll, connectUsers, pool, registerUser, resetDatabase, startServer } from './helpers.js';
import { messageService } from '../src/services/messageService.js';

let server;
let request;
let alice;
let bob;
let carol;
let dave;
let groupId;

const send = async (user, conversationId, body) =>
  (await request.post(`/api/conversations/${conversationId}/messages`).set(auth(user.token)).send({ body }).expect(201)).body.message;
const details = (user, id) => request.get(`/api/messages/${id}/details`).set(auth(user.token));
const receipt = (user, conversationId, upToId, kind) => messageService.markReceipt({ userId: user.user.id, conversationId, upToId, kind });

before(async () => {
  await resetDatabase();
  server = await startServer();
  request = server.request;
  alice = await registerUser(request, { name: 'Alice Details' });
  bob = await registerUser(request, { name: 'Bob Details' });
  carol = await registerUser(request, { name: 'Carol Details' });
  dave = await registerUser(request, { name: 'Dave Details' });
  for (const other of [bob, carol, dave]) await connectUsers(request, alice, other);
  const res = await request.post('/api/groups').set(auth(alice.token)).send({ name: 'Details', memberIds: [bob.user.id, carol.user.id] }).expect(201);
  groupId = res.body.conversation?.id ?? res.body.group?.id ?? res.body.id;
});

after(async () => {
  await server.close();
  await closeAll();
});

describe('message details', () => {
  test('a group message shows who got it, who read it, and when', async () => {
    const message = await send(alice, groupId, 'details please');
    const empty = (await details(alice, message.id).expect(200)).body;
    assert.deepEqual([empty.total, empty.readCount, empty.deliveredCount], [2, 0, 0]);

    await receipt(carol, groupId, message.id, 'delivered');
    await receipt(bob, groupId, message.id, 'read');
    const body = (await details(alice, message.id).expect(200)).body;
    assert.deepEqual([body.total, body.readCount, body.deliveredCount], [2, 1, 2]);
    const byName = Object.fromEntries(body.members.map((m) => [m.name, m]));
    assert.equal(byName['Bob Details'].status, 'read');
    assert.ok(byName['Bob Details'].readAt);
    assert.ok(byName['Bob Details'].deliveredAt);
    assert.equal(byName['Carol Details'].status, 'delivered');
    assert.equal(byName['Carol Details'].readAt, null);
    assert.ok(byName['Carol Details'].deliveredAt);
  });

  test('the read time is when the point first reached the message, and later reads do not change it', async () => {
    const first = await send(alice, groupId, 'first');
    await receipt(bob, groupId, first.id, 'read');
    const before = (await details(alice, first.id).expect(200)).body.members.find((m) => m.name === 'Bob Details').readAt;
    const second = await send(alice, groupId, 'second');
    await new Promise((resolve) => setTimeout(resolve, 20));
    await receipt(bob, groupId, second.id, 'read');
    const after = (await details(alice, first.id).expect(200)).body.members.find((m) => m.name === 'Bob Details').readAt;
    assert.equal(after, before);
    const later = (await details(alice, second.id).expect(200)).body.members.find((m) => m.name === 'Bob Details').readAt;
    assert.ok(new Date(later) >= new Date(before));
  });

  test('only the sender can see details; other people get no access', async () => {
    const message = await send(alice, groupId, 'private receipts');
    await details(bob, message.id).expect(403);
    await details(dave, message.id).expect(404);
  });

  test('someone added after the message was sent is not counted', async () => {
    const message = await send(alice, groupId, 'before dave');
    await new Promise((resolve) => setTimeout(resolve, 20));
    await request.post(`/api/groups/${groupId}/members`).set(auth(alice.token)).send({ userIds: [dave.user.id] }).expect((res) => assert.ok(res.status < 300));
    const body = (await details(alice, message.id).expect(200)).body;
    assert.equal(body.total, 2);
    assert.ok(!body.members.some((m) => m.name === 'Dave Details'));
  });

  test('reads from before times were saved count, without a time', async () => {
    const message = await send(alice, groupId, 'older read');
    await pool.query('UPDATE conversation_participants SET last_read_message_id = ?, last_delivered_message_id = ? WHERE conversation_id = ? AND user_id = ?', [message.id, message.id, groupId, carol.user.id]);
    await pool.query('DELETE FROM message_receipt_marks WHERE conversation_id = ? AND user_id = ?', [groupId, carol.user.id]);
    const carolRow = (await details(alice, message.id).expect(200)).body.members.find((m) => m.name === 'Carol Details');
    assert.equal(carolRow.status, 'read');
    assert.equal(carolRow.readAt, null);
  });

  test('receipts and details keep working if the migration has not run yet', async () => {
    const message = await send(alice, groupId, 'no table');
    await pool.query('RENAME TABLE message_receipt_marks TO message_receipt_marks_hidden');
    try {
      await receipt(bob, groupId, message.id, 'read');
      const bobRow = (await details(alice, message.id).expect(200)).body.members.find((m) => m.name === 'Bob Details');
      assert.equal(bobRow.status, 'read');
      assert.equal(bobRow.readAt, null);
    } finally {
      await pool.query('RENAME TABLE message_receipt_marks_hidden TO message_receipt_marks');
    }
  });

  test('a one-to-one message shows the other person', async () => {
    const chat = (await request.post('/api/conversations').set(auth(alice.token)).send({ userId: bob.user.id })).body.conversation;
    const message = await send(alice, chat.id, 'direct');
    await receipt(bob, chat.id, message.id, 'read');
    const body = (await details(alice, message.id).expect(200)).body;
    assert.deepEqual([body.total, body.readCount, body.deliveredCount], [1, 1, 1]);
    assert.equal(body.members[0].name, 'Bob Details');
    assert.ok(body.members[0].readAt);
  });

  test('a deleted message has no details', async () => {
    const message = await send(alice, groupId, 'gone');
    await request.delete(`/api/messages/${message.id}`).query({ scope: 'everyone' }).set(auth(alice.token)).expect((res) => assert.ok(res.status < 300));
    await details(alice, message.id).expect(400);
  });
});
