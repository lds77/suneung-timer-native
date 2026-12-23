/*
 * 눌러 보면서 배우기 — index.html의 #try 목록을 「한 장씩 눌러 넘기는 폰 화면」으로 바꾼다.
 *
 * 원본은 HTML의 목록(<ol>)이다. 문장·그림·누를 자리(--x --y --w --h, 그림에 대한 백분율)는 전부 거기 있고
 * 여기는 한 장씩 보여 주는 일만 한다. 그래서 스크립트가 없어도, 검색엔진에도 순서대로 읽힌다.
 * 다른 쪽(help.html)은 [data-try-open] 단추를 누르면 이 목록을 index.html에서 가져와 그 자리에 펼친다.
 */
(function () {
  'use strict';

  var HAND = '<svg viewBox="4 2 18 23" aria-hidden="true"><path d="M9 11.24V7.5a2.5 2.5 0 0 1 5 0v3.74c1.21-.81 2-2.18 2-3.74a4.5 4.5 0 1 0-9 0c0 1.56.79 2.93 2 3.74z" fill="#7c3aed"/><path d="M18.84 15.87l-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6a1.5 1.5 0 0 0-3 0v10.74l-3.44-.72c-.37-.08-.76.04-1.03.31l-.79.8 4.94 4.94c.27.27.65.43 1.06.43h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.91-1.38z" fill="#fff" stroke="#4c1d95" stroke-width="1.1" stroke-linejoin="round"/></svg>';
  var RATIO = 1464 / 720; // 그림의 세로 ÷ 가로

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    return e;
  }
  function num(li, name) { return parseFloat(li.style.getPropertyValue(name)); }

  function start(root) {
    if (!root || root.classList.contains('is-on')) return;
    var tabs = [].slice.call(root.querySelectorAll('.try-tabs a'));
    var stories = [].slice.call(root.querySelectorAll('.try-story')).map(function (box) {
      return { id: box.getAttribute('data-story'), box: box, steps: [].slice.call(box.querySelectorAll('li')) };
    });
    if (!stories.length) return;

    // ── 폰 화면 하나, 글, 이전/다음 ──
    var body = el('div', 'try-body');
    var phone = el('div', 'try-phone');
    var screen = el('div', 'try-screen');
    var pics = [el('img'), el('img')];
    var spot = el('button', 'try-spot', '<span class="try-hand">' + HAND + '</span>');
    var side = el('div', 'try-side');
    var ctrl = el('div', 'try-ctrl');
    var back = el('button', 'try-move', '이전');
    var dots = el('span', 'try-dots');
    var next = el('button', 'try-move', '다음');
    var end = el('div', 'try-end');
    var say = el('p', 'try-live');
    [spot, back, next].forEach(function (b) { b.type = 'button'; });
    pics.forEach(function (p) { p.alt = ''; p.draggable = false; screen.appendChild(p); });
    dots.setAttribute('aria-hidden', 'true');
    say.setAttribute('aria-live', 'polite');
    screen.appendChild(spot);
    phone.appendChild(screen);
    ctrl.appendChild(back); ctrl.appendChild(next);
    body.appendChild(phone); body.appendChild(side);
    root.insertBefore(body, stories[0].box);
    stories.forEach(function (s) { side.appendChild(s.box); });
    side.appendChild(dots); side.appendChild(end); side.appendChild(ctrl); side.appendChild(say);
    root.classList.add('is-on');

    var at = { s: 0, i: 0 };
    var top = 0;      // 지금 위에 보이는 그림이 pics의 몇 번째인가
    var turn = 0;     // 늦게 받아진 그림이 뒤 장면을 덮지 않게 하는 번호
    var moved = false; // 사람이 한 번이라도 눌렀나 (처음 그릴 때는 읽어 주지 않는다)

    function step() { return stories[at.s].steps[at.i]; }
    function src(li) { return li.querySelector('img').getAttribute('src'); }

    /** 폰 화면이 짧으면 누를 자리가 가운데 오게 그림을 위아래로 민다. */
    function aim() {
      var li = step();
      var w = phone.clientWidth, h = phone.clientHeight, full = w * RATIO;
      var y = isNaN(num(li, '--y')) ? num(li, '--f') : num(li, '--y') + num(li, '--h') / 2;
      // 맨 위·맨 아래 단추는 테두리가 잘리지 않게 조금 더 민다
      var up = num(li, '--y') < 2 ? -12 : 0, down = num(li, '--y') + num(li, '--h') > 97 ? 14 : 0;
      var shift = Math.max(up, Math.min(full - h + down, full * y / 100 - h * 0.54));
      screen.style.height = full + 'px';
      screen.style.transform = 'translate3d(0,' + (-shift) + 'px,0)';
      phone.classList.toggle('cut-top', shift > 2);
      phone.classList.toggle('cut-end', full - h - shift > 2);
    }

    function paint() {
      var li = step(), mine = ++turn, from = pics[top], to = pics[1 - top], url = src(li);
      var hasSpot = !isNaN(num(li, '--x'));
      var show = function () {
        if (mine !== turn) return;
        to.alt = li.querySelector('img').alt; from.alt = '';
        to.classList.add('on'); from.classList.remove('on');
        top = 1 - top;
        spot.hidden = !hasSpot;
        spot.classList.remove('hit', 'nudge');
        if (hasSpot) {
          ['x', 'y', 'w', 'h'].forEach(function (k) { spot.style.setProperty('--' + k, num(li, '--' + k)); });
          spot.classList.toggle('low', num(li, '--y') > 80);
          spot.classList.toggle('left', num(li, '--x') < 12 && num(li, '--w') < 12);
          spot.classList.toggle('side', num(li, '--y') > 80 && num(li, '--w') < 20); // 왼쪽 끝 작은 단추 — 손이 옆 글자를 가리지 않게
          spot.setAttribute('aria-label', li.getAttribute('data-act'));
        }
        aim();
      };
      if (from.getAttribute('src') === url) { to.src = url; show(); return; }
      to.src = url;
      if (to.complete && to.naturalWidth) show();
      else {
        var late = setTimeout(show, 1500); // 느린 연결 — 그림보다 글이 먼저 나가도 멈춰 있지는 않게
        to.onload = to.onerror = function () { clearTimeout(late); show(); };
      }
    }

    function draw() {
      var s = stories[at.s], n = s.steps.length, last = at.i === n - 1;
      tabs.forEach(function (a) {
        var on = a.getAttribute('data-story') === s.id;
        a.classList.toggle('on', on);
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
      stories.forEach(function (o) { o.box.hidden = o !== s; });
      s.steps.forEach(function (li, i) {
        li.classList.toggle('now', i === at.i);
        li.classList.toggle('done', i < at.i || last);
      });
      dots.innerHTML = s.steps.map(function (_, i) { return '<i' + (i <= at.i ? ' class="on"' : '') + '></i>'; }).join('');
      back.disabled = at.i === 0;
      next.disabled = last;
      end.hidden = !last;
      if (last) {
        var more = stories[at.s + 1];
        end.innerHTML = (more
          ? '<button type="button" class="try-next" data-to="' + more.id + '">다음: ' + tabs[at.s + 1].textContent.trim() + '</button>'
          : '<a class="try-next" href="#download">앱에서 해 보기</a>')
          + '<button type="button" class="try-again" data-to="' + s.id + '">처음부터</button>';
      }
      if (moved) say.textContent = step().querySelector('.try-say').textContent.replace(/\s+/g, ' ').trim();
      paint();
      if (!last) { var im = new Image(); im.src = src(s.steps[at.i + 1]); }
    }

    function go(d) {
      var n = stories[at.s].steps.length, i = at.i + d;
      if (i < 0 || i >= n) return;
      moved = true; at.i = i; draw();
    }
    function open(id) {
      for (var k = 0; k < stories.length; k++) {
        if (stories[k].id === id) { at = { s: k, i: 0 }; draw(); return true; }
      }
      return false;
    }

    spot.addEventListener('click', function (e) {
      e.stopPropagation();
      if (spot.classList.contains('hit')) return;
      spot.classList.add('hit');
      setTimeout(function () { go(1); }, 170);
    });
    // 다른 곳을 누르면 어디를 눌러야 하는지 한 번 더 크게 알려 준다
    phone.addEventListener('click', function () {
      if (spot.hidden) return;
      spot.classList.remove('nudge');
      void spot.offsetWidth;
      spot.classList.add('nudge');
    });
    back.addEventListener('click', function () { go(-1); });
    next.addEventListener('click', function () { go(1); });
    end.addEventListener('click', function (e) {
      var b = e.target.closest('[data-to]');
      if (!b) return;
      moved = true; open(b.getAttribute('data-to')); see();
    });
    tabs.forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault(); moved = true;
        open(a.getAttribute('data-story'));
      });
    });
    // 넓은 화면에서는 걸음 목록이 다 보인다 — 줄을 누르면 그 걸음으로 간다
    side.addEventListener('click', function (e) {
      var li = e.target.closest('li');
      if (!li || e.target.closest('a')) return;
      var i = stories[at.s].steps.indexOf(li);
      if (i >= 0 && i !== at.i) { moved = true; at.i = i; draw(); }
    });
    window.addEventListener('resize', aim);

    /** 고르는 단추가 화면 위로 지나갔으면 도로 보이게 올린다. */
    function see() {
      var y = root.querySelector('.try-tabs').getBoundingClientRect().top;
      if (y < 60 || y > window.innerHeight * 0.6) root.querySelector('.try-tabs').scrollIntoView({ block: 'start' });
    }
    function byHash() {
      var m = /^#try-(\w+)$/.exec(location.hash);
      if (m && open(m[1])) see();
    }
    window.addEventListener('hashchange', byHash);
    draw();
    byHash();
    return { open: function (id) { moved = true; open(id); see(); } };
  }

  var here = document.querySelector('[data-try]');
  if (here) start(here);

  // 다른 쪽에서 부르기 — <a data-try-open="plan" href="index.html#try-plan">. 가져오지 못하면 그냥 그 주소로 간다
  var spotFor = document.querySelector('[data-try-here]');
  var links = [].slice.call(document.querySelectorAll('[data-try-open]'));
  var player = null;
  if (spotFor && links.length && window.fetch && window.DOMParser) {
    links.forEach(function (a) {
      a.addEventListener('click', function (e) {
        var id = a.getAttribute('data-try-open'), href = a.getAttribute('href');
        e.preventDefault();
        if (player) { player.open(id); return; }
        fetch(href.split('#')[0]).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).then(function (t) {
          if (player) { player.open(id); return; }
          var box = new DOMParser().parseFromString(t, 'text/html').querySelector('[data-try]');
          if (!box) throw new Error('없음');
          spotFor.innerHTML = ''; spotFor.hidden = false;
          spotFor.appendChild(document.importNode(box, true));
          player = start(spotFor.firstChild);
          player.open(id);
        }).catch(function () { location.href = href; });
      });
    });
  }
})();
