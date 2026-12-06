'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(
  path.join(__dirname, '../src/main/resources/static/index.html'), 'utf8'
);

function renderLogWith(lines) {
  const elements = {};
  function createNode() {
    return {
      children: [],
      textContent: '',
      className: '',
      replaceChildren() { this.children = []; },
      appendChild(node) { this.children.push(node); },
      cloneNode() { return { ...this, children: [...this.children] }; }
    };
  }
  function byId(id) { return elements[id] ||= createNode(); }
  const start = html.indexOf('function renderLog(){');
  const end = html.indexOf('\nfunction renderResult(', start);
  assert.ok(start >= 0 && end > start, 'renderLog must exist');
  const fn = new Function('byId', 'document', 'playLog',
    html.slice(start, end) + '\nreturn renderLog;')(
      byId, { createElement: () => createNode() }, lines
    );
  fn();
  return elements;
}

test('mobile layout shows a collapsible log, not a permanently hidden panel', () => {
  assert.match(html, /<details id="mobilePlayLog" class="mobile-play-log">/);
  assert.match(html, /id="mobilePlayLogPreview"/);
  assert.match(html, /id="mobilePlayLogList"/);
  assert.match(html, /body\.game-active #gameScreen \.mobile-play-log\{\s*display:block/);
  assert.match(html, /body\.game-active #gameScreen \.mobile-play-log-list\{[^}]*max-height:/);
  assert.match(html, /\.mobile-play-log\{display:none\}/);
  assert.match(html, /body\.game-active #gameScreen \.play-log\{display:none\}/);
});

test('latest play updates mobile preview and same logs on desktop and phone', () => {
  const els = renderLogWith(['CPU-1：PASS', 'YOU：♠3 を出した']);
  assert.equal(els.mobilePlayLogPreview.textContent, 'CPU-1：PASS');
  assert.deepEqual(els.mobilePlayLogList.children.map(n => n.textContent),
    els.playLog.children.map(n => n.textContent));
  assert.equal(els.mobilePlayLogList.children.length, 2);
});

test('empty log keeps a visible placeholder and does not break rendering', () => {
  const els = renderLogWith([]);
  assert.equal(els.mobilePlayLogPreview.textContent, '履歴なし');
  assert.equal(els.mobilePlayLogList.children[0].textContent, 'No play log yet.');
});
