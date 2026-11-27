const test = require('node:test');
const assert = require('node:assert/strict');
const { money, monthKey, buildMonthlyRevenue, summarizeRevenue } = require('../lib/revenue');

const now = new Date();
const currentMonth = now.toISOString();
const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 6, 15).toISOString();

const lessons = [
  { status: 'completed', price: 100, teacher_name: 'Ana', scheduled_at: currentMonth },
  { status: 'completed', price: 200, teacher_name: 'Bruno', scheduled_at: currentMonth },
  { status: 'accepted', price: 80, teacher_name: 'Ana', scheduled_at: currentMonth },
  { status: 'completed', price: 50, teacher_name: 'Ana', scheduled_at: sixMonthsAgo }
];

test('money arredonda em centavos sem erro de ponto flutuante', () => {
  assert.equal(money(0.1 + 0.2), 0.3);
  assert.equal(money(45), 45);
});

test('monthKey usa formato ano-mês', () => {
  assert.match(monthKey('2026-11-27T10:00:00Z'), /^\d{4}-\d{2}$/);
});

test('summarizeRevenue calcula bruto, taxa, líquido e previsto', () => {
  const result = summarizeRevenue(lessons, 0.15);
  assert.equal(result.grossAll, 350);
  assert.equal(result.feeAll, 52.5);
  assert.equal(result.netAll, 297.5);
  assert.equal(result.grossMonth, 300);
  assert.equal(result.feeMonth, 45);
  assert.equal(result.netMonth, 255);
  assert.equal(result.pendingGross, 80);
  assert.equal(result.topTeachers[0].name, 'Bruno');
  assert.equal(result.topTeachers[0].gross, 200);
});

test('buildMonthlyRevenue retorna 6 meses, conta só concluídas e ignora fora da janela', () => {
  const months = buildMonthlyRevenue(lessons, 0.15);
  assert.equal(months.length, 6);
  assert.equal(months[5].key, monthKey(now));
  assert.equal(months[5].lessons, 2);
  assert.equal(months[5].gross, 300);
  assert.equal(months[5].fee, 45);
  assert.equal(months[5].net, 255);
  assert.equal(months[0].lessons, 0);
});
