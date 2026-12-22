import {
  VEHICLES, VEHICLE_ORDER, UPGRADES, MAX_UP, upgradeCost, vehicleStats, MISSIONS, MISSION_TYPES,
  DIFF_NAMES, LEVEL_XP, MAX_LEVEL, levelFromXp, LEVEL_TITLES,
} from './data.js';
import { fmtTime } from './utils.js';
import { TIMES } from './gfx/sky.js';

const $ = (id) => document.getElementById(id);
const stars = (n, max = 3) => '★'.repeat(n) + '<span class="dim">' + '★'.repeat(max - n) + '</span>';
const money = (n) => '¥' + Math.round(n).toLocaleString('zh-CN');

export class UI {
  constructor(game) {
    this.game = game;
    this.tab = 'missions';
    this.selMission = 'M1';
    this.selVehicle = 'mower';
    this.cache = new Map();
    this.bind();
  }

  bind() {
    const g = this.game;
    const click = (id, fn) => $(id).addEventListener('click', () => { g.sound.init(); g.sound.play('click'); fn(); });
    click('btn-continue', () => g.continueGame());
    click('btn-new', () => g.newGame());
    click('btn-help', () => this.showHelp(true));
    click('btn-help-close', () => this.showHelp(false));
    click('btn-hub-help', () => this.showHelp(true));
    click('btn-hub-title', () => g.toTitle());
    click('btn-resume', () => g.resume());
    click('btn-restart', () => g.restartMission());
    click('btn-abandon', () => g.abandonMission());
    click('btn-pause-help', () => this.showHelp(true));
    click('btn-quality', () => g.cycleQuality()); click('btn-quality2', () => g.cycleQuality());
    document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
      g.sound.init(); g.sound.play('click');
      this.tab = t.dataset.tab;
      document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
      this.renderHub();
      g.onHubTab(this.tab, this.selVehicle);
    }));
  }

  show(id, on = true) { $(id).classList.toggle('hidden', !on); }
  setQuality(name) { for (const id of ['btn-quality', 'btn-quality2']) $(id).textContent = `🎨 画质：${name}`; }
  screen(name) { for (const s of ['loading', 'title', 'hub', 'hud']) this.show(s, s === name); }
  loading(p, text) { $('load-fill').style.width = Math.round(p * 100) + '%'; if (text) $('load-text').textContent = text; }

  toast(html, kind = 'info') {
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.innerHTML = html;
    $('toasts').appendChild(el);
    while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3100);
  }

  setTitleState(hasSave) {
    $('btn-continue').classList.toggle('hidden', !hasSave);
    $('btn-new').textContent = hasSave ? '重新开始' : '开始游戏';
  }

  // ================= 环卫中心 =================
  renderHub() {
    this.topbar();
    $('tab-missions').classList.toggle('hidden', this.tab !== 'missions');
    $('tab-garage').classList.toggle('hidden', this.tab !== 'garage');
    if (this.tab === 'missions') { this.renderMissions(); this.renderMissionDetail(); }
    else { this.renderGarage(); this.renderVehicleDetail(); }
  }

  topbar() {
    const s = this.game.save, lv = levelFromXp(s.xp);
    $('hub-level').textContent = lv;
    $('hub-title').textContent = LEVEL_TITLES[lv - 1];
    const cur = LEVEL_XP[lv - 1], next = LEVEL_XP[lv] ?? null;
    if (next === null) { $('hub-xp').textContent = `${s.xp} (满级)`; $('hub-xp-fill').style.width = '100%'; }
    else {
      $('hub-xp').textContent = `${s.xp - cur} / ${next - cur}`;
      $('hub-xp-fill').style.width = ((s.xp - cur) / (next - cur) * 100) + '%';
    }
    $('hub-money').textContent = money(s.money);
  }

  missionLock(m) {
    const s = this.game.save, lv = levelFromXp(s.xp);
    const vt = MISSION_TYPES[m.type].vehicle;
    if (lv < m.level) return `需要等级 Lv.${m.level}`;
    if (!s.owned[vt]) return `需要车辆「${VEHICLES[vt].short}」`;
    return null;
  }

  renderMissions() {
    const s = this.game.save;
    let html = '';
    for (const [tk, tp] of Object.entries(MISSION_TYPES)) {
      const list = MISSIONS.filter(m => m.type === tk);
      html += `<div class="mgroup"><div class="mgroup-title" style="--c:${tp.color}"><span>${tp.icon}</span>${tp.name}<small>${VEHICLES[tp.vehicle].short}</small></div><div class="mcards">`;
      for (const m of list) {
        const lock = this.missionLock(m), rec = s.missions[m.id];
        const lvLocked = levelFromXp(s.xp) < m.level;
        html += `<div class="mcard ${lock ? 'locked' : ''} ${this.selMission === m.id ? 'sel' : ''}" data-id="${m.id}" style="--c:${tp.color}">
          <div class="mc-top"><span class="diff d${m.diff}">${DIFF_NAMES[m.diff]}</span>${m.limit ? '<span class="tag-limit">⏱限时</span>' : ''}</div>
          <div class="mc-name">${lvLocked ? '🔒 ' : ''}${m.name}</div>
          <div class="mc-info">${lock ? `<span class="req">${lock}</span>` : `<span class="rew">${money(m.reward)}</span><span class="xpv">+${m.xp} XP</span>`}</div>
          <div class="mc-stars">${rec ? stars(rec.stars) : '<span class="dim">★★★</span>'}</div>
        </div>`;
      }
      html += '</div></div>';
    }
    $('tab-missions').innerHTML = html;
    $('tab-missions').querySelectorAll('.mcard').forEach(el => el.addEventListener('click', () => {
      this.game.sound.init(); this.game.sound.play('click');
      this.selMission = el.dataset.id; this.renderMissions(); this.renderMissionDetail();
    }));
  }

  renderMissionDetail() {
    const m = MISSIONS.find(x => x.id === this.selMission);
    const tp = MISSION_TYPES[m.type], s = this.game.save, rec = s.missions[m.id];
    const lock = this.missionLock(m);
    const vt = tp.vehicle;
    $('detail').innerHTML = `
      <div class="d-head" style="--c:${tp.color}">
        <div class="d-icon">${tp.icon}</div>
        <div><div class="d-type">${tp.name} · <span class="diff d${m.diff}">${DIFF_NAMES[m.diff]}</span> · ${TIMES[m.env].icon} ${TIMES[m.env].name}</div><h2>${m.name}</h2></div>
      </div>
      <p class="d-desc">${m.desc}</p>
      <div class="d-grid">
        <div><label>基础奖励</label><b class="gold">${money(m.reward)}</b></div>
        <div><label>经验值</label><b class="blue">+${m.xp} XP</b></div>
        <div><label>三星用时</label><b>≤ ${fmtTime(m.par)}</b></div>
        <div><label>时间限制</label><b class="${m.limit ? 'red' : ''}">${m.limit ? fmtTime(m.limit) : '无'}</b></div>
        <div><label>所需车辆</label><b>${VEHICLES[vt].icon} ${VEHICLES[vt].short}</b></div>
        <div><label>解锁等级</label><b>Lv.${m.level}</b></div>
      </div>
      <div class="d-record">${rec ? `最佳：${stars(rec.stars)} · ${fmtTime(rec.best)} · 完成 ${rec.clears} 次` : '<span class="new">首次完成额外奖励 +50%！</span>'}</div>
      <div class="d-tip">⭐ 星级奖励倍率：1★ ×0.8 · 2★ ×1.0 · 3★ ×1.3</div>
      <button class="btn primary big full" id="btn-start" ${lock ? 'disabled' : ''}>${lock ? '🔒 ' + lock : '▶ 开始任务'}</button>
      ${lock && !s.owned[vt] && levelFromXp(s.xp) >= VEHICLES[vt].level ? `<button class="btn full" id="btn-goto-garage">前往车库购买 ${VEHICLES[vt].short}</button>` : ''}
    `;
    const b = $('btn-start');
    if (b && !lock) b.addEventListener('click', () => { this.game.sound.play('click'); this.game.startMission(m.id); });
    const gg = $('btn-goto-garage');
    if (gg) gg.addEventListener('click', () => {
      this.selVehicle = vt; this.tab = 'garage';
      document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === 'garage'));
      this.renderHub(); this.game.onHubTab('garage', vt);
    });
  }

  renderGarage() {
    const s = this.game.save, lv = levelFromXp(s.xp);
    let html = '<div class="vlist">';
    for (const t of VEHICLE_ORDER) {
      const V = VEHICLES[t], owned = s.owned[t];
      const up = s.upgrades[t] || {};
      const ups = (up.engine || 0) + (up.tool || 0) + (up.capacity || 0);
      let status = owned ? `<span class="own">已拥有 · 改装 ${ups}/9</span>` : lv < V.level ? `<span class="req">🔒 Lv.${V.level} 解锁</span>` : `<span class="rew">${money(V.price)}</span>`;
      html += `<div class="vcard ${this.selVehicle === t ? 'sel' : ''} ${!owned && lv < V.level ? 'locked' : ''}" data-t="${t}">
        <div class="v-icon">${V.icon}</div><div class="v-main"><div class="v-name">${V.name}</div>${status}</div></div>`;
    }
    html += '</div>';
    $('tab-garage').innerHTML = html;
    $('tab-garage').querySelectorAll('.vcard').forEach(el => el.addEventListener('click', () => {
      this.game.sound.play('click');
      this.selVehicle = el.dataset.t; this.renderGarage(); this.renderVehicleDetail();
      this.game.onHubTab('garage', this.selVehicle);
    }));
  }

  renderVehicleDetail() {
    const t = this.selVehicle, V = VEHICLES[t], s = this.game.save, lv = levelFromXp(s.xp);
    const owned = s.owned[t], up = s.upgrades[t] || {};
    const st = vehicleStats(t, up), max = vehicleStats(t, { engine: 3, tool: 3, capacity: 3 });
    const bar = (label, val, mx, unit, dig = 1) => `<div class="sbar"><label>${label}</label><div class="track"><div class="fill" style="width:${val / mx * 100}%"></div></div><b>${val.toFixed(dig)}${unit}</b></div>`;
    let html = `<div class="d-head" style="--c:#ff8a1f"><div class="d-icon">${V.icon}</div><div><div class="d-type">${owned ? '已拥有' : '未购买'}</div><h2>${V.name}</h2></div></div>
      <p class="d-desc">${V.desc}</p>
      <div class="stats">
        ${bar('最高速度', st.maxSpeed * 3.6, max.maxSpeed * 3.6, ' km/h', 0)}
        ${bar('加速性能', st.accel, max.accel, '', 1)}
        ${bar(V.toolName, st.tool, max.tool, ' ' + V.toolUnit, 2)}
        ${V.capName ? bar(V.capName, st.capacity, max.capacity, ' ' + V.capUnit, 0) : ''}
      </div>`;
    if (owned) {
      html += '<div class="ups">';
      for (const [k, U] of Object.entries(UPGRADES)) {
        if (k === 'capacity' && !V.capName) continue;
        const l = up[k] || 0;
        const pips = Array.from({ length: MAX_UP }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
        const full = l >= MAX_UP, cost = full ? 0 : upgradeCost(t, k, l);
        html += `<div class="up"><div class="up-l"><b>${U.icon} ${U.name}</b><small>${k === 'tool' ? V.toolName + ' +18%' : U.desc}</small><div class="pips">${pips}</div></div>
          <button class="btn small ${full ? '' : 'buy'}" data-up="${k}" ${full || s.money < cost ? 'disabled' : ''}>${full ? '已满级' : money(cost)}</button></div>`;
      }
      html += '</div>';
      html += `<button class="btn full" id="btn-free">🚗 自由驾驶（熟悉城市）</button>`;
    } else {
      const canLv = lv >= V.level, canMoney = s.money >= V.price;
      html += `<button class="btn primary big full" id="btn-buy" ${canLv && canMoney ? '' : 'disabled'}>${!canLv ? `🔒 需要等级 Lv.${V.level}` : `购买 ${money(V.price)}${canMoney ? '' : '（资金不足）'}`}</button>`;
    }
    $('detail').innerHTML = html;
    $('detail').querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => this.game.buyUpgrade(t, b.dataset.up)));
    const bb = $('btn-buy'); if (bb) bb.addEventListener('click', () => this.game.buyVehicle(t));
    const bf = $('btn-free'); if (bf) bf.addEventListener('click', () => { this.game.sound.play('click'); this.game.startFree(t); });
  }

  // ================= HUD =================
  set(id, v, prop = 'textContent') {
    const key = id + prop;
    if (this.cache.get(key) === v) return;
    this.cache.set(key, v);
    const el = $(id);
    if (prop === 'width') el.style.width = v; else el[prop] = v;
  }
  clearCache() { this.cache.clear(); }

  updateHUD(d) {
    this.set('hud-mission', d.title);
    this.set('hud-objective', d.objective);
    this.set('hud-prog-fill', (d.progress * 100).toFixed(1) + '%', 'width');
    this.set('hud-prog-text', d.progressText);
    this.set('hud-timer', d.limit ? fmtTime(d.limit - d.time) : fmtTime(d.time));
    const warn = d.limit && d.limit - d.time < 30;
    $('hud-timer').classList.toggle('warn', !!warn);
    this.set('hud-timer-sub', d.limit ? '剩余时间' : (d.par ? `三星 ≤ ${fmtTime(d.par)}` : ''));
    this.set('hud-money', money(d.money));
    this.set('hud-level', String(d.level));
    this.set('hud-speed', String(Math.round(d.speed)));
    const gh = d.gauges.map(g => g.text !== undefined
      ? `<div class="gauge"><label>${g.label}</label><span class="gtext" style="color:${g.color}">${g.text}</span></div>`
      : `<div class="gauge"><label>${g.label}</label><div class="track"><div class="fill" style="width:${Math.min(100, g.value / g.max * 100)}%;background:${g.color}"></div></div><span>${g.pct ? Math.round(g.value / g.max * 100) + '%' : Math.round(g.value) + '/' + g.max}</span></div>`).join('');
    this.set('hud-gauges', gh, 'innerHTML');
    const kh = d.keys.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('');
    this.set('hud-keys', kh, 'innerHTML');
    const p = d.prompt || '';
    this.set('hud-prompt', p, 'innerHTML');
    $('hud-prompt').classList.toggle('hidden', !p);
    this.set('hud-guide', d.guide || '', 'innerHTML');
  }

  missionBanner(title, sub) {
    const el = $('banner');
    el.innerHTML = `<div class="b-title">${title}</div><div class="b-sub">${sub}</div>`;
    el.classList.remove('hidden', 'anim');
    void el.offsetWidth;
    el.classList.add('anim');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => el.classList.add('hidden'), 3600);
  }

  showPause(on) { this.show('pause', on); }
  showHelp(on) { this.show('help', on); }

  showMinigame(on) { this.show('minigame', on); }
  updateMinigame(st) {
    if (!st) return;
    $('mg-needle').style.left = (st.p * 100) + '%';
    $('mg-zone').style.left = ((st.zc - st.zw / 2) * 100) + '%';
    $('mg-zone').style.width = (st.zw * 100) + '%';
    $('mg-perfect').style.left = ((st.zc - st.zw / 6) * 100) + '%';
    $('mg-perfect').style.width = (st.zw / 3 * 100) + '%';
    $('mg-hp-fill').style.width = (st.hp / st.maxHp * 100) + '%';
    this.set('mg-hp-text', `堵塞程度 ${Math.ceil(st.hp / st.maxHp * 100)}%`);
    this.set('mg-combo', st.combo > 1 ? `连击 ×${st.combo}` : '');
    this.set('mg-water', `水箱 ${Math.floor(st.water)}/${st.cap}`);
    const fl = $('mg-flash');
    const txt = st.flash > 0 ? (st.flashKind === 'perfect' ? '完美！' : st.flashKind === 'hit' ? '命中！' : '压力失衡！') : (st.ready ? '' : '放管中…');
    this.set('mg-flash', txt);
    fl.className = 'mg-flash ' + (st.flash > 0 ? st.flashKind : '');
  }

  showResult(r) {
    const el = $('result');
    el.classList.remove('hidden');
    const ok = r.success;
    $('result-box').className = 'result-box ' + (ok ? 'ok' : 'fail');
    let rows = '';
    if (ok) {
      rows += `<div class="rrow"><span>用时</span><b>${fmtTime(r.time)}</b></div>`;
      rows += `<div class="rrow"><span>基础奖励 × 星级倍率 ${r.mult}</span><b class="gold">${money(r.base)}</b></div>`;
      if (r.firstBonus) rows += `<div class="rrow"><span>🎉 首次完成奖励</span><b class="gold">+${money(r.firstBonus)}</b></div>`;
      for (const n of r.notes) rows += `<div class="rrow bad"><span>${n}</span></div>`;
      if (r.penalty) rows += `<div class="rrow bad"><span>扣款合计</span><b>-${money(r.penalty)}</b></div>`;
      rows += `<div class="rrow total"><span>实得收入</span><b class="gold">${money(r.money)}</b></div>`;
      rows += `<div class="rrow"><span>获得经验</span><b class="blue">+${r.xp} XP</b></div>`;
    } else {
      rows += `<div class="rrow"><span>${r.reason}</span></div><div class="rrow"><span>未获得奖励，再接再厉！</span></div>`;
    }
    $('result-box').innerHTML = `
      <div class="r-title">${ok ? '任务完成' : '任务失败'}</div>
      <div class="r-name">${r.name}</div>
      ${ok ? `<div class="r-stars">${[1, 2, 3].map(i => `<span class="${i <= r.stars ? 'on' : ''}" style="animation-delay:${i * 0.25}s">★</span>`).join('')}</div>` : '<div class="r-fail-icon">⏱</div>'}
      <div class="r-rows">${rows}</div>
      ${r.levelUp ? `<div class="r-level">⬆ 升级到 Lv.${r.levelUp} · ${LEVEL_TITLES[r.levelUp - 1]}${r.unlocks.length ? '<br><small>解锁：' + r.unlocks.join('、') + '</small>' : ''}</div>` : ''}
      <div class="r-btns"><button class="btn" id="btn-result-retry">↻ 再来一次</button><button class="btn primary" id="btn-result-hub">返回环卫中心</button></div>`;
    $('btn-result-hub').addEventListener('click', () => { this.game.sound.play('click'); this.game.backToHub(); });
    $('btn-result-retry').addEventListener('click', () => { this.game.sound.play('click'); this.game.restartMission(); });
  }
  hideResult() { this.show('result', false); }
}
