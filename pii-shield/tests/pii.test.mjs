import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(__dirname, '../index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

// Extract exact <script id="core-engine"> from index.html so tests verify live shipped code
const engineMatch = html.match(/<script id="core-engine">([\s\S]*?)<\/script>/);
assert.ok(engineMatch, 'Expected <script id="core-engine"> inside pii-shield/index.html');

const sandbox = {};
new Function('globalThis', engineMatch[1])(sandbox);
const E = sandbox.PiiShieldEngine;
assert.ok(E, 'PiiShieldEngine must be attached to globalThis');

const passed = [];
function test(name, fn) {
  fn();
  passed.push(name);
  console.log(`PASS: ${name}`);
}

// 1. Static single-file, Network=0, compliance & SEO invariants
test('1. Static single-file, Network=0, zero <input type=file>, and SEO invariants', () => {
  assert.equal(/<script[^>]+src\s*=/.test(html), false, 'Must have zero external <script src>');
  assert.equal(/<link[^>]+rel=["']stylesheet["'][^>]+href\s*=/.test(html), false, 'Must have zero external stylesheets');
  assert.equal(/<input[^>]+type=["']file["']/i.test(html), false, 'Must have zero <input type="file"> prompts');
  assert.equal(/<img\b[^>]*\ssrc=["']https?:\/\//i.test(html), false, 'Initial DOM must not eager-fetch external img src');
  assert.ok(html.includes('https://zidliu11-ops.github.io/pii-shield/'), 'Canonical URL must be present');
  assert.ok(html.includes('https://zidliu11-ops.github.io/wechat-tip-qr.jpg'), 'Canonical QR URL must be present');
  assert.ok(html.includes('"@type": "SoftwareApplication"'), 'SoftwareApplication JSON-LD must be present');
  assert.ok(html.includes('zid.liu11@gmail.com'), 'Contact email must be present');
  assert.ok(html.includes('下载单文件离线版'), 'Single-file offline download CTA must be present');
});

// 2. Mainland China ID Card ISO 7064 Mod 11-2 checksum & calendar validation
test('2. Mainland China 18-digit ID card ISO 7064 Mod 11-2 and real-date validation', () => {
  assert.equal(E.validateChinaIdCard('11010519900307451X'), true, 'Valid ID ending in X');
  assert.equal(E.validateChinaIdCard('11010519900307451x'), true, 'Valid ID ending in lowercase x');
  assert.equal(E.validateChinaIdCard('310115198811230010'), true, 'Valid ID ending in digit 0');
  assert.equal(E.validateChinaIdCard('110105199003074519'), false, 'Invalid checksum must fail');
  assert.equal(E.validateChinaIdCard('110105199902294511'), false, 'Non-leap year Feb 29 must fail');
  assert.equal(E.validateChinaIdCard('99010519900307451X'), false, 'Invalid province code 99 must fail');

  const res = E.maskText('合法：11010519900307451X；错码：110105199003074519；长单号：9911010519900307451X88');
  assert.equal(res.stats.idcard, 1);
  assert.ok(res.maskedText.includes('合法：[身份证_01]'));
  assert.ok(res.maskedText.includes('错码：110105199003074519'));
  assert.ok(res.maskedText.includes('长单号：9911010519900307451X88'));
});

// 3. Bank card Luhn checksum validation (16-19 digits, grouped & contiguous)
test('3. Bank card Luhn checksum validation and false-positive rejection', () => {
  assert.equal(E.validateLuhn('6222021001123456789'), true, '19-digit valid Luhn card');
  assert.equal(E.validateLuhn('6225880123456783'), true, '16-digit valid Luhn card');
  assert.equal(E.validateLuhn('6225 8801 2345 6783'), true, 'Spaced 16-digit valid Luhn card');
  assert.equal(E.validateLuhn('6222021001123456788'), false, 'Invalid Luhn must fail');
  assert.equal(E.validateLuhn('0000000000000000'), false, 'All-zero string must fail');

  const res = E.maskText('卡1：6222021001123456789，卡2：6225-8801-2345-6783，假卡：6222021001123456788，全零：0000000000000000');
  assert.equal(res.stats.bankcard, 2);
  assert.ok(res.maskedText.includes('卡1：[银行卡_01]'));
  assert.ok(res.maskedText.includes('卡2：[银行卡_02]'));
  assert.ok(res.maskedText.includes('假卡：6222021001123456788'));
  assert.ok(res.maskedText.includes('全零：0000000000000000'));
});

// 4. China mobile phone boundary safety & formatting
test('4. Mainland China mobile phone detection with strict digit-boundary safety', () => {
  const input = '联系 13812345678 或 186-0012-3456，非手机 12812345678，订单 2026138123456789 不应被误伤';
  const res = E.maskText(input);
  assert.equal(res.stats.phone, 2);
  assert.ok(res.maskedText.includes('联系 [手机号_01] 或 [手机号_02]'));
  assert.ok(res.maskedText.includes('非手机 12812345678'));
  assert.ok(res.maskedText.includes('订单 2026138123456789'));
});

// 5. Unified Social Credit Code / Chinese Tax ID
test('5. Unified Social Credit Code (18-char 91/92/93) & GB 32100 checksum validation', () => {
  assert.equal(E.validateUsccChecksum('91310115MA1K38X20T'), true);
  assert.equal(E.validateUsccChecksum('91110108MA01B7K920'), true);
  assert.equal(E.validateUsccChecksum('91310115MA1K38X20A'), false);

  const res = E.maskText('企业A税号：91310115MA1K38X20T，企业B税号：92330106MA28ABCD12，纯数字串：910000001234567891');
  assert.equal(res.stats.taxid, 2);
  assert.ok(res.maskedText.includes('企业A税号：[税号_01]'));
  assert.ok(res.maskedText.includes('企业B税号：[税号_02]'));
  assert.ok(res.maskedText.includes('纯数字串：910000001234567891'));
});

// 6. Email detection
test('6. Email detection and non-email @artifact exclusion', () => {
  const res = E.maskText('发邮件给 zhang.wei+vip@xinghe-tech.cn 和 finance@company.com.cn，忽略 icon@2x.png');
  assert.equal(res.stats.email, 2);
  assert.ok(res.maskedText.includes('[邮箱_01]'));
  assert.ok(res.maskedText.includes('[邮箱_02]'));
  assert.ok(res.maskedText.includes('icon@2x.png'));
});

// 7. IPv4 detection & version-number exclusion
test('7. IPv4 detection skips semver/version strings and out-of-range octets', () => {
  const res = E.maskText('主机 10.24.8.15:6379 和 http://192.168.1.99/api，忽略 v1.2.3.4 与 999.1.2.3 与 1.2.3.4.5');
  assert.equal(res.stats.ipv4, 2);
  assert.ok(res.maskedText.includes('[IP地址_01]:6379'));
  assert.ok(res.maskedText.includes('http://[IP地址_02]/api'));
  assert.ok(res.maskedText.includes('v1.2.3.4'));
  assert.ok(res.maskedText.includes('999.1.2.3'));
  assert.ok(res.maskedText.includes('1.2.3.4.5'));
});

// 8. API Keys & Secret Tokens
test('8. API Keys and Secret Tokens (sk-, ghp_, AKIA, LTAI, JWT)', () => {
  const text = [
    'OPENAI=sk-proj-a8K9mN2pQ5rT7vW1xY3zB6cD8eF0gH2jK4lM',
    'GH=ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
    'AWS=AKIAIOSFODNN7EXAMPLE',
    'ALI=LTAI5tAbCdEfGhIjKlMnOp',
    'JWT=eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyIjoiYWRtaW4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
  ].join('\n');
  const res = E.maskText(text);
  assert.equal(res.stats.secret, 5);
  assert.ok(res.maskedText.includes('OPENAI=[密钥_01]'));
  assert.ok(res.maskedText.includes('GH=[密钥_02]'));
  assert.ok(res.maskedText.includes('AWS=[密钥_03]'));
  assert.ok(res.maskedText.includes('ALI=[密钥_04]'));
  assert.ok(res.maskedText.includes('JWT=[密钥_05]'));
});

// 9. Custom sensitive terms (longest-first + regex metacharacter safety)
test('9. Custom sensitive terms match longest-first and safely escape regex metacharacters', () => {
  const res = E.maskText('甲方星河科技有限公司（简称星河科技）采购 C++ 与 (深圳)分支系统', {
    customTerms: '星河科技\n星河科技有限公司\nC++\n(深圳)分支'
  });
  assert.equal(res.stats.custom, 4);
  assert.equal(res.maskedText, '甲方[自定义_01]（简称[自定义_02]）采购 [自定义_03] 与 [自定义_04]系统');
  assert.equal(res.vault.reverse['[自定义_01]'].value, '星河科技有限公司');
  assert.equal(res.vault.reverse['[自定义_02]'].value, '星河科技');
});

// 10. Whitelist override
test('10. Whitelist prevents masking of explicitly allowed IPs, emails, phones, and terms', () => {
  const res = E.maskText('允许 127.0.0.1 和 demo@example.com，拦截 10.0.0.8 和 real@corp.cn', {
    whitelist: '127.0.0.1\ndemo@example.com'
  });
  assert.equal(res.stats.ipv4, 1);
  assert.equal(res.stats.email, 1);
  assert.ok(res.maskedText.includes('127.0.0.1'));
  assert.ok(res.maskedText.includes('demo@example.com'));
  assert.ok(res.maskedText.includes('[IP地址_01]'));
  assert.ok(res.maskedText.includes('[邮箱_01]'));
});

// 11. Deterministic identical-entity mapping within one text AND across multiple files
test('11. Identical-entity determinism within single document and shared multi-file vault', () => {
  const f1 = E.maskText('张伟电话 13812345678，紧急再拨 13812345678，备选 13987654321', {
    customTerms: '张伟'
  });
  assert.equal(f1.maskedText, '[自定义_01]电话 [手机号_01]，紧急再拨 [手机号_01]，备选 [手机号_02]');
  assert.equal(f1.vault.reverse['[手机号_01]'].count, 2);

  // Second file reusing the same vault must map identical entities to the exact same placeholders
  const f2 = E.maskText('第二份文件：13987654321 通知张伟拨打 13812345678', {
    customTerms: '张伟',
    vault: f1.vault
  });
  assert.equal(f2.maskedText, '第二份文件：[手机号_02] 通知[自定义_01]拨打 [手机号_01]');
  assert.equal(f2.vault.reverse['[手机号_01]'].count, 3);
});

// 12. Full round-trip restore, full-width Chinese bracket recovery, unknown token detection, no double-replacement
test('12. Round-trip restore, full-width LLM bracket tolerance, unknown token warning, and single-pass safety', () => {
  const orig = '客户张伟（11010519900307451X，手机 13812345678，卡 6222021001123456789）邮箱 zhangwei@xinghe-tech.cn';
  const masked = E.maskText(orig, { customTerms: '张伟' });
  const restored = E.restoreText(masked.maskedText, masked.vault);
  assert.equal(restored.restoredText, orig);
  assert.equal(restored.restoredCount, 5);
  assert.deepEqual(restored.unknownTokens, []);

  // Simulate AI reordering + using Chinese full-width brackets + inventing an unknown token
  const aiReply = '建议致电【手机号_01】通知 [自定义_01]，同时核查 [银行卡_99]。';
  const r2 = E.restoreText(aiReply, masked.vault, { fuzzyBrackets: true });
  assert.equal(r2.restoredText, '建议致电13812345678通知 张伟，同时核查 [银行卡_99]。');
  assert.equal(r2.restoredCount, 2);
  assert.deepEqual(r2.unknownTokens, ['[银行卡_99]']);

  // Single-pass safety: original value literally contains another placeholder string
  const trickyVault = E.createEmptyVault();
  trickyVault.reverse['[自定义_01]'] = { value: '[自定义_02]', type: 'custom', count: 1 };
  trickyVault.reverse['[自定义_02]'] = { value: 'REAL_VALUE', type: 'custom', count: 1 };
  const r3 = E.restoreText('A=[自定义_01] B=[自定义_02]', trickyVault);
  assert.equal(r3.restoredText, 'A=[自定义_02] B=REAL_VALUE', 'Must never double-replace restored values');
});

// 13. Overlap & Priority collision edge cases
test('13. Overlap collisions: ID+Luhn prefers idcard, phone-in-email prefers email, already-masked tokens preserved', () => {
  // 440304199205181218 passes BOTH ISO 7064 Mod 11-2 AND Luhn checksum
  assert.equal(E.validateChinaIdCard('440304199205181218'), true);
  assert.equal(E.validateLuhn('440304199205181218'), true);

  const r1 = E.maskText('双校验碰撞：440304199205181218');
  assert.equal(r1.maskedText, '双校验碰撞：[身份证_01]', '18-digit valid China ID must beat Luhn bankcard');
  assert.equal(r1.stats.idcard, 1);
  assert.equal(r1.stats.bankcard, 0);

  // Email containing a valid 11-digit China mobile number
  const r2 = E.maskText('手机号邮箱：13812345678@139.com');
  assert.equal(r2.maskedText, '手机号邮箱：[邮箱_01]', 'Full email span must beat embedded phone span');
  assert.equal(r2.stats.email, 1);
  assert.equal(r2.stats.phone, 0);

  // Already-masked text run through maskText again with a custom term matching prefix
  const r3 = E.maskText('已脱敏：[手机号_01]，新号码：13911223344', { customTerms: '手机号' });
  assert.equal(r3.maskedText, '已脱敏：[手机号_01]，新号码：[手机号_01]');
});

// 14. XSS & HTML escaping safety in both Step 1 and Step 2 highlight renderers
test('14. XSS safety: renderMaskedHtml and renderRestoredHtml strictly escape HTML/script payloads', () => {
  const payload = '<script>alert(1)</script> 客户 <img src=x onerror=alert(2)> 手机 13812345678';
  const m = E.maskText(payload, { customTerms: '<img src=x onerror=alert(2)>' });
  const maskedHtml = E.renderMaskedHtml(m.maskedText, m.hits);
  assert.equal(maskedHtml.includes('<script>'), false);
  assert.equal(maskedHtml.includes('<img'), false);
  assert.ok(maskedHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(maskedHtml.includes('&lt;img src=x onerror=alert(2)&gt;'));

  const r = E.restoreText(m.maskedText, m.vault);
  const restoredHtml = E.renderRestoredHtml(r.restoredText, r.hits);
  assert.equal(restoredHtml.includes('<script>'), false);
  assert.equal(restoredHtml.includes('<img'), false);
  assert.ok(restoredHtml.includes('&lt;img src=x onerror=alert(2)&gt;'));
});

// 15. Toggleable rules control
test('15. Rule toggles selectively disable individual detectors', () => {
  const text = '手机 13812345678，身份证 11010519900307451X，邮箱 a@b.cn';
  const r = E.maskText(text, {
    rules: { phone: false, email: false, idcard: true }
  });
  assert.equal(r.stats.idcard, 1);
  assert.equal(r.stats.phone, 0);
  assert.equal(r.stats.email, 0);
  assert.ok(r.maskedText.includes('13812345678'));
  assert.ok(r.maskedText.includes('a@b.cn'));
  assert.ok(r.maskedText.includes('[身份证_01]'));
});

// 16. Pure-JS Zero-Dependency ZIP archiver validity
test('16. createStoredZip produces valid standard ZIP headers with UTF-8 filenames and CRC32', () => {
  const zip = E.createStoredZip([
    { name: 'masked/合同脱敏.txt', content: '甲方 [自定义_01] 手机 [手机号_01]' },
    { name: 'pii-mapping-vault.json', content: '{"version":"1.0"}' }
  ]);
  assert.ok(zip instanceof Uint8Array);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // Local file header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034B50);
  // End of central directory signature PK\x05\x06 at tail - 22
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054B50);
  // Entry count = 2
  assert.equal(view.getUint16(zip.length - 12, true), 2);
});

// 17. Built-in demo samples & companion AI replies pass full 2-way round trip
test('17. Built-in contract and log demos mask all PII and restore companion AI replies with 0 unknown tokens', () => {
  for (const key of ['contract', 'log']) {
    const demo = E.DEMOS[key];
    const m = E.maskText(demo.text, {
      customTerms: demo.customTerms,
      whitelist: demo.whitelist
    });
    assert.ok(m.totalHits >= 8, `Demo ${key} should mask >= 8 items, got ${m.totalHits}`);
    assert.ok(m.maskedText.includes('127.0.0.1'), `Demo ${key} should preserve whitelisted 127.0.0.1`);

    const r = E.restoreText(demo.aiReply, m.vault);
    assert.deepEqual(r.unknownTokens, [], `Demo ${key} AI reply should have 0 unknown placeholders`);
    assert.ok(r.restoredCount >= 6, `Demo ${key} should restore >= 6 placeholders`);
    assert.ok(r.restoredText.includes('星河科技有限公司'), `Demo ${key} should restore company name`);
  }
});

// 18. Offline permanent key checksum verification
test('18. verifyPermanentKey accepts valid checksummed keys and rejects forged keys', () => {
  // Compute a deterministic valid key using FNV-1a matching engine logic
  const payload = 'AB12';
  let h = 2166136261;
  const full = 'PIISHIELD2026:' + payload;
  for (let i = 0; i < full.length; i++) {
    h ^= full.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const alphabet = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let sig = '';
  let x = h;
  for (let i = 0; i < 4; i++) {
    sig += alphabet[x % alphabet.length];
    x = Math.floor(x / alphabet.length);
  }
  assert.equal(E.verifyPermanentKey(`PII-PRO-${payload}-${sig}`), true);
  assert.equal(E.verifyPermanentKey(`pii-pro-${payload.toLowerCase()}-${sig.toLowerCase()}`), true);
  assert.equal(E.verifyPermanentKey('PII-PRO-AB12-ZZZZ'), false);
  assert.equal(E.verifyPermanentKey('INVALID-KEY'), false);
});

console.log(`\nALL ${passed.length} TESTS PASSED (pii-shield)`);
