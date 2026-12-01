import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { NativeController } from '../native-controller.mjs';

// Только память и потоки; проверяем маршрутизацию, не отправляя ничего в Windows.
function fixture() {
  const child = Object.assign(new EventEmitter(), {stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});
  const c = new NativeController(), commands = [];
  child.stdin.on('data', chunk => commands.push(chunk.toString()));
  c.attach(child); child.stdout.write('READY\n');
  return {c,child,commands};
}
const a='a'.repeat(32),b='b'.repeat(32),p='1'.repeat(32),q='2'.repeat(32);
const signal = () => new AbortController().signal;

test('Два баннера одного окна: клик выбирает старший билет, не последний созданный',async () => {
  const {c,child}=fixture();
  const both=[c.show(p,a,'A','?',true),c.show(p,b,'B','?',true)];
  child.stdout.write(`SHOWN ${a}\nSHOWN ${b}\n`); await Promise.all(both);
  child.stdout.write(`CLICK ${a}\nCLICK ${a}\n`); assert.deepEqual(await c.poll(p,signal()),[a]);
  c.close(p,a); child.stdout.write(`CLICK ${b}\n`); assert.deepEqual(await c.poll(p,signal()),[b]);
  c.dispose();
});

test('Клик по первому из двух билетов идёт строго владельцу, погашается после CLOSE',async () => {
  const {c,child,commands}=fixture();
  const shown = [c.show(p,a,'Первый','A\nБ',true),c.show(q,b,'Второй','',false)];
  assert.equal(commands.length,2); assert.equal(commands[0].split(' ')[3],Buffer.from('Первый').toString('base64'));
  child.stdout.write(`SHOWN ${a}\nSHOWN ${b}\n`); assert.deepEqual(await Promise.all(shown),[204,204]);
  c.close(q,a); assert.equal(commands.length,2);
  const reading=c.poll(p,signal()); child.stdout.write(`CLICK ${a}\n`);
  assert.deepEqual(await reading,[a]); assert.deepEqual(await c.poll(p,signal()),[a]);
  c.close(p,a); child.stdout.write(`CLICK ${a}\n`); assert.deepEqual(await c.poll(p,signal()),[]);
  assert.equal(c.tickets.get(b).clicked,false); c.dispose();
});
test('Явный отказ отличается от обрыва после SHOW. Конфликт билетов не вызывает новый SHOW.',async () => {
  const {c,child,commands}=fixture(); const first=c.show(p,a,'A','',false);
  assert.equal(await c.show(q,a,'B','',false),409); child.stdout.write(`FAILED ${a}\n`); assert.equal(await first,503);
  const second=c.show(q,b,'B','',false); child.emit('close',1); assert.equal(await second,504);
  assert.equal(await c.show(p,a,'A','',false),503); assert.equal(commands.filter(x=>x.startsWith('SHOW')).length,2);
});
test('Отмена poll освобождает ожидание; отозванный билет не открывается от задержанного CLICK',async () => {
  const {c,child}=fixture(); const first=c.show(p,a,'A','A',true); child.stdout.write(`SHOWN ${a}\n`); await first;
  const abort=new AbortController(); const waiting=c.poll(p,abort.signal); abort.abort(); assert.deepEqual(await waiting,[]); assert.equal(c.waiters.size,0);
  const canceled=c.poll(p,signal()); c.close(p,a); child.stdout.write(`CLICK ${a}\n`); assert.deepEqual(await canceled,[]); c.dispose();
});
