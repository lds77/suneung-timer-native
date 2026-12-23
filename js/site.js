// 열공메이트 웹사이트 공용 스크립트
(function () {
  'use strict';

  // 방문한 기기 — index.html은 그리기 전에 스스로 정하고, 다른 쪽은 여기서 정한다
  var root = document.documentElement;
  if (!root.getAttribute('data-os')) {
    var ua = navigator.userAgent || '';
    root.setAttribute('data-os', /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(ua) ? 'android' : 'pc');
  }
  var isAndroid = root.getAttribute('data-os') === 'android';

  // 모바일 네비 햄버거 토글
  var navToggle = document.querySelector('.nav-toggle');
  var navLinks = document.querySelector('.nav-links');
  if (navToggle && navLinks) {
    navToggle.addEventListener('click', function () {
      var open = navLinks.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    navLinks.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () { navLinks.classList.remove('open'); });
    });
  }

  // 플랫폼 토글 (iOS / Android 스크린샷·기능 전환)
  document.querySelectorAll('[data-ptoggle]').forEach(function (group) {
    var buttons = group.querySelectorAll('button[data-plat]');
    var scope = document.querySelector(group.getAttribute('data-ptoggle')) || document;
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var plat = btn.getAttribute('data-plat');
        buttons.forEach(function (b) { b.classList.toggle('on', b === btn); });
        scope.querySelectorAll('[data-panel]').forEach(function (panel) {
          panel.hidden = panel.getAttribute('data-panel') !== plat;
        });
      });
    });
    // 안드로이드로 온 사람에게는 안드로이드 화면부터
    var mine = isAndroid && group.querySelector('button[data-plat="aos"]');
    if (mine) mine.click();
  });

  // #주소로 들어오면 접힌 칸을 펼쳐서 보여준다 (도움말 항목은 아래에서 따로)
  var openByHash = function () {
    var t = null;
    try { t = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) { /* 깨진 주소 */ }
    if (!t || t.classList.contains('hitem')) return;
    var folded = false;
    for (var n = t; n; n = n.parentElement) if (n.tagName === 'DETAILS' && !n.open) { n.open = true; folded = true; }
    if (folded) t.scrollIntoView({ block: 'start' });
  };
  window.addEventListener('hashchange', openByHash);
  if (location.hash.length > 1) openByHash();

  // ── 도움말 검색 (help.html) ──────────────────
  // 서버 없이 페이지 안의 항목만 걸러낸다. 비교 전에 공백을 없애므로
  // '시간수정'으로 검색해도 '시간 수정'이 걸린다 (한국어 검색어는 띄어쓰기가 제각각).
  var hSearch = document.querySelector('[data-help-search]');
  if (hSearch) {
    var hItems = [].slice.call(document.querySelectorAll('.hitem'));
    var hResults = document.querySelector('[data-help-results]');
    var hGroups = [].slice.call(document.querySelectorAll('.hgroup')).filter(function (g) {
      return g !== hResults;
    });
    var hCats = [].slice.call(document.querySelectorAll('.hcat'));
    var hCount = document.querySelector('[data-help-count]');
    var hEmpty = document.querySelector('[data-help-empty]');
    var hClear = document.querySelector('[data-help-clear]');
    var hTop = document.querySelector('[data-help-top]'); // 많이 찾는 것 — 찾는 동안에는 비켜나 결과가 바로 보이게
    var hAll = document.querySelector('[data-help-all]');
    var curCat = 'all';

    var norm = function (s) { return (s || '').toLowerCase().replace(/\s+/g, ''); };

    // 항목별 검색 대상 텍스트를 미리 만들어 둔다 (제목 + 본문 + 별칭 키워드)
    // _home: 검색이 끝나면 돌아갈 원래 분류. hItems가 문서 순서라 순서대로 다시 붙이면 원래 배열이 된다
    hItems.forEach(function (item) {
      var sum = item.querySelector('summary');
      item._title = norm(sum ? sum.textContent : '');
      item._keys = norm(item.getAttribute('data-k') || '');
      item._hay = norm(item.textContent) + ' ' + item._keys;
      item._home = item.parentNode;
    });

    // 분류 제목을 누르면 그 분류만 펼친다 — 63개를 한 줄로 늘어놓지 않게.
    // 스크립트가 없으면 버튼도 없고 전부 펼쳐져 있다.
    var setGroup = function (g, open) {
      if (!g || !g._btn) return;
      g.classList.toggle('shut', !open);
      g._btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    hGroups.forEach(function (g) {
      var head = g.querySelector('h2');
      if (!head) return;
      var btn = document.createElement('button');
      var n = document.createElement('small');
      btn.type = 'button';
      btn.textContent = head.textContent;
      n.textContent = g.querySelectorAll('.hitem').length + '개';
      btn.appendChild(n);
      head.textContent = '';
      head.appendChild(btn);
      g._btn = btn;
      btn.addEventListener('click', function () { setGroup(g, g.classList.contains('shut')); });
    });

    // 제목에 있으면 가장 관련도가 높고, 별칭 키워드, 본문 순 — '시간 수정'을 검색했을 때
    // 본문에서 스쳐 지나가듯 언급한 항목이 위로 올라오지 않게 한다
    var score = function (item, terms) {
      var s = 0;
      terms.forEach(function (t) {
        if (item._title.indexOf(t) !== -1) s += 4;
        else if (item._keys.indexOf(t) !== -1) s += 2;
        else s += 1;
      });
      return s;
    };

    var apply = function (q) {
      // 공백으로 나눈 낱말이 모두 들어 있어야 결과로 친다 (AND 조건)
      var terms = q.trim().length ? q.trim().split(/\s+/).map(norm).filter(Boolean) : [];
      var searching = terms.length > 0;
      var matched = [];
      var shown = 0;

      hItems.forEach(function (item) {
        var catOk = curCat === 'all' || item.getAttribute('data-cat') === curCat;
        var hit = !searching || terms.every(function (t) { return item._hay.indexOf(t) !== -1; });
        var show = catOk && hit;
        item.hidden = !show;
        if (show) { shown++; if (searching) matched.push(item); }
        // 검색 중에는 결과를 펼쳐 보여준다 (검색어를 지우면 다시 접는다)
        if (searching) { if (show) item.open = true; }
        else if (!item.hasAttribute('data-keep-open')) { item.open = false; }
      });

      if (searching && hResults) {
        matched.forEach(function (item) { item._score = score(item, terms); });
        matched.sort(function (a, b) { return b._score - a._score; });
        matched.forEach(function (item) { hResults.appendChild(item); });
        hResults.hidden = shown === 0;
        hGroups.forEach(function (g) { g.hidden = true; });
      } else {
        if (hResults) { hItems.forEach(function (item) { item._home.appendChild(item); }); hResults.hidden = true; }
        hGroups.forEach(function (g) {
          g.hidden = !g.querySelector('.hitem:not([hidden])');
          setGroup(g, curCat !== 'all'); // 분류를 골랐으면 펼쳐서, 전체면 제목만
        });
      }

      if (hCount) {
        hCount.hidden = !terms.length && curCat === 'all';
        hCount.textContent = terms.length || curCat !== 'all'
          ? shown + '개 항목' : '전체 ' + shown + '개 항목';
      }
      if (hEmpty) hEmpty.hidden = shown > 0;
      if (hTop) hTop.hidden = searching || curCat !== 'all';
      if (hAll) hAll.hidden = searching || curCat !== 'all';
      if (hClear) hClear.classList.toggle('on', !!q);
    };

    // 목록이 바뀌면 결과의 **처음**이 보이게 올려준다.
    // 아래쪽을 보다가 분류를 누르면 그 자리에 남아 결과의 중간·끝이 보였다(2026-08-05 제보).
    // ★내려가는 방향으로는 움직이지 않는다★ — 맨 위에서 누른 사람을 억지로 끌어내리면 더 어수선하다.
    var scrollToResultsTop = function () {
      var tools = document.querySelector('.help-tools');
      if (!tools) return;
      var nav = document.querySelector('.nav');
      var navH = nav ? nav.offsetHeight : 0;
      // ★★sticky 요소의 offsetTop은 '붙어 있는 위치'를 포함한다★★ — 원래 자리가 아니다.
      // 실측(2026-08-06): scrollY 0에서 439, scrollY 732에서 786(=732+54), 1254에서 1308.
      // 그대로 쓰면 목표가 늘 '지금 보고 있는 자리'로 계산돼 **아무 데도 안 간다**(이 버그였다).
      // 그래서 잠깐 sticky를 끄고 원래 자리를 잰다(읽는 순간 리플로우돼 정확한 값이 나온다).
      var prevPos = tools.style.position;
      tools.style.position = 'static';
      var naturalTop = tools.offsetTop;
      tools.style.position = prevPos;
      var y = Math.max(0, naturalTop - navH - 8);
      if (window.pageYOffset <= y + 2) return;
      // 즉시 이동으로 간다 — 목록이 통째로 바뀌는 전환이라 애니메이션은 값어치가 없고,
      // 항목이 숨겨져 문서가 짧아지는 도중에 진행되는 애니메이션은 중간에 끊길 수 있다.
      // ※`scrollTo(0, y)`만으로는 즉시가 아니다 — css `html{scroll-behavior:smooth}`가
      //   프로그램 스크롤에도 걸리므로 그 순간만 꺼야 한다
      //   (`behavior:'instant'`는 옛 브라우저에서 TypeError라 쓰지 않는다)
      var go = function () {
        var root = document.documentElement;
        var prev = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        window.scrollTo(0, y);
        root.style.scrollBehavior = prev;
      };
      go();
      // ★다음 프레임에 한 번 더 확인★ — 항목이 숨겨져 문서 높이가 바뀌는 순간 크롬의
      // 스크롤 앵커링이 "보던 자리"로 되돌려 우리 이동을 덮을 수 있다(css의 overflow-anchor:none과
      // 이중 방어). rAF에만 맡기지 않는 이유는 프레임이 안 도는 환경에서 아예 안 움직이기 때문이다.
      if (window.requestAnimationFrame) {
        requestAnimationFrame(function () {
          if (window.pageYOffset > y + 40) go();
        });
      }
    };

    var syncUrl = function (q) {
      if (!window.history || !history.replaceState) return;
      var url = location.pathname + (q ? '?q=' + encodeURIComponent(q) : '');
      history.replaceState(null, '', url);
    };

    hSearch.addEventListener('input', function () {
      apply(hSearch.value);
      syncUrl(hSearch.value);
      scrollToResultsTop(); // 결과가 줄면 화면 밖으로 밀려나므로 한 번 올려준다
    });
    hSearch.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { hSearch.value = ''; apply(''); syncUrl(''); }
    });
    if (hClear) {
      hClear.addEventListener('click', function () {
        hSearch.value = ''; apply(''); syncUrl(''); hSearch.focus();
      });
    }
    hCats.forEach(function (btn) {
      btn.addEventListener('click', function () {
        curCat = btn.getAttribute('data-cat');
        hCats.forEach(function (b) { b.classList.toggle('on', b === btn); });
        apply(hSearch.value);
        scrollToResultsTop(); // 고른 분류의 **첫 항목**부터 보이게
      });
    });

    // 위에 붙는 메뉴와 검색창 높이만큼 비켜서 멈추게 한다 — 안 그러면 항목 제목이 그 뒤로 숨는다
    var clearTop = function () {
      var nav = document.querySelector('.nav'), tools = document.querySelector('.help-tools');
      document.documentElement.style.setProperty('--help-top', (nav ? nav.offsetHeight : 0) + (tools ? tools.offsetHeight : 0) + 12 + 'px');
    };
    window.addEventListener('resize', clearTop);

    // ── 항목으로 이동 (#앵커) ──
    // ★`<details>`는 앵커로 찍어도 저절로 열리지 않는다★ — 그래서 항목끼리 걸어둔 링크를
    // 눌러도 "아무 일도 안 일어난" 것처럼 보였다(2026-08-05 제보). 직접 열어준다.
    var goToItem = function (id) {
      var target = document.getElementById(id);
      if (!target || !target.classList.contains('hitem')) return false;
      // 검색·분류로 가려진 항목이면 필터부터 푼다 — 안 그러면 열어도 화면에 없다
      if (target.hidden) {
        hSearch.value = '';
        curCat = 'all';
        hCats.forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-cat') === 'all'); });
        apply('');
        syncUrl('');
      }
      setGroup(target._home, true);
      target.open = true;
      target.setAttribute('data-keep-open', '');
      target.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return true;
    };

    // 같은 페이지 항목을 가리키는 링크는 우리가 처리한다(브라우저 기본 이동은 막는다)
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href*="#"]') : null;
      if (!a) return;
      var href = a.getAttribute('href') || '';
      var id = decodeURIComponent(href.slice(href.indexOf('#') + 1));
      if (!id || !document.getElementById(id)) return;
      if (!document.getElementById(id).classList.contains('hitem')) return;
      e.preventDefault();
      if (window.history && history.replaceState) history.replaceState(null, '', '#' + id);
      else location.hash = id;
      goToItem(id);
    });

    // 주소창 직접 입력·뒤로가기로 해시가 바뀐 경우
    window.addEventListener('hashchange', function () {
      if (location.hash.length > 1) goToItem(decodeURIComponent(location.hash.slice(1)));
    });

    // ?q= 로 들어오면 검색어를 채우고, #앵커로 들어오면 그 항목을 펼친다
    var q0 = (location.search.match(/[?&]q=([^&]*)/) || [])[1];
    if (q0) { hSearch.value = decodeURIComponent(q0.replace(/\+/g, ' ')); }
    apply(hSearch.value);
    clearTop();
    if (location.hash.length > 1) goToItem(decodeURIComponent(location.hash.slice(1)));
  }

  // 현재 연도
  var y = document.querySelector('[data-year]');
  if (y) y.textContent = new Date().getFullYear();
})();
