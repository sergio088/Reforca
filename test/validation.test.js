const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeEmail,
  isEmail,
  validPrice,
  validDuration,
  parseTags,
  isHttpsUrl,
  detectImageType
} = require('../lib/validation');

test('normalizeEmail remove espaços e converte para minúsculas', () => {
  assert.equal(normalizeEmail('  Aluno@Exemplo.COM  '), 'aluno@exemplo.com');
});

test('isEmail aceita e rejeita formatos comuns', () => {
  assert.equal(isEmail('a@b.com'), true);
  assert.equal(isEmail('sem-arroba'), false);
  assert.equal(isEmail(''), false);
});

test('validPrice respeita os limites de R$ 20 a R$ 500', () => {
  assert.equal(validPrice(20), true);
  assert.equal(validPrice(500), true);
  assert.equal(validPrice(19), false);
  assert.equal(validPrice(501), false);
  assert.equal(validPrice(40.5), false);
  assert.equal(validPrice('50'), true);
});

test('validDuration aceita apenas inteiros entre 15 e 180', () => {
  assert.equal(validDuration(15), true);
  assert.equal(validDuration(180), true);
  assert.equal(validDuration(14), false);
  assert.equal(validDuration(181), false);
  assert.equal(validDuration('60'), true);
});

test('parseTags remove duplicados, vazios e limita a 8 itens', () => {
  assert.deepEqual(parseTags([' Álgebra ', 'Álgebra', '', 'Geometria']), ['Álgebra', 'Geometria']);
  assert.deepEqual(parseTags('não é array'), []);
  assert.equal(parseTags(Array.from({ length: 20 }, (_, i) => `tag${i}`)).length, 8);
});

test('isHttpsUrl bloqueia esquemas non-https e URLs inválidas', () => {
  assert.equal(isHttpsUrl('https://www.youtube.com/watch?v=1'), true);
  assert.equal(isHttpsUrl('http://exemplo.com'), false);
  assert.equal(isHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isHttpsUrl('nao-e-url'), false);
});

test('detectImageType identifica assinaturas reais de imagem', () => {
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg');
  assert.equal(detectImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), 'image/png');
  assert.equal(detectImageType(Buffer.from('RIFF0000WEBPVP8 ', 'ascii')), 'image/webp');
  assert.equal(detectImageType(Buffer.from(' arquivo qualquer ')), null);
  assert.equal(detectImageType(null), null);
});
