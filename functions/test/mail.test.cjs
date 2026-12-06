const test = require('node:test');
const assert = require('node:assert/strict');
const {buildMessage} = require('../mail.cjs');
test('creates a UTF-8 MIME message with a PDF attachment', () => {
 const raw = buildMessage({to:'client@example.com',subject:'Your quotation',body:'Hello ₹500',attachments:[{name:'Quotation.pdf',bytes:Buffer.from('%PDF-example')}]});
 const message = Buffer.from(raw,'base64url').toString();
 assert.match(message,/To: client@example.com/); assert.match(message,/filename="Quotation.pdf"/); assert.ok(message.includes(Buffer.from('%PDF-example').toString('base64')));
});
test('rejects injected recipient and attachment headers', () => {
 assert.throws(()=>buildMessage({to:'client@example.com\r\nBcc: other@example.com',subject:'Hi',body:'Hello'}));
 assert.throws(()=>buildMessage({to:'client@example.com',subject:'Hi',body:'Hello',attachments:[{name:'bad\r\n.pdf',bytes:Buffer.from('x')}]}));
});
