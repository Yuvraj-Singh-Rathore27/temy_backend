// Pure function, no database: node --test tests/plainMessage.test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainMessage } from '../src/utils/text.js';
import { messageSummary } from '../src/services/notificationService.js';

test('notification text drops chat formatting marks', () => {
  assert.equal(plainMessage('*Meeting* at _5pm_ ~today~ in `room 2`'), 'Meeting at 5pm today in room 2');
  assert.equal(plainMessage('run this:\n```bash\nnpm i\n```\nthanks'), 'run this:\nnpm i\nthanks');
  assert.equal(plainMessage('```one line```'), 'one line');
});

test('code, links and normal words are left as typed', () => {
  assert.equal(plainMessage('```\n*not bold*\n```'), '*not bold*');
  assert.equal(plainMessage('see https://x.com/_foo_/a_b ok'), 'see https://x.com/_foo_/a_b ok');
  assert.equal(plainMessage('my_var_name 2*3*4'), 'my_var_name 2*3*4');
  assert.equal(plainMessage('hello\nworld'), 'hello\nworld');
  assert.equal(plainMessage(''), '');
  assert.equal(plainMessage(null), '');
});

test('push summary uses the plain text and stays short', () => {
  assert.equal(messageSummary({ body: '*Hi* team' }), 'Hi team');
  assert.equal(messageSummary({ body: `\`\`\`\n${'x'.repeat(200)}\n\`\`\`` }), `${'x'.repeat(120)}…`);
  assert.equal(messageSummary({ body: '' }), 'New message');
  assert.equal(messageSummary({ body: 'caption', attachments: [{ kind: 'image' }] }), '📷 Photo caption');
});

test('lists and quotes read cleanly in notifications', () => {
  assert.equal(plainMessage('1. *Vishnu*\n2. Rahul'), '1. Vishnu\n2. Rahul');
  assert.equal(plainMessage('- milk\n* eggs'), '• milk\n• eggs');
  assert.equal(plainMessage('> please check\nok'), 'please check\nok');
  assert.equal(plainMessage('a - b and 2.5 kg'), 'a - b and 2.5 kg');
});
