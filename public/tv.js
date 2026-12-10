(function () {
  'use strict';
  var config = window.APP_CONFIG || {};
  var screen = document.getElementById('tv');
  var connection = document.getElementById('connection');
  var ambientSnow = document.getElementById('snow');
  var preview = /(?:\?|&)preview=1(?:&|$)/.test(location.search);
  var snow = !/(?:\?|&)snow=0(?:&|$)/.test(location.search);
  var version = null;
  var failures = 0;
  var reloadScheduled = false;
  var drawTimers = [];
  var fitTastingResults = null;
  var avatars = { stekkjarstaur:'🐑', giljagaur:'🥛', stufur:'🧤', thvorusleikir:'🥄', pottasleikir:'🍲',
    askasleikir:'🥣', hurdaskellir:'🚪', skyrgamur:'🥣', bjugnakraekir:'🍴', gluggagaegir:'🪟',
    gattathefur:'👃', ketkrokur:'🪝', kertasnikir:'🕯️' };

  function node(parent, tag, text, className) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== null && text !== undefined) el.appendChild(document.createTextNode(String(text)));
    parent.appendChild(el);
    return el;
  }

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function later(callback, delay) {
    drawTimers.push(window.setTimeout(callback, delay));
  }

  function scalePreview() {
    if (!preview) return;
    var width = document.documentElement.clientWidth;
    var height = document.documentElement.clientHeight;
    var scale = Math.min(width / 1280, height / 720);
    var transform = 'scale(' + scale + ')';
    screen.style.width = '1280px';
    screen.style.height = '720px';
    screen.style.webkitTransform = transform;
    screen.style.transform = transform;
  }

  function resizeScreen() {
    scalePreview();
    if (fitTastingResults) fitTastingResults();
  }

  function qr(parent) {
    var image = node(parent, 'img', null, 'qr');
    image.src = './qr.svg';
    image.alt = 'QR-kóði fyrir þátttakendur';
    node(parent, 'p', config.publicBaseUrl || '', 'join-url');
  }

  function people(parent, list, voting) {
    var page = 0;
    var pages = Math.max(1, Math.ceil(list.length / 36));
    var cloud = node(parent, 'ul', null, 'people');
    var status = node(parent, 'p', null, 'muted');
    function show() {
      var i, person;
      clear(cloud);
      clear(status);
      for (i = page * 36; i < Math.min(list.length, (page + 1) * 36); i++) {
        person = list[i];
        node(cloud, 'li', (avatars[person.avatar] || '🎅') + ' ' + person.name
          + (voting && person.done ? ' ✓' : ''), voting ? person.done ? 'done' : 'muted' : '');
      }
      if (pages > 1) {
        status.appendChild(document.createTextNode('Síða ' + (page + 1) + ' af ' + pages));
        page = (page + 1) % pages;
        later(show, 6000);
      }
    }
    show();
  }

  function beer(parent, item) {
    if (!item) { node(parent, 'p', 'Enginn virkur bjór enn ❄️'); return; }
    var header = node(parent, 'header', null, 'beer-heading');
    var title = node(header, 'div', null, 'beer-heading-text');
    node(title, 'h1', item.position + ' · ' + item.name);
    var info = [];
    if (item.brewery) info.push(item.brewery);
    if (item.style) info.push(item.style);
    if (item.abv !== null && item.abv !== undefined) info.push(String(item.abv).replace('.', ',') + '%');
    if (info.length) node(title, 'p', info.join(' · '), 'muted');
    if (hasPhoto(item)) beerPhoto(header, item);
    if (item.description) node(parent, 'p', item.description, 'description');
  }

  function hasPhoto(item) { return item.image_url && /^https:\/\//i.test(item.image_url); }

  function beerPhoto(parent, item) {
    var frame = node(parent, 'div', null, 'beer-photo');
    if (!hasPhoto(item)) { node(frame, 'span', '🍺', 'beer-placeholder'); return; }
    var image = node(frame, 'img', null);
    image.alt = '';
    image.setAttribute('referrerpolicy', 'no-referrer');
    image.onerror = function () { clear(frame); node(frame, 'span', '🍺', 'beer-placeholder'); };
    image.src = item.image_url;
  }

  function displayNumber(value) {
    var parts = Number(value).toFixed(1).split('.');
    return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (parts[1] === '0' ? '' : ',' + parts[1]);
  }

  function resultMetric(parent, label, value, className) {
    var row = node(parent, 'div', null, 'result-metric' + (className ? ' ' + className : ''));
    node(row, 'dt', label);
    return node(row, 'dd', value);
  }

  function starValue(average) {
    return typeof average === 'number' && isFinite(average) && average >= 1 && average <= 5 ? average : null;
  }

  function resultStars(parent, rating) {
    var average = starValue(rating.average);
    var cell = resultMetric(parent, rating.label, null, 'result-star-metric');
    var track = node(cell, 'span', null, 'result-stars');
    track.setAttribute('aria-hidden', 'true');
    var i, star, fill;
    for (i = 0; i < 5; i++) {
      star = node(track, 'span', '★', 'result-star');
      fill = node(star, 'span', '★', 'result-star-fill');
      fill.style.width = Math.min(100, Math.max(0, Math.round(((average || 0) - i) * 1000) / 10)) + '%';
    }
    node(cell, 'span', average == null ? '—' : average.toFixed(1).replace('.', ','), 'result-star-number');
  }

  function bestCategories(beers) {
    var labels = ['Umbúðir', 'Bragð'];
    var names = ['Bestu umbúðir', 'Besta bragðið'];
    var categories = [];
    var i, j, k, stars, score, best;
    for (i = 0; i < labels.length; i++) {
      best = null;
      for (j = 0; j < beers.length; j++) {
        stars = beers[j].stars || [];
        for (k = 0; k < stars.length; k++) {
          score = starValue(stars[k].average);
          if (stars[k].label === labels[i] && score !== null && (best === null || score > best)) best = score;
        }
      }
      if (best !== null) categories.push({ label: labels[i], name: names[i], score: best });
    }
    return categories;
  }

  function resultCard(parent, beerResult, categories, compact) {
    var card = node(parent, 'article', null, 'result-card');
    var heading = compact ? node(card, 'header', null, 'result-card-heading') : card;
    beerPhoto(heading, beerResult);
    node(heading, 'h2', beerResult.name);
    var stars = beerResult.stars || [];
    var deviation = beerResult.deviation;
    var i, j, category, badges;
    if (categories.length) {
      badges = node(card, 'div', null, 'result-badges');
      for (i = 0; i < categories.length; i++) {
        category = categories[i];
        for (j = 0; j < stars.length; j++) {
          if (stars[j].label === category.label && starValue(stars[j].average) === category.score) {
            card.className = 'result-card result-card-winner';
            node(badges, 'span', category.name, 'result-badge' + (category.label === 'Bragð' ? ' flavor-badge' : ''));
            break;
          }
        }
      }
    }
    var stats = node(card, 'dl', null, 'result-metrics');
    for (i = 0; i < stars.length; i++) resultStars(stats, stars[i]);
    if (!beerResult.has_price_question) {
      if (beerResult.correct_price != null) resultMetric(stats, 'Rétt verð', displayNumber(beerResult.correct_price) + ' kr.', 'price-correct');
      node(card, 'p', 'Engin verðspurning', 'result-note');
      return;
    }
    var count = beerResult.guess_count;
    var avgLabel = 'Meðalgisk' + (count ? ' (' + count + ')' : '');
    resultMetric(stats, avgLabel, beerResult.guess_average == null ? 'Engin svör' : displayNumber(beerResult.guess_average) + ' kr.', 'price-start');
    resultMetric(stats, 'Rétt verð', beerResult.correct_price == null ? '—' : displayNumber(beerResult.correct_price) + ' kr.', 'price-correct');
    resultMetric(stats, 'Frávik', deviation == null ? '—' : deviation === 0 ? '0%' : displayNumber(Math.abs(deviation)) + '% ' + (deviation > 0 ? 'yfir' : 'undir'));
  }

  function tastingResults(data) {
    node(screen, 'h1', 'Niðurstöður bjórsmakksins');
    var beers = data.beers || [];
    if (!beers.length) { node(screen, 'p', 'Engir bjórar skráðir.'); return; }
    var categories = bestCategories(beers);
    var compact = beers.length > 3;
    var holder = compact ? node(screen, 'div', null, 'result-fit') : screen;
    var spread = node(holder, 'div', null, compact ? 'result-wall' : 'result-spread');
    var i;
    for (i = 0; i < beers.length; i++) resultCard(spread, beers[i], categories, compact);
    if (!compact) return;

    fitTastingResults = function () {
      var viewport = document.documentElement;
      var width = preview ? 1280 : viewport.clientWidth;
      var height = preview ? 720 : viewport.clientHeight;
      var availableWidth = Math.max(1, width - (width <= 680 ? 32 : 88));
      var availableHeight = Math.max(1, height - holder.offsetTop - 36);
      var cardWidth = 288;
      var cardHeight = 184;
      var columns = 1, best = 0, candidate, factor, spreadWidth, spreadHeight;
      for (candidate = 1; candidate <= beers.length; candidate++) {
        factor = Math.min(availableWidth / (candidate * cardWidth),
          availableHeight / (Math.ceil(beers.length / candidate) * cardHeight));
        if (factor > best) {
          columns = candidate;
          best = factor;
        }
      }
      spreadWidth = columns * cardWidth;
      spread.style.width = spreadWidth + 'px';
      spreadHeight = spread.offsetHeight || Math.ceil(beers.length / columns) * cardHeight;
      factor = Math.min(1.25, availableWidth / spreadWidth, availableHeight / spreadHeight);
      holder.style.width = Math.ceil(spreadWidth * factor) + 'px';
      holder.style.height = Math.ceil(spreadHeight * factor) + 'px';
      spread.style.webkitTransform = 'scale(' + factor + ')';
      spread.style.transform = spread.style.webkitTransform;
    };
  }

  function ranking(data, title) {
    node(screen, 'h1', title);
    if (!data.rows || !data.rows.length) { node(screen, 'p', 'Engin gögn enn ❄️'); return; }
    var list = node(screen, 'ol', null, 'ranking');
    var i, row, item;
    for (i = 0; i < data.rows.length; i++) {
      row = data.rows[i];
      item = node(list, 'li');
      node(item, 'span', row.place + '. ' + (row.icon ? row.icon + ' ' : '') + row.name);
      node(item, 'strong', row.score);
    }
  }

  function confetti() {
    if (!snow || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var i, layer = node(screen, 'div', null, 'confetti');
    layer.setAttribute('aria-hidden', 'true');
    for (i = 0; i < 16; i++) {
      var piece = node(layer, 'span', i % 2 ? '✦' : '❄');
      piece.style.left = (i * 31 % 100) + '%';
      piece.style.webkitAnimationDelay = (i % 6) * 0.2 + 's';
      piece.style.animationDelay = piece.style.webkitAnimationDelay;
    }
  }

  function render(result) {
    var data = result.data || {};
    var list, count, i, max, item, bar, ratingList;
    while (drawTimers.length) window.clearTimeout(drawTimers.pop());
    fitTastingResults = null;
    clear(screen);
    screen.className = 'stage mode-' + result.mode;
    if (result.mode === 'welcome') {
      node(screen, 'h1', data.title || 'Jólabjórsmakkið');
      list = data.people || [];
      var join = node(screen, 'div', null, 'welcome-layout');
      var info = node(join, 'div', null, 'join');
      qr(info);
      if (data.join_code) node(info, 'p', 'Aðgangskóði: ' + data.join_code, 'code');
      var attendees = node(join, 'section', null, 'attendees');
      node(attendees, 'h2', list.length + ' mætt');
      people(attendees, list, false);
    } else if (result.mode === 'voting_status') {
      beer(screen, data.beer);
      list = data.people || [];
      count = 0;
      for (i = 0; i < list.length; i++) if (list[i].done) count++;
      if (data.beer) {
        node(screen, 'h2', count + ' af ' + list.length + ' hafa gefið einkunn');
        bar = node(node(screen, 'div', null, 'progress'), 'div');
        bar.style.width = (list.length ? count / list.length * 100 : 0) + '%';
      }
      people(screen, list, true);
    } else if (result.mode === 'beer_result') {
      beer(screen, data.beer);
      ratingList = node(screen, 'ul', null, 'rating-list');
      list = data.categories || [];
      for (i = 0; i < list.length; i++) (function (row, index) {
        function reveal() { node(ratingList, 'li', row.label + ' · ★ ' + row.value); }
        if (preview) reveal(); else later(reveal, index * 500);
      }(list[i], i));
      if (data.tags && data.tags.length) node(screen, 'p', 'Bragðmerki: ' + data.tags.join(' · '));
      list = data.comments || [];
      for (i = 0; i < Math.min(list.length, 4); i++) node(screen, 'blockquote', '„' + list[i].text + '“'
        + (list[i].name ? ' — ' + list[i].name : ''));
    } else if (result.mode === 'tasting_results') {
      tastingResults(data);
    } else if (result.mode === 'leaderboard_beers') {
      ranking(data, 'Röðun bjóranna');
    } else if (result.mode === 'leaderboard_people') {
      ranking(data, 'Spurningakeppnin');
    } else if (result.mode === 'award') {
      node(screen, 'div', data.icon || '🏆', 'award-icon');
      node(screen, 'h1', data.title || 'Titill');
      node(screen, 'h2', data.winners && data.winners.length ? data.winners.join(' · ') : 'Engin gögn enn ❄️');
      if (data.winners && data.winners.length) confetti();
    } else if (result.mode === 'question_result') {
      node(screen, 'h1', data.title || 'Niðurstaða spurningar');
      if (data.correct !== null && data.correct !== undefined) node(screen, 'p', 'Rétt svar: ' + data.correct, 'code');
      list = data.bars || [];
      max = 1;
      for (i = 0; i < list.length; i++) max = Math.max(max, list[i].count);
      for (i = 0; i < list.length; i++) {
        item = node(screen, 'div', null, 'chart-row');
        node(item, 'span', list[i].label + ': ' + list[i].count);
        bar = node(node(item, 'div', null, 'progress'), 'div');
        bar.style.width = (list[i].count / max * 100) + '%';
      }
      if (!list.length) node(screen, 'p', 'Engin svör enn ❄️');
      if (data.closest && data.closest.length) node(screen, 'p', 'Næst réttu: ' + data.closest.join(' · '));
    } else if (result.mode === 'message') {
      node(screen, 'h1', data.text || 'Hlé');
    } else {
      var flame = node(screen, 'p', '🕯️', 'award-icon');
      flame.setAttribute('aria-hidden', 'true');
    }
    resizeScreen();
  }

  function failed() {
    failures++;
    if (failures >= 3) {
      connection.removeAttribute('hidden');
      if (!reloadScheduled) {
        reloadScheduled = true;
        window.setTimeout(function () { if (failures >= 3) location.reload(); else reloadScheduled = false; }, 30000);
      }
    }
  }

  function poll() {
    var xhr;
    var complete = false;
    function finish(ok) {
      if (complete) return;
      complete = true;
      if (!ok) failed();
      window.setTimeout(poll, 2000);
    }
    try {
      xhr = new XMLHttpRequest();
      xhr.open('POST', config.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/tv_get_display', true);
      xhr.timeout = 7000;
      xhr.setRequestHeader('apikey', config.supabaseAnonKey);
      xhr.setRequestHeader('Authorization', 'Bearer ' + config.supabaseAnonKey);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4 || complete) return;
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            var result = JSON.parse(xhr.responseText);
            if (typeof result.version !== 'string' || typeof result.mode !== 'string') throw new Error('Invalid display');
            if (result.version !== version) {
              render(result);
              version = result.version;
            }
            failures = 0;
            connection.setAttribute('hidden', '');
            finish(true);
          } catch (error) { finish(false); }
        } else finish(false);
      };
      xhr.onerror = xhr.ontimeout = function () { finish(false); };
      xhr.send('{}');
    } catch (error) { finish(false); }
  }

  if (window.addEventListener) window.addEventListener('resize', resizeScreen, false);
  if (preview) document.documentElement.className = 'tv-preview';
  if (!snow && ambientSnow) ambientSnow.style.display = 'none';
  if (config.publicBaseUrl) document.getElementById('join-url').appendChild(document.createTextNode(config.publicBaseUrl));
  scalePreview();
  if (config.supabaseUrl && config.supabaseAnonKey) poll();
  else connection.removeAttribute('hidden');
}());
