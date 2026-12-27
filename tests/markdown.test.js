'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Markdown = require('../markdown.js');

test('escapes raw HTML and blocks XSS payloads', () => {
  const xss = '<script>alert(1)</script> <img src=x onerror=alert(2)>';
  const html = Markdown.renderMarkdown(xss);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img '));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(2)&gt;'));
});

test('allows only http, https, and mailto links and blocks unsafe schemes', () => {
  assert.equal(
    Markdown.renderInline('[ok](https://example.com?a=1&b=2)'),
    '<a href="https://example.com?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">ok</a>'
  );
  assert.equal(
    Markdown.renderInline('[mail](mailto:hi@example.com)'),
    '<a href="mailto:hi@example.com" target="_blank" rel="noopener noreferrer">mail</a>'
  );
  assert.ok(!Markdown.renderInline('[bad](javascript:alert(1))').includes('<a '));
  assert.ok(!Markdown.renderInline('[bad](data:text/html,<script>alert(1)</script>)').includes('<a '));
  assert.ok(!Markdown.renderInline('[bad](//evil.example)').includes('<a '));
  assert.equal(Markdown.sanitizeHref('HTTPS://EXAMPLE.COM'), 'HTTPS://EXAMPLE.COM');
});

test('renders headings, emphasis, code blocks, quotes, rules, and lists', () => {
  const md = [
    '# Title',
    '',
    'Hello **bold**, *italic*, ~~done~~, and `a * b` with foo_bar_baz.',
    '',
    '> quoted line',
    '',
    '```js',
    'const x = "<div>" + 1;',
    '```',
    '',
    '- one',
    '- two',
    '',
    '1. first',
    '2. second',
    '',
    '---'
  ].join('\n');

  const html = Markdown.renderMarkdown(md);
  assert.ok(html.includes('<h1>Title</h1>'));
  assert.ok(html.includes('<strong>bold</strong>'));
  assert.ok(html.includes('<em>italic</em>'));
  assert.ok(html.includes('<del>done</del>'));
  assert.ok(html.includes('<code>a * b</code>'));
  assert.ok(html.includes('foo_bar_baz'));
  assert.ok(html.includes('<blockquote>quoted line</blockquote>'));
  assert.ok(html.includes('<pre><code class="language-js">const x = &quot;&lt;div&gt;&quot; + 1;</code></pre>'));
  assert.ok(html.includes('<ul><li>one</li><li>two</li></ul>'));
  assert.ok(html.includes('<ol><li>first</li><li>second</li></ol>'));
  assert.ok(html.includes('<hr>'));
});

test('renders task lists with line indexes and toggles task state cleanly', () => {
  const md = '# List\n- [ ] Milk\n- [x] Bread';
  const html = Markdown.renderMarkdown(md);
  assert.ok(html.includes('data-line-index="1"'));
  assert.ok(html.includes('data-line-index="2" checked'));

  const toggled1 = Markdown.toggleMarkdownTaskLine(md, 1);
  assert.equal(toggled1, '# List\n- [x] Milk\n- [x] Bread');

  const toggled2 = Markdown.toggleMarkdownTaskLine(toggled1, 2);
  assert.equal(toggled2, '# List\n- [x] Milk\n- [ ] Bread');

  assert.equal(Markdown.toggleMarkdownTaskLine('a\r\n- [ ] win\r\nb', 1), 'a\r\n- [x] win\r\nb');
});
