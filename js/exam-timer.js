// 시험 타이머의 화면 (exam/*.html) — 셈은 exam-core.js, 시험 시간은 exams.js
//
// <div class="xt" data-exam="gong9"></div>  표에 있는 시험
// <div class="xt" data-exam="make"></div>   직접 만들기
// <div class="xt" data-exam="sets"></div>   집중과 휴식 되풀이 (learn/pomodoro.html)
// <div class="xt" data-exam="study"></div>  시간 하나를 눌러 재기 (timer.html) — 이 둘은 exams.js를 읽지 않는다
//
// 저장·쿠키·분석 도구가 없다. 새로 고치면 처음으로 돌아간다.
// 이름은 모두 textContent로 넣는다 — 주소로 받은 글자가 코드로 읽힐 일이 없게.
(function () {
  'use strict';

  var C = window.YG_CORE;
  var T = window.YG_EXAMS;
  var root = document.documentElement;
  var FROM = root.getAttribute('data-from') || 'exam_timer'; // 어느 쪽에서 스토어로 갔는지 — 스토어가 세어 준다
  var PLAY = 'https://play.google.com/store/apps/details?id=com.yeolgong.timer&referrer=utm_source%3D' + FROM + '%26utm_medium%3Dweb';
  var APPLE = 'https://apps.apple.com/app/apple-store/id6759892516?pt=128607938&ct=' + FROM + '&mt=8';

  // ?quick 또는 ?quick=60 — 모든 칸을 20초(또는 적은 초)로 줄여 끝까지 가 본다
  function quickSec() {
    var m = /[?&]quick(?:=(\d{1,3}))?(?:&|$)/.exec(location.search);
    var v = root.getAttribute('data-quick') || (m && (m[1] || '20'));
    return v ? Math.max(3, parseInt(v, 10) || 20) : 0;
  }

  // ── 작은 도구 ─────────────────────────────────
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { n.addEventListener(ev, v[ev]); });
      else if (k === 'checked' || k === 'disabled' || k === 'hidden') n[k] = !!v;
      else n.setAttribute(k, v === true ? '' : v);
    });
    [].concat(kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  var ICON = {
    sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    pie: '<circle cx="12" cy="12" r="8.5"/><path d="M12 12V3.5a8.5 8.5 0 0 0-8.5 8.5z" fill="currentColor"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>'
  };
  function icon(name) { // 고정된 그림만 — 받은 글자를 넣지 않는다
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICON[name];
    return s;
  }

  // 남은 만큼만 색이 남는 원. 책상 위의 타이머처럼 열두 시 쪽으로 줄어든다
  function pie() {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg');
    function ring(attrs) { var c = document.createElementNS(NS, 'circle'); Object.keys(attrs).forEach(function (k) { c.setAttribute(k, attrs[k]); }); s.appendChild(c); return c; }
    s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('class', 'xr-pie'); s.setAttribute('aria-hidden', 'true');
    ring({ cx: 50, cy: 50, r: 50, class: 'bg' });
    return { box: s, left: ring({ cx: 50, cy: 50, r: 25, pathLength: 100, class: 'left', transform: 'translate(100 0) scale(-1 1) rotate(-90 50 50)' }) };
  }

  // ── 폰 ────────────────────────────────────────
  // 폰은 화면이 꺼지거나 다른 앱으로 가면 이 쪽을 재워서 끝나는 소리를 낼 수 없다. 미리 말하고, 되는 길(앱)을 알려 준다
  var OS = root.getAttribute('data-os'), PHONE = OS === 'ios' || OS === 'android';
  var CAN_HOLD = !!(navigator.wakeLock && navigator.wakeLock.request); // 화면이 저절로 꺼지는 것을 막을 수 있는가
  function phoneGuide() {
    return el('div', { class: 'xt-guide' }, [
      el('strong', { text: '폰은 화면을 켜 둔 채로 재 주세요' }),
      el('p', { text: '화면을 끄거나 다른 앱으로 가면 끝나는 알림이 울리지 않아요. ' + (CAN_HOLD ? '재는 동안에는 화면이 저절로 꺼지지 않게 해 둘게요.' : '이 브라우저는 화면이 꺼지는 것을 막지 못하니, 폰 설정에서 화면이 켜져 있는 시간을 늘려 주세요.') }),
      el('p', { text: '화면을 끄고 재고 싶다면 열공메이트 앱에서 재 보세요. 시간을 맞춰 두면 화면이 꺼져 있어도 끝날 때 알림이 와요.' }),
      el('a', { href: OS === 'ios' ? APPLE : PLAY, target: '_blank', rel: 'noopener', text: OS === 'ios' ? 'App Store에서 앱 받기' : 'Google Play에서 앱 받기' })
    ]);
  }

  // ── 소리 ──────────────────────────────────────
  // 아이폰은 손으로 누른 순간에만 소리를 켤 수 있어서 「시작」을 누를 때 켜 두고, 끝날 시각에 울리도록 미리 걸어 둔다.
  // 미리 걸어 두면 컴퓨터에서 다른 탭을 보고 있을 때도 제때 울린다.
  var bell = {
    on: true, ctx: null, nodes: [], dead: 0, base: null,
    unlock: function () {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!bell.ctx) bell.ctx = new AC();
        if (bell.ctx.state !== 'running' && bell.ctx.resume) { var p = bell.ctx.resume(); if (p && p.catch) p.catch(function () {}); }
        var b = bell.ctx.createBufferSource(); // 옛 아이폰은 빈 소리라도 한 번 틀어야 켜진다
        b.buffer = bell.ctx.createBuffer(1, 1, 22050); b.connect(bell.ctx.destination); b.start(0);
      } catch (e) { bell.ctx = null; }
    },
    live: function () { return !!bell.ctx && bell.ctx.state === 'running'; },
    quietFor: function (now) { if (bell.live()) bell.dead = 0; else if (!bell.dead) bell.dead = now; return bell.dead ? now - bell.dead : 0; },
    // 종은 소리 장치의 시계로 걸어 두는데, 그 시계는 컴퓨터가 바쁘거나 이어폰을 바꿔 끼우면 잠깐씩 밀린다. 밀린 만큼(초) 종도 늦는다
    mark: function (now) { bell.base = bell.ctx ? { at: now, t: bell.ctx.currentTime } : null; },
    slip: function (now) { return bell.base && bell.live() ? Math.abs((now - bell.base.at) / 1000 - (bell.ctx.currentTime - bell.base.t)) : 0; },
    clear: function () { bell.nodes.forEach(function (n) { try { n.stop(); n.disconnect(); } catch (e) { /* 이미 끝남 */ } }); bell.nodes = []; },
    tone: function (at, f, len, vol) {
      var c = bell.ctx, g = c.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol, at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      g.connect(c.destination);
      [[1, 1], [2, 0.22]].forEach(function (h) {
        var o = c.createOscillator(), v = c.createGain();
        o.type = 'sine'; o.frequency.value = f * h[0]; v.gain.value = h[1];
        o.connect(v); v.connect(g); o.start(at); o.stop(at + len + 0.05);
        bell.nodes.push(o);
      });
    },
    ring: function (inSec, last) { // 다음 칸으로 넘어갈 때는 두 번, 다 끝나면 세 음을 두 번
      if (!bell.ctx) return;
      var t = bell.ctx.currentTime + Math.max(0.02, inSec);
      if (!last) { bell.tone(t, 784, 0.9, 0.34); bell.tone(t + 0.32, 1047, 1.2, 0.34); return; }
      [0, 1.5].forEach(function (d) { bell.tone(t + d, 659, 0.9, 0.38); bell.tone(t + d + 0.28, 784, 0.9, 0.38); bell.tone(t + d + 0.56, 1047, 1.5, 0.38); });
    }
  };

  // ── 배경 소리 ─────────────────────────────────
  // 집중할 때만 흐르고 쉴 때는 저절로 멈춘다. 소리 파일 없이 그 자리에서 만든다. 종보다 훨씬 작게(약 -27dB) 튼다.
  // 앞으로 바뀔 때까지 미리 걸어 두므로, 다른 탭을 보고 있어도 제때 켜지고 꺼진다.
  var noise = {
    kind: '', src: null, gain: null, now: '',
    fill: function (kind, rate) { // 이음매가 튀지 않게 끝과 처음을 섞은 8초짜리
      var n = Math.round(rate * 8), mix = Math.round(rate * 0.5), raw = new Float32Array(n + mix), last = 0, i;
      for (i = 0; i < raw.length; i++) {
        var w = Math.random() * 2 - 1;
        raw[i] = kind === 'brown' ? (last = (last + 0.02 * w) / 1.02) : w;
      }
      var out = raw.subarray(0, n), sum = 0;
      for (i = 0; i < mix; i++) { var k = i / mix; out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); }
      for (i = 0; i < n; i++) sum += out[i] * out[i];
      var to = 0.045 / Math.sqrt(sum / n); // 두 소리의 크기를 같게
      for (i = 0; i < n; i++) out[i] *= to;
      return out;
    },
    stop: function () {
      if (!noise.src) return;
      try { noise.src.stop(); noise.src.disconnect(); noise.gain.disconnect(); } catch (e) { /* 이미 끝남 */ }
      noise.src = noise.gain = null; noise.now = '';
    },
    sync: function () {
      var c = bell.ctx, st = run.st;
      if (!c || !noise.kind || !st || st.phase === 'done') { noise.stop(); return; }
      if (noise.now !== noise.kind) {
        noise.stop();
        var data = noise.fill(noise.kind, c.sampleRate), b = c.createBuffer(1, data.length, c.sampleRate);
        b.getChannelData(0).set(data);
        noise.gain = c.createGain(); noise.gain.gain.value = 0; noise.gain.connect(c.destination);
        noise.src = c.createBufferSource(); noise.src.buffer = b; noise.src.loop = true; noise.src.connect(noise.gain); noise.src.start();
        noise.now = noise.kind;
      }
      var g = noise.gain.gain, t = c.currentTime, at = Date.now(), steps = run.plan.steps;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(st.phase === 'run' && !steps[st.i].rest ? 1 : 0, t, 0.35);
      C.upcoming(run.plan, st, at).forEach(function (u, k) {
        var s = steps[st.i + k + 1];
        g.setTargetAtTime(s && !s.rest ? 1 : 0, t + (u.at - at) / 1000, 0.35);
      });
    }
  };

  // ── 화면 꺼짐 막기 ─────────────────────────────
  var awake = {
    want: false, held: null, missing: false,
    get: function () {
      awake.want = true;
      if (!navigator.wakeLock || !navigator.wakeLock.request) { awake.missing = true; return; }
      if (awake.held || document.visibilityState !== 'visible') return;
      try {
        navigator.wakeLock.request('screen').then(function (s) {
          if (!awake.want || awake.held) { s.release(); return; }
          awake.held = s; awake.missing = false;
          s.addEventListener('release', function () { if (awake.held === s) awake.held = null; });
          run.paint();
        }, function () { awake.missing = true; run.paint(); });
      } catch (e) { awake.missing = true; }
    },
    drop: function () { awake.want = false; if (awake.held) { try { awake.held.release(); } catch (e) { /* 이미 풀림 */ } awake.held = null; } }
  };

  // ── 재는 화면 ─────────────────────────────────
  var run = {
    st: null, plan: null, opt: null, timer: 0, ui: null, back: null, asked: false, pushed: false, title: '', late: false, view: 'num',

    open: function (plan, opt) {
      var sec = quickSec();
      run.plan = sec ? C.shrink(plan, sec) : plan;
      run.opt = opt; run.asked = false; run.late = false;
      run.back = document.activeElement;
      run.title = document.title;
      if (!run.ui) run.build();
      document.body.appendChild(run.ui.box);
      [].forEach.call(document.body.children, function (n) {
        if (n !== run.ui.box && n.tagName !== 'SCRIPT' && !n.inert) { n.inert = true; n.setAttribute('data-xr-inert', ''); }
      });
      root.classList.add('xr-on');
      try { history.pushState({ xr: 1 }, ''); run.pushed = true; } catch (e) { run.pushed = false; }
      window.addEventListener('beforeunload', run.leaving);
      run.begin();
      run.ui.box.setAttribute('aria-label', opt.label || '시험 타이머');
      run.ui.name.focus({ preventScroll: true });
    },
    begin: function () {
      run.st = C.start(run.plan, Date.now());
      run.sync();
    },
    close: function () {
      clearTimeout(run.timer);
      bell.clear(); noise.stop(); awake.drop();
      window.removeEventListener('beforeunload', run.leaving);
      run.st = null;
      if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) { /* 이미 나감 */ } }
      root.classList.remove('xr-on');
      [].forEach.call(document.querySelectorAll('[data-xr-inert]'), function (n) { n.inert = false; n.removeAttribute('data-xr-inert'); });
      run.ui.box.remove();
      document.title = run.title;
      if (run.pushed) { run.pushed = false; try { history.back(); } catch (e) { /* 없음 */ } }
      if (run.back && run.back.focus) run.back.focus({ preventScroll: true });
    },
    leaving: function (e) { if (run.st && run.st.phase !== 'done') { e.preventDefault(); e.returnValue = ''; } },

    /** 상태가 바뀐 뒤 — 소리와 화면 꺼짐 막기를 다시 맞추고 그린다 */
    sync: function () {
      bell.clear();
      if (bell.on && run.st.phase === 'run') {
        var now = Date.now();
        C.upcoming(run.plan, run.st, now).forEach(function (u) { bell.ring((u.at - now) / 1000, u.last); });
        bell.mark(now);
      }
      noise.sync();
      if (run.st.phase === 'run') awake.get(); else awake.drop();
      run.tick();
    },
    set: function (st) { run.st = st; run.asked = false; run.late = false; run.sync(); },

    tick: function () {
      clearTimeout(run.timer);
      if (!run.st) return;
      var now = Date.now(), before = run.st;
      run.st = C.settle(run.plan, before, now);
      if (run.st !== before) {
        run.asked = false;
        var late = run.late = now - before.end > 5000; // 꺼진 화면에서 뒤늦게 돌아왔다 — 이제 와서 울리지 않는다
        if (run.st.phase !== 'run') awake.drop();
        if (run.st.phase === 'done') { window.removeEventListener('beforeunload', run.leaving); noise.stop(); }
        if (bell.on && !late && navigator.vibrate) { try { navigator.vibrate(run.st.phase === 'done' ? [300, 150, 300, 150, 500] : [300]); } catch (e) { /* 없음 */ } }
        run.tell();
      } else if (bell.on && run.st.phase === 'run' && bell.slip(now) > 0.3) {
        // 막 울리고 있는 종을 끊지 않게, 칸이 바뀌고 5초 뒤부터 끝나기 1.5초 전까지만 다시 건다
        var left = C.leftOf(run.st, now);
        if (left > 1500 && C.stepMs(run.plan, run.st, run.st.i) - left > 5000) { run.sync(); return; }
      }
      run.paint();
      if (run.st.phase === 'run') run.timer = setTimeout(run.tick, (C.leftOf(run.st, now) % 1000 || 1000) + 8);
    },

    /** 다른 탭이나 꺼진 화면에서 돌아왔을 때 */
    wake: function () {
      if (!run.st || document.visibilityState !== 'visible') return;
      run.tick();
      if (run.st.phase !== 'run') return;
      if ((bell.on || noise.kind) && bell.ctx && !bell.live()) { try { bell.ctx.resume().then(run.again, function () {}); } catch (e) { /* 다음에 누를 때 */ } }
      run.again();
    },
    again: function () { if (run.st && run.st.phase === 'run') run.sync(); },

    tell: function () { // 화면 읽기에는 넘어갈 때만 알린다
      var s = run.plan.steps[run.st.i];
      run.ui.live.textContent = run.st.phase === 'done' ? C.finishLine(run.plan, run.st)
        : run.st.phase === 'wait' ? '한 과목이 끝났어요. 다음은 ' + s.name + '이에요.'
        : s.name + ' 시작. ' + C.spoken(C.leftOf(run.st, Date.now()));
    },

    askStop: function () { run.asked = true; run.paint(); run.ui.stopYes.focus({ preventScroll: true }); },

    build: function () {
      var u = run.ui = {};
      u.exam = el('p', { class: 'xr-exam' });
      u.sound = el('button', { type: 'button', class: 'xr-ico', on: { click: function () {
        bell.on = !bell.on; if (bell.on) bell.unlock(); syncSoundBoxes(); run.sync();
      } } });
      u.full = el('button', { type: 'button', class: 'xr-ico', 'aria-label': '전체 화면', title: '전체 화면', on: { click: function () {
        try {
          if (document.fullscreenElement) document.exitFullscreen();
          else { var p = root.requestFullscreen(); if (p && p.catch) p.catch(function () { u.full.hidden = true; }); }
        } catch (e) { u.full.hidden = true; }
      } } }, icon('full'));
      u.full.hidden = !(document.fullscreenEnabled && root.requestFullscreen);
      u.noise = el('button', { type: 'button', class: 'xr-quiet xr-noise', on: { click: function () { noise.kind = noise.kind ? '' : run.opt.noise; if (noise.kind) bell.unlock(); noise.sync(); run.paint(); } } });
      u.view = el('button', { type: 'button', class: 'xr-ico', on: { click: function () { run.view = run.view === 'pie' ? 'num' : 'pie'; run.paint(); } } }, icon('pie'));
      u.pie = pie();
      u.name = el('h2', { class: 'xr-name', tabindex: '-1' });
      u.dig = el('span', { 'aria-hidden': 'true' });
      u.say = el('span', { class: 'sr-only' });
      u.time = el('div', { class: 'xr-time', role: 'timer', 'aria-live': 'off' }, [u.dig, u.say]);
      u.bar = el('div', { class: 'xr-bar', 'aria-hidden': 'true' });
      u.until = el('p', { class: 'xr-until' });
      u.after = el('p', { class: 'xr-after' });
      u.app = el('div', { class: 'xr-app' }, [
        u.appSay = el('p', {}),
        el('div', { class: 'xr-stores' }, [
          el('a', { class: 'xr-store for-ios', href: APPLE, target: '_blank', rel: 'noopener', text: 'App Store에서 받기' }),
          el('a', { class: 'xr-store for-android', href: PLAY, target: '_blank', rel: 'noopener', text: 'Google Play에서 받기' })
        ])
      ]);
      u.main = el('button', { type: 'button', class: 'xr-btn main' });
      u.sub = el('button', { type: 'button', class: 'xr-btn' });
      u.stop = el('button', { type: 'button', class: 'xr-quiet' });
      u.acts = el('div', { class: 'xr-acts' }, [u.main, u.sub]);
      u.stopYes = el('button', { type: 'button', class: 'xr-btn', text: '그만하기', on: { click: function () { run.close(); } } });
      u.stopNo = el('button', { type: 'button', class: 'xr-btn main', text: '계속하기', on: { click: function () { run.asked = false; run.paint(); u.main.focus({ preventScroll: true }); } } });
      u.ask = el('div', { class: 'xr-ask' }, [el('p', { text: '그만할까요? 지금까지 잰 시간은 남지 않아요.' }), el('div', { class: 'xr-acts' }, [u.stopNo, u.stopYes])]);
      u.hint = el('p', { class: 'xr-hint' });
      u.live = el('p', { class: 'sr-only', 'aria-live': 'assertive' });
      u.main.addEventListener('click', function () { run.act('main'); });
      u.sub.addEventListener('click', function () { run.act('sub'); });
      u.stop.addEventListener('click', function () { if (run.st.phase === 'done') run.close(); else run.askStop(); });
      u.box = el('div', { class: 'xr', role: 'dialog', 'aria-modal': 'true', 'aria-label': '시험 타이머' }, [
        el('div', { class: 'xr-top' }, [u.exam, u.view, u.sound, u.full]),
        el('div', { class: 'xr-mid' }, [u.name, u.pie.box, u.time, u.bar, u.until, u.after, u.noise, u.app]),
        el('div', { class: 'xr-foot' }, [u.acts, u.ask, u.stop, u.hint]),
        u.live
      ]);
      u.box.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape' || document.fullscreenElement) return;
        if (run.st.phase === 'done') run.close(); else if (run.asked) { run.asked = false; run.paint(); } else run.askStop();
      });
      // 소리가 끊겨 있으면(전화를 받았거나 화면이 꺼졌다 켜졌을 때) 아무 데나 눌러도 다시 켜진다
      u.box.addEventListener('click', function () { if (run.st && run.st.phase === 'run' && (bell.on || noise.kind) && !bell.live()) { bell.unlock(); setTimeout(run.again, 200); } });
    },

    act: function (which) {
      var now = Date.now(), st = run.st;
      if (bell.on || noise.kind) bell.unlock();
      if (st.phase === 'done') { if (which === 'main') { run.late = false; window.addEventListener('beforeunload', run.leaving); run.begin(); run.tell(); } return; }
      if (st.phase === 'wait') { run.set(C.go(run.plan, st, now)); run.tell(); return; }
      if (which === 'sub') { run.set(C.next(run.plan, st, now)); run.tell(); return; }
      run.set(st.phase === 'pause' ? C.resume(st, now) : C.pause(run.plan, st, now));
    },

    paint: function () {
      if (!run.st || !run.ui) return;
      var u = run.ui, st = run.st, plan = run.plan, now = Date.now();
      var s = plan.steps[st.i], left = C.leftOf(st, now), quick = quickSec();
      var next = null;
      for (var j = st.i + 1; j < plan.steps.length && !next; j++) if (C.stepMs(plan, st, j) > 0) next = plan.steps[j];
      u.box.setAttribute('data-phase', st.phase);
      put(u.exam, run.opt.name + (quick ? ' · 시험 삼아 한 칸을 ' + quick + '초로' : ''));

      put(u.name, st.phase === 'done' ? C.finishLine(plan, st) : st.phase === 'wait' ? '다음은 ' + s.name : s.name);
      u.time.hidden = u.bar.hidden = st.phase === 'done' || st.phase === 'wait';
      if (!u.time.hidden) {
        var d = C.digits(left);
        put(u.dig, d); put(u.say, C.spoken(left) + ' 남았어요');
        u.time.style.setProperty('--w', String((d.length - 1) * 0.62 + 0.34));
        bars(u.bar, plan, st, left);
        u.pie.left.setAttribute('stroke-dasharray', (left / C.stepMs(plan, st, st.i) * 100).toFixed(2) + ' 100');
        u.pie.left.classList.toggle('rest', !!s.rest);
      }
      u.box.setAttribute('data-view', u.time.hidden ? 'num' : run.view);
      var see = run.view === 'pie' ? '숫자로 크게 보기' : '줄어드는 원으로 보기';
      if (u.view.getAttribute('title') !== see) { u.view.setAttribute('title', see); u.view.setAttribute('aria-label', see); u.view.classList.toggle('on', run.view === 'pie'); }
      u.view.hidden = st.phase === 'done';

      var until = '', after = '';
      if (st.phase === 'run') {
        until = C.clock(st.end, now) + '에 끝나요';
        if (next) after = '다음: ' + next.name + ' ' + len(C.stepMs(plan, st, plan.steps.indexOf(next)), quick);
      } else if (st.phase === 'pause') until = '멈춰 있어요';
      else if (st.phase === 'wait') { until = '앞 과목은 ' + C.clock(st.doneAt, now) + '에 끝났어요'; after = '쉬었다가 준비되면 시작하세요.'; }
      else until = run.late ? C.clock(st.doneAt, now) + '에 다 됐어요' : C.clock(st.begun, now) + '에 시작해서 ' + C.clock(st.doneAt, now) + '에 끝났어요';
      put(u.until, until); put(u.after, after); u.after.hidden = !after;

      // 폰에서 화면이 꺼진 사이에 끝났으면, 왜 조용했는지와 되는 길을 말한다
      var missed = PHONE && bell.on && run.late && (st.phase === 'done' || st.phase === 'wait');
      u.app.hidden = st.phase !== 'done' && !missed;
      put(u.appSay, missed ? '화면이 꺼져 있거나 다른 앱에 가 계셔서 알림을 울리지 못했어요. 열공메이트 앱에서 재면 화면을 꺼 둬도 끝날 때 알림이 와요.' : run.opt.app);

      u.noise.hidden = !run.opt.noise || st.phase === 'done' || st.phase === 'wait';
      put(u.noise, noise.kind ? '배경 소리 끄기' : '배경 소리 켜기');

      var hasNext = C.hasNext(plan, st);
      put(u.main, st.phase === 'done' ? '한 번 더' : st.phase === 'wait' ? s.name + ' ' + len(s.ms, quick) + ' 시작하기' : st.phase === 'pause' ? '이어서 재기' : '잠깐 멈추기');
      u.main.classList.toggle('main', st.phase !== 'run');
      put(u.sub, s.rest ? '바로 다음으로' : '다음으로 넘어가기');
      u.sub.hidden = !((st.phase === 'run' || st.phase === 'pause') && hasNext);
      put(u.stop, st.phase === 'done' ? '처음으로' : '그만하기');
      u.acts.hidden = u.stop.hidden = run.asked;
      u.ask.hidden = !run.asked;

      var hint = '', soft = false;
      if (st.phase === 'run') {
        if (awake.missing) hint = '이 브라우저에서는 화면 꺼짐을 막지 못해요. ' + (PHONE ? '꺼지면 알림이 안 울리니 ' : '') + '화면이 꺼지지 않게 설정해 주세요.';
        else if (bell.on && bell.ctx && bell.quietFor(now) > 2500) hint = '소리가 멈췄어요. 화면을 한 번 누르면 다시 켜져요.';
        else if (PHONE && bell.on) { hint = '화면을 끄면 알림이 안 울려요. 이대로 켜 두세요.'; soft = true; }
      }
      put(u.hint, hint); u.hint.hidden = !hint; u.hint.classList.toggle('soft', soft);

      var lab = bell.on ? '끝나는 소리 켜짐' : '끝나는 소리 꺼짐';
      if (u.sound.getAttribute('data-on') !== String(bell.on)) {
        u.sound.setAttribute('data-on', String(bell.on)); u.sound.textContent = ''; u.sound.appendChild(icon(bell.on ? 'sound' : 'mute'));
        u.sound.setAttribute('aria-label', lab); u.sound.setAttribute('title', lab); u.sound.setAttribute('aria-pressed', String(bell.on));
      }
      document.title = st.phase === 'run' || st.phase === 'pause' ? C.digits(left) + ' ' + s.name : st.phase === 'done' ? '끝났어요 · ' + run.opt.name : '다음은 ' + s.name;
    }
  };

  function put(n, t) { if (n.textContent !== t) n.textContent = t; }
  function len(ms, quick) { return quick || ms % C.MIN ? C.spoken(ms) : C.mins(ms) + '분'; }
  function bars(box, plan, st, left) {
    var key = plan.steps.map(function (s, i) { return C.stepMs(plan, st, i); }).join();
    if (box.getAttribute('data-key') !== key) {
      box.setAttribute('data-key', key); box.textContent = '';
      plan.steps.forEach(function (s, i) {
        var ms = C.stepMs(plan, st, i);
        if (ms > 0) box.appendChild(el('i', { class: s.rest ? 'rest' : null, 'data-i': String(i), style: 'flex-grow:' + Math.round(ms / 1000) }, el('b')));
      });
    }
    [].forEach.call(box.children, function (n) {
      var i = +n.getAttribute('data-i');
      n.firstChild.style.width = (i < st.i ? 100 : i > st.i ? 0 : 100 - left / C.stepMs(plan, st, i) * 100).toFixed(2) + '%';
    });
  }

  document.addEventListener('visibilitychange', run.wake);
  window.addEventListener('pageshow', run.wake);
  window.addEventListener('focus', run.wake);
  window.addEventListener('popstate', function () { // 폰의 뒤로 단추 — 재던 것을 말없이 버리지 않는다
    if (!run.st || !run.pushed) return;
    run.pushed = false;
    if (run.st.phase === 'done') { run.close(); return; }
    try { history.pushState({ xr: 1 }, ''); run.pushed = true; } catch (e) { /* 없음 */ }
    run.askStop();
  });

  // ── 고르는 화면 ───────────────────────────────
  var uid = 0;
  function radios(items, cur, label, pick) {
    var name = 'xt' + (++uid);
    return el('div', { class: 'xt-seg', 'data-n': String(items.length), role: 'radiogroup', 'aria-label': label }, items.map(function (it) {
      return el('label', {}, [el('input', { type: 'radio', name: name, checked: it.id === cur, on: { change: function () { pick(it.id); } } }), el('span', { text: it.name })]);
    }));
  }
  function stepper(value, name, change) {
    var inp = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '3', autocomplete: 'off', 'aria-label': name + ' 몇 분', on: {
      input: function () { inp.value = inp.value.replace(/\D/g, ''); change(C.toMin(inp.value)); },
      focus: function () { inp.select(); },
      blur: function () { inp.value = String(C.toMin(inp.value)); },
      keydown: function (e) { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(e.key === 'ArrowUp' ? 1 : -1); } }
    } });
    inp.value = String(value);
    function nudge(d) { var v = Math.max(0, Math.min(C.MAX_MIN, C.toMin(inp.value) + d)); inp.value = String(v); change(v); }
    return el('span', { class: 'xt-num' }, [
      el('button', { type: 'button', 'aria-label': name + ' 1분 줄이기', text: '−', on: { click: function () { nudge(-1); } } }),
      inp,
      el('button', { type: 'button', 'aria-label': name + ' 1분 늘리기', text: '+', on: { click: function () { nudge(1); } } })
    ]);
  }
  function syncSoundBoxes() { [].forEach.call(document.querySelectorAll('[data-xt-sound]'), function (n) { n.checked = bell.on; }); }

  function frame(box) { // 모든 시험이 함께 쓰는 아랫부분
    var f = { body: el('div', { class: 'xt-body' }), sum: el('p', { class: 'xt-sum', 'aria-live': 'polite' }) };
    f.go = el('button', { type: 'button', class: 'xt-go' });
    f.sound = el('div', { class: 'xt-sound' }, [
      el('label', {}, [el('input', { type: 'checkbox', checked: bell.on, 'data-xt-sound': true, on: { change: function (e) { bell.on = e.target.checked; syncSoundBoxes(); } } }), el('span', { text: '끝나면 소리로 알리기' })]),
      el('button', { type: 'button', text: '소리 들어 보기', on: { click: function () { bell.unlock(); bell.clear(); setTimeout(function () { bell.ring(0, true); }, 60); } } })
    ]);
    f.note = el('p', { class: 'xt-fine', text: (PHONE ? '폰이 무음이면 소리가 안 날 수 있어요.' : '다른 탭을 보고 있어도 끝나는 소리가 나요. 컴퓨터가 절전에 들어가면 나지 않아요.') + ' 잰 시간은 저장하지 않아서 새로 고치면 처음으로 돌아가요.' });
    box.textContent = '';
    [f.body, f.sum, f.go, PHONE ? phoneGuide() : null, f.sound, f.note].forEach(function (n) { if (n) box.appendChild(n); });
    f.go.addEventListener('click', function () {
      var plan = f.plan();
      if (!plan) return;
      noise.kind = f.noise ? f.noise() : '';
      if (bell.on || noise.kind) bell.unlock();
      run.open(plan, { name: f.title(), app: f.app, label: f.label, noise: f.noise ? noise.kind || 'white' : '' });
    });
    return f;
  }
  function chain(plan) { // 「국어 25분, 영어 27분, …」
    return plan.steps.filter(function (s) { return s.ms > 0; }).map(function (s) { return s.name + ' ' + C.mins(s.ms) + '분'; }).join(' → ');
  }
  function goLabel(plan) {
    var waits = plan.steps.some(function (s) { return s.wait; });
    var t = C.mins(C.totalMs(plan));
    if (waits) return plan.steps[0].name + ' ' + C.mins(plan.steps[0].ms) + '분 시작하기';
    return (t >= 180 ? Math.floor(t / 60) + '시간' + (t % 60 ? ' ' + t % 60 + '분' : '') : t + '분') + ' 시작하기';
  }

  function mountExam(box, exam) {
    var f = frame(box), mode = exam.modes[0], plan = null;
    // 바꾼 값은 이 화면에 있는 동안만 기억한다
    var parts = {}, picks = {};
    exam.modes.forEach(function (m) {
      if (m.type === 'split') parts[m.id] = m.parts.map(function (p) { return { name: p.name, min: p.min, q: p.q }; });
      if (m.type === 'pick') picks[m.id] = m.subjects.filter(function (s) { return s.on; }).map(function (s) { return s.name; });
    });
    f.app = exam.app; f.plan = function () { return plan; }; f.title = function () { return exam.name + (exam.modes.length > 1 ? ' · ' + mode.name : ''); };

    var inner = el('div');
    if (exam.modes.length > 1) f.body.appendChild(radios(exam.modes, mode.id, '재는 방법', function (id) { mode = exam.modes.filter(function (m) { return m.id === id; })[0]; draw(); }));
    f.body.appendChild(inner);

    function update() {
      var ok = true, say = '';
      if (mode.type === 'run') { plan = C.planRun(mode.steps); say = mode.steps.length > 1 ? chain(plan) : ''; }
      if (mode.type === 'split') {
        plan = C.planSplit(mode, parts[mode.id]);
        var sum = parts[mode.id].reduce(function (a, p) { return a + p.min; }, 0), rest = mode.total - sum;
        ok = sum > 0;
        say = !ok ? '과목마다 몇 분을 쓸지 넣어 주세요.'
          : rest > 0 ? '합쳐서 ' + sum + '분이에요. 남는 ' + rest + '분은 「' + mode.spare + '」로 이어져요.'
          : rest === 0 ? '합쳐서 ' + mode.total + '분, 딱 맞아요.' : '합쳐서 ' + sum + '분이에요. ' + mode.total + '분에 맞추려면 ' + -rest + '분을 줄여 주세요.';
      }
      if (mode.type === 'pick') {
        plan = C.planPick(mode, picks[mode.id]); ok = plan.steps.length > 0;
        say = !ok ? '과목을 하나 이상 골라 주세요.' : plan.steps.length > 1 ? chain(plan) + (plan.steps.some(function (s) { return s.wait; }) ? ' (과목 사이에는 쉬었다가 눌러서 시작해요)' : '') : '';
      }
      put(f.sum, say); f.sum.hidden = !say;
      f.go.disabled = !ok; put(f.go, ok ? goLabel(plan) : '시작하기');
      if (!ok) plan = null;
    }

    function draw() {
      inner.textContent = '';
      if (mode.note) inner.appendChild(el('p', { class: 'xt-note', text: mode.note }));
      if (mode.type === 'split') {
        var list = el('ol', { class: 'xt-rows' });
        inner.appendChild(list);
        (function rows(focusOn) {
          list.textContent = '';
          parts[mode.id].forEach(function (p, i) {
            var up = el('button', { type: 'button', class: 'xt-up', disabled: i === 0, 'aria-label': p.name + ' 먼저 풀기', title: '먼저 풀기', on: { click: function () {
              var a = parts[mode.id]; a.splice(i - 1, 0, a.splice(i, 1)[0]); rows(p.name); update();
            } } }, icon('up'));
            list.appendChild(el('li', {}, [up, el('span', { class: 'xt-name', text: p.name }), stepper(p.min, p.name, function (v) { p.min = v; update(); })]));
            if (focusOn === p.name) (i === 0 ? list.querySelector('input') : up).focus({ preventScroll: true });
          });
        })();
      }
      if (mode.type === 'pick') {
        inner.appendChild(el('div', { class: 'xt-picks', role: 'group', 'aria-label': '잴 과목' }, mode.subjects.map(function (s) {
          return el('label', {}, [
            el('input', { type: 'checkbox', checked: picks[mode.id].indexOf(s.name) >= 0, on: { change: function (e) {
              var a = picks[mode.id]; if (e.target.checked) a.push(s.name); else a.splice(a.indexOf(s.name), 1); update();
            } } }),
            el('span', {}, [el('b', { text: s.name }), el('small', { text: s.min + '분' + (s.q ? ' · ' + s.q + '문항' : '') })])
          ]);
        })));
      }
      update();
    }
    draw();
  }

  // ── 직접 만들기 ───────────────────────────────
  function mountMaker(box) {
    var f = frame(box), got = null, plan = null, hand = false;
    var data = { name: '', steps: [{ name: '1교시', min: 50 }, { name: '쉬는 시간', min: 10, rest: true }, { name: '2교시', min: 50 }] };
    f.app = '자주 보는 시험이라면 앱의 즐겨찾기에 넣어 두세요. 한 번에 켜지고, 공부한 시간도 과목마다 쌓여요.';
    f.plan = function () { return plan; };
    f.title = function () { return C.cleanName(data.name) || '직접 만든 시험'; };

    var from = el('p', { class: 'xt-from', hidden: true });
    var title = el('input', { type: 'text', maxlength: String(C.MAX_NAME), autocomplete: 'off', placeholder: '예: 우리 반 모의고사', on: { input: function () { data.name = title.value; } } });
    var list = el('ol', { class: 'xt-rows make' });
    var addS = el('button', { type: 'button', class: 'xt-add', text: '+ 과목', on: { click: function () { add(false); } } });
    var addR = el('button', { type: 'button', class: 'xt-add', text: '+ 쉬는 시간', on: { click: function () { add(true); } } });
    var share = el('button', { type: 'button', class: 'xt-share', text: '이 시험을 주소로 보내기' });
    var url = el('input', { type: 'text', readonly: true, class: 'xt-url', 'aria-label': '만든 시험의 주소', hidden: true, on: { focus: function () { url.select(); } } });
    var said = el('p', { class: 'xt-fine', role: 'status' });
    f.body.appendChild(from);
    f.body.appendChild(el('label', { class: 'xt-title' }, [el('span', { text: '시험 이름 (안 적어도 돼요)' }), title]));
    f.body.appendChild(list);
    f.body.appendChild(el('div', { class: 'xt-adds' }, [addS, addR]));
    f.body.appendChild(el('label', { class: 'xt-check' }, [
      el('input', { type: 'checkbox', on: { change: function (e) { hand = e.target.checked; update(); } } }), el('span', { text: '과목이 끝나면 멈췄다가, 눌러야 다음 과목 시작하기' })]));
    f.sound.insertAdjacentElement('afterend', el('div', { class: 'xt-sharebox' }, [share, url, said]));

    share.addEventListener('click', function () {
      if (!plan) return;
      if (root.hasAttribute('data-preview')) { said.textContent = '미리보기에서는 아직 안 돼요. 사이트에 올린 뒤에 쓸 수 있어요.'; return; }
      var link = location.href.replace(/[?#].*$/, '') + C.encodeShare({ name: data.name, steps: data.steps.filter(function (s) { return s.min > 0; }) });
      url.value = link; url.hidden = false;
      var ok = function () { said.textContent = '주소를 복사했어요. 친구에게 붙여 넣어 보내세요.'; };
      var no = function () { said.textContent = '위 주소를 길게 눌러 복사해 주세요.'; url.focus(); };
      if (navigator.share && root.getAttribute('data-os') !== 'pc') { navigator.share({ title: f.title(), url: link }).then(function () { said.textContent = ''; }, function (e) { if (!e || e.name !== 'AbortError') no(); }); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(ok, no); else no();
    });

    function add(rest) {
      if (data.steps.length >= C.MAX_STEPS) return;
      var n = data.steps.filter(function (s) { return !s.rest; }).length + 1;
      data.steps.push(rest ? { name: '쉬는 시간', min: 10, rest: true } : { name: n + '교시', min: 50 });
      rows();
      var all = list.querySelectorAll('.xt-name input'); all[all.length - 1].focus();
    }
    function rows() {
      list.textContent = '';
      data.steps.forEach(function (s, i) {
        var nm = el('input', { type: 'text', maxlength: String(C.MAX_NAME), autocomplete: 'off', 'aria-label': (i + 1) + '번째 이름', on: { input: function () { s.name = nm.value; update(); } } });
        nm.value = s.name;
        list.appendChild(el('li', { class: s.rest ? 'rest' : null }, [
          el('span', { class: 'xt-name' }, nm),
          stepper(s.min, (i + 1) + '번째', function (v) { s.min = v; update(); }),
          el('button', { type: 'button', class: 'xt-del', disabled: data.steps.length === 1, 'aria-label': (i + 1) + '번째 지우기', title: '지우기', on: { click: function () { data.steps.splice(i, 1); rows(); (list.querySelectorAll('.xt-del')[Math.min(i, data.steps.length - 1)] || addS).focus({ preventScroll: true }); } } }, icon('x'))
        ]));
      });
      addS.disabled = addR.disabled = data.steps.length >= C.MAX_STEPS;
      update();
    }
    function update() {
      var use = data.steps.filter(function (s) { return s.min > 0; }).map(function (s, i, a) {
        return { name: C.cleanName(s.name) || (s.rest ? '쉬는 시간' : '과목'), min: s.min, rest: s.rest, wait: hand && i > 0 && !s.rest };
      });
      var ok = use.some(function (s) { return !s.rest; });
      plan = ok ? C.planRun(use) : null;
      if (plan) { var tot = C.mins(C.totalMs(plan)); put(f.sum, '모두 ' + tot + '분' + (tot >= 60 ? ' (' + Math.floor(tot / 60) + '시간' + (tot % 60 ? ' ' + tot % 60 + '분' : '') + ')' : '') + '이에요.'); }
      else put(f.sum, '과목을 하나 이상 넣어 주세요.');
      f.go.disabled = !plan; put(f.go, plan ? goLabel(plan) : '시작하기');
      url.hidden = true; said.textContent = '';
    }
    function load() {
      if (!/^#t=/.test(location.hash)) return;
      got = C.decodeShare(location.hash);
      from.hidden = false;
      if (got) { data = got; title.value = got.name; from.textContent = '주소로 받은 시험이에요. 이름과 시간은 보낸 사람이 정했어요. 맞는지 보고 시작하세요.'; }
      else from.textContent = '주소를 읽지 못했어요. 아래에서 새로 만들어 주세요.';
    }
    window.addEventListener('hashchange', function () { if (!run.st && box.isConnected) { load(); rows(); } });
    load(); rows();
  }

  // ── 집중과 휴식 되풀이 ─────────────────────────
  var SETS = [
    { id: '25', name: '25분 · 5분', focus: 25, rest: 5, long: 15 },
    { id: '50', name: '50분 · 10분', focus: 50, rest: 10, long: 20 },
    { id: 'own', name: '직접 정하기' }
  ];
  function hours(m) { return m < 60 ? m + '분' : Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : ''); }
  function mountSets(box) {
    var f = frame(box), kind = SETS[0], own = { focus: 40, rest: 10 }, count = 4, sound = '', plan = null;
    // 주소로 고를 수 있다: ?set=50 · ?set=40-10 · &n=2 — 다른 쪽에서 맞춰 둔 채로 열 때 쓴다
    var ask = /[?&]set=(\d{1,3})(?:-(\d{1,3}))?(?:&|$)/.exec(location.search), askN = /[?&]n=([1248])(?:&|$)/.exec(location.search);
    if (ask && !ask[2] && (ask[1] === '25' || ask[1] === '50')) kind = SETS[ask[1] === '25' ? 0 : 1];
    else if (ask && C.toMin(ask[1])) { kind = SETS[2]; own = { focus: Math.min(180, C.toMin(ask[1])), rest: Math.min(60, C.toMin(ask[2] || 0)) }; }
    if (askN) count = +askN[1];

    f.label = '공부 타이머';
    f.app = '앱에서 재면 집중한 시간이 과목마다 쌓이고, 화면을 꺼 둬도 끝날 때 알림이 와요.';
    f.plan = function () { return plan; };
    f.title = function () { return (kind.id === '25' ? '뽀모도로' : now().focus + '분 집중') + ' ' + count + '세트'; };
    f.noise = function () { return sound; };
    function now() { return kind.focus ? kind : { focus: own.focus, rest: own.rest, long: Math.min(30, own.rest * 2) }; }

    f.body.appendChild(radios(SETS, kind.id, '집중과 휴식 시간', function (id) { kind = SETS.filter(function (k) { return k.id === id; })[0]; mine.hidden = kind.id !== 'own'; update(); }));
    var mine = el('ol', { class: 'xt-rows', hidden: kind.id !== 'own' }, [
      el('li', {}, [el('span', { class: 'xt-name', text: '집중' }), stepper(own.focus, '집중', function (v) { own.focus = Math.min(180, v); update(); })]),
      el('li', { class: 'rest' }, [el('span', { class: 'xt-name', text: '휴식' }), stepper(own.rest, '휴식', function (v) { own.rest = Math.min(60, v); update(); })])
    ]);
    f.body.appendChild(mine);
    f.body.appendChild(el('p', { class: 'xt-lab', text: '몇 세트' }));
    var many = radios([1, 2, 4, 8].map(function (n) { return { id: n, name: n + '세트' }; }), count, '몇 세트', function (n) { count = n; update(); });
    many.classList.add('one');
    f.body.appendChild(many);
    f.body.appendChild(el('p', { class: 'xt-lab', text: '집중할 때 배경 소리' }));
    f.body.appendChild(radios([{ id: '', name: '없음' }, { id: 'white', name: '백색소음' }, { id: 'brown', name: '낮은 소음' }], sound, '집중할 때 배경 소리', function (id) { sound = id; }));

    function update() {
      var o = now(), ok = o.focus > 0;
      plan = ok ? C.planSets({ focus: o.focus, rest: o.rest, long: o.long, count: count }) : null;
      var all = ok ? C.mins(C.totalMs(plan)) : 0, real = o.focus * count;
      put(f.sum, !ok ? '집중할 시간을 1분 넘게 넣어 주세요.'
        : all === real ? '집중 ' + hours(real)
        : '집중 ' + hours(real) + ' · 쉬는 시간까지 ' + hours(all) + (count > 4 ? ' (네 세트를 마치면 ' + Math.max(o.long, o.rest) + '분 길게 쉬어요)' : ''));
      f.go.disabled = !ok; put(f.go, ok ? o.focus + '분 집중 시작하기' : '시작하기');
    }
    update();
  }

  // ── 시간 하나를 눌러 재기 ───────────────────────
  function mountStudy(box) {
    var f = frame(box), LIST = [10, 25, 30, 40, 50, 60, 80, 100], min = 50, own = 45, sound = '', plan = null;
    var ask = /[?&]min=(\d{1,3})(?:&|$)/.exec(location.search), want = ask ? Math.min(300, C.toMin(ask[1])) : 0; // timer.html?min=80
    if (want) { if (LIST.indexOf(want) >= 0) min = want; else { min = 0; own = want; } }

    f.label = '공부 타이머';
    f.app = '앱에서 재면 공부한 시간이 과목마다 쌓이고, 화면을 꺼 둬도 끝날 때 알림이 와요.';
    f.plan = function () { return plan; };
    f.title = function () { return (min || own) + '분 공부'; };
    f.noise = function () { return sound; };
    f.body.appendChild(radios(LIST.map(function (n) { return { id: n, name: n + '분' }; }).concat([{ id: 0, name: '직접' }]), min, '몇 분 잴까요', function (n) { min = n; mine.hidden = n > 0; update(); }));
    var mine = el('ol', { class: 'xt-rows', hidden: min > 0 }, el('li', {}, [el('span', { class: 'xt-name', text: '공부할 시간(분)' }), stepper(own, '공부할 시간', function (v) { own = Math.min(300, v); update(); })]));
    f.body.appendChild(mine);
    f.body.appendChild(el('p', { class: 'xt-lab', text: '남은 시간 보기' }));
    f.body.appendChild(radios([{ id: 'num', name: '큰 숫자' }, { id: 'pie', name: '줄어드는 원' }], run.view, '남은 시간 보기', function (id) { run.view = id; }));
    f.body.appendChild(el('p', { class: 'xt-lab', text: '배경 소리' }));
    f.body.appendChild(radios([{ id: '', name: '없음' }, { id: 'white', name: '백색소음' }, { id: 'brown', name: '낮은 소음' }], sound, '배경 소리', function (id) { sound = id; }));

    function update() {
      var m = min || own;
      plan = m > 0 ? C.planSets({ focus: m, rest: 0, count: 1 }) : null;
      put(f.sum, plan ? '지금 시작하면 ' + C.clock(Date.now() + m * C.MIN, Date.now()) + '에 끝나요' : '공부할 시간을 1분 넘게 넣어 주세요.');
      f.go.disabled = !plan; put(f.go, plan ? m + '분 시작하기' : '시작하기');
    }
    update();
    f.sum.removeAttribute('aria-live'); // 1분마다 바뀌는 시각을 화면 읽기가 되풀이해 읽지 않게
    setInterval(function () { if (!run.st) update(); }, 15000);
  }

  function mount(box, id) {
    if (id === 'make') return mountMaker(box);
    if (id === 'sets') return mountSets(box);
    if (id === 'study') return mountStudy(box);
    var exam = T.EXAMS.filter(function (x) { return x.id === id; })[0];
    if (exam) mountExam(box, exam);
  }
  window.YG_EXAM_MOUNT = mount;
  [].forEach.call(document.querySelectorAll('.xt[data-exam]'), function (n) { mount(n, n.getAttribute('data-exam')); });

  // ── 시험 찾기 (exam/index.html) ────────────────
  var q = document.querySelector('[data-exam-find]');
  if (q) {
    var cards = [].slice.call(document.querySelectorAll('[data-find]'));
    var none = document.querySelector('[data-exam-none]'), jump = document.querySelector('[data-exam-jump]');
    var norm = function (s) { return String(s).toLowerCase().replace(/\s+/g, ''); };
    var filter = function () {
      var words = q.value.trim().split(/\s+/).map(norm).filter(Boolean), n = 0;
      cards.forEach(function (c) {
        var hay = norm(c.getAttribute('data-find') + c.textContent), hit = words.every(function (w) { return hay.indexOf(w) >= 0; });
        c.hidden = !hit; if (hit) n++;
      });
      [].forEach.call(document.querySelectorAll('[data-exam-group]'), function (g) { g.hidden = !g.querySelector('[data-find]:not([hidden])'); });
      if (none) none.hidden = n > 0;
      if (jump) jump.hidden = words.length > 0;
    };
    q.addEventListener('input', filter);
    if (q.value) filter();
  }
})();
