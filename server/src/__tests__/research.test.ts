import { describe, expect, it } from 'vitest';
import { analyzeHtml } from '../services/research/analyzer.js';
import { assertPublicUrl, isPrivateIp } from '../services/research/safeFetch.js';

const meta = { finalUrl: 'http://old-site.example/', status: 200, elapsedMs: 400, bytes: 2000 };

describe('analyzeHtml', () => {
  const old = `<html><head></head><body><center><font>Welcome</font></center>
    <a href="/menu">Menu</a><a href="tel:+2348012345678">call</a>
    <p>Copyright 2015 Old Site</p><img src="a.jpg"><img src="b.jpg"><img src="c.jpg"><img src="d.jpg"></body></html>`;

  it('reports real problems found in an outdated page', () => {
    const a = analyzeHtml(old, meta, new Date('2026-12-22'));
    const checks = a.findings.map((f) => f.check);
    expect(checks).toEqual(expect.arrayContaining(['https', 'viewport', 'title', 'headings', 'copyright_year', 'deprecated_markup', 'image_alt']));
    expect(a.phones).toEqual(['+2348012345678']);
    expect(a.internalLinks).toEqual(['http://old-site.example/menu']);
  });

  it('does not flag a well-formed modern page', () => {
    const html = `<html><head><title>Obe Kitchen | Lagos</title><meta name="viewport" content="width=device-width">
      <meta name="description" content="x"></head><body><header><nav><a href="/a">A</a><a href="/b">B</a><a href="/c">C</a></nav></header>
      <h1>Welcome</h1><p>${'Great food. '.repeat(40)}</p><a href="https://wa.me/234">Order on WhatsApp</a><footer>© 2026 Obe</footer></body></html>`;
    const a = analyzeHtml(html, { ...meta, finalUrl: 'https://obe.example/' }, new Date('2026-12-22'));
    expect(a.findings).toEqual([]);
  });

  it('records every check it ran', () => {
    const a = analyzeHtml(old, meta);
    expect(a.tests.every((t) => t.status === 'performed')).toBe(true);
    expect(a.tests.length).toBeGreaterThan(8);
  });
});

describe('SSRF protection', () => {
  it('recognises private addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.16.0.1', '169.254.169.254', '::1', 'fd00::1']) expect(isPrivateIp(ip)).toBe(true);
    expect(isPrivateIp('8.8.8.8')).toBe(false);
  });
  it('rejects unsafe URLs before any request is made', async () => {
    await expect(assertPublicUrl('http://127.0.0.1/admin')).rejects.toThrow();
    await expect(assertPublicUrl('http://localhost:3000')).rejects.toThrow();
    await expect(assertPublicUrl('ftp://example.com')).rejects.toThrow();
    await expect(assertPublicUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
  });
});
