// 虚数圣杯战争 — 无界面核心引擎（Node 与浏览器零依赖通用）
// 导出：Node 下 module.exports；浏览器下 globalThis.BubbleCore / window.BubbleCore
// 约定：所有随机数严格通过 state.rngState（xoshiro128**）推进，saveState/loadState 后 100% 复现。
(function (root) {
  'use strict';

  const DEFAULT_DATA = (typeof module !== 'undefined' && module.exports)
    ? (() => { try { return require('./data.js'); } catch (_) { return null; } })()
    : (root && root.BUBBLE_DATA) || (typeof globalThis !== 'undefined' && globalThis.BUBBLE_DATA) || null;

  // ==================== 常量与映射 ====================
  const LIFE_STAGES = ['童年', '少年', '青年'];
  const BASE_CLASSES = ['Saber', 'Archer', 'Lancer', 'Rider', 'Caster', 'Assassin', 'Berserker'];
  const TENDENCIES = ['守护', '求道', '复仇', '秩序', '执念', '禁忌'];
  const STATS = ['魔术', '体魄', '学识', '人脉', '心志'];
  const OPEN_TERRAINS = new Set(['荒野', '海岸', '竞技场', '雪原']);
  const INDOOR_TERRAINS = new Set(['地下', '宅邸', '神殿']);
  const ALL_LOCATION_TYPES = ['城镇', '王城', '据点', '荒野', '森林', '雪原', '海岸', '遗迹', '神殿', '地下', '废墟', '都市', '营地', '竞技场', '宅邸', '异界'];
  // 玩家据点（需求 14 F2）：war.base = { 名, 类型, 灵脉, 种类 }，开战前置办时定下。旧存档没有这一项，按「己方工房、据点地形、灵脉 0」继续
  const DEFAULT_BASE = Object.freeze({ 名: '己方工房', 类型: '据点', 灵脉: 0, 种类: '住处' });
  // 这些夜晚行动在据点里过夜：被找上门时守的是据点
  const HOME_NIGHT_ACTIONS = ['守阵', '汲取地脉'];
  const CITY_LEVEL_SCALES = new Set(['对城', '对国', '对界', '对星']);
  // 终夜自我牺牲宝具能波及全场的规模
  const AOE_SCALES = new Set(['对军', '对城', '对国', '对界', '对星']);
  // 家族姓氏随文化圈的习惯：这些文化圈里母亲婚后保留本姓，其余随夫姓
  const MAIDEN_NAME_CULTURES = /中国|朝鲜|韩国|东南亚|越南|西班牙|葡萄牙|阿拉伯/;

  // 性格标签 -> 会抗议的冲突类型（05 第 4 节）
  const TAG_CONFLICTS = {
    骑士道: ['偷袭', '挟持', '伤及平民'],
    王者: ['蛰伏', '撤退', '令咒强制'],
    霸道: ['蛰伏', '结盟'],
    慈悲: ['狩猎', '伤及平民'],
    正义: ['狩猎', '伤及平民'],
    享乐: ['蛰伏', '苦差'],
    自由: ['令咒强制'],
    好战: ['蛰伏', '结盟', '撤退'],
    狡猾: ['正面硬拼'],
    风雅: ['挟持', '狩猎'],
    母性: ['伤及平民'],
    孩子气: ['蛰伏'],
    复仇心: ['撤退', '结盟'],
    怠惰: ['苦差'],
    傲慢: ['蛰伏', '撤退'],
  };

  // 御主手段（需求 14 F0-6）：每条路线的手段在规则表 routes.<路线>.手段，通用的检定与加成在 masterMethod。手段条目写：
  //   名、属性（检定用的能力）、耗魔；可选：需异能（魔眼使只认本世那只魔眼）、需令咒、特殊（异能爆发、令咒巧用走专门处理，系数写在「参数」）；
  //   成功、失败：效果原语列表。成功时数值乘效果倍率（大成功、月下规则、从者指导、强化御主），失败时不乘。
  // 效果原语——值是加减多少的：敌战力、己战力、敌御主健康、敌从者体力、敌阵地、己御主健康、己从者体力、暴露、情报、闪避、
  //   下回合撤退加成（留到下一回合，你那时选撤退才算）、当场撤退（这一回合就带着加成试一次撤退）；
  //   不带值的开关：封撤退、封令咒、结界、半伤。
  //   每条可写：不随倍率、倍率上限、大成功值、条件。
  // 标签（魔术、魔眼、精神、诅咒、物理、圣、令咒、交涉、自身）决定吃哪些抗性：规则在 masterMethod.resist（需求 14 F1）。
  //   对魔力按等级打折、守护按等级打折、精神异常直接无效；看的是挨这一招那一方的从者。
  // 校验器按下面这几份名单检查规则表，改写法时两边一起改
  const METHOD_PRIMITIVES = ['敌战力', '己战力', '敌御主健康', '敌从者体力', '敌阵地', '己御主健康', '己从者体力', '暴露', '情报', '闪避', '下回合撤退加成', '当场撤退', '封撤退', '封令咒', '结界', '半伤'];
  const METHOD_FLAG_PRIMITIVES = ['封撤退', '封令咒', '结界', '半伤'];
  const METHOD_RESISTS = ['对魔力', '守护', '精神异常'];
  const METHOD_TAGS = ['魔术', '魔眼', '精神', '诅咒', '物理', '圣', '令咒', '交涉', '自身'];
  const METHOD_COND_KEYS = ['敌方特性', '敌方特性不含', '从者体力低于御主健康'];
  const METHOD_ENTRY_KEYS = ['原语', '值', '不随倍率', '倍率上限', '大成功值', '条件'];
  const METHOD_KEYS = ['名', '属性', '耗魔', '标签', '敌方可用', '需异能', '需令咒', '特殊', '参数', '成功', '失败'];
  const METHOD_SPECIALS = ['异能爆发', '令咒巧用'];

  // 路线的战时特权（需求 14 F4）：规则表 routes.<路线>.特权，没写的一律按没有。敌我同用一份（敌方御主按原型的路线查）：
  //   工房起点（开战时阵地按工房起点算，数在 meta.startTerritory；Caster 照旧按职阶也算）、工房倍率（修筑工房的倍率，Caster 按职阶另算，取高的）、
  //   放出使魔（白天能放使魔）、供魔修正（加在供魔能力上，敌方按出身给的供魔也加）、
  //   魔眼专精（用本世魔眼的手段省魔、成功率与效果加成；没有它的路线，魅惑、看破给人生检定加成，未来视给宝具闪避）、
  //   圣地克制（你这一方能触发敌从者「圣地」类弱点）、偏爱灵脉（跑批 AI 置办据点、敌方据点都偏向灵脉）、装备（开战前置办能买装备）、
  //   敌方异能（敌方御主是这条路线时带的先天异能：{ 名, 等级 }，或 { 取自手段: true, 等级 } 从这条路线「需异能」的手段里按种子挑一种）。
  // 校验器按 ROUTE_PERK_KEYS 检查规则表
  const ROUTE_PERK_KEYS = ['工房起点', '工房倍率', '放出使魔', '供魔修正', '魔眼专精', '圣地克制', '偏爱灵脉', '装备', '敌方异能'];
  // 没有路线的人按这条路线参战，没写手段的路线也按它的手段（规则表必须有这一条）
  const DEFAULT_ROUTE = '凡人';
  function routePerks(DATA, route) {
    const r = (DATA || DEFAULT_DATA).rules.routes[route];
    return (r && r.特权) || {};
  }
  // 路线的先后：规则表 routePriorityAI 里的在前，表里没列的路线按 routes 的顺序接在后面（新路线不写进 routePriorityAI 也能走到）。
  // 人生里程碑按这个顺序找候选，跑批 AI 在几条路线之间也按它挑
  function routeOrder(DATA) {
    const rules = (DATA || DEFAULT_DATA).rules;
    const prio = (rules.routePriorityAI || []).filter(r => rules.routes[r]);
    return [...prio, ...Object.keys(rules.routes).filter(r => !prio.includes(r))];
  }

  // 默认登场条件（方案 §6.2）
  const DEFAULT_ENTRY_CONDS = {
    异闻带与IF: [{ 任一: ['倾向.执念>=4', '有:失去家人', '世数>=3'] }],
    凭依者: [{ 任一: ['异能!=无', '回路>=B', '倾向.守护>=5'] }],
    特殊现界: ['回路>=C', { 任一: ['地利=是', '回路>=A'] }],
    降临者: [{ 任一: ['倾向.禁忌>=4', '异能=起源觉醒', '有:前世之梦'] }],
  };

  const MOON_RULE_LIST = [
    '禁用宝具',
    '全员情报公开一级',
    '悬赏某组',
    '指定两组强制休战',
    '只能守阵或蛰伏',
    '御主出手加成',
    '供魔差翻倍',
    '撤退必定成功',
  ];

  const ALL_ENDINGS = ['夺杯许愿', '受肉', '破坏圣杯', '放弃圣杯', '战死', '旁观者', '吞没', '泡沫崩解'];
  const WIN_ENDINGS = new Set(['夺杯许愿', '受肉', '破坏圣杯', '放弃圣杯']);

  // ==================== 确定性可序列化 PRNG（xoshiro128**） ====================
  function hashSeedToUint32(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
    const str = String(seed ?? 20261206);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function initRngState(seed) {
    let x = hashSeedToUint32(seed);
    const nextSplit = () => {
      x = (x + 0x9e3779b9) >>> 0;
      let z = x;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
      return (z ^ (z >>> 16)) >>> 0;
    };
    const s = [nextSplit(), nextSplit(), nextSplit(), nextSplit()];
    if ((s[0] | s[1] | s[2] | s[3]) === 0) s[0] = 1;
    return s;
  }

  function rotl32(x, k) {
    return ((x << k) | (x >>> (32 - k))) >>> 0;
  }

  function rngNextFloat(state) {
    const s = state.rngState;
    const result = Math.imul(rotl32(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0;
    const t = (s[1] << 9) >>> 0;
    s[2] = (s[2] ^ s[0]) >>> 0;
    s[3] = (s[3] ^ s[1]) >>> 0;
    s[1] = (s[1] ^ s[2]) >>> 0;
    s[0] = (s[0] ^ s[3]) >>> 0;
    s[2] = (s[2] ^ t) >>> 0;
    s[3] = rotl32(s[3], 11);
    return result / 4294967296;
  }

  function rngInt(state, min, max) {
    if (max <= min) return min;
    return min + Math.floor(rngNextFloat(state) * (max - min + 1));
  }

  function rngChance(state, p) {
    return rngNextFloat(state) < p;
  }

  function rngPick(state, arr) {
    if (!arr || !arr.length) return undefined;
    return arr[Math.floor(rngNextFloat(state) * arr.length)];
  }

  function rngShuffle(state, arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rngNextFloat(state) * (i + 1));
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  function rngWeightedPick(state, items, weightFn) {
    if (!items || !items.length) return undefined;
    let total = 0;
    const weights = new Array(items.length);
    for (let i = 0; i < items.length; i++) {
      const w = Math.max(0, Number(weightFn(items[i], i)) || 0);
      weights[i] = w;
      total += w;
    }
    if (total <= 0) return rngPick(state, items);
    let r = rngNextFloat(state) * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r < 0) return items[i];
    }
    return items[items.length - 1];
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // ==================== 数据索引辅助 ====================
  const INDEX_CACHE = new WeakMap();

  function getIndex(DATA) {
    if (!DATA) throw new Error('BubbleCore: 缺少 BUBBLE_DATA 数据包，请先加载 data.js');
    let idx = INDEX_CACHE.get(DATA);
    if (idx) return idx;

    const servantByLink = {};
    const servantsByName = {};
    for (const s of (DATA.servants || [])) {
      servantByLink[s.链接] = s;
      const nm = s.名 || s.链接;
      if (!servantsByName[nm]) servantsByName[nm] = [];
      servantsByName[nm].push(s);
    }

    const relicById = {};
    const validRelics = [];
    // 通用触媒按地域召唤：该地域在卡池里一骑可召出的从者都没有时，这一版不发（方案 6.3：对应从者都不在卡池里的圣遗物不发）
    const poolRegions = new Set();
    for (const s of (DATA.servants || [])) {
      if (s.召唤层级 === '事件限定') continue;
      for (const rg of (s.地域 || [])) poolRegions.add(rg);
    }
    for (const r of (DATA.relics || [])) {
      relicById[r.id] = r;
      if (r.通用) {
        if (poolRegions.has(r.地域)) validRelics.push(r);
      } else if (Array.isArray(r.对应) && r.对应.some(l => !!servantByLink[l])) {
        validRelics.push(r);
      }
    }

    const eventById = {};
    const allEventPools = [
      DATA.lifeEvents, DATA.routeMilestones, DATA.routeEvents, DATA.tendencyEvents,
      DATA.relicEvents, DATA.relicAuctionEvents, DATA.sealAppearEvents, DATA.summonRituals,
      DATA.warDayEvents, DATA.warNightEvents, DATA.warCityEvents, DATA.warCharEvents,
      DATA.warAllyEvents, DATA.warCollapseEvents, DATA.warBlackGrailEvents, DATA.warFinalNightEvents,
      DATA.lineVesselEvents, DATA.lineOuterEvents, DATA.lineMoonEvents,
    ];
    for (const pool of allEventPools) {
      for (const ev of (pool || [])) {
        if (ev && ev.id) eventById[ev.id] = ev;
      }
    }

    const cityById = {};
    for (const c of (DATA.cities || [])) cityById[c.id] = c;

    const namePoolByCulture = {};
    for (const np of (DATA.namePools || [])) namePoolByCulture[np.文化圈] = np;

    const relationMap = new Map();
    for (const rel of (DATA.relations || [])) {
      if (!rel || !rel.甲 || !rel.乙) continue;
      relationMap.set(`${rel.甲}||${rel.乙}`, { rel, dir: 'ab' });
      relationMap.set(`${rel.乙}||${rel.甲}`, { rel, dir: 'ba' });
    }

    // 宿缘（需求 11）：关系表的「执着」「挚友」。执着对象写家族名时按前缀匹配别的版本（规则同 weaknessPersonActive），
    // 不写就只认这一对里的那一骑
    const obsessionsByChaser = {};
    const friendKeys = new Set();
    for (const rel of (DATA.relations || [])) {
      if (!rel || !rel.甲 || !rel.乙) continue;
      if (rel.执着) {
        const dirs = rel.执着 === '双向' ? [['甲', '乙'], ['乙', '甲']] : rel.执着 === '甲' ? [['甲', '乙']] : rel.执着 === '乙' ? [['乙', '甲']] : [];
        for (const [c, t] of dirs) {
          const fam = rel.执着对象 && String(rel[t]).startsWith(rel.执着对象) ? rel.执着对象 : null;
          (obsessionsByChaser[rel[c]] = obsessionsByChaser[rel[c]] || []).push({ spec: fam || rel[t], family: !!fam, rel });
        }
      }
      if (rel.挚友 === true) {
        friendKeys.add(`${rel.甲}||${rel.乙}`);
        friendKeys.add(`${rel.乙}||${rel.甲}`);
      }
    }

    // 专属命令冲突索引：link -> Set(冲突类型)
    const exclusiveConflictsByLink = {};
    // 技能层（方案 7.14）：对象写技能名（千里眼、直感……），可带 最低级，挑选时只认本骑这项技能够级的
    // 关系层（需求 11）：对象写本骑链接，宿缘写对方链接或家族名，只在对方就是那一骑（或那一家）时挑得到
    const diffByLayerSlot = { 关系: {}, 专属: {}, 技能: {}, 标签: {}, 职阶: {}, 通用: {} };
    const addDiff = (arr) => {
      for (const d of (arr || [])) {
        if (!d || !d.层 || !d.槽位) continue;
        const bucket = diffByLayerSlot[d.层];
        if (!bucket) continue;
        const key = d.层 === '通用' ? d.槽位 : `${d.对象}||${d.槽位}`;
        if (!bucket[key]) bucket[key] = [];
        bucket[key].push(d);
        if (d.层 === '专属' && d.槽位 === '命令冲突' && d.冲突 && d.冲突 !== '任意') {
          if (!exclusiveConflictsByLink[d.对象]) exclusiveConflictsByLink[d.对象] = new Set();
          exclusiveConflictsByLink[d.对象].add(d.冲突);
        }
      }
    };
    addDiff(DATA.diffRelation);
    addDiff(DATA.diffExclusive);
    addDiff(DATA.diffSkill);
    addDiff(DATA.diffTag);
    addDiff(DATA.diffClass);
    addDiff(DATA.diffGeneric);

    idx = {
      servantByLink,
      servantsByName,
      relicById,
      validRelics,
      validRelicIds: new Set(validRelics.map(r => r.id)),
      eventById,
      cityById,
      namePoolByCulture,
      relationMap,
      obsessionsByChaser,
      friendKeys,
      diffByLayerSlot,
      exclusiveConflictsByLink,
    };
    INDEX_CACHE.set(DATA, idx);
    return idx;
  }

  // ==================== 数值公式辅助 ====================
  function getMagicCap(DATA, circuit) {
    return (DATA.rules && DATA.rules.circuits && DATA.rules.circuits.magicCap && DATA.rules.circuits.magicCap[circuit]) || 40;
  }

  function getManaMax(DATA, state) {
    const f = DATA.rules.manaAndRecovery.manaMaxFormula;
    const rank = (DATA || DEFAULT_DATA).rules.circuits.rankIndex[state.master.circuit] || 1;
    return f.base + rank * f.perCircuitRank + Math.floor(state.master.stats.魔术 * f.magicCoeff) + (state.master.manaMaxBonus || 0);
  }

  // ==================== 据点、灵脉与渊源（需求 14 F2） ====================
  function playerBase(state) {
    return (state.war && state.war.base) || DEFAULT_BASE;
  }
  // 地点的灵脉等级（规则表 leyline）：标了「灵脉」字段的按标注；降临地按 descentLevel；其余按地点类型的默认值（神殿、遗迹、王城为 1），都没有为 0
  function locationLey(DATA, loc, isDescent) {
    const L = (DATA || DEFAULT_DATA).rules.leyline;
    if (!loc) return 0;
    if (typeof loc.灵脉 === 'number') return clamp(loc.灵脉, 0, L.maxLevel);
    if (isDescent) return L.descentLevel;
    return L.defaultByType[loc.类型] || 0;
  }
  // 当夜你在哪：在据点过夜的行动（HOME_NIGHT_ACTIONS）在据点；蛰伏在临时藏身处；其余在当夜行动的地点
  function nightSpot(state, action) {
    const w = state.war;
    const atHome = HOME_NIGHT_ACTIONS.includes(action);
    const base = playerBase(state);
    return {
      atHome,
      loc: atHome ? base.名 : (action === '蛰伏' ? '临时藏身处' : w.currentLocation),
      locType: atHome ? base.类型 : (action === '蛰伏' ? '都市' : w.currentLocationType),
    };
  }
  // 渊源（知名度补正，规则表 homeland）：从者的地域和城市的地域有交集为本土，同属一个文化圈为邻近，其余为异乡。
  // 「海洋」不进文化圈，只在港口城市（城市地域含海洋）算本土；noHomeRegions（虚构）没有本土。条件键「地利」= 渊源为本土
  function homelandTier(DATA, svt, city) {
    const H = (DATA || DEFAULT_DATA).rules.homeland;
    if (!svt || !city) return '异乡';
    const regs = (svt.地域 || []).filter(r => !H.noHomeRegions.includes(r));
    const cityRegs = city.地域 || [];
    if (regs.some(r => cityRegs.includes(r))) return '本土';
    const circlesOf = r => Object.keys(H.circles).filter(k => H.circles[k].includes(r));
    const cityCircles = new Set(cityRegs.flatMap(circlesOf));
    return regs.some(r => circlesOf(r).some(k => cityCircles.has(k))) ? '邻近' : '异乡';
  }
  // 神殿级工房（规则表 leyline.temple）：Caster 或阵地作成够高的从者，守着灵脉够深、阵地够稳的据点时，第一回合压制来犯者
  function templeWorkshopOk(DATA, svt, ley, territory) {
    const T = DATA.rules.leyline.temple;
    return !!svt && (ley || 0) >= T.minLevel && (territory || 0) >= T.minTerritory && (svt.职阶 === 'Caster' || mechLevel(svt, '阵地作成') >= T.minTerritoryCreation);
  }
  // 汲取地脉（需求 14 F2，用户 2026-12-10 定）：据点在灵脉上，并且御主魔力上限够高（leyline.drain.minManaMax）或从者是 Caster。
  // 这是这一局先天能不能用；还要本局修筑过工房才能用（getAvailableNightActions），没修过时置灰
  function canDrainLeyline(DATA, state) {
    DATA = DATA || DEFAULT_DATA;
    if (!state.war || (playerBase(state).灵脉 || 0) < 1) return false;
    return getManaMax(DATA, state) >= DATA.rules.leyline.drain.minManaMax || (!!state.servant && state.servant.职阶 === 'Caster');
  }
  // 知名度补正的战力：知名度基础值 × 渊源系数，取整（本土 EX +8、异乡 EX +2）。敌我同算
  function homelandPower(DATA, state, svt) {
    const H = DATA.rules.homeland;
    return Math.round((H.fameBase[svt.知名度] || 0) * (H.originMult[homelandTier(DATA, svt, state.city)] ?? 0));
  }

  function getMasterSupplyPower(state, DATA) {
    const rank = (DATA || DEFAULT_DATA).rules.circuits.rankIndex[state.master.circuit] || 1;
    let p = rank;
    if (state.master.stats.魔术 >= 70) p += 1;
    if (state.flags['刻印继承']) p += 1;
    if (state.master.origin === '人造人') p += 1;
    p += routePerks(DATA, state.master.route).供魔修正 || 0; // 路线特权（凡人 −1，需求 14 F4）
    p -= masterCondition(DATA, state).supplyPenalty; // 重伤的御主供不上魔（J1）
    return clamp(p, 1, 5);
  }

  // 可以主动解放的宝具下标。档案标了「常驻」的宝具（十二试炼这类一直生效的）不进解放候选，效果由机制表达
  function releasableNpIndices(servant) {
    const nps = (servant && Array.isArray(servant.宝具)) ? servant.宝具 : [];
    const out = [];
    nps.forEach((np, i) => { if (np && !np.常驻) out.push(i); });
    return out;
  }

  // 宝具怎么结算：档案写了「结算」就照它，否则按类别取默认（攻击、特殊 → 直伤；召唤 → 场地；结界：带固有结界 → 场地，其余 → 强化；
  // 强化 / 防御 / 治疗照名字）。直伤：照攻击公式打伤害；场地：展开固有结界或军势 3 回合；强化：本场己方战力加成；
  // 防御：抵消或减半敌方宝具；治疗：回复从者体力与御主健康；妨害：本场压低敌方战力，命中后附带关键词效果（契约破坏、诅咒、即死），不直接伤人；
  // 隐匿：本场闪避与撤退提升、敌方对己方的情报下降。只有直伤宝具参与宝具对轰与单方轰击
  const NP_MODES = new Set(['直伤', '场地', '强化', '防御', '治疗', '妨害', '隐匿']);
  function npMode(np) {
    if (!np) return '直伤';
    if (NP_MODES.has(np.结算)) return np.结算;
    const kws = np.关键词 || [];
    if (kws.includes('抹消')) return '直伤';
    if (np.类别 === '召唤') return '场地';
    if (np.类别 === '结界') return kws.includes('固有结界') ? '场地' : '强化';
    if (np.类别 === '强化' || np.类别 === '防御' || np.类别 === '治疗') return np.类别;
    return '直伤';
  }

  // 性格相冲的两骑（斡旋挑拨时更容易打起来）：正义对邪恶、慈悲对冷酷、骑士道对狡猾、谦逊对傲慢、忠诚对自由、王者对王者
  const TAG_CLASHES = [['正义', '邪恶'], ['慈悲', '冷酷'], ['骑士道', '狡猾'], ['谦逊', '傲慢'], ['忠诚', '自由'], ['王者', '王者'], ['正义', '狂气']];
  function tagClash(a, b) {
    const ta = (a && a.性格标签) || [];
    const tb = (b && b.性格标签) || [];
    return TAG_CLASHES.some(([x, y]) => (ta.includes(x) && tb.includes(y)) || (ta.includes(y) && tb.includes(x)));
  }

  // 辅佐型从者：可解放的宝具里没有直伤或场地宝具（治疗、强化、妨害、隐匿一类）。这类从者解锁「从者指导」与「斡旋」两条路：
  // 强化御主，或靠交际与离间赢得战争（方案 7.13）
  function isSupportServant(servant) {
    if (!servant || !Array.isArray(servant.宝具)) return false;
    const nps = releasableNpIndices(servant).map(i => servant.宝具[i]);
    return nps.length > 0 && !nps.some(np => npMode(np) === '直伤' || npMode(np) === '场地');
  }

  // 精神异常不吃魅惑与心结（规则表 mechanisms.精神异常.immuneCharmAndTrauma）
  function mentalImmune(DATA, svt) {
    return hasMech(svt, '精神异常') && !!DATA.rules.mechanisms.精神异常.immuneCharmAndTrauma;
  }

  function hasMech(servant, key) {
    if (!servant || !Array.isArray(servant.机制)) return null;
    return servant.机制.find(m => m.键 === key) || null;
  }

  // 一骑可以写几条「特攻」（渡边纲：鬼、魔性）。面对这个对手时用对得上的那条，都对不上就是第一条；几条同时对上也只算一次
  function specialMechAgainst(servant, foe) {
    const list = ((servant && servant.机制) || []).filter(m => m.键 === '特攻');
    return list.find(m => ((foe && foe.特性) || []).includes(m.参数)) || list[0] || null;
  }

  function mechLevel(servant, key) {
    const m = hasMech(servant, key);
    if (!m) return 0;
    return m.级 != null ? Number(m.级) : 1;
  }

  // DATA 只用来读规则表（单独行动的供魔减免）；界面调用也要传，省略时退回默认数据
  function getSupplyGap(masterSupply, servant, moonRule, DATA) {
    if (!servant) return 0;
    let req = Number(servant.供魔需求 || 2);
    if (hasMech(servant, '单独行动')) {
      const ia = (DATA || DEFAULT_DATA).rules.mechanisms.单独行动;
      req = Math.max(ia.minSupplyReq, req - ia.supplyReduce);
    }
    let gap = Math.max(0, req - masterSupply);
    if (moonRule === '供魔差翻倍') gap *= 2;
    return gap;
  }

  // 强化补魔：御主供魔跟不上从者（供魔差 > 0）时可以打开，用自己的生命力强行供魔（方案 7.8）。开着时交锋与宝具按供魔差 0 结算，
  // 黎明从者照常回复；代价是交锋每回合御主健康 -2 × 供魔差，黎明健康 -4 × 供魔差（平时是 -3 × 供魔差，且不自然回复）。
  // 健康快撑不住（扣完会低于 20）时自动停下
  // 强化补魔（细则 10.10）：健康扣完不能低于 supplyGap.forcedHealthFloor。交锋每回合扣 forcedRoundHealthPerGap × 供魔差，
  // 黎明结算扣 forcedDawnHealthPerGap × 供魔差。这一回合撑不撑得住，引擎与界面的宝具耗魔预估都用 forcedSupplyHolds
  function forcedSupplyHolds(DATA, health, gap, perGap) {
    const sg = (DATA || DEFAULT_DATA).rules.manaAndRecovery.supplyGap;
    return health - (perGap != null ? perGap : sg.forcedRoundHealthPerGap) * gap >= sg.forcedHealthFloor;
  }
  // 宝具耗魔：消耗点数 × 每点耗魔 ×（1 + 供魔差系数 × 供魔差），连发的第二次起再乘折扣（引擎结算与界面预估共用）
  function npManaCost(DATA, points, gap, rapidRepeat) {
    const np = (DATA || DEFAULT_DATA).rules.combat.np;
    const sg = (DATA || DEFAULT_DATA).rules.manaAndRecovery.supplyGap;
    return Math.ceil(points * np.manaCostPerPoint * (1 + sg.npCostMultPerGap * gap) * (rapidRepeat ? np.rapidFireCostMult : 1.0));
  }
  function rawSupplyGap(state, DATA) {
    return getSupplyGap(getMasterSupplyPower(state, DATA), state.servant, state.war && state.war.moonRule, DATA);
  }
  function setForcedSupply(state, on, DATA) {
    const w = state.war;
    if (!w || state.phase !== 'war' || !state.servant) return state;
    const next = !!on && rawSupplyGap(state, DATA) > 0 && state.master.health > (DATA || DEFAULT_DATA).rules.manaAndRecovery.supplyGap.forcedHealthFloor;
    if (next === !!w.forcedSupply) return state;
    w.forcedSupply = next;
    pushLog(state, {
      type: 'war_day',
      text: next ? `你咬紧牙关，把魔术回路之外的生命力也接进了契约，为${state.servant.名}强行供魔。` : `你松开了强行供魔的那股劲，${state.servant.名}的灵基回到你力所能及的供给。`,
      day: w.day,
    });
    return state;
  }

  // ==================== 技能战术层（方案 7.14）：千里眼、直感、气息遮断、守护在交锋之外的用处 ====================
  // 暗杀：从者带「气息遮断」2 级以上（或 1 级且战术狡诈）的敌组，摸清你的落脚处（对你的情报 ≥ 1 级）后，会趁夜直接对御主下手。
  // 当夜你已经打过交锋、或在旁观者模式时不来；同盟、休战对象不来；一夜最多一次。
  // 每组来的概率 =（6% × 遮断级 + 4% × 对你的情报级）× 天段（前期 0.5 / 中期 1 / 后期 1.2）× 藏身（你的从者气息遮断每级 −10%，蛰伏 ×0.6，隐身斗篷 ×0.5）
  // × 被识破过（0.5）×（1 + 0.3 × 它对你的仇恨）。
  // 察觉 = 12% + 千里眼 22%/级 + 直感 16%/级 + 守护 10%/级 + 守阵（15% + 阵地 × 0.2%）+ 使魔盯着它 15% + 心志 × 0.2% − 刺客气息遮断 8%/级，夹在 5%–95%。
  // 识破：刺客带伤退走（对方从者体力 −10、暴露 +10，你对它的情报 +20）。没识破：御主健康 −(16 + 6 × 遮断级) × (1 − 20% × 守护)（至少 ×0.4），
  // 暗杀未遂不当场致命，健康最低留 1
  // 以上数字是规则表 skillTactics 的值（需求 14 F0-5c 起代码只读表）。DATA 省略时退回默认数据
  function assassinStealth(enemy, DATA) {
    const T = (DATA || DEFAULT_DATA).rules.skillTactics.enemyAssassin;
    const lv = mechLevel(enemy.servant, '气息遮断');
    return (lv >= T.minStealth || (lv >= T.tricksterMinStealth && enemy.tactic === '狡诈')) ? lv : 0;
  }
  function assassinationDetectChance(state, enemy, DATA) {
    const T = (DATA || DEFAULT_DATA).rules.skillTactics.detectAssassin;
    const w = state.war;
    const svt = state.servant;
    let p = T.base + T.perLevel.千里眼 * mechLevel(svt, '千里眼') + T.perLevel.直感 * mechLevel(svt, '直感') + T.perLevel.守护 * mechLevel(svt, '守护');
    if (w.lastNightAction === '守阵') p += T.defendBase + T.defendPerTerritory * (w.territory || 0);
    if (enemy.watched) p += T.watched;
    p += T.perWill * ((state.master.stats && state.master.stats.心志) || 0);
    p -= T.assassinStealthPenalty * mechLevel(enemy.servant, '气息遮断');
    return clamp(p, T.min, T.max);
  }
  function tryAssassination(DATA, state, seg) {
    const w = state.war;
    const m = state.master;
    const svt = state.servant;
    const T = DATA.rules.skillTactics.enemyAssassin;
    if (!svt || w.bystanderMode) return false;
    // 刺客型敌组每夜都在摸你的底：对你的情报 +3 × 遮断级（你的从者的情报战照常削减），摸够 1 级就可能动手
    for (const e of w.enemies) {
      if (e.alive && e.id !== w.allyId && assassinStealth(e, DATA) > 0) gainIntelOnPlayer(DATA, state, e, T.nightlyIntelPerStealth * assassinStealth(e, DATA));
    }
    if (w.nightFoughtDay === w.day) return false;
    const segMult = T.segMult[seg] || 0;
    if (segMult <= 0) return false;
    let hideMult = 1 - T.hidePerOwnStealth * mechLevel(svt, '气息遮断');
    if (w.lastNightAction === '蛰伏') hideMult *= T.lurkHideMult;
    if (w.cloakActiveTonight) hideMult *= T.cloakHideMult;
    const cands = rngShuffle(state, w.enemies.filter(e => e.alive && e.id !== w.allyId && !(w.truces[e.id] > 0)
      && !(w.moonRule === '指定两组强制休战' && w.moonTruceEnemyId === e.id)
      && !areFateFriends(DATA, svt, e.servant)
      && assassinStealth(e, DATA) > 0 && getIntelLevel(e.intelOnPlayer) >= T.minIntelLevel && (e.assassAttempts || 0) < T.maxAttempts));
    for (const e of cands) {
      // 每组一场战争最多出手 maxAttempts 次；被识破过一次，再来的概率乘 foiledProbMult
      const p = (T.probPerStealth * assassinStealth(e, DATA) + T.probPerIntelLevel * getIntelLevel(e.intelOnPlayer)) * segMult * Math.max(T.hideFloor, hideMult) * (e.assassFoiled ? T.foiledProbMult : 1) * (1 + T.grudgeProbPerLevel * (e.grudge || 0));
      if (!rngChance(state, p)) continue;
      e.assassAttempts = (e.assassAttempts || 0) + 1;
      const atHome = HOME_NIGHT_ACTIONS.includes(w.lastNightAction) || w.lastNightAction === '蛰伏';
      const homeWhere = w.lastNightAction === '蛰伏' ? '临时藏身处' : playerBase(state).名;
      const where = atHome ? homeWhere : w.currentLocation;
      // 称呼在写日志时再取：识破后情报上涨，可能已经认出了真名
      if (rngChance(state, assassinationDetectChance(state, e, DATA))) {
        e.assassFoiled = true;
        e.servantHp = Math.max(1, e.servantHp - T.foiledServantHpLoss);
        e.exposure = clamp(e.exposure + T.foiledExposure, 0, 100);
        gainIntelOnEnemy(DATA, state, e, T.foiledIntelGain);
        const cv = mechLevel(svt, '千里眼');
        const intu = mechLevel(svt, '直感');
        const how = cv > 0 && cv >= intu ? `${svt.名}的千里眼早就看见了贴着墙根摸过来的影子`
          : intu > 0 ? `${svt.名}忽然毫无来由地抬起头，一把将你拽离原地`
          : w.lastNightAction === '守阵' ? '工房结界最外一层的警报先响了'
          : '你在半梦半醒间听见一声极轻的落地声';
        pushLog(state, { type: 'assassination', text: `夜半，${how}——${enemyServantLabel(e)}没能近你的身，被识破后带伤退回了夜色里。`, deep: true, day: w.day, enemyId: e.id, location: homeWhere });
        const d = pickServantDiff(DATA, state, '察觉暗杀', { ctx: { targetEnemy: e } });
        if (d) pushLog(state, { type: 'servant_diff', slot: '察觉暗杀', text: formatDiffText(DATA, state, d, { targetEnemy: e }), day: w.day });
        recordKeyEvent(state, `识破 ${enemyServantLabel(e)} 组的暗杀`);
      } else {
        const dmg = Math.round((T.hitDmgBase + T.hitDmgPerStealth * mechLevel(e.servant, '气息遮断')) * Math.max(T.hitGuardFloor, 1 - T.hitGuardReducePerLevel * mechLevel(svt, '守护')));
        const before = m.health;
        m.health = Math.max(1, m.health - dmg);
        gainIntelOnPlayer(DATA, state, e, T.hitIntelGain);
        pushLog(state, { type: 'assassination', text: atHome
          ? `夜里你被一股刺骨的寒意惊醒——${enemyServantLabel(e)}已经摸到了枕边。你翻身滚开的那一刻，冷意贴着要害掠过（健康 -${before - m.health}）。`
          : `回程的暗巷里，${enemyServantLabel(e)}从背后的阴影里递出了致命的一击，你只来得及侧开半寸（健康 -${before - m.health}）。`,
          deep: true, day: w.day, enemyId: e.id, location: where });
        const d = pickServantDiff(DATA, state, '御主遇险', { ctx: { targetEnemy: e } });
        if (d) pushLog(state, { type: 'servant_diff', slot: '御主遇险', text: formatDiffText(DATA, state, d, { targetEnemy: e }), day: w.day });
        recordKeyEvent(state, `遭 ${enemyServantLabel(e)} 组暗杀负伤`);
      }
      return true;
    }
    return false;
  }

  // 察觉来袭：敌组夜里找上门（蛰伏被寻迹、守阵来犯）时，千里眼与直感能提前看见它，交锋从「被偷袭」变成「正面遭遇」，
  // 对方的先手与偷袭加成随之落空。察觉 = 千里眼 20%/级 + 直感 15%/级 + 使魔盯着它 15% − 对方气息遮断 8%/级，上限 90%
  function foreseeRaid(DATA, state, raider) {
    const svt = state.servant;
    const T = DATA.rules.skillTactics.foreseeRaid;
    const p = clamp(T.perLevel.千里眼 * mechLevel(svt, '千里眼') + T.perLevel.直感 * mechLevel(svt, '直感') + (raider.watched ? T.watched : 0) - T.raiderStealthPenalty * mechLevel(raider.servant, '气息遮断'), 0, T.max);
    if (p <= 0 || !rngChance(state, p)) return false;
    gainIntelOnEnemy(DATA, state, raider, T.intelGain);
    const d = pickServantDiff(DATA, state, '察觉来袭', { ctx: { targetEnemy: raider } });
    if (d) pushLog(state, { type: 'servant_diff', slot: '察觉来袭', text: formatDiffText(DATA, state, d, { targetEnemy: raider }), day: state.war.day });
    return true;
  }

  // ==================== 我方暗杀与御主仇恨（方案 7.14，用户 2026-12-09 定） ====================
  // 能用：Archer（狙击）、Assassin（潜入），以及其他职阶里气息遮断 2 级以上的从者（潜入）。Archer 自己也会藏身（遮断 ≥ 2）时按潜入算。
  // 目标：存活、不是盟友、御主还活着、没被你暗杀过，而且摸清了落脚处（对它的情报 ≥ 2 级）。每个目标一场战争只能试一次。
  // DATA 只用来读规则表 skillTactics.playerAssassin；界面调用也要传，省略时退回默认数据
  function canAssassinate(svt, DATA) {
    if (!svt) return false;
    return svt.职阶 === 'Archer' || svt.职阶 === 'Assassin' || mechLevel(svt, '气息遮断') >= (DATA || DEFAULT_DATA).rules.skillTactics.playerAssassin.infiltrateMinStealth;
  }
  function isSniper(svt, DATA) {
    return !!svt && svt.职阶 === 'Archer' && mechLevel(svt, '气息遮断') < (DATA || DEFAULT_DATA).rules.skillTactics.playerAssassin.infiltrateMinStealth;
  }
  function assassinTargets(state, DATA) {
    const w = state.war;
    if (!w) return [];
    const minIntel = (DATA || DEFAULT_DATA).rules.skillTactics.playerAssassin.targetMinIntelLevel;
    return w.enemies.filter(e => e.alive && !e.masterDead && e.id !== w.allyId && !e.playerAssassTried && getIntelLevel(e.intelToEnemy) >= minIntel
      && !(w.moonRule === '指定两组强制休战' && w.moonTruceEnemyId === e.id));
  }
  // 成功率 = 12% + 气息遮断 10%/级 + 情报战 3%/级 +（Archer）远程 5%/级、千里眼 3%/级 +（Assassin）12% + 情报到真名级 6% + 隐身斗篷 8%
  //        − 对方从者千里眼 10%/级、直感 8%/级、守护 8%/级 − 对方阵地 × 0.2% − 对方战术防守或谨慎 5%，夹在 5%–70%
  function playerAssassinChance(state, t, DATA) {
    const T = (DATA || DEFAULT_DATA).rules.skillTactics.playerAssassin;
    const svt = state.servant;
    const w = state.war;
    let p = T.base + T.perLevel.气息遮断 * mechLevel(svt, '气息遮断') + T.perLevel.情报战 * mechLevel(svt, '情报战');
    if (svt.职阶 === 'Archer') p += T.archerPerLevel.远程 * mechLevel(svt, '远程') + T.archerPerLevel.千里眼 * mechLevel(svt, '千里眼');
    if (svt.职阶 === 'Assassin') p += T.assassinClassBonus;
    if (getIntelLevel(t.intelToEnemy) >= 3) p += T.trueNameBonus;
    if (w.cloakActiveTonight) p += T.cloakBonus;
    p -= T.targetPerLevel.千里眼 * mechLevel(t.servant, '千里眼') + T.targetPerLevel.直感 * mechLevel(t.servant, '直感') + T.targetPerLevel.守护 * mechLevel(t.servant, '守护');
    p -= T.targetTerritoryPerPoint * (t.territory || 0);
    if (t.tactic === '防守' || t.tactic === '谨慎') p -= T.cautiousPenalty;
    return clamp(p, T.min, T.max);
  }
  // 敌御主受了重伤：两天内供魔 −1（敌方的供魔在交锋与 NPC 夜战里都走这里）
  function enemySupplyPower(e, w) {
    return Math.max(0, (e.supplyPower || 0) - ((e.woundedUntilDay || 0) >= (w ? w.day : 0) ? 1 : 0));
  }
  const GRUDGE_MAX = 3;
  function addGrudge(state, e, n) {
    if (!e) return;
    e.grudge = Math.min(GRUDGE_MAX, (e.grudge || 0) + (n || 1));
  }
  // 暗杀的结算。得手时重伤到死亡看运气；失手看情况：被对方从者截住就地交锋，被认出来让对方御主记恨，没人看清就只多了暴露。
  // 返回 'combat' 表示已开交锋（state.step 已是 combat），否则由调用方收尾当夜
  function resolvePlayerAssassination(DATA, state, t) {
    const w = state.war;
    const svt = state.servant;
    const T = DATA.rules.skillTactics.playerAssassin;
    const sniper = isSniper(svt, DATA);
    const intelLv = getIntelLevel(t.intelToEnemy);
    t.playerAssassTried = true;
    if (w.truces && w.truces[t.id]) delete w.truces[t.id]; // 对休战对象下手，休战作废
    // 从者自己的一句（差分槽位「暗杀得手」「暗杀失手」，需求 12；没有内容时不出）
    // 「暗杀失手」在三种情况下都会说：对方重伤、退走时被认出、无功而返。outcome 交给条件键「暗杀结果」，台词可以按情况分句
    const say = (slot, outcome) => {
      const d = pickServantDiff(DATA, state, slot, { ctx: outcome ? { targetEnemy: t, assassOutcome: outcome } : { targetEnemy: t } });
      if (d) pushLog(state, { type: 'servant_diff', slot, text: formatDiffText(DATA, state, d, { targetEnemy: t }), day: w.day });
    };
    w.exposure = clamp(w.exposure + (sniper ? T.exposureSniper : T.exposureInfiltrate), 0, 100);
    const where = sniper ? w.currentLocation : (t.baseLocation || w.currentLocation);

    if (rngChance(state, playerAssassinChance(state, t, DATA))) {
      // 致死率 = 35% + 气息遮断 8%/级 +（狙击）远程 6%/级 + 情报到真名级 10% − 对方守护 15%/级，夹在 15%–80%
      const killP = clamp(T.killBase + T.killPerStealth * mechLevel(svt, '气息遮断') + (sniper ? T.killSniperPerRanged * mechLevel(svt, '远程') : 0) + (intelLv >= 3 ? T.killTrueNameBonus : 0) - T.killTargetGuardPerLevel * mechLevel(t.servant, '守护'), T.killMin, T.killMax);
      const mLabel = enemyMasterLabel(t);
      if (rngChance(state, killP)) {
        pushLog(state, { type: 'assassination', by: 'player', text: sniper
          ? `${svt.名}在${where}的高处锁定了远处那扇窗。一击过后，窗后的身影还没来得及回头，${mLabel}就倒了下去。`
          : `${svt.名}贴着${where}的阴影无声摸了进去，不多时便回到了你身边。${mLabel}再没能醒来。`, deep: true, day: w.day, enemyId: t.id, location: where });
        const last = masterLine(DATA, state, t, '临终');
        if (last) pushLog(state, { type: 'combat', text: last, day: w.day });
        t.masterHealth = 0;
        handleEnemyMasterDeath(DATA, state, t, 'player');
        say('暗杀得手');
        recordKeyEvent(state, `暗杀 ${mLabel} 得手`);
      } else {
        const before = t.masterHealth;
        t.masterHealth = Math.max(1, t.masterHealth - rngInt(state, T.woundHpLossMin, T.woundHpLossMax));
        t.woundedUntilDay = w.day + T.woundDays;
        addGrudge(state, t, T.woundGrudge);
        pushLog(state, { type: 'assassination', by: 'player', text: sniper
          ? `那一击偏了半寸，${mLabel}捂着伤口滚进了掩体（重伤，健康 -${before - t.masterHealth}）。对方知道是谁下的手了。`
          : `${svt.名}的致命一击只差一寸，${mLabel}拖着重伤逃回了结界深处（重伤，健康 -${before - t.masterHealth}）。对方知道是谁下的手了。`, deep: true, day: w.day, enemyId: t.id, location: where });
        say('暗杀失手', '重伤');
        recordKeyEvent(state, `重伤 ${mLabel}`);
      }
      return 'done';
    }

    // 失手（12-09 用户要求降一点代价：被截住基础 30% → 22%、自身遮断每级减免 5% → 7%、对方摸底 +10 → +6、失手暴露 +5/+8 → +3/+5）
    gainIntelOnPlayer(DATA, state, t, T.missIntelOnPlayer);
    const tCv = mechLevel(t.servant, '千里眼');
    const tIntu = mechLevel(t.servant, '直感');
    const caughtP = clamp(T.caughtBase + T.caughtPerTargetSight * (tCv + tIntu) + T.caughtPerTargetGuard * mechLevel(t.servant, '守护') + (sniper ? T.caughtSniperMod : T.caughtInfiltrateMod) - T.caughtPerOwnStealth * mechLevel(svt, '气息遮断'), T.caughtMin, T.caughtMax);
    if (rngChance(state, caughtP)) {
      pushLog(state, { type: 'assassination', by: 'player', text: sniper
        ? `那一击还没落地，${enemyServantLabel(t)}已经顺着来路扑到了${where}——你们被截住了！`
        : `离${enemyMasterLabel(t)}只剩几步时，${enemyServantLabel(t)}挡在了门前——你们被截住了！`, deep: true, day: w.day, enemyId: t.id, location: where });
      // 被截住算正面遭遇（双方都不算偷袭，也不先弹事后复盘的「暗杀失手」台词）；潜入的是在对方据点里被截住，对方有守阵加成
      startCombat(DATA, state, t, sniper
        ? { initiator: 'encounter', location: w.currentLocation, locationType: w.currentLocationType }
        : { initiator: 'encounter', enemyDefendingBase: true, location: t.baseLocation || w.currentLocation, locationType: t.baseLocationType || w.currentLocationType });
      return 'combat';
    }
    let outcome;
    if (rngChance(state, T.seenProb)) {
      outcome = '被认出';
      addGrudge(state, t, T.seenGrudge);
      w.exposure = clamp(w.exposure + T.seenExposure, 0, 100);
      pushLog(state, { type: 'assassination', by: 'player', text: `失手了。退走时${enemyMasterLabel(t)}隔着夜色看清了你们——这笔账，对方记下了。`, day: w.day, enemyId: t.id, location: where });
    } else {
      outcome = '无功而返';
      w.exposure = clamp(w.exposure + T.blockedExposure, 0, 100);
      pushLog(state, { type: 'assassination', by: 'player', text: `失手了。${enemyMasterLabel(t)}的结界比预想的警觉，你们只能无功而返，城里多了几道关于你们的风声。`, day: w.day, enemyId: t.id, location: where });
    }
    say('暗杀失手', outcome);
    return 'done';
  }

  // 白天的强弱：带「时段:白天」机制的从者（高文）白天行动的收获 ×(1 + 0.15 × 级)、白天事件检定 +5% × 级；
  // 弱点是白天的（弗拉德三世、开膛手杰克）白天行动 ×0.8、检定 -5%。交锋只在夜晚打，白天的强弱就落在白天行动与白天事件上
  // 御主的身体状况（资财与健康接入 J1）：健康占上限的比例低于档位线（manaAndRecovery.masterCondition）时，
  // 白天行动效率、战争期检定、供魔都会受影响。只在战争期生效；敌方御主重伤也有「两天供魔 −1」，两边同规
  const CONDITION_OK = { 名: '正常', dayMult: 1, checkPenalty: 0, supplyPenalty: 0 };
  function masterCondition(DATA, state) {
    const m = state && state.master;
    if (!m || !state.war || state.phase !== 'war') return CONDITION_OK;
    const tiers = ((((DATA || DEFAULT_DATA).rules.manaAndRecovery || {}).masterCondition) || {}).tiers || [];
    const ratio = (m.health || 0) / Math.max(1, m.healthMax || 100);
    for (const t of tiers) if (ratio < t.below) return t;
    return CONDITION_OK;
  }
  function dayActionMult(state, DATA) {
    return dayActionBaseMult(state) * masterCondition(DATA, state).dayMult;
  }
  function dayActionBaseMult(state) {
    const svt = state.servant;
    if (!svt) return 1;
    const td = hasMech(svt, '时段');
    if (td && td.参数 === '白天') return 1 + 0.15 * (td.级 || 1);
    if ((svt.弱点 || []).some(wk => wk.键 === '时段' && wk.参数 === '白天')) return 0.8;
    return 1;
  }
  function dayCheckBonus(state) {
    const svt = state.servant;
    if (!svt || !state.war || state.war.timeOfDay !== '白天') return 0;
    const td = hasMech(svt, '时段');
    if (td && td.参数 === '白天') return 0.05 * (td.级 || 1);
    if ((svt.弱点 || []).some(wk => wk.键 === '时段' && wk.参数 === '白天')) return -0.05;
    return 0;
  }

  function getServantCategory(servant) {
    if (!servant) return '常规';
    return servant.召唤层级 === '常规' ? '常规' : (servant.召唤类别 || '常规');
  }

  // 情报各级的下限（0 未知、1 照面、2 战法、3 真名）
  const INTEL_LEVEL_FLOOR = [0, 20, 50, 80];
  function getIntelLevel(val) {
    if (val >= INTEL_LEVEL_FLOOR[3]) return 3;
    if (val >= INTEL_LEVEL_FLOOR[2]) return 2;
    if (val >= INTEL_LEVEL_FLOOR[1]) return 1;
    return 0;
  }

  // 战期天数：最后一天就是终夜。只从规则表 meta.warDays 取，引擎里不写死天数（2026-12-12）
  function warDays(DATA) {
    return (DATA.rules && DATA.rules.meta && DATA.rules.meta.warDays) || 7;
  }

  function getWarSegment(DATA, day) {
    const segs = (DATA.rules && DATA.rules.meta && DATA.rules.meta.warSegments) || { 前期: [1, 2], 中期: [3, 5], 后期: [6, 6], 终夜: [7, 7] };
    for (const [name, range] of Object.entries(segs)) {
      if (day >= range[0] && day <= range[1]) return name;
    }
    return day >= warDays(DATA) ? '终夜' : '前期';
  }

  function parseInnate(innateStr) {
    if (!innateStr || innateStr === '无') return { type: '无', level: 0 };
    const parts = String(innateStr).split(':');
    return { type: parts[0], level: Number(parts[1] || 1) };
  }

  function getTopTendency(state) {
    let best = null;
    let bestVal = -1;
    for (const t of TENDENCIES) {
      const v = state.master.tendencies[t] || 0;
      if (v > bestVal) { bestVal = v; best = t; }
    }
    return { key: best, val: bestVal };
  }

  function getAffinityScore(state, servant) {
    const aff = Array.isArray(servant.相性) && servant.相性.length ? servant.相性 : ['守护'];
    let sum = 0;
    for (const t of aff) sum += (state.master.tendencies[t] || 0);
    return (sum / aff.length) * 2;
  }

  function genderPronoun(g) {
    if (g === '男') return '他';
    if (g === '女') return '她';
    return '祂';
  }

  // ==================== 命名与外貌 ====================
  function pickNameCulture(state, city) {
    const poolChoices = (city && Array.isArray(city.命名) && city.命名.length)
      ? city.命名
      : [['中国', 1]];
    const pickedCulture = rngWeightedPick(state, poolChoices, p => p[1]);
    return Array.isArray(pickedCulture) ? pickedCulture[0] : pickedCulture;
  }

  // 俄语圈姓氏分阴阳性：伊万诺夫 → 伊万诺娃，尼基京 → 尼基京娜
  function feminizeSurname(culture, surname) {
    if (culture === '俄语圈') {
      if (/夫$/.test(surname)) return surname.replace(/夫$/, '娃');
      if (/(京|明|因)$/.test(surname)) return `${surname}娜`;
    }
    return surname;
  }

  // opts.culture / opts.surname：指定文化圈与姓氏（一家人同姓，见 createGame 与 ensureCharacter）
  function generatePersonName(DATA, state, city, gender, opts) {
    const o = opts || {};
    const idx = getIndex(DATA);
    const cultureName = o.culture || pickNameCulture(state, city);
    const pool = idx.namePoolByCulture[cultureName] || (DATA.namePools && DATA.namePools[0]);
    if (!pool) return '无名者';
    let surname = o.surname || rngPick(state, pool.姓 || ['林']);
    if (gender === '女') surname = feminizeSurname(pool.文化圈, surname);
    let givenPool = pool.中性名 || [];
    if (gender === '男' && pool.男名 && pool.男名.length) givenPool = pool.男名;
    else if (gender === '女' && pool.女名 && pool.女名.length) givenPool = pool.女名;
    const given = rngPick(state, givenPool.length ? givenPool : ['明']);
    if (pool.格式 === '名·姓') return `${given}·${surname}`;
    return `${surname}${given}`;
  }

  function pickAppearance(DATA, state, ageGroup, gender, usedSet) {
    const list = DATA.appearances || [];
    let cands = list.filter(a =>
      (!ageGroup || a.年龄段 === ageGroup) &&
      (!gender || gender === '不限' || a.性别 === '不限' || a.性别 === gender) &&
      (!usedSet || !usedSet.has(a.文))
    );
    if (!cands.length) cands = list.filter(a => !usedSet || !usedSet.has(a.文));
    const chosen = rngPick(state, cands.length ? cands : [{ 文: '沉默的陌生人' }]);
    if (usedSet && chosen) usedSet.add(chosen.文);
    return chosen ? chosen.文 : '沉默的陌生人';
  }

  // ==================== 当前目标解析（引擎数值与细则 §8.2） ====================
  // opts.noRandom：只用于显示与条件求值，最后一步不掷随机数（不推进随机数状态）
  function getTargetEnemy(state, explicitId, opts) {
    const alive = (state.war && state.war.enemies || []).filter(e => e.alive);
    if (!alive.length) return null;
    if (explicitId) {
      const hit = alive.find(e => e.id === explicitId);
      if (hit) return hit;
    }
    if (state.war.trackedEnemyId) {
      const hit = alive.find(e => e.id === state.war.trackedEnemyId);
      if (hit) return hit;
    }
    // 情报值最高但尚未达 3 级（<80）
    const unrevealed = alive.filter(e => e.intelToEnemy < 80).sort((a, b) => b.intelToEnemy - a.intelToEnemy);
    if (unrevealed.length) return unrevealed[0];
    // 与玩家有此世人物关系或最近交手
    const related = alive.find(e => e.fromCharRole && e.fromCharRole !== '无');
    if (related) return related;
    if (state.war.lastFoughtEnemyId) {
      const last = alive.find(e => e.id === state.war.lastFoughtEnemyId);
      if (last) return last;
    }
    if (opts && opts.noRandom) return alive[0];
    return rngPick(state, alive);
  }

  // 交锋进行中的对手（显示与条件求值优先用它，而不是重新推算「当前目标」）
  function getCombatEnemy(state) {
    const c = state.combat;
    if (!c || !state.war) return null;
    if (c.isBoss) return c.bossObj || null;
    return (state.war.enemies || []).find(e => e.id === c.enemyId) || null;
  }

  function enemyServantLabel(enemy) {
    if (!enemy) return '敌方从者';
    if (enemy.bossLabel) return enemy.bossLabel;
    return getIntelLevel(enemy.intelToEnemy) >= 3 ? (enemy.servant.显示名 || enemy.servant.名 || enemy.servant.链接) : enemy.servant.职阶;
  }

  function enemyMasterLabel(enemy) {
    if (!enemy) return '敌方御主';
    if (enemy.nameRevealed || getIntelLevel(enemy.intelToEnemy) >= 2) return enemy.masterName;
    return enemy.appearance;
  }

  function getStorylineServantObj(DATA, state) {
    if (!state.war || !state.war.storyline || state.war.storyline === '无') return null;
    const idx = getIndex(DATA);
    const link = state.war.storylineServantLink;
    if (!link) return null;
    return idx.servantByLink[link] || null;
  }

  function getStorylineServantLabel(DATA, state) {
    if (!state.war || !state.war.storylineServantLink) return '未知从者';
    const link = state.war.storylineServantLink;
    if (state.war.storylinePos === '己方' && state.servant) {
      return state.servant.显示名 || state.servant.名 || state.servant.链接;
    }
    if (state.war.storylinePos === '场外') {
      return link;
    }
    const enemy = (state.war.enemies || []).find(e => e.servant.链接 === link);
    if (enemy) return enemyServantLabel(enemy);
    const svt = getStorylineServantObj(DATA, state);
    return svt ? svt.职阶 : link;
  }

  // ==================== 文本占位符替换（00 第 7 节） ====================
  function renderText(DATA, state, tpl, extra) {
    if (!tpl || typeof tpl !== 'string') return '';
    const ctx = extra || {};
    const target = ctx.targetEnemy || getCombatEnemy(state) || (state.war ? getTargetEnemy(state, null, { noRandom: true }) : null);
    const svt = state.servant;
    const lineSvt = getStorylineServantObj(DATA, state);
    const overseer = state.war && state.war.overseer;

    return tpl.replace(/\{([^{}]+)\}/g, (full, token) => {
      if (ctx.vars && Object.prototype.hasOwnProperty.call(ctx.vars, token)) {
        return String(ctx.vars[token]);
      }
      if (token === '姓名') return state.master.name;
      if (token === '年龄') return String(ctx.age != null ? ctx.age : state.master.age);
      if (token === '城市') return state.city ? state.city.名 : '这座城市';
      if (token === '地点') return ctx.location || (state.combat && state.combat.location) || (state.war && state.war.currentLocation) || (state.city && state.city.地点 && state.city.地点.生活圈[0] && state.city.地点.生活圈[0].名) || '街角';
      if (token === '从者') return svt ? (svt.显示名 || svt.名 || svt.链接) : '从者';
      if (token === '从者职阶') return svt ? svt.职阶 : '从者';
      if (token === '自称') return (svt && svt.自称) || '我';
      if (token === '称呼御主') return (svt && svt.称呼御主) || '御主';
      if (token === '敌从者') return target ? enemyServantLabel(target) : '敌方从者';
      if (token === '敌御主') return target ? enemyMasterLabel(target) : '敌方御主';
      if (token === '监督者') return overseer ? overseer.name : '监督者';
      if (token === '圣遗物') {
        const relic = ctx.relic || state.usedRelic || state.relics[0];
        return relic ? relic.名 : '触媒';
      }
      if (token === '天数') return String(state.war ? state.war.day : 1);
      if (token === '线从者') return getStorylineServantLabel(DATA, state);
      if (token === '依代') {
        if (svt && svt.依代) return svt.依代;
        if (lineSvt && lineSvt.依代) return lineSvt.依代;
        return '原主';
      }
      if (token === '攻方') return ctx.attackerLabel || (svt ? (svt.显示名 || svt.名 || svt.链接) : '攻方');
      if (token === '守方') return ctx.defenderLabel || (target ? enemyServantLabel(target) : '守方');
      if (token === '甲') return ctx.groupA || '一组主从';
      if (token === '乙') return ctx.groupB || '另一组主从';
      if (token === '退场职阶') return ctx.fallenClass || '未知职阶';
      if (token === '退场御主') return ctx.fallenMaster || '那名御主';

      // 代词替换
      if (token === '从者.他') return genderPronoun(svt && svt.性别);
      if (token === '敌从者.他') return genderPronoun(target && target.servant && target.servant.性别);
      if (token === '敌御主.他') return genderPronoun(target && target.masterGender);
      if (token === '监督者.他') return genderPronoun(overseer && overseer.gender);
      if (token === '线从者.他') return genderPronoun(lineSvt && lineSvt.性别);

      // 此世人物与代词
      if (token.startsWith('人物.')) {
        const parts = token.split('.');
        const role = parts[1];
        const ch = state.characters[role];
        if (parts[2] === '他') return genderPronoun(ch && ch.gender);
        return ch ? ch.name : role;
      }

      return full;
    });
  }

  // ==================== 条件解析与求值（00 第 5 节 + 08 第 7 节） ====================
  function getCondValue(DATA, state, key, ctx) {
    const c = ctx || {};
    const m = state.master;
    const w = state.war;
    const svt = state.servant;
    const target = c.targetEnemy || getCombatEnemy(state) || (w ? getTargetEnemy(state, null, { noRandom: true }) : null);

    // 成就专用键（08 第 7 节）
    if (c.achievementMode) {
      if (key.startsWith('本世.')) {
        const sub = key.slice(3);
        const rec = c.currentLifeSummary || {};
        if (sub === '结局') return rec.ending;
        if (sub === '出身') return m.origin;
        if (sub === '路线') return m.route;
        if (sub === '从者') return svt ? svt.链接 : '';
        if (sub === '从者强度') return svt ? svt.强度 : '';
        if (sub === '从者职阶') return svt ? svt.职阶 : '';
        if (sub === '从者类别') return svt ? getServantCategory(svt) : '';
        if (sub === '天数') return w ? w.day : 0;
        // 走到了终夜（2026-12-12）：战期由规则表定，成就不写死天数。提前进入终夜（各组都已退场）也算
        if (sub === '终夜') return (w && (w.reachedFinalNight || w.day >= warDays(DATA))) ? '是' : '否';
        if (sub === '令咒剩余') return m.commandSeals;
        if (sub === '信赖') return w ? w.trust : 0;
        if (sub === '另一个它') return state.isAnotherSelf ? '是' : '否';
        if (sub === '事件线') return w ? w.storyline : '无';
        if (sub === '圣杯') return w ? w.grailState : '纯净';
        if (sub === '同盟') return (w && (w.everAllied || !!w.allyId)) ? '有' : '无';
        if (sub === '击败数') return w ? w.defeatedCount : 0;
        if (sub === '存活人物') return Object.values(state.characters).filter(ch => ch && ch.status === '在世').length;
      }
      const agg = c.cumulative || {};
      if (key === '世数') return agg.completedLives || 0;
      if (key.startsWith('结局次数.')) {
        const endName = key.slice(5);
        return (agg.endingCounts && agg.endingCounts[endName]) || 0;
      }
      if (key === '夺杯次数') return agg.winCount || 0;
      if (key === '不同从者数') return agg.uniqueServants || 0;
      if (key === '不同出身数') return agg.uniqueOrigins || 0;
      if (key === '不同城市数') return agg.uniqueCities || 0;
      if (key === '不同路线数') return agg.uniqueRoutes || 0;
      if (key === '另一个它次数') return agg.anotherSelfCount || 0;
    }

    // 人生与通用
    if (key === '阶段') return c.stage || (state.phase === 'life' ? state.lifeStage : (state.phase === 'ending' ? '终局' : '战争'));
    if (key === '年龄') return c.age != null ? c.age : m.age;
    if (key === '年份') return c.year != null ? c.year : (m.birthYear + (c.age != null ? c.age : m.age));
    if (key === '世数') return state.lifeNumber;
    if (key === '出身') return m.origin;
    // 是 / 否：出身、接触旗标或已觉醒的路线让这个人知道魔术存在（2026-12-11；判断写在 knowsMagic）
    if (key === '知晓魔术') return knowsMagic(DATA, state) ? '是' : '否';
    if (key === '路线') {
      if (m.route) return m.route;
      // 还没确立路线：没有觉醒任何专精路线的按凡人（DEFAULT_ROUTE）算；已经觉醒、只是还没入门的不算凡人
      return Object.values(state.awakenedRoutes || {}).some(Boolean) ? '' : DEFAULT_ROUTE;
    }
    // 这一世在成型里程碑选的专精（需求 14 F4-b）；没有专精（或专精不属于现在的路线）时是「无」
    if (key === '专精') return (m.specialization && m.specialization.路线 === m.route && m.specialization.名) || '无';
    if (key === '性别') return m.gender;
    if (key === '回路') return m.circuit;
    if (STATS.includes(key)) return m.stats[key];
    if (key === '健康') return m.health;
    if (key === '资财') return m.wealth;
    if (key === '异能') return m.innate;
    if (key === '方针') return state.currentPolicies || [];
    if (key === '城市地域') return (state.city && state.city.地域) || [];
    if (key === '满月') return state.isFullMoon ? '是' : '否';
    if (key === '地利') {
      const cand = c.candidateServant || svt;
      if (!cand || !state.city) return '否';
      return homelandTier(DATA, cand, state.city) === '本土' ? '是' : '否';
    }
    // 渊源：本土 / 邻近 / 异乡（需求 14 F2，知名度补正）
    if (key === '渊源') return homelandTier(DATA, c.candidateServant || svt, state.city);
    if (key.startsWith('倾向.')) {
      return m.tendencies[key.slice(3)] || 0;
    }
    if (key.startsWith('人物.')) {
      const parts = key.split('.');
      const ch = state.characters[parts[1]];
      if (!ch) return parts[2] === '好感' ? -999 : '无';
      if (parts[2] === '好感') return ch.affinity;
      if (parts[2] === '状态') return ch.status;
    }

    // 战争与终局
    if (key === '天段') return w ? getWarSegment(DATA, w.day) : '前期';
    if (key === '天数') return w ? w.day : 0;
    if (key === '时段') return c.timeOfDay || (w ? w.timeOfDay : '白天');
    if (key === '行动') return c.action || (w ? w.currentAction : '');
    if (key === '从者') return svt ? svt.链接 : '';
    if (key === '从者职阶') return svt ? svt.职阶 : '';
    if (key === '从者类别') return svt ? getServantCategory(svt) : '常规';
    if (key === '从者标签') return svt ? (svt.性格标签 || []) : [];
    if (key === '从者特性') return svt ? (svt.特性 || []) : [];
    if (key === '从者机制') return svt ? (svt.机制 || []).map(x => x.键) : [];
    if (key === '从者强度') return svt ? svt.强度 : '';
    // 从者可言语：是 / 否（重度狂化等无法正常说话的从者为「否」，写了整句台词的通用事件用它排除）
    if (key === '从者可言语') return svt ? (svt.可言语 === false ? '否' : '是') : '是';
    if (key === '信赖') return w ? w.trust : 0;
    if (key === '从者体力') return w ? w.servantHp : 0;
    if (key === '魔力') return m.mana;
    if (key === '令咒') return m.commandSeals;
    if (key === '暴露') return w ? w.exposure : 0;
    if (key === '阵地') return w ? w.territory : 0;
    // 据点（需求 14 F2）：灵脉等级 0–2；据点类型是开战前置办时选的那一种（老宅 / 安全屋 / 住处）
    if (key === '据点灵脉') return playerBase(state).灵脉 || 0;
    if (key === '据点类型') return playerBase(state).种类 || DEFAULT_BASE.种类;
    if (key === '崩解') return w ? w.collapse : 0;
    // 察觉泡沫（是 / 否，2026-12-12 晚）：玩家见过异象、知道城市不对劲了。崩解本身是隐藏属性，文本要分「察觉过 / 没察觉」时用它
    if (key === '察觉泡沫') return (w && w.bubbleNoticed) ? '是' : '否';
    // 泡沫修补（是 / 否，2026-12-13）：察觉之后真的「追查异常」修补过。察觉过的局里大多没修补，文本写「你修补过」要带这个条件
    if (key === '泡沫修补') return (w && w.bubbleRepaired) ? '是' : '否';
    if (key === '存活组') return w ? (1 + w.enemies.filter(e => e.alive).length) : 7;
    if (key === '同盟') return (w && w.allyId && w.enemies.some(e => e.id === w.allyId && e.alive)) ? '有' : '无';
    if (key === '事件线') return w ? w.storyline : '无';
    if (key === '线阶段') return w ? w.storylineStage : '';
    if (key === '线位置') return w ? w.storylinePos : '无';
    if (key === '线从者') return w ? (w.storylineServantLink || '') : '';
    if (key === '圣杯') return w ? w.grailState : '纯净';
    if (key === '敌从者') return target ? target.servant.链接 : '';
    if (key === '敌从者职阶') return target ? target.servant.职阶 : '';
    if (key === '敌从者类别') return target ? getServantCategory(target.servant) : '';
    if (key === '敌从者标签') return target ? (target.servant.性格标签 || []) : [];
    if (key === '敌从者特性') return target ? (target.servant.特性 || []) : [];
    if (key === '敌情报级') return target ? getIntelLevel(target.intelToEnemy) : 0;
    if (key === '敌御主原型') return target ? target.archetypeId : '';
    // 敌御主路线（需求 14 F3）：当前目标那一组御主走的路线（魔术师、魔术使、凡人……），F1 起敌方御主按路线出手
    if (key === '敌御主路线') return target ? (target.route || '') : '';
    if (key === '敌御主来自') return target ? (target.fromCharRole || '无') : '无';
    if (key === '地点类型') return c.locationType || (w ? w.currentLocationType : '');
    if (key === '另一个它') return state.isAnotherSelf ? '是' : '否';
    if (key === '结局') return (c.endingType || (state.ending && state.ending.type) || '');
    if (key === '从者愿望类型') return svt ? svt.愿望类型 : '';
    // 相处天数：从开战到从者退场的天数；从者活到最后就是终局那一天（后日谈按这个挑，免得第 2 天就退场的从者被深情怀念几十年）
    if (key === '相处天数') return w ? (w.servantFellDay || w.day) : 0;
    // 传闻用：NPC 夜战里撞上的两组之间的宿缘（执着 / 死斗 / 挚友 / 无）
    if (key === '宿缘') return (c.fatePair && fateKind(DATA, c.fatePair[0].servant, c.fatePair[1].servant)) || '无';
    // 「暗杀失手」挑台词用：我方暗杀没得手时是哪种情况（重伤 / 被认出 / 无功而返）。只有 resolvePlayerAssassination 会传进来
    if (key === '暗杀结果') return c.assassOutcome || '';
    // 「宿缘退场」挑台词用：那一组是败在你们手里（亲手），还是倒在别处（旁人）
    if (key === '退场缘由') return target && !target.alive ? fallCause(target) : '';

    return undefined;
  }

  function hasFlag(state, flag) {
    if (flag === '持有圣遗物') return state.relics.length > 0;
    return !!state.flags[flag];
  }

  function evalSingleCondition(DATA, state, cond, ctx) {
    if (cond == null) return true;
    if (typeof cond === 'object') {
      if (Array.isArray(cond.任一)) {
        return cond.任一.some(sub => evalSingleCondition(DATA, state, sub, ctx));
      }
      return true;
    }
    const str = String(cond).trim();
    if (!str) return true;

    if (str.startsWith('有:')) return hasFlag(state, str.slice(2));
    if (str.startsWith('无:')) return !hasFlag(state, str.slice(2));
    if (str.startsWith('有人物:')) return !!state.characters[str.slice(4)];
    if (str.startsWith('无人物:')) return !state.characters[str.slice(4)];

    if (str.startsWith('检定:')) {
      const m = str.slice(3).trim().match(/^([^\s]+)\s+(\d+)$/);
      if (!m) return true;
      const statName = m[1];
      const diff = Number(m[2]);
      const val = Number(getCondValue(DATA, state, statName, ctx) || 0);
      let bonus = 0;
      const innate = parseInnate(state.master.innate);
      const ie = DATA.rules.innateAbilities.effects;
      if (innate.type === '起源觉醒' && state.phase === 'life') {
        const top = getTopTendency(state);
        if (top.val >= ie.起源觉醒.topTendencyMin) bonus += ie.起源觉醒.topTendencyCheckBonusPerLevel * innate.level;
      }
      // 魔眼没有走成魔眼专精的路线：魅惑、看破照样帮到日常的检定
      const eyeSpecialist = !!routePerks(DATA, state.master.route).魔眼专精;
      if (innate.type === '魔眼·魅惑' && !eyeSpecialist && statName === '人脉') {
        bonus += ie.魔眼.nonRouteCheckBonusPerLevel * innate.level;
      }
      if (innate.type === '魔眼·看破' && !eyeSpecialist && statName === '学识') {
        bonus += ie.魔眼.nonRouteCheckBonusPerLevel * innate.level;
      }
      if (state.phase === 'war') bonus += dayCheckBonus(state) - masterCondition(DATA, state).checkPenalty;
      const prob = clamp(0.5 + (val - diff) * 0.025 + bonus, 0.05, 0.95);
      return rngChance(state, prob);
    }

    const m = str.match(/^([^><=!]+?)(>=|<=|!=|=|>|<)(.+)$/);
    if (!m) return false;
    const key = m[1].trim();
    const op = m[2];
    const rhsRaw = m[3].trim();
    const lhs = getCondValue(DATA, state, key, ctx);

    // 回路等级比较
    if (key === '回路') {
      const lRank = DATA.rules.circuits.rankIndex[lhs] || 0;
      if (op === '=' || op === '!=') {
        const opts = rhsRaw.split('|');
        const hit = opts.includes(lhs);
        return op === '=' ? hit : !hit;
      }
      const rRank = DATA.rules.circuits.rankIndex[rhsRaw] || 0;
      if (op === '>=') return lRank >= rRank;
      if (op === '<=') return lRank <= rRank;
      if (op === '>') return lRank > rRank;
      if (op === '<') return lRank < rRank;
    }

    // 异能匹配：异能=魔眼·束缚 匹配任意等级
    if (key === '异能' && (op === '=' || op === '!=')) {
      const baseLhs = parseInnate(lhs).type;
      const opts = rhsRaw.split('|');
      const hit = opts.some(o => (o.includes(':') ? lhs === o : baseLhs === o));
      return op === '=' ? hit : !hit;
    }

    // 多值键（数组）
    if (Array.isArray(lhs)) {
      const opts = rhsRaw.split('|');
      const hit = opts.some(o => lhs.includes(o));
      if (op === '=') return hit;
      if (op === '!=') return !hit;
      return false;
    }

    // 字符串多选一或数值比较
    if (op === '=' || op === '!=') {
      const opts = rhsRaw.split('|');
      const hit = opts.some(o => String(lhs) === o);
      return op === '=' ? hit : !hit;
    }

    const lNum = Number(lhs);
    const rNum = Number(rhsRaw);
    if (Number.isNaN(lNum) || Number.isNaN(rNum)) return false;
    if (op === '>=') return lNum >= rNum;
    if (op === '<=') return lNum <= rNum;
    if (op === '>') return lNum > rNum;
    if (op === '<') return lNum < rNum;
    return false;
  }

  function evalConditions(DATA, state, conds, ctx) {
    if (!conds || !conds.length) return true;
    for (const c of conds) {
      if (!evalSingleCondition(DATA, state, c, ctx)) return false;
    }
    return true;
  }

  // ==================== 人物生成与信赖辅助 ====================
  // genderHint：「生成人物:恩人:男」这类写法指定的性别（事件里已经写明此人是男是女时用）
  function ensureCharacter(DATA, state, role, genderHint) {
    if (!role) return null;
    if (state.characters[role]) return state.characters[role];
    let gender = (genderHint === '男' || genderHint === '女') ? genderHint : (rngChance(state, 0.5) ? '男' : '女');
    if (role === '父亲') gender = '男';
    else if (role === '母亲') gender = '女';
    // 父亲、兄弟姐妹随家姓；母亲按文化圈习惯随夫姓或保留本姓；其余角色位另起姓名
    const fam = state.family;
    let nameOpts = null;
    if (fam && fam.culture && fam.surname) {
      if (role === '父亲' || role === '兄弟姐妹') nameOpts = { culture: fam.culture, surname: fam.surname };
      else if (role === '母亲') nameOpts = MAIDEN_NAME_CULTURES.test(fam.culture) ? { culture: fam.culture } : { culture: fam.culture, surname: fam.surname };
    }
    const name = generatePersonName(DATA, state, state.city, gender, nameOpts);
    const baseAffinity = (role === '父亲' || role === '母亲' || role === '监护人') ? 45
      : (role === '宿敌' ? -20 : 15);
    const ch = { role, name, gender, affinity: baseAffinity, status: '在世' };
    state.characters[role] = ch;
    return ch;
  }

  // 家人（父母、兄弟姐妹、监护人）死去时记下旗标「失去家人」：00 规范列的常用旗标，异闻带与IF 的默认登场条件和若干愿望都读它
  const FAMILY_ROLES = new Set(['父亲', '母亲', '兄弟姐妹', '监护人']);
  function markFamilyLoss(state, role, status) {
    if (status === '死亡' && FAMILY_ROLES.has(role)) state.flags['失去家人'] = true;
  }

  function addMasterHealth(DATA, state, delta) {
    const m = state.master;
    m.health = Math.min(m.healthMax, m.health + delta);
    if (m.health <= 0) {
      if (state.phase === 'life' || state.phase === 'summon') {
        m.health = (DATA.rules.meta && DATA.rules.meta.preWarMinHealth) || 1;
        state.flags[(DATA.rules.meta && DATA.rules.meta.preWarLowHealthFlag) || '负伤旧患'] = true;
      } else {
        m.health = 0;
      }
    }
  }

  function changeTrust(DATA, state, rawDelta, opts) {
    if (!state.war || !state.servant) return;
    const o = opts || {};
    let delta = rawDelta;
    if (delta > 0 && !o.ignorePenalty) {
      const MR = DATA.rules.mechanisms;
      const bk = mechLevel(state.servant, '狂化');
      if (bk > 0) delta = Math.max(1, Math.round(delta * (1 - MR.狂化.trustMultReducePerLevel * bk)));
      if (hasMech(state.servant, '精神异常')) delta = Math.max(1, Math.round(delta * MR.精神异常.trustMult));
    }
    const prev = state.war.trust;
    state.war.trust = clamp(prev + delta, 0, 100);
    // 检查信赖里程碑 30 / 60 / 90
    if (!o.skipMilestones) {
      const milestones = [
        [30, '信赖·初'],
        [60, '信赖·深'],
        [90, '信赖·极'],
      ];
      for (const [th, slot] of milestones) {
        if (prev < th && state.war.trust >= th && !state.war.triggeredTrustSlots[slot]) {
          state.war.triggeredTrustSlots[slot] = true;
          const diff = pickServantDiff(DATA, state, slot);
          if (diff) {
            pushLog(state, {
              type: 'servant_diff',
              slot,
              text: formatDiffText(DATA, state, diff),
              deep: !!diff.深入,
              day: state.war.day,
            });
            if (Array.isArray(diff.效果) && diff.效果.length) {
              applyEffects(DATA, state, diff.效果, { skipTrustMilestones: true });
            }
          }
        }
      }
    }
  }

  // ==================== 5 层从者差分查询（05 第 1–5 节） ====================
  function pickServantDiff(DATA, state, slot, filter) {
    const svt = state.servant;
    if (!svt) return null;
    const idx = getIndex(DATA);
    const f = filter || {};

    const matchEntry = (d) => {
      if (f.conflict && d.冲突 && d.冲突 !== '任意' && d.冲突 !== f.conflict) return false;
      if (f.attitude && d.态度 && d.态度 !== f.attitude) return false;
      if (f.reaction && d.反应 && d.反应 !== f.reaction) return false;
      if (d.条件 && d.条件.length && !evalConditions(DATA, state, d.条件, f.ctx)) return false;
      return true;
    };

    // 0. 关系（需求 11）：说话的是本骑、对方正是它的宿缘对象（链接或家族）时
    const other = f.ctx && f.ctx.targetEnemy && f.ctx.targetEnemy.servant;
    const relList = other
      ? (idx.diffByLayerSlot.关系[`${svt.链接}||${slot}`] || []).filter(d => fateSpecMatches(DATA, d.宿缘, other) && matchEntry(d))
      : [];

    // 1. 专属
    const exList = (idx.diffByLayerSlot.专属[`${svt.链接}||${slot}`] || []).filter(matchEntry);

    // 1.5 技能：本骑带的技能里，等级够得上 最低级 的
    const skillCands = [];
    for (const mc of (svt.机制 || [])) {
      const arr = idx.diffByLayerSlot.技能[`${mc.键}||${slot}`] || [];
      const lv = mc.级 != null ? Number(mc.级) : 1;
      for (const d of arr) if ((d.最低级 == null || lv >= Number(d.最低级)) && matchEntry(d)) skillCands.push(d);
    }

    // 2. 标签（性格标签 + 特性）
    const tagCands = [];
    for (const tag of (svt.性格标签 || [])) {
      const arr = idx.diffByLayerSlot.标签[`${tag}||${slot}`] || [];
      for (const d of arr) if (matchEntry(d)) tagCands.push(d);
    }
    for (const tr of (svt.特性 || [])) {
      const arr = idx.diffByLayerSlot.标签[`${tr}||${slot}`] || [];
      for (const d of arr) if (matchEntry(d)) tagCands.push(d);
    }

    // 3. 职阶
    const clsList = (idx.diffByLayerSlot.职阶[`${svt.职阶}||${slot}`] || []).filter(matchEntry);

    // 4. 通用
    const genList = (idx.diffByLayerSlot.通用[slot] || []).filter(matchEntry);

    // 按 关系 > 专属 > 技能 > 标签 > 职阶 > 通用 的顺序挑这一局还没出现过的；某一层用完了就往下一层找，各层都用过了才重复
    if (!state.usedTextIds) state.usedTextIds = {};
    const used = state.usedTextIds;
    const layers = [relList, exList, skillCands, tagCands, clsList, genList];
    for (const list of layers) {
      const fresh = list.filter(d => !(d && d.id && used[d.id]));
      if (fresh.length) {
        const chosen = rngPick(state, fresh);
        if (chosen && chosen.id) used[chosen.id] = true;
        return chosen;
      }
    }
    for (const list of layers) {
      if (list.length) return rngPick(state, list);
    }
    return null;
  }

  // ==================== 从者台词的表情（需求 12-B） ====================
  // 七档与主卡 data/表情标注.json 的六种情绪一致，「平静」是默认脸（主卡发言对话框叫「平常」）。
  // 差分条目可写「表情」；不写按槽位取默认，再按人设做反差。界面、状态栏桥接与校验器都引用这里，别另写一份
  const EMOTIONS = ['平静', '微笑', '害羞', '生气', '惊讶', '难过', '得意'];
  // 槽位的默认表情登记在规则表 diffSlots（差分槽位登记表，需求 14 F3），没登记的槽位按平静。
  // 需求 05 的默认表情表也由它生成；以前这里有一份 DIFF_EMO_DEFAULT，2026-12-10 改成读表
  function slotDefaultEmotion(DATA, slot) {
    const D = DATA || DEFAULT_DATA;
    const cfg = (D && D.rules && D.rules.diffSlots && D.rules.diffSlots[slot]) || null;
    return cfg && EMOTIONS.includes(cfg.表情) ? cfg.表情 : '平静';
  }
  // 人设反差：条目没写「表情」时，傲慢、霸道的从者把笑写成得意；冷酷、厌世的从者笑也是平静；慈悲、母性的从者被违逆时是难过
  function diffEmotion(diff, slot, svt, DATA) {
    if (diff && EMOTIONS.includes(diff.表情)) return diff.表情;
    let emo = slotDefaultEmotion(DATA, slot);
    const tags = (svt && svt.性格标签) || [];
    if (emo === '微笑' && (tags.includes('傲慢') || tags.includes('霸道'))) emo = '得意';
    else if (emo === '微笑' && (tags.includes('冷酷') || tags.includes('厌世'))) emo = '平静';
    else if (emo === '生气' && slot === '命令冲突' && (tags.includes('慈悲') || tags.includes('母性')) && !tags.includes('好战')) emo = '难过';
    return emo;
  }
  // 刚整形的那条差分：紧接着写进日志的 servant_diff 从这里取表情（pushLog 用完即清）
  let lastFormattedDiff = null;

  // 每局只说一次的从者台词（需求 15 第 3.1 节：令咒用尽、修复灵基、强化补魔、旧识为敌、故土）。
  // key 记在 war.saidOnce；这一刻一旦到了就算说过，没写内容时不出
  function sayServantOnce(DATA, state, slot, key, ctx) {
    const w = state.war;
    if (!w || !state.servant) return null;
    if (!w.saidOnce) w.saidOnce = {};
    if (w.saidOnce[key]) return null;
    w.saidOnce[key] = true;
    const d = pickServantDiff(DATA, state, slot, ctx ? { ctx } : undefined);
    if (!d) return null;
    return pushLog(state, { type: 'servant_diff', slot, text: formatDiffText(DATA, state, d, ctx), day: w.day });
  }

  function formatDiffText(DATA, state, diff, extra) {
    if (!diff) return '';
    lastFormattedDiff = diff;
    const svt = state.servant;
    const mute = svt && svt.可言语 === false;
    const parts = [];
    // 专属与关系层按这一骑的实际情况写：不能说话的从者在这两层只写描写或无言描写
    const ownLayer = diff.层 === '专属' || diff.层 === '关系';
    if (mute && diff.无言描写 && (!ownLayer || !(diff.描写 || diff.台词))) {
      parts.push(renderText(DATA, state, diff.无言描写, extra));
    } else {
      if (diff.描写) parts.push(renderText(DATA, state, diff.描写, extra));
      if (diff.台词) parts.push(renderText(DATA, state, diff.台词, extra));
    }
    return parts.join(' ');
  }

  function getRelationBetween(DATA, linkA, linkB) {
    if (!linkA || !linkB) return null;
    const idx = getIndex(DATA);
    return idx.relationMap.get(`${linkA}||${linkB}`) || null;
  }

  // ==================== 宿缘（需求 11）：执着、挚友、死斗 ====================
  // 宿缘对象的写法：某一骑的链接（只认这一骑），或家族名（不是任何一骑的链接，按前缀认别的版本，如「阿尔托莉雅」）
  function fateSpecMatches(DATA, spec, svt) {
    if (!spec || !svt) return false;
    if (svt.链接 === spec) return true;
    if (getIndex(DATA).servantByLink[spec]) return false;
    return weaknessPersonActive(spec, svt);
  }
  // chaser 是否执着于 target（关系表写了「执着」的那一方向）
  function obsessionOf(DATA, chaser, target) {
    if (!chaser || !target) return null;
    const list = getIndex(DATA).obsessionsByChaser[chaser.链接] || [];
    return list.find(o => o.family ? fateSpecMatches(DATA, o.spec, target) : o.spec === target.链接) || null;
  }
  function areFateFriends(DATA, a, b) {
    return !!a && !!b && getIndex(DATA).friendKeys.has(`${a.链接}||${b.链接}`);
  }
  // 两骑之间的宿缘：执着（任一方向）> 死斗 > 挚友；没有返回 null
  function fateKind(DATA, a, b) {
    if (!a || !b) return null;
    if (obsessionOf(DATA, a, b) || obsessionOf(DATA, b, a)) return '执着';
    const rel = getRelationBetween(DATA, a.链接, b.链接);
    if (rel && rel.rel.对决 === '死斗') return '死斗';
    if (areFateFriends(DATA, a, b)) return '挚友';
    return null;
  }
  // 「现身」（需求 11 第 3.1 节）：真名被对方掌握、解放过会暴露真名的宝具、所在组暴露 ≥ 50（城里都在传）；
  // 追的一方带狂化时本能就能嗅到——同一夜双方都在外面行动就算现身
  function playerWentOutTonight(state) {
    const a = state.war && state.war.lastNightAction;
    return !!a && a !== '守阵' && a !== '蛰伏';
  }
  function enemyRevealedToPlayer(state, e) {
    const w = state.war;
    return getIntelLevel(e.intelToEnemy) >= 3 || !!e.npRevealed || (e.exposure || 0) >= 50
      || (mechLevel(state.servant, '狂化') > 0 && !!e.activeTonight && playerWentOutTonight(state) && !w.bystanderMode);
  }
  function playerRevealedToEnemy(state, e, withInstinct) {
    const w = state.war;
    return getIntelLevel(e.intelOnPlayer) >= 3 || !!w.playerNpRevealed || (w.exposure || 0) >= 50
      || (!!withInstinct && mechLevel(e.servant, '狂化') > 0 && !!e.activeTonight && playerWentOutTonight(state) && !w.bystanderMode);
  }
  function npcRevealedToNpc(a, b) {
    return !!b.npRevealed || (b.exposure || 0) >= 50 || !!(a.metIds && a.metIds[b.id])
      || (mechLevel(a.servant, '狂化') > 0 && !!a.activeTonight && !!b.activeTonight);
  }
  // 你的从者执着于哪一组（已现身、还活着的）
  function playerObsessionTarget(DATA, state) {
    const w = state.war;
    if (!w || !state.servant) return null;
    return w.enemies.find(e => e.alive && w.fateSeen && w.fateSeen[e.id] && obsessionOf(DATA, state.servant, e.servant)) || null;
  }
  // 敌方从者说的一句宿缘台词（宿缘追索）：先找关系层差分（对象 = 它，宿缘 = 你的从者），没有就用关系表里它那一侧的相遇句
  function enemyFateLine(DATA, state, enemy, slot) {
    const idx = getIndex(DATA);
    const me = state.servant;
    const list = (idx.diffByLayerSlot.关系[`${enemy.servant.链接}||${slot}`] || []).filter(d => fateSpecMatches(DATA, d.宿缘, me));
    if (!state.usedTextIds) state.usedTextIds = {};
    const fresh = list.filter(d => !state.usedTextIds[d.id]);
    const d = fresh.length ? rngPick(state, fresh) : (list.length ? rngPick(state, list) : null);
    if (d) {
      state.usedTextIds[d.id] = true;
      const mute = enemy.servant.可言语 === false;
      const parts = mute ? [d.无言描写 || d.描写] : [d.描写, d.台词];
      return parts.filter(Boolean).map(t => renderText(DATA, state, t, { targetEnemy: enemy })).join(' ');
    }
    const rel = getRelationBetween(DATA, enemy.servant.链接, me.链接);
    if (!rel) return null;
    const lines = rel.dir === 'ab' ? rel.rel.甲对乙 : rel.rel.乙对甲;
    return (lines && lines.length) ? rngPick(state, lines) : null;
  }
  // 你的从者对某一组说的宿缘差分（宿缘现身、宿缘退场、宿缘并肩）
  function sayFate(DATA, state, slot, enemy) {
    const d = pickServantDiff(DATA, state, slot, { ctx: { targetEnemy: enemy } });
    if (d && d.层 === '关系') pushLog(state, { type: 'servant_diff', slot, text: formatDiffText(DATA, state, d, { targetEnemy: enemy }), day: state.war.day, enemyId: enemy.id });
  }
  // 执着的数值（需求 11 第 3.2 节；跑批对照见 引擎数值与细则 第 11 节）
  const FATE_PURSUIT_PROB = 0.6;   // 察觉后每夜找上门的概率
  const FATE_RAID_POWER = 6;       // 你的从者直接打上它执着的那一组时的战力加成
  // 今夜谁会循着执念找上门：执着于你的从者、已察觉它现身、不是盟友或休战对象、不是挚友；
  // 刚和你交过手的下一夜冷却，从者重伤（体力 < 30）时先休整
  function pickFateChaser(DATA, state, action, target) {
    const w = state.war;
    const me = state.servant;
    if (!me || w.bystanderMode || w.servantHp <= 0) return null;
    const cands = w.enemies.filter(e => e.alive && e.id !== w.allyId && !(w.truces[e.id] > 0)
      && !(w.moonRule === '指定两组强制休战' && w.moonTruceEnemyId === e.id)
      && !(target && target.id === e.id && (action === '袭击' || action === '暗杀'))
      && obsessionOf(DATA, e.servant, me) && !areFateFriends(DATA, e.servant, me)
      && e.servantHp >= 30 && !(e.lastFoughtPlayerDay && w.day - e.lastFoughtPlayerDay < 2)
      && ((e.noticed && e.noticed[me.链接]) || playerRevealedToEnemy(state, e, false)));
    if (!cands.length) return null;
    const e = cands.length === 1 ? cands[0] : rngPick(state, cands);
    return rngChance(state, FATE_PURSUIT_PROB) ? e : null;
  }
  function startFatePursuit(DATA, state, e, action) {
    const w = state.war;
    const me = state.servant;
    const first = !e.pursuedPlayer;
    e.pursuedPlayer = (e.pursuedPlayer || 0) + 1;
    const { atHome, loc, locType } = nightSpot(state, action);
    pushLog(state, { type: 'fate', kind: '追索', text: `${enemyServantLabel(e)}组没有理会别的对手，循着${me.名}的气息一路追到了${loc}！`, deep: true, day: w.day, enemyId: e.id, location: loc });
    const line = enemyFateLine(DATA, state, e, '宿缘追索');
    if (line) pushLog(state, { type: 'fate', kind: '追索台词', text: e.servant.可言语 === false ? line : `${enemyServantLabel(e)}：${line}`, day: w.day, enemyId: e.id });
    if (first) recordKeyEvent(state, `${e.servant.名}一路追着${me.名}`);
    // 察觉来袭照常生效：提前看见它，就从被偷袭变成正面遭遇
    const seen = foreseeRaid(DATA, state, e);
    return startCombat(DATA, state, e, { initiator: seen ? 'encounter' : 'enemy', playerDefendingBase: atHome, location: loc, locationType: locType, fatePursuit: true });
  }
  // 无主从者寻仇（需求 15 第 3.4 节）：御主死在你手上、靠单独行动还留在场上的从者。
  // 结盟、休战、月下规则「强制休战」照样挡得住；你今晚正要去打它时不另算；概率见规则表 masterlessRevenge.nightProb
  function pickRevengeChaser(DATA, state, action, target) {
    const w = state.war;
    if (!state.servant || w.bystanderMode || w.servantHp <= 0) return null;
    const cands = w.enemies.filter(e => e.alive && e.masterDead && e.masterKilledBy === 'player' && (e.masterlessDaysLeft || 0) > 0
      && e.id !== w.allyId && !((w.truces || {})[e.id] > 0)
      && !(w.moonRule === '指定两组强制休战' && w.moonTruceEnemyId === e.id)
      && !(target && target.id === e.id && (action === '袭击' || action === '暗杀')));
    if (!cands.length) return null;
    const e = cands.length === 1 ? cands[0] : rngPick(state, cands);
    const p = (DATA.rules.masterlessRevenge || {}).nightProb;
    return rngChance(state, p != null ? p : 0.75) ? e : null;
  }
  // 敌方背刺（细则 7.2；需求 14 第 5.4 节，2026-12-10 用户定补做）：盟友在你的从者残血时翻脸。
  // 每夜判定一次，排在无主寻仇之后、执着追索之前。要同时满足：
  //   盟友还活着、它的御主也活着；你的从者体力低于 enemyAI.betrayal.servantHpBelow；场上除了它至少还有一组
  //   （只剩你们两组时由「最后两组」事件处理）；它不是你的从者的挚友（宿缘）。
  // 概率是盟友战术的 betrayProb（正直为 0）。条件不满足时不掷骰
  function pickBetrayer(DATA, state, action, target) {
    const w = state.war;
    const cfg = DATA.rules.enemyAI.betrayal;
    if (!state.servant || w.bystanderMode || !w.allyId || w.servantHp <= 0 || w.servantHp >= cfg.servantHpBelow) return null;
    const ally = w.enemies.find(e => e.id === w.allyId);
    if (!ally || !ally.alive || ally.masterDead) return null;
    if (areFateFriends(DATA, state.servant, ally.servant)) return null;
    if (!w.enemies.some(e => e.alive && e.id !== ally.id)) return null;
    const p = ((DATA.rules.enemyAI.tactics || {})[ally.tactic] || {}).betrayProb || 0;
    if (p <= 0) return null;
    return rngChance(state, p) ? ally : null;
  }
  function startBetrayal(DATA, state, ally, action) {
    const w = state.war;
    const { atHome, loc, locType } = nightSpot(state, action);
    w.allyId = null;
    ally.betrayedPlayer = true;
    pushLog(state, { type: 'combat', text: `夜色里，盟友${enemyMasterLabel(ally)}的${enemyServantLabel(ally)}忽然调转了矛头——同盟作废了。`, deep: true, day: w.day, enemyId: ally.id, location: loc });
    recordKeyEvent(state, `盟友 ${enemyServantLabel(ally)} 组背刺`);
    // 察觉来袭照常生效：提前看见它，就从被偷袭变成正面遭遇
    const seen = foreseeRaid(DATA, state, ally);
    return startCombat(DATA, state, ally, { initiator: seen ? 'encounter' : 'enemy', playerDefendingBase: atHome, location: loc, locationType: locType, betrayal: true });
  }
  function startRevengePursuit(DATA, state, e, action) {
    const w = state.war;
    const { atHome, loc, locType } = nightSpot(state, action);
    const first = !e.revengeCount;
    e.revengeCount = (e.revengeCount || 0) + 1;
    pushLog(state, { type: 'combat', text: `失去御主的${enemyServantLabel(e)}拖着正在崩解的灵基，独自循着你们的气息追到了${loc}。`, deep: true, day: w.day, enemyId: e.id, location: loc });
    if (first) recordKeyEvent(state, `${enemyServantLabel(e)}为死去的御主寻仇`);
    // 察觉来袭照常生效：提前看见它，就从被偷袭变成正面遭遇。它不撤退（无主从者本来就只会正面交锋）
    const seen = foreseeRaid(DATA, state, e);
    return startCombat(DATA, state, e, { initiator: seen ? 'encounter' : 'enemy', playerDefendingBase: atHome, location: loc, locationType: locType, revenge: true });
  }

  // 黎明更新各组对你的察觉（狂化的本能：同一夜双方都在外面行动）
  function updateFateNotices(DATA, state) {
    const w = state.war;
    const me = state.servant;
    if (!w || !me || w.bystanderMode) return;
    for (const e of w.enemies) {
      if (!e.alive || !obsessionOf(DATA, e.servant, me)) continue;
      if (playerRevealedToEnemy(state, e, true)) { if (!e.noticed) e.noticed = {}; e.noticed[me.链接] = true; }
    }
  }

  // 这一组是怎么退场的：被你的从者打倒、被卷进你的宝具、御主死在你手上之后消散 → 亲手；倒在别的组或黑影手里 → 旁人
  function fallCause(e) {
    if (e.fellTo) return e.fellTo === 'player' ? '亲手' : '旁人';
    return e.masterKilledBy === 'player' ? '亲手' : '旁人';
  }

  // 现身与退场的检查：黎明和每场交锋之后各跑一次，每组只说一次
  function checkFateEvents(DATA, state) {
    const w = state.war;
    const me = state.servant;
    if (!w || !me || w.bystanderMode || w.servantHp <= 0) return;
    if (!w.fateSeen) w.fateSeen = {};
    if (!w.fateGone) w.fateGone = {};
    for (const e of w.enemies) {
      const kind = fateKind(DATA, me, e.servant);
      if (!kind) continue;
      if (!e.alive) {
        if (!w.fateGone[e.id] && (w.fateSeen[e.id] || e.metPlayer)) {
          w.fateGone[e.id] = true;
          sayFate(DATA, state, '宿缘退场', e);
        }
        continue;
      }
      if (!w.fateSeen[e.id] && enemyRevealedToPlayer(state, e)) {
        w.fateSeen[e.id] = true;
        sayFate(DATA, state, '宿缘现身', e);
        if (obsessionOf(DATA, me, e.servant)) recordKeyEvent(state, `${me.名}察觉了${e.servant.名}的气息，从此一心要找到对方`);
      }
    }
  }

  function servantWouldProtest(DATA, state, conflictType) {
    const svt = state.servant;
    if (!svt || !conflictType) return false;
    // 宿缘：调用方已确认它执着的对象现身、而你要它去对付别人——它一定会抗议（需求 11 第 3.2 节）
    if (conflictType === '宿缘') return true;
    const idx = getIndex(DATA);
    const exSet = idx.exclusiveConflictsByLink[svt.链接];
    if (exSet && exSet.has(conflictType)) return true;
    const tags = svt.性格标签 || [];
    for (const tag of tags) {
      const list = TAG_CONFLICTS[tag];
      if (list && list.includes(conflictType)) return true;
    }
    if (tags.includes('狂气') && rngChance(state, 0.15)) return true;
    return false;
  }

  // ==================== 效果执行器（00 第 6 节） ====================
  function applyEffects(DATA, state, effects, ctx) {
    const res = { triggerCombat: false, triggerEncounter: false, triggerRetreat: false, conflicts: [] };
    if (!Array.isArray(effects) || !effects.length) return res;
    const c = ctx || {};
    const m = state.master;
    const w = state.war;
    const idx = getIndex(DATA);

    for (const raw of effects) {
      const eff = String(raw || '').trim();
      if (!eff) continue;

      // 特殊关键字
      if (eff === '交锋') { res.triggerCombat = true; continue; }
      if (eff === '遭遇') { res.triggerEncounter = true; continue; }
      if (eff === '撤离') { res.triggerRetreat = true; continue; }
      if (eff === '同盟解除') { if (w) w.allyId = null; continue; }
      if (eff === '线推进') { advanceStoryline(DATA, state, true); continue; }

      if (eff.startsWith('得:')) {
        state.flags[eff.slice(2)] = true;
        continue;
      }
      if (eff.startsWith('失:')) {
        delete state.flags[eff.slice(2)];
        continue;
      }
      if (eff.startsWith('生成人物:')) {
        // 「生成人物:恩人」或「生成人物:恩人:男」（第三段指定性别）
        const [role, genderHint] = eff.slice(5).split(':');
        ensureCharacter(DATA, state, role, genderHint);
        continue;
      }
      if (eff.startsWith('后续:')) {
        const nextId = eff.slice(3);
        if (!state.pendingFollowups.includes(nextId)) state.pendingFollowups.push(nextId);
        continue;
      }
      if (eff.startsWith('冲突:')) {
        const ctype = eff.slice(3);
        if (servantWouldProtest(DATA, state, ctype)) {
          res.conflicts.push(ctype);
          const diff = pickServantDiff(DATA, state, '命令冲突', { conflict: ctype });
          if (diff) {
            pushLog(state, { type: 'conflict', conflict: ctype, text: formatDiffText(DATA, state, diff), day: w ? w.day : 0, emoSlot: '命令冲突' });
          }
          changeTrust(DATA, state, -rngInt(state, 5, 8));
        }
        continue;
      }
      if (eff.startsWith('得圣遗物:')) {
        grantRelic(DATA, state, eff.slice(5));
        continue;
      }
      if (eff.startsWith('拍下圣遗物:')) {
        buyAuctionRelic(DATA, state, eff.slice(6));
        continue;
      }

      // 设值 键=值
      const setM = eff.match(/^([^+\-=]+)=(.+)$/);
      if (setM) {
        const k = setM[1].trim();
        const v = setM[2].trim();
        if (k === '路线') m.route = v;
        else if (k === '异能') m.innate = v.includes(':') ? v : `${v}:1`;
        else if (k === '回路' && DATA.rules.circuits.rankIndex[v]) m.circuit = v;
        else if (k === '同盟' && v === '当前目标' && w) {
          const t = c.targetEnemy || getTargetEnemy(state);
          if (t && t.alive) { w.allyId = t.id; w.everAllied = true; }
        } else if (k.startsWith('人物.')) {
          const parts = k.split('.');
          const ch = ensureCharacter(DATA, state, parts[1]);
          if (ch && parts[2] === '状态') {
            ch.status = v;
            markFamilyLoss(state, parts[1], v);
          }
        }
        continue;
      }

      // 增减 键+N / 键-N
      const numM = eff.match(/^([^+\-]+)([+-]\d+)$/);
      if (numM) {
        const k = numM[1].trim();
        const d = Number(numM[2]);
        if (k === '魔术') {
          m.stats.魔术 = clamp(m.stats.魔术 + d, 0, getMagicCap(DATA, m.circuit));
        } else if (STATS.includes(k)) {
          m.stats[k] = clamp(m.stats[k] + d, 0, 100);
        } else if (k === '健康') {
          addMasterHealth(DATA, state, d);
        } else if (k === '资财') {
          m.wealth = clamp(m.wealth + d, 0, 100);
        } else if (k.startsWith('倾向.')) {
          const tk = k.slice(3);
          if (TENDENCIES.includes(tk)) m.tendencies[tk] = clamp((m.tendencies[tk] || 0) + d, 0, 10);
        } else if (k.startsWith('人物.')) {
          const parts = k.split('.');
          const ch = state.characters[parts[1]];
          if (ch && parts[2] === '好感') ch.affinity = clamp(ch.affinity + d, -100, 100);
        } else if (w) {
          if (k === '信赖') changeTrust(DATA, state, d, { skipMilestones: !!c.skipTrustMilestones });
          else if (k === '从者体力') w.servantHp = clamp(w.servantHp + d, 0, DATA.rules.meta.servantHpMax || 100);
          else if (k === '魔力') m.mana = clamp(m.mana + d, 0, getManaMax(DATA, state));
          else if (k === '令咒') m.commandSeals = clamp(m.commandSeals + d, 0, DATA.rules.meta.commandSealMax || 4);
          else if (k === '暴露') w.exposure = clamp(w.exposure + d, 0, 100);
          else if (k === '阵地') w.territory = clamp(w.territory + d, 0, 100);
          else if (k === '崩解') w.collapse = clamp(w.collapse + d, 0, 100);
          else if (k === '敌情报值') {
            const t = c.targetEnemy || getTargetEnemy(state);
            if (t) gainIntelOnEnemy(DATA, state, t, d);
          } else if (k === '被看破') {
            const t = c.targetEnemy || getTargetEnemy(state);
            if (t) gainIntelOnPlayer(DATA, state, t, d);
          } else if (k === '情报全体') {
            // 对全体敌组的情报是被动来源：没打过交道的组最多到照面（2026-12-11）
            for (const e of w.enemies) if (e.alive) gainIntelOnEnemy(DATA, state, e, d, { passive: true });
          }
        }
      }
    }
    return res;
  }

  function grantRelic(DATA, state, spec) {
    const idx = getIndex(DATA);
    const maxRelics = (DATA.rules.meta && DATA.rules.meta.maxRelicsHeld) || 3;
    const heldIds = new Set(state.relics.map(r => r.id));
    let chosen = null;

    if (spec.startsWith('随机:')) {
      const region = spec.slice(3);
      const cands = idx.validRelics.filter(r => r.地域 === region && !heldIds.has(r.id));
      if (!cands.length) {
        state.flags['圣遗物线索'] = true;
        return null;
      }
      chosen = rngPick(state, cands);
    } else {
      const r = idx.relicById[spec];
      if (r && !heldIds.has(r.id) && idx.validRelicIds.has(r.id)) {
        chosen = r;
      } else {
        state.flags['圣遗物线索'] = true;
        return null;
      }
    }

    if (chosen) {
      if (state.relics.length >= maxRelics) {
        // 超过持有上限时替换最早的常见圣遗物或末尾
        const repIdx = state.relics.findIndex(x => x.稀有 === '常见');
        state.relics[repIdx >= 0 ? repIdx : 0] = { id: chosen.id, 名: chosen.名, 地域: chosen.地域, 稀有: chosen.稀有, 通用: !!chosen.通用, 对应: chosen.对应 || [] };
      } else {
        state.relics.push({ id: chosen.id, 名: chosen.名, 地域: chosen.地域, 稀有: chosen.稀有, 通用: !!chosen.通用, 对应: chosen.对应 || [] });
      }
    }
    return chosen;
  }

  // ==================== 日志助手 ====================
  function pushLog(state, entry) {
    const id = `log-${state.logs.length + 1}`;
    const item = {
      id,
      phase: state.phase,
      age: state.phase === 'life' ? state.master.age : undefined,
      day: state.war ? state.war.day : 0,
      timeOfDay: state.war ? state.war.timeOfDay : undefined,
      // 记下这一条发生的地点与交锋对手：深入场景的简报按这一条写，而不是按「现在」推算
      location: state.war ? ((state.combat && state.combat.location) || state.war.currentLocation || undefined) : undefined,
      enemyId: state.combat ? state.combat.enemyId : undefined,
      deepUsed: false,
      ...entry,
    };
    // 从者台词带上表情与图鉴编号，界面据此显示表情头像（需求 12-B）。
    // 不是 servant_diff 但也是从者开口的日志（宝具解放、命令冲突、宿缘相遇）用 emoSlot 标出槽位（需求 15 第 3.3 节）
    if ((item.type === 'servant_diff' || item.emoSlot) && state.servant) {
      if (!item.emo) item.emo = diffEmotion(lastFormattedDiff, item.slot || item.emoSlot, state.servant);
      if (item.no == null && state.servant.图鉴id) item.no = state.servant.图鉴id;
    }
    lastFormattedDiff = null;
    state.logs.push(item);
    return item;
  }

  // ==================== 1. 投胎（createGame） ====================
  function createGame(options) {
    const opt = options || {};
    const DATA = opt.data || DEFAULT_DATA;
    getIndex(DATA);
    const rules = DATA.rules;

    const seed = opt.seed != null ? opt.seed : Date.now();
    const state = {
      id: `life-${hashSeedToUint32(seed)}-${opt.lifeNumber || 1}`,
      seed,
      rngState: initRngState(seed),
      contentVersion: (DATA.meta && DATA.meta.contentVersion) || '1.0.0',
      lifeNumber: Number(opt.lifeNumber || 1),
      phase: 'life',       // life | summon | war | ending | ended
      step: 'life_policy', // life_policy | life_event | life_milestone_pick | seal_appear | summon_ritual | war_day | war_event | command_conflict | war_night | combat | servant_fallen | ending_choice | ended
      lifeStage: '童年',
      currentPolicies: [],
      stageEventQueue: [],
      currentEvent: null,
      milestoneChoices: [],
      awakenedRoutes: {},
      seenEventIds: {},
      pendingFollowups: [],
      city: null,
      master: null,
      characters: {},
      flags: {},
      relics: [],
      usedRelic: null,
      sealPattern: null,
      isFullMoon: false,
      isAnotherSelf: false,
      anotherSelfContractKey: null,
      summonSource: null, // 触媒 | BB劫持 | 缘 | 条件召唤 | 倾向特召 | 相性
      servant: null,
      war: null,
      combat: null,
      pendingConflict: null,
      ending: null,
      logs: [],
      keyEvents: [],
      echoTrustApplied: 0,
      secretMode: !!opt.secretMode,
      allowStorylines: opt.allowStorylines !== false,
      forceStoryline: opt.forceStoryline || null,
      heliosCtx: opt.heliosCtx || null, // { contracts: [{名, _灵基, 职阶, 好感}], prevCompanions: {link: {count, won}} }
    };

    // 选城市
    const cities = DATA.cities || [];
    state.city = (opt.cityId && cities.find(c => c.id === opt.cityId)) || rngPick(state, cities);

    // 选性别
    const gender = (opt.gender === '男' || opt.gender === '女') ? opt.gender : (rngChance(state, 0.5) ? '男' : '女');

    // 选出身
    const originKeys = Object.keys(rules.origins);
    const origin = (opt.origin && rules.origins[opt.origin]) ? opt.origin : rngPick(state, originKeys);
    const oCfg = rules.origins[origin];

    // 掷回路
    const circuit = rngWeightedPick(state, rules.circuits.levels, lv => oCfg.circuitWeights[lv] || 0);

    // 掷开战年龄与年份
    const warAge = rngInt(state, oCfg.warAgeRange[0], oCfg.warAgeRange[1]);
    const warYear = rngInt(state, 1995, 2025);
    const birthYear = warYear - warAge;

    // 掷先天异能
    let innate = '无';
    const innateProb = rules.innateAbilities.baseProb * (oCfg.abilityProbMult || 1);
    if (rngChance(state, innateProb)) {
      let type;
      if (origin === '退魔家系' && rngChance(state, 0.6)) {
        type = '混血之血';
      } else {
        type = rngPick(state, rules.innateAbilities.types);
      }
      const lvl = rngWeightedPick(state, [1, 2, 3], lv => rules.innateAbilities.levelWeights[String(lv)] || 10);
      innate = `${type}:${lvl}`;
    }

    // 家族的文化圈与姓氏：主角、父亲、兄弟姐妹同姓（母亲按文化圈习惯）。玩家自填姓名时尽量从名字里认出姓
    const idxForName = getIndex(DATA);
    const familyCulture = pickNameCulture(state, state.city);
    const familyPool = idxForName.namePoolByCulture[familyCulture] || (DATA.namePools && DATA.namePools[0]) || { 姓: ['林'] };
    let familySurname = rngPick(state, familyPool.姓 || ['林']);
    if (opt.name) {
      const custom = String(opt.name);
      if (custom.includes('·')) {
        familySurname = custom.split('·').pop() || familySurname;
      } else {
        const hit = (familyPool.姓 || []).filter(s => custom.startsWith(s)).sort((a, b) => b.length - a.length)[0];
        if (hit) familySurname = hit;
      }
    }
    state.family = { culture: familyCulture, surname: familySurname };
    const name = opt.name || generatePersonName(DATA, state, state.city, gender, { culture: familyCulture, surname: familySurname });

    state.master = {
      name,
      gender,
      origin,
      // 路线由里程碑确立（觉醒 → 入门 → 成型）；确立之前为空，到少年末仍没有路线的走凡人入门（细则 §1.3）
      route: '',
      circuit,
      innate,
      age: 0,
      warAge,
      warYear,
      birthYear,
      stats: { ...oCfg.stats },
      wealth: oCfg.wealth,
      health: oCfg.health,
      healthMax: oCfg.healthMax,
      mana: 0,
      commandSeals: 0,
      tendencies: { 守护: 0, 求道: 0, 复仇: 0, 秩序: 0, 执念: 0, 禁忌: 0 },
      items: [],
    };
    // 魔术不超过回路上限
    state.master.stats.魔术 = Math.min(state.master.stats.魔术, getMagicCap(DATA, circuit));

    // 初始旗标
    for (const fl of (oCfg.initialFlags || [])) state.flags[fl] = true;
    if (origin === '没落魔术家') state.flags['欠债'] = true;

    // 初始家庭人物
    if (rngChance(state, oCfg.hasParentsProb)) {
      ensureCharacter(DATA, state, '父亲');
      ensureCharacter(DATA, state, '母亲');
      if (rngChance(state, oCfg.siblingProb)) ensureCharacter(DATA, state, '兄弟姐妹');
    } else {
      ensureCharacter(DATA, state, '监护人');
    }

    pushLog(state, {
      type: 'birth',
      text: `${birthYear}年，你出生在${state.city ? state.city.名 : '这座城市'}，名叫${name}（${origin}，魔术回路 ${circuit}${innate !== '无' ? `，先天异能「${innate}」` : ''}）。`,
    });

    return state;
  }

  // ==================== 2. 三段成长（童年 / 少年 / 青年） ====================
  // 知晓魔术（2026-12-11，用户：不了解魔术的御主不该直接练魔术、想当魔术师，除非事件让他接触过）。
  // 出身在 stagePolicies.magicAware.origins，或带接触旗标（目睹魔术、魔术启蒙），或已觉醒 / 已走上 magicAware.routes 里的路线
  function knowsMagic(DATA, state) {
    const cfg = DATA.rules.stagePolicies.magicAware;
    const m = state.master;
    if (cfg.origins.includes(m.origin)) return true;
    if (cfg.flags.some(f => hasFlag(state, f))) return true;
    if (m.route && cfg.routes.includes(m.route)) return true;
    return cfg.routes.some(r => !!(state.awakenedRoutes && state.awakenedRoutes[r]));
  }

  function getAvailablePolicies(state, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    const sp = DATA.rules.stagePolicies;
    const list = sp[state.lifeStage] || [];
    return list.filter(p => {
      if (p !== '修习魔术') return true;
      // 童年另有一条更严的：生在魔术三系、教会或是人造人，或童年事件里接触过魔术
      if (state.lifeStage === '童年') {
        const okOrigin = sp.childhoodMagicOrigins.includes(state.master.origin);
        const okFlag = sp.childhoodMagicFlags.some(f => hasFlag(state, f));
        return okOrigin || okFlag;
      }
      // 少年、青年：知晓魔术才能修习（以前不限，2026-12-11 改）
      return knowsMagic(DATA, state);
    });
  }

  function eventMatchesBase(DATA, state, ev, stage, age) {
    if (!ev) return false;
    if (ev.阶段 && ev.阶段 !== stage) return false;
    if (ev.唯一 !== false && state.seenEventIds[ev.id]) return false;
    if (ev.出身) {
      const arr = Array.isArray(ev.出身) ? ev.出身 : [ev.出身];
      if (arr.length && !arr.includes(state.master.origin)) return false;
    }
    // 过滤指向不在卡池里的指名圣遗物事件（方案 §6.3）
    if (ev.id && ev.id.startsWith('召唤-寻物-')) {
      const idx = getIndex(DATA);
      const allEffs = [];
      for (const o of (ev.选项 || [])) {
        if (o.效果) allEffs.push(...o.效果);
        for (const b of (o.分支 || [])) if (b.效果) allEffs.push(...b.效果);
      }
      const namedRelics = allEffs.filter(e => e.startsWith('得圣遗物:') && !e.startsWith('得圣遗物:随机:')).map(e => e.slice(5));
      if (namedRelics.length) {
        const anyValid = namedRelics.some(rid => {
          const r = idx.relicById[rid];
          return r && idx.validRelicIds.has(r.id);
        });
        if (!anyValid) return false;
      }
    }
    const ctx = { stage, age, year: state.master.birthYear + age };
    return evalConditions(DATA, state, ev.条件, ctx);
  }

  function extractMinAge(ev) {
    let minAge = 0;
    for (const c of (ev.条件 || [])) {
      if (typeof c === 'string') {
        const m = c.match(/^年龄\s*(>=|>)\s*(\d+)$/);
        if (m) minAge = Math.max(minAge, Number(m[2]) + (m[1] === '>' ? 1 : 0));
      }
    }
    return minAge;
  }

  function extractMaxAge(ev) {
    let maxAge = Infinity;
    for (const c of (ev.条件 || [])) {
      if (typeof c === 'string') {
        const m = c.match(/^年龄\s*(<=|<)\s*(\d+)$/);
        if (m) maxAge = Math.min(maxAge, Number(m[2]) - (m[1] === '<' ? 1 : 0));
      }
    }
    return maxAge;
  }

  // 人生事件的年龄区间。童年从 6 岁排起：事件写的多是上学年纪的孩子能做的事（方案 4 的童年 0–12 岁不变，只是不把事件排到 4、5 岁）
  function lifeStageAgeRange(state, stage) {
    if (stage === '童年') return [6, 12];
    if (stage === '少年') return [13, 17];
    return [18, Math.max(18, state.master.warAge - 1)];
  }

  function choosePolicies(state, policies, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'life_policy') throw new Error(`当前步骤不是 life_policy: ${state.step}`);
    const avail = getAvailablePolicies(state, DATA);
    const chosen = [];
    for (const p of (policies || [])) {
      if (avail.includes(p) && !chosen.includes(p)) chosen.push(p);
      if (chosen.length === 2) break;
    }
    while (chosen.length < 2 && avail.length > chosen.length) {
      const rest = avail.filter(p => !chosen.includes(p));
      chosen.push(rngPick(state, rest));
    }
    state.currentPolicies = chosen;

    // 阶段方针保底数值增量
    const gains = DATA.rules.stagePolicies.gains;
    const innate = parseInnate(state.master.innate);
    for (const p of chosen) {
      const g = gains[p] || {};
      for (const [k, range] of Object.entries(g)) {
        const delta = rngInt(state, range[0], range[1]);
        if (k === '魔术') {
          state.master.stats.魔术 = clamp(state.master.stats.魔术 + delta, 0, getMagicCap(DATA, state.master.circuit));
        } else if (STATS.includes(k)) {
          state.master.stats[k] = clamp(state.master.stats[k] + delta, 0, 100);
        } else if (k === '资财') {
          state.master.wealth = clamp(state.master.wealth + delta, 0, 100);
        } else if (k === '健康') {
          addMasterHealth(DATA, state, delta);
        }
      }
      if (p === '锻炼身体' && innate.type === '混血之血') {
        state.master.stats.体魄 = clamp(state.master.stats.体魄 + innate.level * DATA.rules.innateAbilities.effects.混血之血.trainingBodyBonusPerLevel, 0, 100);
      }
    }

    // 抽几个事件（规则表 stagePolicies.eventsPerStage，2026-12-11 起 4–5 个；以前写死 3–4 个）并分配递增年龄
    const stage = state.lifeStage;
    const ageRange = lifeStageAgeRange(state, stage);
    const [lo, hi] = DATA.rules.stagePolicies.eventsPerStage;
    const targetCount = rngInt(state, lo, hi);
    const idx = getIndex(DATA);
    const picked = [];
    const pickedIds = new Set();

    // 先拉取 pendingFollowups 里属于当前阶段的
    const remainingFollowups = [];
    for (const fid of state.pendingFollowups) {
      const fev = idx.eventById[fid];
      if (fev && fev.阶段 === stage && !state.seenEventIds[fid] && picked.length < targetCount) {
        picked.push(fev);
        pickedIds.add(fid);
      } else {
        remainingFollowups.push(fid);
      }
    }
    state.pendingFollowups = remainingFollowups;

    const midAge = Math.floor((ageRange[0] + ageRange[1]) / 2);
    const candidatePool = [
      ...(DATA.lifeEvents || []),
      ...(DATA.routeEvents || []),
      ...(DATA.tendencyEvents || []),
      ...(DATA.relicEvents || []),
    ];
    // 按事件自己的年龄条件取一个本段内可行的年龄来判断其余条件（只用段中值会把「年龄>=9」这类童年事件永远筛掉）
    const evalAgeFor = (ev) => {
      const lo = Math.max(ageRange[0], extractMinAge(ev));
      const hi = Math.min(ageRange[1], extractMaxAge(ev));
      if (lo > hi) return null;
      return clamp(midAge, lo, hi);
    };

    for (let guard = 0; guard < 12 && picked.length < targetCount; guard++) {
      const cands = candidatePool.filter(ev => {
        if (pickedIds.has(ev.id)) return false;
        const a = evalAgeFor(ev);
        return a != null && eventMatchesBase(DATA, state, ev, stage, a);
      });
      if (!cands.length) break;
      const ev = rngWeightedPick(state, cands, e => {
        let w = Number(e.权重 || 10);
        if (Array.isArray(e.方针) && e.方针.some(f => chosen.includes(f))) {
          w *= (DATA.rules.stagePolicies.matchingEventWeightMult || 2);
        }
        if (chosen.includes('探寻圣遗物') && e.id && e.id.startsWith('召唤-寻物-')) {
          w *= 2;
        }
        return w;
      });
      if (!ev) break;
      picked.push(ev);
      pickedIds.add(ev.id);
    }

    // 分配递增整数年龄：把本段均分成几格，每个事件在自己那一格里取年龄，再满足各事件的年龄条件并保持递增
    const span = ageRange[1] - ageRange[0] + 1;
    const sorted = picked.slice().sort((a, b) => extractMinAge(a) - extractMinAge(b));
    const ages = [];
    const n = sorted.length;
    let prevAge = ageRange[0] - 1;
    for (let i = 0; i < n; i++) {
      const slotLo = ageRange[0] + Math.floor(span * i / n);
      const slotHi = Math.max(slotLo, ageRange[0] + Math.floor(span * (i + 1) / n) - 1);
      let a = rngInt(state, slotLo, Math.min(slotHi, ageRange[1]));
      a = Math.max(a, extractMinAge(sorted[i]), prevAge + 1);
      a = Math.min(a, ageRange[1], extractMaxAge(sorted[i]));
      a = Math.max(a, ageRange[0]);
      ages.push(a);
      prevAge = Math.max(prevAge, a);
    }

    state.stageEventQueue = sorted.map((ev, i) => ({ eventId: ev.id, age: ages[i], isMilestone: false }));
    return advanceLifeQueue(DATA, state);
  }

  function prepareEventForPlayer(DATA, state, ev, extra) {
    const c = extra || {};
    if (c.age != null) state.master.age = c.age;
    // 登场字段：若角色尚不存在则先生成（01 第 2 节）；可写「恩人:男」指定性别
    if (Array.isArray(ev.登场)) {
      for (const roleSpec of ev.登场) {
        const [role, genderHint] = String(roleSpec).split(':');
        ensureCharacter(DATA, state, role, genderHint);
      }
    }
    state.seenEventIds[ev.id] = true;

    const options = [];
    if (Array.isArray(ev.选项) && ev.选项.length) {
      for (let i = 0; i < ev.选项.length; i++) {
        const o = ev.选项[i];
        if (o.条件 && o.条件.length && !evalConditions(DATA, state, o.条件, c)) continue;
        options.push({ index: i, text: renderText(DATA, state, o.文, c), hint: o.提示 || '', ...((o.效果 || []).some(e => String(e).startsWith('拍下圣遗物:')) ? { wealthCost: auctionCost(DATA, state) } : {}),
          // 成型里程碑带专精的选项（需求 14 F4-b）：界面标出专精名
          ...(o.专精 && o.专精.名 ? { specialization: o.专精.名 } : {}) });
      }
      // 兜底：若全部选项条件不满足则开放第一项
      if (!options.length) {
        options.push({ index: 0, text: renderText(DATA, state, ev.选项[0].文, c), hint: ev.选项[0].提示 || '' });
      }
    }

    state.currentEvent = {
      id: ev.id,
      title: renderText(DATA, state, ev.标题 || '', c),
      body: renderText(DATA, state, ev.正文 || '', c),
      chant: ev.咏唱 ? renderText(DATA, state, ev.咏唱, c) : undefined,
      deep: !!ev.深入,
      age: c.age != null ? c.age : state.master.age,
      isMilestone: !!c.isMilestone,
      milestoneRoute: ev.路线 || null,
      milestoneKind: ev.里程碑 || null,
      source: c.source || 'life', // life | seal | ritual | war | final_night
      targetEnemyId: c.targetEnemy ? c.targetEnemy.id : null,
      options,
    };
    return state.currentEvent;
  }

  function advanceLifeQueue(DATA, state) {
    const idx = getIndex(DATA);
    while (state.stageEventQueue.length) {
      const next = state.stageEventQueue.shift();
      const ev = idx.eventById[next.eventId];
      if (!ev) continue;
      state.step = 'life_event';
      prepareEventForPlayer(DATA, state, ev, { stage: state.lifeStage, age: next.age, isMilestone: next.isMilestone, source: 'life' });
      return state;
    }

    // 本段事件结束 -> 检查路线里程碑
    if (!state._milestoneDoneForStage || state._milestoneDoneForStage !== state.lifeStage) {
      state._milestoneDoneForStage = state.lifeStage;
      const candidates = findEligibleMilestones(DATA, state, state.lifeStage);
      if (candidates.length === 1) {
        const ms = candidates[0];
        const msAge = state.lifeStage === '童年' ? 12 : (state.lifeStage === '少年' ? 17 : Math.max(18, state.master.warAge - 1));
        state.step = 'life_event';
        prepareEventForPlayer(DATA, state, ms.event, { stage: state.lifeStage, age: msAge, isMilestone: true, source: 'life' });
        return state;
      } else if (candidates.length > 1) {
        state.milestoneChoices = candidates.slice(0, 3).map(c => ({
          route: c.route,
          kind: c.kind,
          eventId: c.event.id,
          title: c.event.标题,
        }));
        state.step = 'life_milestone_pick';
        return state;
      }
    }

    // 进入下一成长阶段或开战前令咒显现
    const stageIdx = LIFE_STAGES.indexOf(state.lifeStage);
    if (stageIdx < LIFE_STAGES.length - 1) {
      state.lifeStage = LIFE_STAGES[stageIdx + 1];
      state.step = 'life_policy';
      return state;
    }

    // 青年结束 -> 令咒显现
    return enterSealAppear(DATA, state);
  }

  function findEligibleMilestones(DATA, state, stage) {
    const milestones = DATA.routeMilestones || [];
    const curRoute = state.master.route;
    const msAge = stage === '童年' ? 12 : (stage === '少年' ? 17 : Math.max(18, state.master.warAge - 1));
    const ctx = { stage, age: msAge, year: state.master.birthYear + msAge };

    const pickByRouteKind = (route, kind) => {
      const list = milestones.filter(e =>
        e.路线 === route && e.里程碑 === kind &&
        (!e.阶段 || e.阶段 === stage) &&
        !state.seenEventIds[e.id] &&
        evalConditions(DATA, state, e.条件, ctx)
      );
      if (!list.length) return null;
      return { route, kind, event: rngPick(state, list) };
    };

    // 1. 青年末：若已有路线，优先检查成型
    if (stage === '青年' && curRoute) {
      const m = pickByRouteKind(curRoute, '成型');
      if (m) return [m];
    }

    // 2. 若某路线已觉醒且尚未定型路线（或仍是凡人），优先检查其入门
    if (stage === '少年' || stage === '青年') {
      const awk = Object.keys(state.awakenedRoutes).filter(r => state.awakenedRoutes[r]);
      const entryHits = [];
      for (const r of awk) {
        if (curRoute === r) continue;
        const m = pickByRouteKind(r, '入门');
        if (m) entryHits.push(m);
      }
      if (entryHits.length) return entryHits;
    }

    // 3. 尚未觉醒的路线（童年/少年检查觉醒；少年/青年也允许直达入门）。路线按 routeOrder 的先后，规则表里登记的路线都会查到
    const hits = [];
    for (const r of routeOrder(DATA)) {
      if (r === DEFAULT_ROUTE) continue;
      if (stage === '童年' || stage === '少年') {
        if (!state.awakenedRoutes[r]) {
          const m = pickByRouteKind(r, '觉醒');
          if (m) { hits.push(m); continue; }
        }
      }
      if (stage === '少年' || stage === '青年') {
        const m = pickByRouteKind(r, '入门');
        if (m) hits.push(m);
      }
    }
    if (hits.length) return hits;

    // 4. 少年末仍无路线 -> 凡人入门（旧存档的默认路线是「凡人」，同样按未确立处理）
    if (stage === '少年' && (!curRoute || (curRoute === DEFAULT_ROUTE && !state.flags['路线成型']))) {
      const m = pickByRouteKind(DEFAULT_ROUTE, '入门');
      if (m) return [m];
    }
    return [];
  }

  function chooseMilestone(state, routeName, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'life_milestone_pick') throw new Error(`当前步骤不是 life_milestone_pick: ${state.step}`);
    const idx = getIndex(DATA);
    const hit = state.milestoneChoices.find(c => c.route === routeName && idx.eventById[c.eventId])
      || state.milestoneChoices.find(c => idx.eventById[c.eventId]);
    state.milestoneChoices = [];
    // 读档后里程碑事件已被删改：跳过这次里程碑，继续本段之后的流程
    if (!hit) return advanceLifeQueue(DATA, state);
    const ev = idx.eventById[hit.eventId];
    const msAge = state.lifeStage === '童年' ? 12 : (state.lifeStage === '少年' ? 17 : Math.max(18, state.master.warAge - 1));
    state.step = 'life_event';
    prepareEventForPlayer(DATA, state, ev, { stage: state.lifeStage, age: msAge, isMilestone: true, source: 'life' });
    return state;
  }

  function resolveEvent(state, optionChoiceIdx, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'life_event' && state.step !== 'seal_appear' && state.step !== 'war_event') {
      throw new Error(`当前步骤不是事件处理: ${state.step}`);
    }
    const idx = getIndex(DATA);
    const cur = state.currentEvent;
    // 内容更新后存档里挂着的事件已被删改：按没有选项处理，照常推进流程（不白屏）
    const ev = idx.eventById[cur.id] || { id: cur.id, 选项: [] };
    const targetEnemy = cur.targetEnemyId && state.war ? state.war.enemies.find(e => e.id === cur.targetEnemyId) : null;
    const evalCtx = {
      stage: cur.source === 'life' ? state.lifeStage : (cur.source === 'seal' ? '青年' : '战争'),
      age: cur.age,
      year: state.master.birthYear + cur.age,
      targetEnemy,
    };

    let chosenBranch = null;
    let chosenOptionText = '';
    let chosenRawOpt = null;
    let optionOwnEffects = null; // 选项本身带「效果」又有「分支」时，选项的效果先执行（例如选项上的「冲突:」），再执行分支
    if (Array.isArray(ev.选项) && ev.选项.length) {
      const optItem = cur.options[optionChoiceIdx] || cur.options[0];
      const rawOpt = ev.选项[optItem.index];
      chosenRawOpt = rawOpt;
      chosenOptionText = optItem.text;
      if (Array.isArray(rawOpt.分支) && rawOpt.分支.length) {
        if (Array.isArray(rawOpt.效果) && rawOpt.效果.length) optionOwnEffects = rawOpt.效果;
        chosenBranch = rawOpt.分支.find(b => !b.条件 || !b.条件.length || evalConditions(DATA, state, b.条件, evalCtx))
          || rawOpt.分支[rawOpt.分支.length - 1];
      } else {
        chosenBranch = rawOpt;
      }
    } else if (Array.isArray(ev.分支) && ev.分支.length) {
      chosenBranch = ev.分支.find(b => !b.条件 || !b.条件.length || evalConditions(DATA, state, b.条件, evalCtx))
        || ev.分支[ev.分支.length - 1];
    }

    const effRes = { triggerCombat: false, triggerEncounter: false, triggerRetreat: false, conflicts: [] };
    for (const effList of [optionOwnEffects, chosenBranch && chosenBranch.效果]) {
      if (!Array.isArray(effList) || !effList.length) continue;
      const r = applyEffects(DATA, state, effList, evalCtx);
      effRes.triggerCombat = effRes.triggerCombat || r.triggerCombat;
      effRes.triggerEncounter = effRes.triggerEncounter || r.triggerEncounter;
      effRes.triggerRetreat = effRes.triggerRetreat || r.triggerRetreat;
      effRes.conflicts.push(...r.conflicts);
    }

    if (cur.isMilestone && cur.milestoneKind === '觉醒' && cur.milestoneRoute) {
      state.awakenedRoutes[cur.milestoneRoute] = true;
    }
    // 专精（需求 14 F4-b）：成型里程碑的选项带「专精」时记下来，之后这条路线的手段按它合并（routeMethodList）。
    // 存一份副本，内容以后改了也不影响这一世；旧存档没有这一项，按没有专精算
    const spec = chosenRawOpt && chosenRawOpt.专精;
    if (cur.isMilestone && cur.milestoneKind === '成型' && cur.milestoneRoute && spec && spec.名) {
      state.master.specialization = {
        路线: cur.milestoneRoute,
        名: spec.名,
        追加手段: Array.isArray(spec.追加手段) ? spec.追加手段.slice() : [],
        替换手段: { ...(spec.替换手段 || {}) },
      };
      recordKeyEvent(state, `专精：${spec.名}`);
    }

    const resultText = chosenBranch && chosenBranch.结果 ? renderText(DATA, state, chosenBranch.结果, evalCtx) : '';
    pushLog(state, {
      type: (cur.source === 'war' || cur.source === 'war_day' || cur.source === 'war_night' || cur.source === 'final_night') ? 'war_event' : 'life_event',
      eventId: cur.id,
      title: cur.title,
      body: cur.body,
      choice: chosenOptionText,
      result: resultText,
      text: `${cur.title ? `【${cur.title}】` : ''}${cur.body}${chosenOptionText ? ` → ${chosenOptionText}：` : ' '}${resultText}`,
      deep: cur.deep,
      age: cur.age,
    });
    if (cur.deep || cur.isMilestone) {
      recordKeyEvent(state, cur.title || resultText.slice(0, 28));
    }

    const prevSource = cur.source;
    state.currentEvent = null;

    // 战时死亡判定
    if (state.phase === 'war' && state.master.health <= 0) {
      return finishEnding(DATA, state, '战死');
    }

    if (prevSource === 'life') {
      return advanceLifeQueue(DATA, state);
    }
    if (prevSource === 'seal') {
      return maybeEnterAuction(DATA, state) || enterSummonRitual(DATA, state);
    }
    if (prevSource === 'auction') {
      return enterSummonRitual(DATA, state);
    }
    if (prevSource === 'war_day') {
      state.war.timeOfDay = '夜晚';
      state.step = 'war_night';
      return state;
    }
    if (prevSource === 'war_night') {
      if (effRes.triggerCombat) {
        const t = targetEnemy || getTargetEnemy(state);
        if (t && t.alive) return startCombat(DATA, state, t, { initiator: 'player' });
      }
      if (effRes.triggerEncounter) {
        const alive = state.war.enemies.filter(e => e.alive);
        const t = rngPick(state, alive);
        if (t) return startCombat(DATA, state, t, { initiator: 'encounter' });
      }
      return finishNightAndDawn(DATA, state);
    }
    if (prevSource === 'final_night') {
      // 旧存档没有终夜标记：当作开场事件都已出过，直接进入决战序列（与以前一致）
      if (state.war.finalLineEventShown === undefined) return runFinalNightSequence(DATA, state);
      return continueFinalNight(DATA, state);
    }
    return state;
  }

  function recordKeyEvent(state, summary) {
    if (!summary) return;
    const prefix = state.war ? `第${state.war.day}天：` : `${state.master.age}岁：`;
    state.keyEvents.push(`${prefix}${summary}`);
    if (state.keyEvents.length > 24) state.keyEvents.shift();
  }

  // ==================== 3. 令咒显现与 6 步召唤 ====================
  function enterSealAppear(DATA, state) {
    state.phase = 'summon';
    // 走完青年仍没有确立路线的，按凡人参战（细则 §1.3）
    if (!state.master.route) state.master.route = DEFAULT_ROUTE;
    state.master.age = state.master.warAge;
    state.master.commandSeals = DATA.rules.meta.commandSealStart || 3;
    // 体魄决定健康上限（资财与健康接入 J2）：开战时按体魄结算一次，上限提高的部分也加到当前健康上；旧存档已经开战的不回溯
    const hb = DATA.rules.meta.healthMaxPerBody;
    if (hb && hb.perPoint) {
      const bonus = Math.round(((state.master.stats.体魄 || 0) - hb.pivot) * hb.perPoint);
      state.master.healthMax = Math.max(1, (state.master.healthMax || 100) + bonus);
      state.master.health = Math.min(state.master.healthMax, state.master.health + Math.max(0, bonus));
    }
    state.master.mana = getManaMax(DATA, state);

    // 挑令咒纹样
    const patCands = (DATA.sealPatterns || []).filter(p => evalConditions(DATA, state, p.条件, { stage: '青年' }));
    const fallbackPats = (DATA.sealPatterns || []).filter(p => !p.条件 || !p.条件.length);
    state.sealPattern = rngPick(state, patCands.length ? patCands : fallbackPats) || { 名: '三划红纹', 描述: '手背浮现出灼热的三道赤色纹路。' };

    // 挑令咒显现事件
    const evCands = (DATA.sealAppearEvents || []).filter(ev => eventMatchesBase(DATA, state, ev, '青年', state.master.warAge));
    const ev = rngPick(state, evCands.length ? evCands : (DATA.sealAppearEvents || []));
    if (ev) {
      state.step = 'seal_appear';
      prepareEventForPlayer(DATA, state, ev, { stage: '青年', age: state.master.warAge, source: 'seal' });
      return state;
    }
    return enterSummonRitual(DATA, state);
  }

  // 开战前拍卖圣遗物（2026-12-10 用户提出）：令咒显现之后、召唤之前，资财够的御主有一定概率碰上一件拍品。
  // 倾尽大半家产拍下它，真身按 summon.auction.tierWeights 的强度档抽，多半是 A 以上，也可能是 D。规则表 summon.auction
  function auctionCost(DATA, state) {
    const cfg = (DATA.rules.summon || {}).auction || {};
    const wealth = state.master.wealth || 0;
    return Math.min(wealth, Math.max(cfg.minCost || 0, Math.ceil(wealth * (cfg.costRatio || 0))));
  }
  function maybeEnterAuction(DATA, state) {
    const cfg = (DATA.rules.summon || {}).auction || {};
    if (!(cfg.prob > 0) || (state.master.wealth || 0) < (cfg.minWealth || 0)) return null;
    const cands = (DATA.relicAuctionEvents || []).filter(ev => eventMatchesBase(DATA, state, ev, '青年', state.master.warAge));
    if (!cands.length || !rngChance(state, cfg.prob)) return null;
    state.step = 'seal_appear';
    prepareEventForPlayer(DATA, state, rngPick(state, cands), { stage: '青年', age: state.master.warAge, source: 'auction' });
    return state;
  }
  function buyAuctionRelic(DATA, state, name) {
    const cfg = (DATA.rules.summon || {}).auction || {};
    const cost = auctionCost(DATA, state);
    state.master.wealth = clamp((state.master.wealth || 0) - cost, 0, 100);
    // 真身只从召得到的从者里抽：常规，或条件已满足的条件从者
    const pool = (DATA.servants || []).filter(s => s.召唤层级 === '常规' || (s.召唤层级 === '条件' && meetsEntryCondition(DATA, state, s)));
    const tiers = Object.keys(cfg.tierWeights || {}).filter(t => pool.some(s => s.强度 === t));
    const tier = rngWeightedPick(state, tiers, t => cfg.tierWeights[t]);
    const svt = tier ? rngPick(state, pool.filter(s => s.强度 === tier)) : null;
    if (!svt) return null;
    const relic = { id: '圣遗物-拍卖', 名: name || '来历不明的拍品', 地域: (svt.地域 || [])[0] || '', 稀有: '稀有', 通用: false, 对应: [svt.链接], 拍卖: true };
    const maxRelics = (DATA.rules.meta && DATA.rules.meta.maxRelicsHeld) || 3;
    if (state.relics.length >= maxRelics) {
      const repIdx = state.relics.findIndex(x => x.稀有 === '常见');
      state.relics[repIdx >= 0 ? repIdx : 0] = relic;
    } else {
      state.relics.push(relic);
    }
    pushLog(state, { type: 'summon', text: `你花掉了大半家产（资财 −${cost}），把「${relic.名}」带回了家。`, age: state.master.age });
    return relic;
  }

  function enterSummonRitual(DATA, state) {
    // 圣遗物线索：之前没找到的触媒，仪式前循着线索再找一次（六成能找到一件这座城市所在地域的圣遗物）
    if (hasFlag(state, '圣遗物线索') && state.relics.length < ((DATA.rules.meta && DATA.rules.meta.maxRelicsHeld) || 3)) {
      delete state.flags['圣遗物线索'];
      const region = (state.city && Array.isArray(state.city.地域) && state.city.地域[0]) || '';
      const found = rngChance(state, 0.6) && region ? grantRelic(DATA, state, `随机:${region}`) : null;
      if (found) pushLog(state, { type: 'summon', text: `循着先前留下的线索，你在仪式前一天找到了一件触媒：${found.名}。`, age: state.master.age });
    }
    state.isFullMoon = rngChance(state, DATA.rules.summon.fullMoonProb || 0.15);
    const cands = (DATA.summonRituals || []).filter(r => evalConditions(DATA, state, r.条件, { stage: '青年' }));
    const ritual = rngPick(state, cands.length ? cands : (DATA.summonRituals || []));
    state.step = 'summon_ritual';
    state.currentEvent = ritual ? {
      id: ritual.id,
      title: '召唤仪式',
      body: renderText(DATA, state, ritual.正文 || ''),
      chant: renderText(DATA, state, ritual.咏唱 || ''),
      deep: !!ritual.深入,
      options: (ritual.选项 || []).map((o, i) => ({ index: i, text: renderText(DATA, state, o.文), hint: o.提示 || '' })),
      availableRelics: state.relics.slice(),
      isFullMoon: state.isFullMoon,
    } : {
      id: 'summon-default',
      title: '召唤仪式',
      body: '你在寂静的房间里画下召唤阵，魔力顺着纹路流转。',
      chant: '宣告——汝身听吾号令，吾命与汝剑同在。',
      deep: true,
      options: [],
      availableRelics: state.relics.slice(),
      isFullMoon: state.isFullMoon,
    };
    return state;
  }

  function isGuardianServant(DATA, svt) {
    const gr = DATA.rules.summon.guardianRule;
    if ((svt.机制 || []).some(m => gr.mechanisms.includes(m.键))) return true;
    if ((svt.宝具 || []).some(np => gr.npCategories.includes(np.类别) || (np.关键词 || []).some(kw => gr.npKeywords.includes(kw)))) return true;
    if (svt.愿望类型 === gr.wishTypeWithTags.wishType && (svt.性格标签 || []).some(t => gr.wishTypeWithTags.tags.includes(t))) return true;
    return false;
  }

  function meetsEntryCondition(DATA, state, svt) {
    if (svt.召唤层级 === '常规') return true;
    if (svt.召唤层级 === '事件限定') return false;
    const conds = (svt.登场条件 && svt.登场条件.length) ? svt.登场条件 : (DEFAULT_ENTRY_CONDS[svt.召唤类别] || []);
    return evalConditions(DATA, state, conds, { stage: '青年', candidateServant: svt });
  }

  function affinityWeight(state, svt, DATA) {
    const score = getAffinityScore(state, svt);
    let w = Math.exp(score / 6);
    const innate = parseInnate(state.master.innate);
    // 起源觉醒只给降临者加权（细则 1.4；2026-12-10 用户定）。以前给每个候选乘同一个数，比例不变，等于没有作用
    if (innate.type === '起源觉醒' && getServantCategory(svt) === '降临者') w *= (1 + (DATA || DEFAULT_DATA).rules.innateAbilities.effects.起源觉醒.summonAffinityMultPerLevel * innate.level);
    return w;
  }

  function resolveHeliosContractToPool(DATA, state, contractKey) {
    const idx = getIndex(DATA);
    if (idx.servantByLink[contractKey]) return [idx.servantByLink[contractKey]];
    const atlasEntry = DATA.atlas && DATA.atlas[contractKey];
    const baseName = (atlasEntry && atlasEntry.名) || contractKey;
    const sameName = idx.servantsByName[baseName] || [];
    return sameName.filter(s => s.召唤层级 !== '不可召唤');
  }

  function performSummon(state, options, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'summon_ritual') throw new Error(`当前步骤不是 summon_ritual: ${state.step}`);
    const opt = options || {};
    const idx = getIndex(DATA);
    const sRules = DATA.rules.summon;

    // 仪式可选分支（修改倾向等）
    if (state.currentEvent && state.currentEvent.id && idx.eventById[state.currentEvent.id]) {
      const rit = idx.eventById[state.currentEvent.id];
      if (Array.isArray(rit.选项) && rit.选项.length && opt.ritualOptionIndex != null) {
        const o = rit.选项[opt.ritualOptionIndex];
        if (o && o.效果) applyEffects(DATA, state, o.效果, { stage: '青年' });
        if (o && o.结果) pushLog(state, { type: 'summon', text: renderText(DATA, state, o.结果), age: state.master.age });
      }
    }

    // 选定触媒
    let chosenRelic = null;
    if (opt.relicId) {
      chosenRelic = state.relics.find(r => r.id === opt.relicId) || null;
    } else if (opt.useFirstRelic && state.relics.length) {
      chosenRelic = state.relics[0];
    }
    state.usedRelic = chosenRelic;

    const pool = DATA.servants || [];
    let summoned = null;
    let source = '相性';
    let forceMoonByBB = false;

    // 仅测试模式允许强制指定从者以做单档专项平衡测试
    if (opt.forceServantLink && idx.servantByLink[opt.forceServantLink]) {
      summoned = idx.servantByLink[opt.forceServantLink];
      source = '测试指定';
    }

    // Step 1: 触媒（90%）
    if (!summoned && chosenRelic && rngChance(state, sRules.catalystSuccessProb || 0.9)) {
      let cands = [];
      if (chosenRelic.通用) {
        cands = pool.filter(s => s.召唤层级 !== '事件限定' && (s.地域 || []).includes(chosenRelic.地域));
      } else {
        cands = (chosenRelic.对应 || []).map(l => idx.servantByLink[l]).filter(Boolean);
      }
      if (cands.length) {
        summoned = rngWeightedPick(state, cands, s => affinityWeight(state, s, DATA));
        source = '触媒';
      }
    }

    // Step 2: BB 劫持（满月且无触媒，6%）
    if (!summoned && state.isFullMoon && !chosenRelic && state.allowStorylines && rngChance(state, sRules.bbHijackProb || 0.06)) {
      const bb = idx.servantByLink['BB'];
      if (bb) {
        summoned = bb;
        source = 'BB劫持';
        forceMoonByBB = true;
      }
    }

    // Step 3: 缘（契约英灵 + 前世并肩，总上限 50%）
    if (!summoned && state.heliosCtx) {
      const shares = [];
      const hCtx = state.heliosCtx;
      const seenShare = new Map();
      // 契约英灵
      for (const c of (hCtx.contracts || [])) {
        const key = c.链接 || c.名;
        const bond = clamp(Number(c.好感 || 0), 0, 100);
        const share = Math.min(sRules.bondContractMax || 0.25, (bond / 100) * 0.25);
        if (share <= 0) continue;
        const matched = resolveHeliosContractToPool(DATA, state, key);
        if (!matched.length) continue;
        const svt = matched.length === 1 ? matched[0] : rngWeightedPick(state, matched, s => affinityWeight(state, s, DATA));
        seenShare.set(svt.链接, (seenShare.get(svt.链接) || 0) + share);
      }
      // 前世并肩
      for (const [link, info] of Object.entries(hCtx.prevCompanions || {})) {
        const svt = idx.servantByLink[link];
        if (!svt) continue;
        const add = info.won ? (sRules.bondPrevWinner || 0.25) : (sRules.bondPrevCompanion || 0.1);
        seenShare.set(link, (seenShare.get(link) || 0) + add);
      }
      let totalProb = 0;
      for (const [link, sh] of seenShare.entries()) {
        shares.push({ svt: idx.servantByLink[link], share: sh });
        totalProb += sh;
      }
      const cappedProb = Math.min(sRules.bondMaxProb || 0.5, totalProb);
      if (cappedProb > 0 && rngChance(state, cappedProb)) {
        const pick = rngWeightedPick(state, shares, x => x.share);
        if (pick && pick.svt) {
          summoned = pick.svt;
          source = '缘';
          if (summoned.链接 === 'BB') forceMoonByBB = true;
        }
      }
    }

    // Step 4: 条件召唤（20%）
    if (!summoned) {
      const condPool = pool.filter(s => s.召唤层级 === '条件' && meetsEntryCondition(DATA, state, s));
      // 起源觉醒：池里有降临者时，条件召唤这一步也按同一个倍数更容易走到（细则 1.4；2026-12-10）。
      // 降临者只在这一步和别的条件从者竞争，只调权重几乎没有作用
      let condProb = sRules.conditionalSummonProb || 0.2;
      const condInnate = parseInnate(state.master.innate);
      if (condInnate.type === '起源觉醒' && condPool.some(s => getServantCategory(s) === '降临者')) {
        condProb *= (1 + DATA.rules.innateAbilities.effects.起源觉醒.summonAffinityMultPerLevel * condInnate.level);
      }
      if (condPool.length && rngChance(state, condProb)) {
        summoned = rngWeightedPick(state, condPool, s => affinityWeight(state, s, DATA));
        source = '条件召唤';
      }
    }

    // Step 5: 倾向特召（某项倾向 >= 7 时 15%，按优先级顺位）
    if (!summoned) {
      const highTendencies = TENDENCIES.filter(t => (state.master.tendencies[t] || 0) >= (sRules.tendencyThreshold || 7));
      if (highTendencies.length && rngChance(state, sRules.tendencySpecialProb || 0.15)) {
        const tieOrder = sRules.tendencyTieBreakOrder || ['禁忌', '复仇', '秩序', '执念', '求道', '守护'];
        highTendencies.sort((a, b) => {
          const diff = (state.master.tendencies[b] || 0) - (state.master.tendencies[a] || 0);
          return diff !== 0 ? diff : tieOrder.indexOf(a) - tieOrder.indexOf(b);
        });
        for (const t of highTendencies) {
          const targetClass = sRules.tendencyToClass[t];
          const cands = pool.filter(s => {
            if (s.召唤层级 === '事件限定') return false;
            if (s.召唤层级 === '条件' && !meetsEntryCondition(DATA, state, s)) return false;
            if (targetClass === 'GUARDIAN_POOL') return isGuardianServant(DATA, s);
            return s.职阶 === targetClass;
          });
          if (cands.length) {
            summoned = rngWeightedPick(state, cands, s => affinityWeight(state, s, DATA));
            source = '倾向特召';
            break;
          }
        }
      }
    }

    // Step 6: 相性（常规从者加权）
    if (!summoned) {
      const regPool = pool.filter(s => s.召唤层级 === '常规');
      summoned = rngWeightedPick(state, regPool.length ? regPool : pool, s => affinityWeight(state, s, DATA));
      source = '相性';
    }

    state.servant = deepClone(summoned);
    state.summonSource = source;
    state.currentEvent = null;

    // 识别「另一个它」
    if (state.heliosCtx && Array.isArray(state.heliosCtx.contracts)) {
      const hit = state.heliosCtx.contracts.find(c => {
        const key = c.链接 || c.名;
        if (key === summoned.链接) return true;
        const atlasEntry = DATA.atlas && DATA.atlas[key];
        const baseName = (atlasEntry && atlasEntry.名) || key;
        return baseName === (summoned.名 || summoned.链接);
      });
      if (hit) {
        state.isAnotherSelf = true;
        state.anotherSelfContractKey = hit.链接 || hit.名;
      }
    }

    // 初始化战争状态、敌方 6 组、监督者、事件线
    setupWar(DATA, state, forceMoonByBB);

    // 记录召唤初见日志（凭依者为依代上门缔约）
    const introDiff = pickServantDiff(DATA, state, '召唤初见');
    const introText = introDiff
      ? formatDiffText(DATA, state, introDiff)
      : (getServantCategory(state.servant) === '凭依者'
        ? `${state.servant.依代 || '一名陌生的来访者'}敲开了你的门，体内寄存着${state.servant.职阶}「${state.servant.名}」的力量，与你缔结契约。`
        : `召唤阵的光芒散去，${state.servant.职阶}「${state.servant.名}」回应了你的呼唤（来源：${source}）。`);

    pushLog(state, {
      type: 'summon',
      text: introText,
      deep: true,
      day: 1,
    });
    recordKeyEvent(state, `召唤 ${state.servant.职阶}·${state.servant.名}（${source}）`);

    // 既视感差分（若为「另一个它」或有前世缘）
    if (state.isAnotherSelf || source === '缘') {
      const dj = pickServantDiff(DATA, state, '既视感');
      if (dj) pushLog(state, { type: 'servant_diff', slot: '既视感', text: formatDiffText(DATA, state, dj), day: 1 });
    }

    // 开战通告
    const openNotice = pickNotice(DATA, state, '开战');
    if (openNotice) pushLog(state, { type: 'notice', text: openNotice, day: 1 });

    // 第一天初识现代
    const modernDiff = pickServantDiff(DATA, state, '初识现代');
    if (modernDiff) pushLog(state, { type: 'servant_diff', slot: '初识现代', text: formatDiffText(DATA, state, modernDiff), day: 1 });
    // 故土（需求 15 第 3.1 节）：从者的地域和这座城市对得上（与条件键「地利」同一套判断）
    if (evalConditions(DATA, state, ['地利=是'], { stage: '战争' })) sayServantOnce(DATA, state, '故土', '故土');

    // 召唤完先置办（需求 14 F2）：选好据点、装备和道具才进入第一天白天
    state.step = 'war_prep';
    return state;
  }

  function setupWar(DATA, state, forceMoonByBB) {
    const sRules = DATA.rules.summon;
    const eRules = sRules.enemyPool;
    const pool = DATA.servants || [];
    const usedLinks = new Set([state.servant.链接]);

    // 确定事件线（方案 §7.12）
    let storyline = '无';
    let storylinePos = '无';
    let storylineServantLink = null;
    const pCat = getServantCategory(state.servant);

    if (forceMoonByBB || state.servant.链接 === 'BB') {
      storyline = '月下频道';
      storylinePos = '己方';
      storylineServantLink = 'BB';
    } else if (pCat === '凭依者') {
      storyline = '依代';
      storylinePos = '己方';
      storylineServantLink = state.servant.链接;
    } else if (pCat === '降临者') {
      storyline = '域外';
      storylinePos = '己方';
      storylineServantLink = state.servant.链接;
    } else if (state.allowStorylines) {
      if (state.forceStoryline && state.forceStoryline !== '无') {
        storyline = state.forceStoryline;
      } else {
        const sr = sRules.storylineRoll;
        const r = rngNextFloat(state);
        let acc = sr['黑圣杯'] || 0.2;
        if (r < acc) storyline = '黑圣杯';
        else if (r < (acc += (sr['依代'] || 0.08))) storyline = '依代';
        else if (r < (acc += (sr['域外'] || 0.08))) storyline = '域外';
        else if (state.isFullMoon && r < (acc + (sr['月下频道_满月'] || 0.06))) storyline = '月下频道';
      }
      if (storyline === '月下频道') {
        storylinePos = '场外';
        storylineServantLink = 'BB';
        usedLinks.add('BB');
      } else if (storyline === '依代') {
        storylinePos = '敌方';
      } else if (storyline === '域外') {
        storylinePos = '敌方';
      }
    }

    // 确定 6 组敌方职阶槽位
    let enemyClasses = BASE_CLASSES.filter(c => c !== state.servant.职阶);
    if (enemyClasses.length === 7) {
      // 玩家是特殊职阶，随机挤掉 1 个基础职阶
      const drop = rngPick(state, enemyClasses);
      enemyClasses = enemyClasses.filter(c => c !== drop);
    }
    // 8% 概率一组敌人为 Ruler 或 Avenger
    if (rngChance(state, eRules.extraClassProb || 0.08)) {
      const extraCls = rngPick(state, ['Ruler', 'Avenger']);
      if (pool.some(s => s.职阶 === extraCls && s.召唤层级 !== '不可召唤' && !usedLinks.has(s.链接))) {
        enemyClasses[enemyClasses.length - 1] = extraCls;
      }
    }

    // 决定哪些此世人物转入敌方御主（宿敌 40%，师父/兄弟姐妹/挚友 12%）
    const charCandidates = [];
    for (const [role, prob] of [['宿敌', 0.4], ['师父', 0.12], ['兄弟姐妹', 0.12], ['挚友', 0.12]]) {
      const ch = state.characters[role];
      if (ch && ch.status === '在世' && rngChance(state, prob)) {
        ch.status = '敌方御主';
        charCandidates.push(ch);
      }
    }

    // 若事件线要求敌方凭依者/降临者，挑定其中一骑
    let forcedLineServant = null;
    // 事件线的敌方关键从者优先挑与玩家不同职阶的，并占用同职阶的那个敌方槽位（七组职阶互不重复）
    const notPlayerCls = list => { const f = list.filter(s => s.职阶 !== state.servant.职阶); return f.length ? f : list; };
    if (storyline === '依代' && storylinePos === '敌方') {
      const cands = notPlayerCls(pool.filter(s => getServantCategory(s) === '凭依者' && !usedLinks.has(s.链接)));
      forcedLineServant = rngPick(state, cands);
      if (forcedLineServant) storylineServantLink = forcedLineServant.链接;
      else { storyline = '无'; storylinePos = '无'; }
    } else if (storyline === '域外' && storylinePos === '敌方') {
      const cands = notPlayerCls(pool.filter(s => getServantCategory(s) === '降临者' && !usedLinks.has(s.链接)));
      forcedLineServant = rngPick(state, cands);
      if (forcedLineServant) storylineServantLink = forcedLineServant.链接;
      else { storyline = '无'; storylinePos = '无'; }
    }

    let forcedSlot = -1;
    if (forcedLineServant) {
      forcedSlot = enemyClasses.indexOf(forcedLineServant.职阶);
      if (forcedSlot < 0) {
        // 职阶不在敌方槽位里（如 Foreigner）：顶替一个基础职阶的槽位
        forcedSlot = rngInt(state, 0, enemyClasses.length - 1);
        enemyClasses[forcedSlot] = forcedLineServant.职阶;
      }
    }

    const usedArchetypes = new Set();
    const usedAppearances = new Set();
    const archetypes = DATA.masterArchetypes || [];
    const enemies = [];

    for (let i = 0; i < 6; i++) {
      const charMaster = charCandidates.shift() || null;
      let archPool = archetypes.filter(a => !usedArchetypes.has(a.id));
      if (charMaster) {
        const fitChar = archPool.filter(a => Array.isArray(a.来自此世) && a.来自此世.includes(charMaster.role));
        if (fitChar.length) archPool = fitChar;
      }
      const arch = rngPick(state, archPool.length ? archPool : archetypes) || {
        id: `御主-兜底-${i + 1}`, 名称: '外来魔术师', 出身: '魔术旁系', 路线: '魔术师',
        年龄段: '青年', 性别: '不限', 战术: '防守', 结盟: 1, 适配标签: [], 台词: {},
      };
      usedArchetypes.add(arch.id);

      const mGender = charMaster ? charMaster.gender
        : (arch.性别 === '男' || arch.性别 === '女' ? arch.性别 : (rngChance(state, 0.5) ? '男' : '女'));
      const mName = charMaster ? charMaster.name : generatePersonName(DATA, state, state.city, mGender);
      const appearance = pickAppearance(DATA, state, arch.年龄段, mGender, usedAppearances);

      // 抽敌从者
      let eServant = null;
      if (i === forcedSlot && forcedLineServant) {
        eServant = forcedLineServant;
      } else {
        const cls = enemyClasses[i] || 'Saber';
        const allowCond = rngChance(state, eRules.conditionalOverrideProb || 0.1);
        let sCands = pool.filter(s =>
          !usedLinks.has(s.链接) &&
          s.职阶 === cls &&
          (allowCond
            ? (s.召唤类别 === '异闻带与IF' || s.召唤类别 === '特殊现界')
            : s.召唤层级 === '常规')
        );
        if (!sCands.length) {
          sCands = pool.filter(s => !usedLinks.has(s.链接) && s.职阶 === cls && s.召唤层级 === '常规');
        }
        if (!sCands.length) {
          sCands = pool.filter(s => !usedLinks.has(s.链接) && s.召唤层级 === '常规');
        }
        eServant = rngWeightedPick(state, sCands, s => {
          const rw = eRules.rarityWeights[String(s.稀有度)] || 1.0;
          const fit = (s.性格标签 || []).filter(t => (arch.适配标签 || []).includes(t)).length;
          return rw * Math.pow(eRules.fitTagMultiplierPerMatch || 1.8, fit);
        });
      }
      if (!eServant) eServant = pool.find(s => !usedLinks.has(s.链接)) || pool[0];
      usedLinks.add(eServant.链接);

      // 敌方御主基准数值（引擎数值与细则 §7.1）
      const mHealthMax = arch.出身 === '人造人' ? 70 : 100;
      let manaMax = 60, supply = 3;
      if (arch.出身 === '魔术嫡系' || arch.出身 === '人造人') { manaMax = 85; supply = rngInt(state, 4, 5); }
      else if (arch.出身 === '魔术旁系' || arch.出身 === '没落魔术家') { manaMax = 70; supply = 3; }
      else if (arch.出身 === '圣堂教会' || arch.出身 === '退魔家系') { manaMax = 60; supply = rngInt(state, 2, 3); }
      else { manaMax = 50; supply = 2; }
      // 路线特权（需求 14 F4）：供魔修正和你一样算（凡人 −1）；工房起点和 Caster、防守与谨慎战术一样，开战阵地按工房起点
      const archPerks = routePerks(DATA, arch.路线);
      supply = clamp(supply + (archPerks.供魔修正 || 0), 1, 5);
      const ST = DATA.rules.meta.startTerritory;
      const initTerritory = (ST.enemyWorkshopTactics.includes(arch.战术) || archPerks.工房起点 || eServant.职阶 === 'Caster') ? ST.enemyWorkshop : ST.enemyNormal;
      // 敌方据点从战场地点里抽；偏爱灵脉的路线（特权）和防守、谨慎战术的组偏爱灵脉点（规则表 leyline.enemyBaseBias，需求 14 F2）
      const bfLocs = (state.city && state.city.地点 && state.city.地点.战场) || [{ 名: '旧街仓库', 类型: '都市' }];
      const bias = DATA.rules.leyline.enemyBaseBias;
      const baseLoc = (archPerks.偏爱灵脉 || bias.tactics.includes(arch.战术 || '防守'))
        ? rngWeightedPick(state, bfLocs, l => 1 + bias.weightPerLevel * locationLey(DATA, l))
        : rngPick(state, bfLocs);

      enemies.push({
        id: `enemy-${i + 1}`,
        archetypeId: arch.id,
        archetypeName: arch.名称,
        tactic: arch.战术 || '防守',
        allianceTendency: Number(arch.结盟 != null ? arch.结盟 : 1),
        origin: arch.出身,
        route: arch.路线,
        masterName: mName,
        masterGender: mGender,
        appearance,
        fromCharRole: charMaster ? charMaster.role : '无',
        nameRevealed: false,
        masterHealth: mHealthMax,
        masterHealthMax: mHealthMax,
        mana: manaMax,
        manaMax,
        supplyPower: supply,
        commandSeals: 3,
        territory: initTerritory,
        exposure: 10,
        servant: deepClone(eServant),
        servantHp: DATA.rules.meta.servantHpMax || 100,
        revivesLeft: mechLevel(eServant, '复活'),
        immuneSources: {},
        cursedDays: 0,
        masterlessDaysLeft: 0,
        masterDead: false,
        alive: true,
        intelToEnemy: 0,   // 玩家对该敌组的情报值
        intelOnPlayer: 0,  // 该敌组对玩家的情报值
        watched: false,
        hunted: false,
        baseLocation: baseLoc.名,
        baseLocationType: baseLoc.类型,
        baseLey: locationLey(DATA, baseLoc),
      });
    }

    // 监督者
    const ovArch = rngPick(state, DATA.overseers || []) || { id: '监督者-01', 名称: '教会监督者', 性别: '男', 立场: '中立', 台词: {} };
    const ovGender = ovArch.性别 === '男' || ovArch.性别 === '女' ? ovArch.性别 : (rngChance(state, 0.5) ? '男' : '女');
    const overseer = {
      id: ovArch.id,
      name: generatePersonName(DATA, state, state.city, ovGender),
      gender: ovGender,
      stance: ovArch.立场 || '中立',
      title: ovArch.名称,
    };

    // 初始信赖 = 10 + 相性分（严格夹在 10–29，确保 < 30 里程碑！）
    const initTrust = clamp(Math.round(10 + getAffinityScore(state, state.servant)), 10, 29);

    state.phase = 'war';
    state.step = 'war_day';
    state.war = {
      day: 1,
      timeOfDay: '白天',
      currentAction: '',
      trust: initTrust,
      triggeredTrustSlots: {},
      servantHp: DATA.rules.meta.servantHpMax || 100,
      servantRevivesLeft: mechLevel(state.servant, '复活'),
      servantImmuneSources: {},
      playerCursedDays: 0,
      exposure: 10,
      // 开战阵地：路线有「工房起点」特权或从者是 Caster 时按工房起点（需求 14 F4，数在 meta.startTerritory）
      territory: routePerks(DATA, state.master.route).工房起点 || state.servant.职阶 === 'Caster' ? DATA.rules.meta.startTerritory.workshop : DATA.rules.meta.startTerritory.normal,
      collapse: 0,
      grailState: storyline === '黑圣杯' ? '污染' : '纯净',
      storyline,
      storylineStage: storyline === '黑圣杯' ? '' : (storyline !== '无' ? '征兆' : ''),
      storylinePos,
      storylineServantLink,
      moonRule: null,
      moonBountyEnemyId: null,
      moonTruceEnemyId: null,
      vesselPenaltyActive: false,
      allyId: null,
      everAllied: false,
      trackedEnemyId: null,
      lastFoughtEnemyId: null,
      nightFoughtDay: 0,
      lastNightAction: null,
      defeatedCount: 0,
      consecutiveLurks: 0,
      trapArmed: false,
      cloakActiveTonight: false,
      bystanderMode: false,
      npcDeathsEarly: 0,
      blackShadowAppeared: false,
      forcedSupply: false,
      masterBoost: 0,
      forewarned: false,
      truces: {},
      incitedPair: null,
      corruptedFallen: 0,
      currentLocation: (state.city && state.city.地点 && state.city.地点.生活圈[0] && state.city.地点.生活圈[0].名) || '街区',
      currentLocationType: (state.city && state.city.地点 && state.city.地点.生活圈[0] && state.city.地点.生活圈[0].类型) || '都市',
      base: { ...DEFAULT_BASE },
      overseer,
      enemies,
    };
    applyFlagBonuses(DATA, state);
  }

  // 此世人生里留下的旗标在开战时折成准备（engine-rules.json 的 flagBonuses）：阵地、资财、道具、情报、战力、魔力上限、健康、信赖、
  // 结盟与斡旋成功率、御主手段成功率、拜访教会的情报。开局记一条「带进战争的准备」
  function applyFlagBonuses(DATA, state) {
    const table = (DATA.rules && DATA.rules.flagBonuses) || {};
    const w = state.war;
    const m = state.master;
    const notes = [];
    for (const [flag, eff] of Object.entries(table)) {
      if (!hasFlag(state, flag) || !eff || typeof eff !== 'object') continue;
      const parts = [];
      for (const [k, v] of Object.entries(eff)) {
        if (k === '阵地') { w.territory = clamp(w.territory + v, 0, 100); parts.push(`阵地 +${v}`); }
        else if (k === '资财') { m.wealth = clamp(m.wealth + v, 0, 100); parts.push(`资财 +${v}`); }
        else if (k === '道具') {
          const item = (DATA.rules.items || []).find(i => i.id === v);
          if (item && m.items.length < (DATA.rules.meta.maxItemsHeld || 5)) { m.items.push(item.id); parts.push(item.名); }
        }
        else if (k === '情报') { for (const e of w.enemies) e.intelToEnemy = clamp(e.intelToEnemy + v, 0, 100); parts.push(`各组情报 +${v}`); }
        else if (k === '暴露') { w.exposure = clamp(w.exposure + v, 0, 100); parts.push(`暴露 ${v > 0 ? '+' : ''}${v}`); }
        else if (k === '战力') { w.flagPower = (w.flagPower || 0) + v; parts.push(`战力 +${v}`); }
        else if (k === '魔力上限') { m.manaMaxBonus = (m.manaMaxBonus || 0) + v; m.mana = getManaMax(DATA, state); parts.push(`魔力上限 +${v}`); }
        else if (k === '健康') { addMasterHealth(DATA, state, v); parts.push(`健康 ${v > 0 ? '+' : ''}${v}`); }
        else if (k === '信赖') { w.trust = clamp(w.trust + v, 0, 29); parts.push(`信赖 +${v}`); }
        else if (k === '结盟') { w.allianceBonus = (w.allianceBonus || 0) + v; parts.push(`结盟 ${v > 0 ? '+' : ''}${Math.round(v * 100)}%`); }
        else if (k === '御主出手') { w.methodBonus = (w.methodBonus || 0) + v; parts.push(`御主手段 +${Math.round(v * 100)}%`); }
        else if (k === '教会情报') { w.churchIntelBonus = (w.churchIntelBonus || 0) + v; parts.push(`教会情报 +${v}`); }
      }
      if (parts.length) notes.push(`${flag}（${parts.join('，')}）`);
    }
    if (notes.length) pushLog(state, { type: 'war_day', text: `带进这场战争的准备：${notes.join('；')}。`, day: 1 });
  }

  // ==================== 情报获取（知名度 + 机制 + 异能） ====================
  // opts.passive：被动来源（灵脉据点每夜漏出的、对全体敌组的事件）。2026-12-11 用户：没遭遇过的组，不该在情报页看到职阶、御主、机制。
  // 所以从没跟你直接打过交道的组（metByPlayer 为假），被动来源最多把情报推到 combat.passiveIntelMaxLevelUnmet 级（照面）；
  // 已经高过这一级的不往回扣（旧存档）。其余来源都算直接接触——交手、被它暗杀或夜袭、打探 / 侦察 / 使魔 / 千里眼看见、
  // 针对它的事件、斡旋与结盟——会记下 metByPlayer，之后被动情报照常累加
  function gainIntelOnEnemy(DATA, state, enemy, baseAmount, opts) {
    if (!enemy || !enemy.alive || baseAmount <= 0) return;
    const passive = !!(opts && opts.passive);
    if (!passive) enemy.metByPlayer = true;
    const prevLv = getIntelLevel(enemy.intelToEnemy);
    const fameMult = (DATA.rules.combat.fameIntelMult && DATA.rules.combat.fameIntelMult[enemy.servant.知名度]) || 1.0;
    let mult = fameMult;
    const mc = DATA.rules.mechanisms;
    const cv = mechLevel(state.servant, '千里眼');
    if (cv > 0) mult *= (1 + mc.千里眼.intelMultPerLevel * cv);
    const iw = mechLevel(state.servant, '情报战');
    if (iw > 0) mult *= (1 + mc.情报战.intelMultPerLevel * iw);
    const enemyIw = mechLevel(enemy.servant, '情报战');
    if (enemyIw > 0) mult *= Math.max(mc.情报战.enemyIntelReduceFloor, 1 - mc.情报战.enemyIntelReducePerLevel * enemyIw);
    // 在本土作战的从者更容易被认出（需求 14 F2）
    if (homelandTier(DATA, enemy.servant, state.city) === '本土') mult *= DATA.rules.homeland.homeIntelMult;
    const innate = parseInnate(state.master.innate);
    if (innate.type === '魔眼·看破') mult *= (1 + DATA.rules.innateAbilities.effects.魔眼.seeThroughIntelMultPerLevel * innate.level);

    let next = clamp(enemy.intelToEnemy + Math.round(baseAmount * mult), 0, 100);
    if (passive && !enemy.metByPlayer) {
      const cap = INTEL_LEVEL_FLOOR[DATA.rules.combat.passiveIntelMaxLevelUnmet + 1] - 1;
      next = Math.min(next, Math.max(enemy.intelToEnemy, cap));
    }
    enemy.intelToEnemy = next;
    if (getIntelLevel(enemy.intelToEnemy) >= 2) enemy.nameRevealed = true;
    const newLv = getIntelLevel(enemy.intelToEnemy);
    if (prevLv < 3 && newLv >= 3) {
      const d = pickServantDiff(DATA, state, '看破敌方', { ctx: { targetEnemy: enemy } });
      if (d) pushLog(state, { type: 'servant_diff', slot: '看破敌方', text: formatDiffText(DATA, state, d, { targetEnemy: enemy }), day: state.war.day });
    }
  }

  // 敌方对你的情报。敌我同规（2026-12-12）：不带 passive 的一律算这一组跟你直接打过交道（记 sawPlayer；metPlayer 另有用处，是敌御主说过初见台词）；
  // 被动来源（你据点的灵脉每夜漏底、你连着蛰伏时各组逐步锁定）对没跟你打过交道的组，最多推到
  // combat.passiveIntelMaxLevelUnmet 级（和你对敌方的那条同一个数），已经高过的不往回扣
  function gainIntelOnPlayer(DATA, state, enemy, baseAmount, opts) {
    if (!enemy || !enemy.alive || baseAmount <= 0) return;
    const passive = !!(opts && opts.passive);
    if (!passive) enemy.sawPlayer = true;
    const prevLv = getIntelLevel(enemy.intelOnPlayer);
    const fameMult = (DATA.rules.combat.fameIntelMult && DATA.rules.combat.fameIntelMult[state.servant.知名度]) || 1.0;
    let mult = fameMult;
    const myIw = mechLevel(state.servant, '情报战');
    const iwCfg = DATA.rules.mechanisms.情报战;
    if (myIw > 0) mult *= Math.max(iwCfg.enemyIntelReduceFloor, 1 - iwCfg.enemyIntelReducePerLevel * myIw);
    if (homelandTier(DATA, state.servant, state.city) === '本土') mult *= DATA.rules.homeland.homeIntelMult;
    // 安全屋网络：敌方摸清你的底细更慢（prep.bases.<种类>.intelOnPlayerMult）
    const baseCfg = DATA.rules.prep.bases[playerBase(state).种类];
    if (baseCfg && baseCfg.intelOnPlayerMult) mult *= baseCfg.intelOnPlayerMult;
    let next = clamp(enemy.intelOnPlayer + Math.round(baseAmount * mult), 0, 100);
    if (passive && !enemy.sawPlayer) {
      const cap = INTEL_LEVEL_FLOOR[DATA.rules.combat.passiveIntelMaxLevelUnmet + 1] - 1;
      next = Math.min(next, Math.max(enemy.intelOnPlayer, cap));
    }
    enemy.intelOnPlayer = next;
    if (prevLv < 3 && getIntelLevel(enemy.intelOnPlayer) >= 3) {
      const d = pickServantDiff(DATA, state, '被看破', { ctx: { targetEnemy: enemy } });
      if (d) pushLog(state, { type: 'servant_diff', slot: '被看破', text: formatDiffText(DATA, state, d, { targetEnemy: enemy }), day: state.war.day });
    }
  }

  function pickNotice(DATA, state, category, extra) {
    const list = (DATA.notices || []).filter(n => n.类别 === category && evalConditions(DATA, state, n.条件));
    const chosen = pickFresh(state, list);
    if (!chosen) return null;
    return renderText(DATA, state, chosen.文, extra);
  }

  // 监督者在战争期间出场的频率（规则表 overseer，2026-12-12：用户觉得杯战期间教会存在感过强）
  function overseerRules(DATA) {
    return (DATA.rules && DATA.rules.overseer) || {};
  }

  // 别处有组退场时，消息怎样传到你这里：按 overseer.fallNoticeChurchProb 走教会的退场通告，
  // 其余走「风声」（灵脉的搏动、街头的新闻、城里的动静），不经教会。没写风声时退回退场通告
  function fallNotice(DATA, state, enemy) {
    const extra = { fallenClass: enemy.servant.职阶, fallenMaster: enemyMasterLabel(enemy) };
    const p = overseerRules(DATA).fallNoticeChurchProb;
    const viaChurch = p == null || rngChance(state, p);
    return (viaChurch ? null : pickNotice(DATA, state, '风声', extra)) || pickNotice(DATA, state, '退场', extra);
  }

  // 同一局里尽量不重复：优先挑这一局还没出现过的条目（按 id），都出现过了才允许重复
  function pickFresh(state, list) {
    if (!list || !list.length) return null;
    if (!state.usedTextIds) state.usedTextIds = {};
    const used = state.usedTextIds;
    const fresh = list.filter(x => !(x && x.id && used[x.id]));
    const chosen = rngPick(state, fresh.length ? fresh : list);
    if (chosen && chosen.id) used[chosen.id] = true;
    return chosen;
  }

  // 只挑本局没用过的；都用过了就不出（补充性的场面句宁可不出，也不要同一局里逐字重复）
  function pickFreshOnly(state, list) {
    if (!list || !list.length) return null;
    if (!state.usedTextIds) state.usedTextIds = {};
    const fresh = list.filter(x => !(x && x.id && state.usedTextIds[x.id]));
    if (!fresh.length) return null;
    const chosen = rngPick(state, fresh);
    if (chosen && chosen.id) state.usedTextIds[chosen.id] = true;
    return chosen;
  }

  // ==================== 开战前置办（需求 14 F2、资财与健康接入 Z2） ====================
  // 召唤之后、第一天白天之前，用资财置办据点、装备（只给有「装备」特权的路线：魔术使、凡人）和道具，规则表 prep。
  // 界面显示、跑批 AI、引擎结算都走 getPrepOptions / confirmPrep，别在界面里另算一份
  function gearTier(DATA, state) {
    const G = (DATA || DEFAULT_DATA).rules.prep.gear;
    if (!state.war || !state.war.gear || !routePerks(DATA, state.master.route).装备) return null;
    return G.tiers[state.war.gear] || null;
  }
  // 各种据点落在哪（不掷骰）：老宅找城市里标了灵脉、能落脚的地点里灵脉最深的一处，没有就用规则表的 spot；
  // 住处取生活圈第一处，不在灵脉上；安全屋用规则表的 spot
  function prepBaseSpot(DATA, state, kind) {
    const cfg = DATA.rules.prep.bases[kind];
    const L = (state.city && state.city.地点) || {};
    if (kind === '老宅') {
      const marked = [...(L.生活圈 || []), ...(L.战场 || [])].filter(l => typeof l.灵脉 === 'number' && l.灵脉 > 0);
      const best = marked.reduce((a, l) => (!a || l.灵脉 > a.灵脉 ? l : a), null);
      if (best) return { 名: best.名, 类型: best.类型, 灵脉: locationLey(DATA, best) };
    } else if (kind === '住处' && L.生活圈 && L.生活圈[0]) {
      return { 名: L.生活圈[0].名, 类型: L.生活圈[0].类型, 灵脉: 0 };
    }
    return { 名: cfg.spot.名, 类型: cfg.spot.类型, 灵脉: cfg.spot.灵脉 || 0 };
  }
  function getPrepOptions(DATA, state) {
    DATA = DATA || DEFAULT_DATA;
    const P = DATA.rules.prep;
    const m = state.master;
    const wealth = m.wealth || 0;
    const bases = Object.keys(P.bases).map(kind => {
      const free = (P.bases[kind].freeOrigins || []).includes(m.origin);
      const cost = free ? 0 : P.bases[kind].cost;
      return { kind, cost, free, ok: wealth >= cost, spot: prepBaseSpot(DATA, state, kind) };
    });
    const gear = routePerks(DATA, m.route).装备
      ? Object.keys(P.gear.tiers).map(tier => ({ tier, cost: P.gear.tiers[tier].cost, ok: wealth >= P.gear.tiers[tier].cost }))
      : [];
    const items = (DATA.rules.items || []).map(it => ({ id: it.id, 名: it.名, cost: it.资财 }));
    const itemRoom = Math.max(0, ((DATA.rules.meta && DATA.rules.meta.maxItemsHeld) || 5) - (m.items || []).length);
    return { wealth, bases, gear, items, itemRoom };
  }
  // choice = { base, gear, items: [道具 id] }。没选的取不花钱的那一项；合计超过资财时抛错（界面按 getPrepOptions 算好合计，不会走到）
  function confirmPrep(state, choice, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'war_prep') throw new Error(`当前步骤不是 war_prep: ${state.step}`);
    const c = choice || {};
    const P = DATA.rules.prep;
    const m = state.master;
    const w = state.war;
    const opts = getPrepOptions(DATA, state);
    const b = opts.bases.find(x => x.kind === c.base) || opts.bases.find(x => x.cost === 0);
    const g = opts.gear.length ? (opts.gear.find(x => x.tier === c.gear) || opts.gear.find(x => x.cost === 0)) : null;
    const items = [...new Set(c.items || [])].map(id => (DATA.rules.items || []).find(it => it.id === id)).filter(Boolean).slice(0, opts.itemRoom);
    const total = b.cost + (g ? g.cost : 0) + items.reduce((s, it) => s + it.资财, 0);
    if (total > opts.wealth) throw new Error(`资财不够：要 ${total}，只有 ${opts.wealth}`);
    m.wealth = clamp(opts.wealth - total, 0, 100);
    w.base = { 名: b.spot.名, 类型: b.spot.类型, 灵脉: b.spot.灵脉, 种类: b.kind };
    w.territory = clamp(w.territory + (P.bases[b.kind].territoryBonus || 0), 0, 100);
    if (g) w.gear = g.tier;
    for (const it of items) m.items.push(it.id);
    const vein = w.base.灵脉 >= 2 ? '脚下的灵脉又深又稳' : '脚下有一道细细的灵脉流过';
    const parts = [];
    // 内容包 14-B 的据点描写（内容/据点置办.json）：同一种据点的几句轮着用，不掷骰；「家传」只给魔术嫡系家里现成的老宅
    const pool = (DATA.basePrepLines || []).filter(l => l.种类 === b.kind && !!l.家传 === !!(b.kind === '老宅' && b.free));
    const line = pool.length ? pickRotatingLine(state, pool) : null;
    if (line) parts.push(renderText(DATA, state, line.文, { vars: { 据点: w.base.名 } }));
    else if (b.kind === '老宅') parts.push(b.free ? `你回到家传的老宅「${w.base.名}」。祖辈布下的结界还在，${vein}。` : `你把据点设在「${w.base.名}」，${vein}。`);
    else if (b.kind === '安全屋') parts.push('你在城里租下几处互不相干的落脚点，每晚换一处住，行踪不容易被人摸清。');
    else parts.push(`你在「${w.base.名}」一带找了个普通的住处落脚。`);
    if (g) parts.push({ 简陋: '装备只能拿手头的家伙凑合。', 寻常: '你备齐了一套像样的装备。', 精良: '你托门路弄来一批精良的装备。' }[g.tier] || '');
    if (items.length) parts.push(`另外备下了：${items.map(it => it.名).join('、')}。`);
    pushLog(state, { type: 'war_day', action: '置办', text: parts.join('') + (total > 0 ? `（资财 −${total}）` : ''), day: w.day });
    recordKeyEvent(state, `据点：${w.base.名}`);
    state.step = 'war_day';
    return state;
  }
  // 跑批 AI 的置办：家里有现成老宅的直接住；其余在买得起的据点里加权随机（Caster、偏爱灵脉的路线、供魔吃紧时偏老宅，蛰伏打法偏安全屋），
  // 留一点余钱（prep.ai.reserve）；装备买得起的最好一档；剩下的钱够就带一件 prep.ai.item
  function aiPrepChoice(DATA, state, strategy) {
    const A = DATA.rules.prep.ai;
    const opts = getPrepOptions(DATA, state);
    let budget = Math.max(0, opts.wealth - A.reserve);
    const cands = opts.bases.filter(b => b.cost <= budget);
    const wantLey = state.servant.职阶 === 'Caster' || !!routePerks(DATA, state.master.route).偏爱灵脉 || rawSupplyGap(state, DATA) >= 1;
    const base = cands.find(b => b.free) || rngWeightedPick(state, cands, b => (A.baseWeight[b.kind] || 1)
      * (b.kind === '老宅' && wantLey ? A.leyWantMult : 1) * (b.kind === '安全屋' && strategy === 'lurk' ? A.lurkSafehouseMult : 1));
    budget -= base.cost;
    let gear;
    if (opts.gear.length) {
      const best = opts.gear.filter(x => x.cost <= budget).sort((x, y) => y.cost - x.cost)[0];
      gear = best.tier;
      budget -= best.cost;
    }
    const item = opts.items.find(x => x.id === A.item);
    return { base: base.kind, gear, items: item && opts.itemRoom > 0 && item.cost <= budget ? [item.id] : [] };
  }

  // ==================== 4. 战争白天与夜晚行动 ====================
  function getAvailableDayActions(state, DATA) {
    const acts = ['打探', '休养', '修筑工房', '拜访教会', '共度时光', '准备'];
    // 路线有「放出使魔」特权（魔术师、魔术使），或者魔术底子够、从者会召唤使役（这两条不属于路线）
    if (routePerks(DATA, state.master.route).放出使魔 || state.master.stats.魔术 >= 30 || hasMech(state.servant, '召唤使役')) {
      acts.push('放出使魔');
    }
    // 辅佐型从者（宝具不直接伤人）：「从者指导」强化御主；它们与有领袖气质的从者还能「斡旋」，靠交际与离间赢战争（方案 7.13）
    if (isSupportServant(state.servant)) acts.push('从者指导');
    if (isSupportServant(state.servant) || mechLevel(state.servant, '领袖气质') >= 2) acts.push('斡旋');
    return acts;
  }

  function getAvailableNightActions(state, DATA) {
    const w = state.war;
    if (w.moonRule === '只能守阵或蛰伏') return ['守阵', '蛰伏'];
    const acts = ['侦察', '袭击', '守阵', '结盟', '蛰伏'];
    if (hasMech(state.servant, '魔力掠夺') || (state.master.tendencies.禁忌 || 0) >= 4) {
      acts.push('狩猎');
    }
    if (w.workshopBuilt && canDrainLeyline(DATA, state)) acts.push('汲取地脉');
    // 追查异常：有事件线，或者已经察觉泡沫不对劲（崩解是隐藏属性，2026-12-12 晚；以前是崩解 >= 50 就出现）
    if ((w.storyline !== '无' && w.storylineStage) || w.bubbleNoticed) {
      acts.push('追查异常');
    }
    // 暗杀（方案 7.14）：Archer、Assassin 或气息遮断 2 级以上，且至少有一组摸清了落脚处、还没下过手
    if (canAssassinate(state.servant, DATA) && !w.bystanderMode && assassinTargets(state, DATA).length) {
      acts.push('暗杀');
    }
    return acts;
  }

  // 指令按钮的显隐（需求 12-C，用户 2026-12-09 定）：从者或本世路线先天做不到的指令直接不显示；
  // 本来能用、只是这一回合暂缺条件（情报、令咒、魔力、月下规则）的才显示并置灰，附一句原因。界面与验收都走这里，别在界面里另写一份
  const DAY_ACTIONS = ['打探', '休养', '修筑工房', '拜访教会', '共度时光', '准备', '放出使魔', '从者指导', '斡旋'];
  const NIGHT_ACTIONS = ['侦察', '袭击', '暗杀', '守阵', '结盟', '蛰伏', '狩猎', '汲取地脉', '追查异常'];
  // 白天行动没有「暂缺」一说：能用的都在 getAvailableDayActions 里，其余都是先天做不到
  function getDayActionStates(state, DATA) {
    const avail = getAvailableDayActions(state, DATA);
    return DAY_ACTIONS.filter(a => avail.includes(a)).map(act => ({ act, ok: true, reason: '', spend: daySpendInfo(DATA, state, act) }));
  }
  // 花钱挂在白天行动上（资财与健康接入 Z1，规则表 dayActions.spend）：这次行动能花多少、够不够；没有这个选项时返回 null。
  // 界面显示花费、跑批 AI 决定花不花、引擎扣钱，都用这一个函数
  function daySpendInfo(DATA, state, act) {
    const sp = ((((DATA || DEFAULT_DATA).rules.dayActions) || {}).spend || {})[act];
    if (!sp || !state || !state.master || typeof sp.cost !== 'number') return null;
    let cost = sp.cost;
    if (act === '拜访教会' && state.master.origin === '圣堂教会' && sp.churchOriginCostMult != null) cost = Math.round(cost * sp.churchOriginCostMult);
    return { cost, ok: (state.master.wealth || 0) >= cost };
  }
  // 夜晚行动的先天资格（与 getAvailableNightActions 的条件同源，只是不看当夜的情报与月下规则）
  function nightActionEligible(state, act, DATA) {
    const w = state.war;
    if (act === '狩猎') return !!hasMech(state.servant, '魔力掠夺') || (state.master.tendencies.禁忌 || 0) >= 4;
    if (act === '追查异常') return (w.storyline !== '无' && !!w.storylineStage) || !!w.bubbleNoticed;
    if (act === '暗杀') return canAssassinate(state.servant, DATA) && !w.bystanderMode;
    if (act === '汲取地脉') return canDrainLeyline(DATA, state);
    return true;
  }
  function assassinLockReason(state, DATA) {
    const w = state.war;
    const minIntel = (DATA || DEFAULT_DATA).rules.skillTactics.playerAssassin.targetMinIntelLevel;
    const open = w.enemies.filter(e => e.alive && !e.masterDead && e.id !== w.allyId && !e.playerAssassTried);
    if (!open.length) return '能下手的都已经试过了';
    if (open.some(e => getIntelLevel(e.intelToEnemy) >= minIntel && w.moonRule === '指定两组强制休战' && w.moonTruceEnemyId === e.id)) return '受月下规则限制';
    return '需先摸清对方的落脚处';
  }
  function getNightActionStates(state, DATA) {
    const w = state.war;
    const avail = getAvailableNightActions(state, DATA);
    const out = [];
    for (const act of NIGHT_ACTIONS) {
      if (!nightActionEligible(state, act, DATA)) continue;
      if (avail.includes(act)) { out.push({ act, ok: true, reason: '' }); continue; }
      const reason = w.moonRule === '只能守阵或蛰伏' ? '受月下规则限制'
        : (act === '暗杀' ? assassinLockReason(state, DATA) : (act === '汲取地脉' && !w.workshopBuilt ? '要先修筑工房' : '今夜用不上'));
      out.push({ act, ok: false, reason });
    }
    return out;
  }
  // 交锋里的「解放宝具」：没有可主动解放的宝具（全是常驻）时不显示；有但当夜禁用宝具时置灰
  function hasReleasableNp(servant) {
    return releasableNpIndices(servant).length > 0;
  }
  // 御主手段的实际耗魔：有「魔眼专精」特权的路线（魔眼使）用本世觉醒的魔眼时省魔（与 resolveMasterMethod 同一处算）
  function masterMethodManaCost(master, cfg, DATA) {
    const innate = parseInnate(master.innate);
    const per = (DATA || DEFAULT_DATA).rules.innateAbilities.effects.魔眼.manaDiscountPerExtraLevel;
    if (routePerks(DATA, master.route).魔眼专精 && innate.type.startsWith('魔眼')) return Math.max(0, cfg.mana - per * (innate.level - 1));
    return cfg.mana;
  }
  // 某条路线的手段表（规则表 routes.<路线>.手段）；没有这条路线时按凡人（DEFAULT_ROUTE）算。
  // spec 是这一世的专精（需求 14 F4-b，master.specialization）：只在它的路线就是这条路线时合并——
  //   先按「替换手段」把同名的换掉（位置不变），再把「追加手段」接在后面；手段条目在这条路线的 手段 或 专精手段 里找，
  //   找不到的名字跳过（内容改过、旧存档里的专精不报错）。敌方御主没有专精，只用基础手段
  function routeMethodList(DATA, route, spec) {
    const routes = (DATA || DEFAULT_DATA).rules.routes;
    const rc = routes[route] || routes[DEFAULT_ROUTE];
    const base = rc.手段 || [];
    if (!spec || spec.路线 !== route) return base;
    const pool = [...base, ...(rc.专精手段 || [])];
    const byName = n => pool.find(md => md.名 === n);
    const rep = spec.替换手段 || {};
    const out = [];
    const push = md => { if (md && !out.some(x => x.名 === md.名)) out.push(md); };
    for (const md of base) push((rep[md.名] && byName(rep[md.名])) || md);
    for (const n of spec.追加手段 || []) push(byName(n));
    return out;
  }
  // 某条路线在这一世能用的手段：魔眼使只有本世觉醒的那一只魔眼；有专精时按专精合并（路线选择页与交锋共用）。
  // 返回 { id, stat, mana, requiresInnate, needSeal, cfg }，cfg 是规则表里的原条目；DATA 省略时退回默认数据
  function routeMethods(master, route, DATA) {
    const innateType = parseInnate(master.innate).type;
    return routeMethodList(DATA, route, master.specialization)
      .filter(md => !md.需异能 || md.需异能 === innateType)
      .map(md => ({ id: md.名, stat: md.属性, mana: md.耗魔, requiresInnate: md.需异能, needSeal: !!md.需令咒, cfg: md }));
  }
  // 御主手段的显隐：先天用不了的不列；魔力或令咒不够时置灰
  function getMasterMethodStates(state, DATA) {
    const m = state.master;
    return routeMethods(m, m.route, DATA).map(md => {
      const cost = masterMethodManaCost(m, md, DATA);
      const lackSeal = md.needSeal && m.commandSeals <= 0;
      const lackRetreat = isEscapeMethod(md) && !!state.combat && (state.combat.isFinalNight || duelForbidsRetreat(DATA || DEFAULT_DATA, state.combat));
      const lackMana = m.mana < cost;
      return { id: md.id, stat: md.stat, cost, ok: !lackSeal && !lackMana && !lackRetreat, reason: lackSeal ? '需令咒' : (lackMana ? '魔力不足' : (lackRetreat ? '这一战退不得' : '')) };
    });
  }

  function chooseDayAction(state, action, options, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'war_day') throw new Error(`当前步骤不是 war_day: ${state.step}`);
    const opt = options || {};
    const w = state.war;

    // 旁观者模式直接快进到终夜
    if (w.bystanderMode) {
      return finishNightAndDawn(DATA, state);
    }

    // 检查命令冲突（苦差）
    if (!opt.skipConflict && (action === '修筑工房' || action === '准备') && servantWouldProtest(DATA, state, '苦差')) {
      return triggerCommandConflict(DATA, state, '苦差', { phase: 'day', action, options: opt });
    }

    w.timeOfDay = '白天';
    w.currentAction = action;
    const m = state.master;
    const target = getTargetEnemy(state, opt.targetId);
    const rules = DATA.rules;
    // 花钱（Z1）：开关打开、钱也够时先扣钱，下面各行动按 paid 加成
    const spendInfo = opt.spend ? daySpendInfo(DATA, state, action) : null;
    const paid = !!(spendInfo && spendInfo.ok);
    const spendCfg = paid ? rules.dayActions.spend[action] : null;
    if (paid) m.wealth = clamp(m.wealth - spendInfo.cost, 0, 100);

    if (action === '打探') {
      const base = Math.round((18 + Math.floor(m.stats.学识 * 0.15) + Math.floor(m.stats.人脉 * 0.1)) * dayActionMult(state, DATA));
      if (target) gainIntelOnEnemy(DATA, state, target, paid ? Math.round(base * spendCfg.intelMult) : base);
      // 分身额外打探
      const clones = mechLevel(state.servant, '分身');
      const clCfg = rules.mechanisms.分身;
      if (clones >= clCfg.extraScoutMinLevel) {
        const extraN = Math.min(clCfg.extraScoutTargetsMax, Math.floor(clones / clCfg.extraScoutLevelsPerTarget));
        const others = rngShuffle(state, w.enemies.filter(e => e.alive && (!target || e.id !== target.id))).slice(0, extraN);
        for (const oe of others) gainIntelOnEnemy(DATA, state, oe, Math.round(base * clCfg.extraScoutIntelRatio));
      }
      pushLog(state, { type: 'war_day', action, text: paid
        ? `你拿出一笔钱，托几个消息灵通的人四处打听${target ? `，关于${enemyServantLabel(target)}组的线索来得又快又多` : ''}。`
        : `你在城中打探动静${target ? `，收集到了关于${enemyServantLabel(target)}组的线索` : ''}。`, day: w.day });
    } else if (action === '休养') {
      const rc = rules.manaAndRecovery.rest;
      addMasterHealth(DATA, state, rc.masterHealth + (paid ? spendCfg.masterHealth : 0));
      w.servantHp = clamp(w.servantHp + Math.round(rc.servantHp * dayActionMult(state, DATA)), 0, rules.meta.servantHpMax);
      if (paid) pushLog(state, { type: 'war_day', action, text: `你去了一家不问来历的私人诊所，伤口被处理得干干净净。`, day: w.day });
      m.mana = clamp(m.mana + Math.floor(getManaMax(DATA, state) * rc.manaRatio), 0, getManaMax(DATA, state));
      pushLog(state, { type: 'war_day', action, text: `你们暂避锋芒、休养生息，恢复了体力与魔力。`, day: w.day });
    } else if (action === '修筑工房') {
      // 倍率：路线的「工房倍率」特权（魔术师 1.5）和 Caster 按职阶的倍率取高的，不叠加（需求 14 F4，dayActions.workshop）
      const WS = rules.dayActions.workshop;
      let mult = Math.max(routePerks(DATA, m.route).工房倍率 || 1, state.servant.职阶 === 'Caster' ? WS.casterMult : 1);
      const tc = mechLevel(state.servant, '阵地作成');
      if (tc > 0) mult = Math.min(rules.mechanisms.阵地作成.maxCombinedMult, mult * (1 + rules.mechanisms.阵地作成.workshopMultPerLevel * tc));
      // 据点在灵脉上，工房修得更快（leyline.workshopMultPerLevel × 灵脉）
      const leyMult = 1 + rules.leyline.workshopMultPerLevel * (playerBase(state).灵脉 || 0);
      const gain = Math.round(WS.baseGain * mult * dayActionMult(state, DATA) * (paid ? spendCfg.territoryMult : 1) * leyMult);
      w.workshopBuilt = true; // 本局修筑过工房：汲取地脉的前提之一
      if (paid) pushLog(state, { type: 'war_day', action, text: `你花钱买齐了宝石、银粉和礼装材料，结界加固得格外顺手。`, day: w.day });
      w.territory = clamp(w.territory + gain, 0, 100);
      pushLog(state, { type: 'war_day', action, text: `你与${state.servant.名}加固了据点结界，阵地稳固至 ${w.territory}。`, day: w.day });
    } else if (action === '拜访教会') {
      const bonus = (m.origin === '圣堂教会' ? 12 : 0) + (w.churchIntelBonus || 0);
      if (target) gainIntelOnEnemy(DATA, state, target, Math.round((14 + bonus) * dayActionMult(state, DATA)));
      if (m.origin === '圣堂教会') m.wealth = clamp(m.wealth + 5, 0, 100);
      const ruleNotice = pickNotice(DATA, state, '规则');
      pushLog(state, { type: 'war_day', action, text: ruleNotice || `你拜访了圣堂教会，与监督者${w.overseer.name}交换了战局情报。`, day: w.day });
      // 教会出身的御主听得到私下的话；其余人听到的是监督者的买卖
      const ovSay = overseerLine(DATA, state, m.origin === '圣堂教会' ? '私下' : '交易');
      if (ovSay) pushLog(state, { type: 'war_day', action, text: ovSay, day: w.day });
      // 捐献（Z1）：监督者的买卖从此有了实际交易
      if (paid) {
        w.exposure = clamp(w.exposure + spendCfg.exposure, 0, 100);
        pushLog(state, { type: 'war_day', action, text: `你给教会留下了一笔捐款。${w.overseer.name}收下后，替你压下了几处目击的说法。`, day: w.day });
      }
    } else if (action === '共度时光') {
      const delta = rngInt(state, 3, 6);
      changeTrust(DATA, state, delta);
      const slots = w.trust >= 30 ? ['共度·饮食', '共度·往事', '共度·消遣'] : ['共度·饮食', '共度·消遣'];
      const slot = rngPick(state, slots);
      const diff = pickServantDiff(DATA, state, slot);
      if (diff) {
        pushLog(state, { type: 'servant_diff', slot, text: formatDiffText(DATA, state, diff), deep: !!diff.深入, day: w.day });
        if (Array.isArray(diff.效果) && diff.效果.length) applyEffects(DATA, state, diff.效果);
      } else {
        pushLog(state, { type: 'war_day', action, text: `你与${state.servant.名}度过了一段短暂的日常时光，彼此的信任加深了。`, day: w.day });
      }
    } else if (action === '准备') {
      const items = rules.items || [];
      let item = opt.itemId ? items.find(i => i.id === opt.itemId) : null;
      if (!item) {
        const affordable = items.filter(i => m.wealth >= i.资财);
        item = rngPick(state, affordable);
      }
      if (item && m.wealth >= item.资财 && m.items.length < (rules.meta.maxItemsHeld || 5)) {
        m.wealth -= item.资财;
        m.items.push(item.id);
        pushLog(state, { type: 'war_day', action, text: `你购置了「${item.名}」，为夜战做好准备。`, day: w.day });
      } else {
        pushLog(state, { type: 'war_day', action, text: `你清点了手头的物资与退路，但没有添置新道具。`, day: w.day });
      }
    } else if (action === '从者指导') {
      // 强化御主线：从者把本事拆开教给御主（主能力 +3，御主手段等级 +1，最多 3 级：成功率 +8% × 级、效果 ×(1 + 0.15 × 级)）
      // 主能力取这条路线（按专精合并后）的第一种手段的属性；不按本世魔眼筛，魔眼使照旧取第一只魔眼的属性
      const stat = (routeMethodList(DATA, m.route, m.specialization)[0] || {}).属性 || '心志';
      const cap = stat === '魔术' ? getMagicCap(DATA, m.circuit) : 100;
      m.stats[stat] = clamp((m.stats[stat] || 0) + 3, 0, cap);
      w.masterBoost = Math.min(3, (w.masterBoost || 0) + 1);
      changeTrust(DATA, state, 2);
      const tutor = pickServantDiff(DATA, state, '共度·往事');
      if (tutor) pushLog(state, { type: 'servant_diff', slot: '共度·往事', text: formatDiffText(DATA, state, tutor), day: w.day });
      pushLog(state, { type: 'war_day', action, text: `${state.servant.名}把自己的本事拆开讲给你听，你的${stat}有了长进（御主手段 ${w.masterBoost} 级）。`, day: w.day });
    } else if (action === '斡旋') {
      // 交际线：说动目标组今晚去找另一组的麻烦，并与你休战两夜；失败则被对方摸清来意
      if (target) {
        const rel = getRelationBetween(DATA, state.servant.链接, target.servant.链接);
        // 挑谁去碰：目标与之有宿怨（关系表里是死斗，或宿敌、仇敌）的最好挑，其次性格相冲的；挚友、主从、亲族、恋人一类（犹豫）基本说不动
        // 挚友（关系表写了挚友的一对）挑拨不动，直接不挑（需求 11 第 3.3 节）
        const others = w.enemies.filter(e => e.alive && e.id !== target.id && e.id !== w.allyId && !areFateFriends(DATA, target.servant, e.servant));
        const bond = e => { const r = getRelationBetween(DATA, target.servant.链接, e.servant.链接); return r ? r.rel : null; };
        const grudge = e => { const r = bond(e); return !!r && (r.对决 === '死斗' || r.关系 === '宿敌' || r.关系 === '仇敌'); };
        const friend = e => { const r = bond(e); return !!r && r.对决 === '犹豫'; };
        const rival = others.length ? rngWeightedPick(state, others, e => (1 + (e.exposure || 0) + (grudge(e) ? 60 : 0) + (tagClash(target.servant, e.servant) ? 20 : 0)) * (friend(e) ? 0.2 : 1)) : null;
        let prob = 0.3 + m.stats.人脉 * 0.004 + mechLevel(state.servant, '领袖气质') * rules.mechanisms.领袖气质.allianceBonusPerLevel + mechLevel(state.servant, '情报战') * 0.05 + (w.allianceBonus || 0) - 0.1 * (target.grudge || 0);
        // 掌握的情报越多越好说服：两组的情报等级每级 +4%
        if (rival) prob += 0.04 * (getIntelLevel(target.intelToEnemy) + getIntelLevel(rival.intelToEnemy));
        if (rival && grudge(rival)) prob += 0.2;
        else if (rival && tagClash(target.servant, rival.servant)) prob += 0.1;
        if (rival && friend(rival)) prob -= 0.25;
        // 被执着的一对本来就会打，挑它们是顺水推舟
        if (rival && (obsessionOf(DATA, target.servant, rival.servant) || obsessionOf(DATA, rival.servant, target.servant))) prob += 0.1;
        prob += knotNegotiateBonus(DATA, target);
        const drm = duelRule(DATA, rel ? rel.rel.对决 : '普通');
        if (drm.allianceMult != null) prob *= drm.allianceMult;
        if (target.tactic === '疯狂') prob *= 0.5;
        if (rival && rngChance(state, clamp(prob, 0, 0.9))) {
          w.incitedPair = [target.id, rival.id];
          w.truces[target.id] = 2;
          w.diplomacy = (w.diplomacy || 0) + 1;
          gainIntelOnEnemy(DATA, state, target, 15);
          gainIntelOnEnemy(DATA, state, rival, 10);
          pushLog(state, { type: 'war_day', action, text: `${state.servant.名}替你把话说到了点子上：${enemyMasterLabel(target)}相信${enemyServantLabel(rival)}组才是眼下最大的威胁，今晚两组多半要撞上；这两夜对方也不会来找你的麻烦。`, day: w.day });
          recordKeyEvent(state, `斡旋：让 ${enemyServantLabel(target)} 组去找 ${enemyServantLabel(rival)} 组`);
        } else {
          gainIntelOnPlayer(DATA, state, target, 15);
          w.exposure = clamp(w.exposure + 5, 0, 100);
          pushLog(state, { type: 'war_day', action, text: `${enemyMasterLabel(target)}没有上钩，反倒把你们的来意摸清了几分。`, day: w.day });
        }
      } else {
        pushLog(state, { type: 'war_day', action, text: `城里暂时找不到能说动的对象。`, day: w.day });
      }
    } else if (action === '放出使魔') {
      const count = 1 + mechLevel(state.servant, '召唤使役') * rules.mechanisms.召唤使役.extraWatchPerLevel;
      const targets = [];
      if (target) targets.push(target);
      const others = w.enemies.filter(e => e.alive && !e.watched && (!target || e.id !== target.id));
      while (targets.length < count && others.length) targets.push(others.shift());
      for (const t of targets) {
        t.watched = true;
        gainIntelOnEnemy(DATA, state, t, Math.round(12 * dayActionMult(state, DATA)));
      }
      pushLog(state, { type: 'war_day', action, text: `你放出的使魔散入街巷，开始监视 ${targets.length} 处敌方动向。`, day: w.day });
    }

    // 抽白天事件（优先后续 -> 事件线/崩解/人物/城市/白天行动）
    const ev = drawWarEvent(DATA, state, '白天', action, target);
    if (ev) {
      state.step = 'war_event';
      prepareEventForPlayer(DATA, state, ev, { stage: '战争', timeOfDay: '白天', action, targetEnemy: target, source: 'war_day' });
      return state;
    }

    w.timeOfDay = '夜晚';
    state.step = 'war_night';
    return state;
  }

  function triggerCommandConflict(DATA, state, conflictType, pending, ctx) {
    // ctx.targetEnemy：宿缘冲突时是它执着的那一组，关系层的「命令冲突（宿缘）」据此挑
    const diff = pickServantDiff(DATA, state, '命令冲突', { conflict: conflictType, ctx });
    const text = diff
      ? formatDiffText(DATA, state, diff, ctx)
      : `${state.servant.名}对你的决定露出了明显的不满。`;
    // 冲突弹窗和日志都按这条差分的表情放头像（需求 15 第 3.3 节）
    const emo = diff ? diffEmotion(diff, '命令冲突', state.servant) : null;
    state.pendingConflict = { conflictType, pending, text, emo, no: emo ? (state.servant.图鉴id || null) : null };
    state.step = 'command_conflict';
    pushLog(state, { type: 'conflict', conflict: conflictType, text, day: state.war.day, ...(emo ? { emoSlot: '命令冲突', emo } : {}) });
    return state;
  }

  function resolveCommandConflict(state, decision, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'command_conflict' || !state.pendingConflict) {
      throw new Error(`当前步骤不是 command_conflict: ${state.step}`);
    }
    const { pending } = state.pendingConflict;
    state.pendingConflict = null;

    if (decision === 'withdraw') {
      state.step = pending.phase === 'day' ? 'war_day' : 'war_night';
      changeTrust(DATA, state, 3);
      pushLog(state, { type: 'conflict_resolve', text: `你听从了${state.servant.名}的意见，收回了先前的命令。`, day: state.war.day });
      return state;
    }
    if (decision === 'seal' && state.master.commandSeals > 0) {
      state.master.commandSeals -= 1;
      const pen = (state.servant.性格标签 || []).includes('自由') ? -15 : -10;
      changeTrust(DATA, state, pen);
      const d = pickServantDiff(DATA, state, '令咒强制之后');
      if (d) pushLog(state, { type: 'servant_diff', slot: '令咒强制之后', text: formatDiffText(DATA, state, d), day: state.war.day });
      if (state.master.commandSeals === 0) sayServantOnce(DATA, state, '令咒用尽', '令咒用尽');
    } else {
      // persist
      changeTrust(DATA, state, -rngInt(state, 5, 10));
    }

    const nextOpts = { ...(pending.options || {}), skipConflict: true };
    if (pending.phase === 'day') {
      state.step = 'war_day';
      return chooseDayAction(state, pending.action, nextOpts, DATA);
    }
    state.step = 'war_night';
    return chooseNightAction(state, pending.action, nextOpts, DATA);
  }

  function drawWarEvent(DATA, state, timeOfDay, action, target) {
    const idx = getIndex(DATA);
    const w = state.war;
    const ctx = { stage: '战争', timeOfDay, action, targetEnemy: target };

    // 1. 后续事件
    const rem = [];
    let followupHit = null;
    for (const fid of state.pendingFollowups) {
      const fev = idx.eventById[fid];
      if (!followupHit && fev && fev.阶段 === '战争' && !state.seenEventIds[fid] && evalConditions(DATA, state, fev.条件, ctx)) {
        followupHit = fev;
      } else {
        rem.push(fid);
      }
    }
    state.pendingFollowups = rem;
    if (followupHit) return followupHit;

    // 2. 事件线专属事件（优先按当前线阶段抽一条未看过的）
    if (w.storyline !== '无' && w.storylineStage) {
      const linePool = w.storyline === '黑圣杯' ? DATA.warBlackGrailEvents
        : w.storyline === '依代' ? DATA.lineVesselEvents
        : w.storyline === '域外' ? DATA.lineOuterEvents
        : w.storyline === '月下频道' ? DATA.lineMoonEvents : [];
      const lineCands = (linePool || []).filter(e => !state.seenEventIds[e.id] && evalConditions(DATA, state, e.条件, ctx));
      if (lineCands.length && (action === '追查异常' || rngChance(state, 0.45))) {
        return rngPick(state, lineCands);
      }
    }

    // 3. 泡沫的征兆。泡沫崩解是隐藏属性（2026-12-12 晚，用户：像黑泥一样，只在特别情况下让人意识到）：
    //    崩解到 collapse.signMin 才可能露面；还没察觉时越过这条线，下一个事件必出征兆，之后每次按 signProb，一局最多 signMax 次。
    //    别的池子里带「崩解」条件的事件也算征兆，过同一道闸
    const signOpen = bubbleSignOpen(DATA, w);
    if (signOpen && (!w.bubbleNoticed || rngChance(state, DATA.rules.collapse.signProb))) {
      const cCands = (DATA.warCollapseEvents || []).filter(e => !state.seenEventIds[e.id] && evalConditions(DATA, state, e.条件, ctx));
      if (cCands.length) return markBubbleSign(w, rngPick(state, cCands));
    }
    const signGate = e => signOpen || !isBubbleSignEvent(e);

    // 4. 人物入战 / 同盟事件
    if (rngChance(state, 0.22)) {
      const extraPool = [...(DATA.warCharEvents || []), ...(w.allyId ? (DATA.warAllyEvents || []) : [])];
      const eCands = extraPool.filter(e => !state.seenEventIds[e.id] && signGate(e) && evalConditions(DATA, state, e.条件, ctx));
      if (eCands.length) return markBubbleSign(w, rngPick(state, eCands));
    }

    // 5. 常规白天/夜晚/城市事件
    const primaryPool = timeOfDay === '白天'
      ? [...(DATA.warDayEvents || []), ...(DATA.warCityEvents || [])]
      : (DATA.warNightEvents || []);
    const pCands = primaryPool.filter(e => !state.seenEventIds[e.id] && signGate(e) && evalConditions(DATA, state, e.条件, ctx));
    if (pCands.length && rngChance(state, 0.65)) {
      return markBubbleSign(w, rngPick(state, pCands));
    }
    return null;
  }

  // 泡沫的征兆（2026-12-12 晚）：战争-崩解.json 的事件，以及条件里看「崩解」的事件
  function isBubbleSignEvent(e) {
    return (e.条件 || []).some(c => typeof c === 'string' && /崩解\s*(>=|<=|!=|>|<|=)/.test(c));
  }
  function bubbleSignOpen(DATA, w) {
    const cs = DATA.rules.collapse;
    return w.collapse >= cs.signMin && (w.bubbleSigns || 0) < cs.signMax;
  }
  // 抽中的事件若是征兆：记一次，并算你已经察觉泡沫不对劲（之后才能「追查异常」去修补）
  function markBubbleSign(w, ev) {
    if (ev && ((ev.id || '').startsWith('战-崩-') || isBubbleSignEvent(ev))) {
      w.bubbleSigns = (w.bubbleSigns || 0) + 1;
      w.bubbleNoticed = true;
    }
    return ev;
  }

  // 夜间行动本体已经结算、没有进入交锋时，再抽本夜的夜晚事件；没抽中就直接进黎明
  function finishNightWithEvent(DATA, state, action, target) {
    const ev = drawWarEvent(DATA, state, '夜晚', action, target && target.alive ? target : null);
    if (ev) {
      state.step = 'war_event';
      prepareEventForPlayer(DATA, state, ev, { stage: '战争', timeOfDay: '夜晚', action, targetEnemy: target && target.alive ? target : null, source: 'war_night' });
      return state;
    }
    return finishNightAndDawn(DATA, state);
  }

  function chooseNightAction(state, action, options, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'war_night') throw new Error(`当前步骤不是 war_night: ${state.step}`);
    const opt = options || {};
    const w = state.war;
    const m = state.master;

    // 若已全部敌组退场或抵达最后一夜 -> 进入终夜决战
    const aliveEnemies = w.enemies.filter(e => e.alive);
    if (w.day >= warDays(DATA) || aliveEnemies.length === 0) {
      return enterFinalNight(DATA, state);
    }

    // 强制规则限制
    if (w.moonRule === '只能守阵或蛰伏' && action !== '守阵' && action !== '蛰伏') {
      action = '守阵';
    }

    const target = getTargetEnemy(state, opt.targetId);

    // 黑圣杯揭露之夜：黑影出来猎杀落单的组。盯上你时，今晚的行动被它打断（细则 8.3）
    if (w.storyline === '黑圣杯' && w.storylineStage === '揭露' && !w.blackShadowAppeared) {
      w.blackShadowAppeared = true;
      if (blackShadowTargetsPlayer(state)) {
        w.timeOfDay = '夜晚';
        const shadowLoc = rngPick(state, (state.city && state.city.地点 && state.city.地点.战场) || [{ 名: '旧街区', 类型: '都市' }]);
        w.currentLocation = shadowLoc.名;
        w.currentLocationType = shadowLoc.类型;
        pushLog(state, { type: 'storyline', text: w.forewarned
          ? `你早有预感——${shadowLoc.名}的路灯一盏盏熄灭时，你已先一步拦在了那团没有面孔的黑影前面。`
          : `${shadowLoc.名}的路灯一盏盏熄灭，一团没有面孔的黑影贴着地面朝你们涌来！`, deep: true, day: w.day });
        return startCombat(DATA, state, buildBlackShadow(DATA, state), { isBoss: true, initiator: w.forewarned ? 'player' : 'enemy', location: shadowLoc.名, locationType: shadowLoc.类型 });
      }
      blackShadowDevour(DATA, state);
    }

    // 冲突检测
    if (!opt.skipConflict) {
      let ctype = null;
      let cctx = null;
      // 宿缘（需求 11 第 3.2 节）：它执着的对象已经现身，你却要它去侦察、袭击、暗杀别的组，或跟别的组结盟
      const obsTarget = playerObsessionTarget(DATA, state);
      if (obsTarget && ['侦察', '袭击', '暗杀', '结盟'].includes(action) && (!target || target.id !== obsTarget.id)) {
        ctype = '宿缘';
        cctx = { targetEnemy: obsTarget };
      }
      else if (action === '狩猎') ctype = '狩猎';
      else if (action === '结盟') ctype = '结盟';
      else if (action === '蛰伏' && (w.consecutiveLurks >= 1 || rngChance(state, 0.4))) ctype = '蛰伏';
      else if (action === '袭击' && target && getIntelLevel(target.intelToEnemy) < 2) ctype = '正面硬拼';
      else if (action === '暗杀') ctype = '偷袭'; // 骑士道一类的从者不肯背后下手
      if (ctype && servantWouldProtest(DATA, state, ctype)) {
        return triggerCommandConflict(DATA, state, ctype, { phase: 'night', action, options: opt }, cctx);
      }
    }

    w.timeOfDay = '夜晚';
    w.currentAction = action;
    w.cloakActiveTonight = false;

    // 道具：隐匿斗篷自动或显式激活
    if (opt.useCloak && m.items.includes('item-cloak')) {
      m.items.splice(m.items.indexOf('item-cloak'), 1);
      w.cloakActiveTonight = true;
    }

    if (action === '蛰伏') w.consecutiveLurks += 1;
    else w.consecutiveLurks = 0;
    w.lastNightAction = action; // 暗杀判定看你今晚在哪、在做什么（方案 7.14）

    // 选战场地点
    const battleLoc = rngPick(state, (state.city && state.city.地点 && state.city.地点.战场) || [{ 名: '港湾仓库', 类型: '海岸' }]);
    w.currentLocation = battleLoc.名;
    w.currentLocationType = battleLoc.类型;

    // 无主从者寻仇（需求 15 第 3.4 节）：御主死在你手上、靠单独行动留场的从者，每夜大概率找上门；排在执着追索之前
    const revenger = pickRevengeChaser(DATA, state, action, target);
    if (revenger) return startRevengePursuit(DATA, state, revenger, action);

    // 盟友背刺（需求 14 第 5.4 节）：排在寻仇之后、执着追索之前
    const betrayer = pickBetrayer(DATA, state, action, target);
    if (betrayer) return startBetrayal(DATA, state, betrayer, action);

    // 宿缘追索（需求 11 第 3.2 节）：执着于你的从者的敌组察觉它现身后，每夜六成不管你做什么都会找上门
    const chaser = pickFateChaser(DATA, state, action, target);
    if (chaser) return startFatePursuit(DATA, state, chaser, action);

    // 夜晚事件放在行动本体结算之后抽（方案 7.2：夜晚行动 → 夜晚遭遇或交锋 → 黎明）。
    // 以前是先抽事件、抽中就直接天亮，行动本身（情报、蛰伏恢复、结盟谈判、追查异常等）会被整个跳过。
    const finishNight = () => finishNightWithEvent(DATA, state, action, target);

    if (action === '侦察') {
      // 机动与侦察（吐槽对照高性价比包，用户 12-09 同意）：机动每级情报收获 +10%、撞上对手 −5%；Rider 再各 +15% / −5%（细则 10.10）
      const mob = mechLevel(state.servant, '机动');
      const rider = state.servant.职阶 === 'Rider';
      const SC = DATA.rules.nightActions.侦察;
      if (target) gainIntelOnEnemy(DATA, state, target, Math.round(SC.intelGain * (1 + SC.mobilityIntelPerLevel * mob + (rider ? SC.riderIntelBonus : 0))));
      const stealth = mechLevel(state.servant, '气息遮断') * DATA.rules.mechanisms.气息遮断.stealthPerLevel + (w.cloakActiveTonight ? SC.cloakStealth : 0);
      const encounterProb = clamp(SC.encounterBase - stealth - SC.mobilityEncounterPerLevel * mob - (rider ? SC.riderEncounterReduce : 0), SC.encounterMin, SC.encounterMax);
      if (target && rngChance(state, encounterProb)) {
        pushLog(state, { type: 'war_night', action, text: `夜色侦察途中，你在${w.currentLocation}与${enemyServantLabel(target)}组正面撞见！`, day: w.day });
        return startCombat(DATA, state, target, { initiator: 'player', location: w.currentLocation, locationType: w.currentLocationType });
      }
      pushLog(state, { type: 'war_night', action, text: (mob >= 2 || rider)
        ? `${state.servant.名}脚程快，你们在${w.currentLocation}一带兜了一大圈，把对方的动向摸得更清楚，安然撤回。`
        : `你借着夜色勘察了${w.currentLocation}，安然撤回。`, day: w.day });
      return finishNight();
    }

    if (action === '袭击') {
      const expAdd = Math.round(10 * (w.cloakActiveTonight ? 0.5 : 1));
      w.exposure = clamp(w.exposure + expAdd, 0, 100);
      if (target && !(w.moonRule === '指定两组强制休战' && w.moonTruceEnemyId === target.id)) {
        if (target.id === w.allyId) w.allyId = null; // 背叛盟友
        // 人已经到了敌方据点：之后的日志与事件按这个地点写
        if (target.baseLocation) {
          w.currentLocation = target.baseLocation;
          if (target.baseLocationType) w.currentLocationType = target.baseLocationType;
        }
        pushLog(state, { type: 'war_night', action, text: `你率领${state.servant.名}夜袭${enemyServantLabel(target)}组的据点「${target.baseLocation}」！`, day: w.day });
        // 直接打上它执着的那一组：信赖 +3，本场战力 +6（与死斗的 +10 叠加）
        const obsHit = !!(w.fateSeen && w.fateSeen[target.id]) && !!obsessionOf(DATA, state.servant, target.servant);
        if (obsHit) changeTrust(DATA, state, 3);
        return startCombat(DATA, state, target, {
          initiator: 'player',
          enemyDefendingBase: true,
          location: target.baseLocation,
          locationType: target.baseLocationType,
          playerFateBonus: obsHit ? FATE_RAID_POWER : 0,
        });
      }
      pushLog(state, { type: 'war_night', action, text: `今夜无法向目标发动袭击，你只得返回据点。`, day: w.day });
      return finishNight();
    }

    if (action === '暗杀') {
      // 选中的目标能下手就用它，否则挑情报最多的一组
      const cands = assassinTargets(state, DATA);
      const t = (target && cands.includes(target)) ? target : cands.sort((a, b) => b.intelToEnemy - a.intelToEnemy)[0];
      if (!t || !canAssassinate(state.servant, DATA)) {
        pushLog(state, { type: 'war_night', action, text: `今夜没有摸清落脚处的目标，你只得作罢。`, day: w.day });
        return finishNight();
      }
      pushLog(state, { type: 'war_night', action, text: isSniper(state.servant, DATA)
        ? `你与${state.servant.名}趁夜找了个能望见${enemyMasterLabel(t)}落脚处的高处。`
        : `你让${state.servant.名}趁夜摸向${enemyMasterLabel(t)}的落脚处「${t.baseLocation || '据点'}」。`, day: w.day });
      if (resolvePlayerAssassination(DATA, state, t) === 'combat') return state;
      return finishNight();
    }

    if (action === '守阵') {
      // 按暴露值决定是否被敌组找上门
      // 据点在灵脉上更容易被找上门（leyline.raidProbPerLevel × 灵脉）
      // 安全屋网络更少被找上门（prep.bases.<种类>.raidProbMult，连保底一起打折）
      const raidMult = (DATA.rules.prep.bases[playerBase(state).种类] || {}).raidProbMult || 1;
      const attackProb = clamp(0.15 + w.exposure * 0.006 + DATA.rules.leyline.raidProbPerLevel * (playerBase(state).灵脉 || 0), 0.15, 0.75) * raidMult;
      // 对你怀恨的组更常找上门：挑人时权重 1 + 2 × 仇恨，来的概率每级仇恨 +10%
      // 挚友那组不会来夜袭你（需求 11 第 3.3 节）
      const attacker = rngWeightedPick(state, aliveEnemies.filter(e => e.id !== w.allyId && !(w.truces[e.id] > 0) && !(w.moonRule === '指定两组强制休战' && w.moonTruceEnemyId === e.id) && !areFateFriends(DATA, state.servant, e.servant)), e => 1 + 2 * (e.grudge || 0));
      if (attacker && rngChance(state, clamp(attackProb + 0.1 * (attacker.grudge || 0), 0.15 * raidMult, 0.85))) {
        if (foreseeRaid(DATA, state, attacker)) {
          pushLog(state, { type: 'war_night', action, text: `结界还没亮，${state.servant.名}已经看见了${enemyServantLabel(attacker)}组——对方摸到据点外时，你们早就等在那里。`, day: w.day });
          return startCombat(DATA, state, attacker, { initiator: 'encounter', playerDefendingBase: true, location: playerBase(state).名, locationType: playerBase(state).类型 });
        }
        pushLog(state, { type: 'war_night', action, text: `${enemyServantLabel(attacker)}组摸上了你的据点，守阵结界随即亮起！`, day: w.day });
        return startCombat(DATA, state, attacker, { initiator: 'enemy', playerDefendingBase: true, location: playerBase(state).名, locationType: playerBase(state).类型 });
      }
      pushLog(state, { type: 'war_night', action, text: `你与${state.servant.名}彻夜戒备，结界外风平浪静。`, day: w.day });
      return finishNight();
    }

    if (action === '结盟') {
      if (target && target.id !== w.allyId) {
        // 检查关系表
        const relWrap = getRelationBetween(DATA, state.servant.链接, target.servant.链接);
        const duelType = relWrap ? relWrap.rel.对决 : '普通';
        let prob = 0.25 + target.allianceTendency * 0.12 + m.stats.人脉 * 0.004 + mechLevel(state.servant, '领袖气质') * DATA.rules.mechanisms.领袖气质.allianceBonusPerLevel + (w.allianceBonus || 0) - 0.15 * (target.grudge || 0);
        if (getIntelLevel(target.intelToEnemy) >= 2) prob += 0.1;
        prob += knotNegotiateBonus(DATA, target);
        const dr = duelRule(DATA, duelType);
        if (dr.allianceMult != null) prob *= dr.allianceMult;
        prob += dr.allianceBonus || 0;
        if (areFateFriends(DATA, state.servant, target.servant)) prob += 0.2; // 挚友那组更愿意并肩（需求 11 第 3.3 节）
        if (target.fromCharRole && target.fromCharRole !== '无' && state.characters[target.fromCharRole]) {
          prob += state.characters[target.fromCharRole].affinity * 0.003;
        }
        const diff = pickServantDiff(DATA, state, '同盟提议');
        if (diff) pushLog(state, { type: 'servant_diff', slot: '同盟提议', text: formatDiffText(DATA, state, diff, { targetEnemy: target }), day: w.day });

        if (rngChance(state, clamp(prob, 0, 0.9))) {
          w.allyId = target.id;
          w.everAllied = true;
          gainIntelOnEnemy(DATA, state, target, 25);
          const peace = masterLine(DATA, state, target, '求和');
          if (peace) pushLog(state, { type: 'alliance', text: peace, day: w.day });
          pushLog(state, { type: 'alliance', text: `你与${enemyMasterLabel(target)}（${enemyServantLabel(target)}）达成临时同盟。`, deep: true, day: w.day });
          if (fateKind(DATA, state.servant, target.servant)) sayFate(DATA, state, '宿缘并肩', target);
          recordKeyEvent(state, `与 ${enemyServantLabel(target)} 组结盟`);
          return finishNight();
        }
        pushLog(state, { type: 'alliance', text: `与${enemyMasterLabel(target)}的结盟谈判破裂！`, day: w.day });
        if (rngChance(state, 0.45)) {
          return startCombat(DATA, state, target, { initiator: 'encounter', location: w.currentLocation, locationType: w.currentLocationType });
        }
      }
      return finishNight();
    }

    if (action === '蛰伏') {
      const lc = DATA.rules.manaAndRecovery.lurk;
      w.exposure = clamp(w.exposure + lc.exposure, 0, 100);
      addMasterHealth(DATA, state, lc.masterHealth);
      w.servantHp = clamp(w.servantHp + lc.servantHp, 0, DATA.rules.meta.servantHpMax);
      m.mana = clamp(m.mana + Math.floor(getManaMax(DATA, state) * lc.manaRatio), 0, getManaMax(DATA, state));
      // 连续蛰伏会消磨非怠惰/厌世从者的信任，并让敌组逐步锁定你的动向（防止无脑一直蛰伏）
      if (w.consecutiveLurks >= 2) {
        const tags = state.servant.性格标签 || [];
        if (!tags.includes('怠惰') && !tags.includes('厌世')) changeTrust(DATA, state, -5);
        // 各组顺着风声锁定你的动向，算被动来源（敌我同规，2026-12-12）
        for (const e of aliveEnemies) {
          if (e.id !== w.allyId) gainIntelOnPlayer(DATA, state, e, 10, { passive: true });
        }
      }
      // 你的从者带气息遮断时更难被寻到（每级 −12%，方案 7.14）
      const raidProb = clamp(clamp((w.exposure - 10) * 0.007 + (w.consecutiveLurks >= 2 ? 0.18 * (w.consecutiveLurks - 1) : 0), 0.1, 0.75)
        * (1 - DATA.rules.nightActions.蛰伏.hidePerOwnStealth * mechLevel(state.servant, '气息遮断')), DATA.rules.nightActions.蛰伏.hideMin, DATA.rules.nightActions.蛰伏.hideMax);
      // 对你怀恨的组更常来寻你：挑人时权重 1 + 2 × 仇恨，寻到的概率每级仇恨 +8%
      const hunter = rngWeightedPick(state, aliveEnemies.filter(e => e.id !== w.allyId && !(w.truces[e.id] > 0) && !areFateFriends(DATA, state.servant, e.servant)), e => 1 + 2 * (e.grudge || 0));
      if (hunter && rngChance(state, clamp(raidProb + 0.08 * (hunter.grudge || 0), 0.05, 0.85))) {
        if (foreseeRaid(DATA, state, hunter)) {
          pushLog(state, { type: 'war_night', action, text: `${state.servant.名}先一步察觉了${enemyServantLabel(hunter)}组的动静，你们没等对方摸进藏身处就迎了出去。`, day: w.day });
          return startCombat(DATA, state, hunter, { initiator: 'encounter', location: '临时藏身处', locationType: '都市' });
        }
        pushLog(state, { type: 'war_night', action, text: `你在藏身处蛰伏时还是被${enemyServantLabel(hunter)}组寻迹找上！`, day: w.day });
        return startCombat(DATA, state, hunter, { initiator: 'enemy', location: '临时藏身处', locationType: '都市' });
      }
      pushLog(state, { type: 'war_night', action, text: `你敛息藏身，消去行踪，静听远处的动静。`, day: w.day });
      return finishNight();
    }

    if (action === '狩猎') {
      const hc = DATA.rules.manaAndRecovery.hunt;
      const drainLv = Math.max(1, mechLevel(state.servant, '魔力掠夺'));
      const gain = hc.manaBase + hc.manaPerDrainLevel * drainLv;
      m.mana = clamp(m.mana + gain, 0, getManaMax(DATA, state));
      w.exposure = clamp(w.exposure + Math.round(hc.exposure * (w.cloakActiveTonight ? 0.5 : 1)), 0, 100);
      m.tendencies.禁忌 = clamp((m.tendencies.禁忌 || 0) + 1, 0, 10);
      pushLog(state, { type: 'war_night', action, text: `你在暗巷中汲取了生者魔力（魔力 +${gain}），空气里留下挥之不去的焦臭。`, day: w.day });
      if (w.exposure >= 50) {
        const warn = pickNotice(DATA, state, '警告');
        if (warn) pushLog(state, { type: 'notice', text: warn, day: w.day });
      }
      return finishNight();
    }

    // 汲取地脉（需求 14 F2）：在工房里引动据点下的灵脉回魔，代价是崩解上升；留在据点过夜，不另掷是否被找上门
    if (action === '汲取地脉') {
      const dc = DATA.rules.leyline.drain;
      const ley = playerBase(state).灵脉 || 0;
      const before = m.mana;
      m.mana = clamp(m.mana + dc.manaBase + dc.manaPerLevel * ley, 0, getManaMax(DATA, state));
      const rise = dc.collapseBase + dc.collapsePerLevel * ley;
      w.collapse = clamp(w.collapse + rise, 0, 100);
      pushLog(state, { type: 'war_night', action, text: `你在工房里引动脚下的灵脉，魔力顺着回路一点点灌满（魔力 +${m.mana - before}）。城市深处随之传来一阵不安的震颤。`, day: w.day });
      return finishNight();
    }

    if (action === '追查异常') {
      if (w.storyline !== '无') {
        advanceStoryline(DATA, state, true);
        pushLog(state, { type: 'war_night', action, text: `你顺着异常灵脉追查下去，逼近了「${w.storyline}」的真相（当前阶段：${w.storylineStage}）。`, day: w.day });
      }
      // 察觉泡沫不对劲以后，追查也会顺手修补松动的地脉锚点（有事件线时同样修补，2026-12-12 晚）；崩解是隐藏属性，日志不写数
      if (w.storyline === '无' || w.bubbleNoticed) {
        w.collapse = clamp(w.collapse - DATA.rules.collapse.investigateReduce, 0, 100);
        w.bubbleRepaired = true;
        pushLog(state, { type: 'war_night', action, text: `你修补了城市边缘松动的地脉锚点，异变暂时放缓。`, day: w.day });
      }
      return finishNight();
    }

    return finishNight();
  }

  function advanceStoryline(DATA, state, byAction) {
    const w = state.war;
    if (!w || w.storyline === '无') return;
    if (w.storyline === '黑圣杯') {
      if (!w.storylineStage) w.storylineStage = '征兆';
      else if (w.storylineStage === '征兆') {
        // 揭露锁在后期（用户 2026-12-08 定）：之前追查或事件推线换来「预警」——黑影现身时你能抢先手、看穿它的核心
        const seg = getWarSegment(DATA, w.day);
        if (seg === '后期' || seg === '终夜') w.storylineStage = '揭露';
        else if (!w.forewarned) {
          w.forewarned = true;
          pushLog(state, { type: 'storyline', text: `你从地脉的回流里读出了不祥的征兆：圣杯深处有什么东西正在成形。等它爬出来时，你会先一步察觉。`, day: w.day });
        }
      }
      else if (w.storylineStage === '揭露' && !byAction && w.day >= warDays(DATA)) w.storylineStage = '终局';
    } else {
      const order = ['征兆', '揭露', '抉择', '终局'];
      const curIdx = order.indexOf(w.storylineStage);
      if (curIdx < 0) w.storylineStage = '征兆';
      else if (curIdx < 2) w.storylineStage = order[curIdx + 1];
      else if (curIdx === 2 && !byAction && w.day >= warDays(DATA)) w.storylineStage = '终局';
    }
  }

  // ==================== 5. 交锋引擎（6 步管线，引擎数值与细则 §4–§6） ====================
  function startCombat(DATA, state, enemy, opts) {
    const o = opts || {};
    const w = state.war;
    const isFinal = !!o.isFinalNight;
    w.lastFoughtEnemyId = enemy.id;
    if (w.timeOfDay === '夜晚') w.nightFoughtDay = w.day; // 当夜打过交锋，黎明前不再判暗杀
    if (!o.isBoss) {
      enemy.lastFoughtPlayerDay = w.day; // 执着的敌组刚交过手的下一夜不再硬闯（需求 11 第 3.2 节）
      // 面对面撞上宿缘对象：宿缘相遇已经说过话，不再另报「现身」
      if (fateKind(DATA, state.servant, enemy.servant)) { if (!w.fateSeen) w.fateSeen = {}; w.fateSeen[enemy.id] = true; }
    }

    // 照面情报保底 1 级；交上手就算双方直接打过交道（之后被动情报不再封顶，2026-12-11；敌方那一侧 2026-12-12）
    if (!o.isBoss) { enemy.metByPlayer = true; enemy.sawPlayer = true; }
    if (enemy.intelToEnemy < 20) enemy.intelToEnemy = 20;
    if (enemy.intelOnPlayer < 20) enemy.intelOnPlayer = 20;

    // 宿缘相遇检查
    const relWrap = getRelationBetween(DATA, state.servant.链接, enemy.servant.链接);
    const duelType = relWrap ? relWrap.rel.对决 : '普通';
    if (relWrap) {
      const lineP = relWrap.dir === 'ab' ? rngPick(state, relWrap.rel.甲对乙) : rngPick(state, relWrap.rel.乙对甲);
      const lineE = relWrap.dir === 'ab' ? rngPick(state, relWrap.rel.乙对甲) : rngPick(state, relWrap.rel.甲对乙);
      pushLog(state, {
        type: 'relation',
        // 宿缘追索时对方刚开过口，这里只接你的从者那一句
        text: o.fatePursuit
          ? `【宿缘相遇·${relWrap.rel.关系}】${state.servant.名}：${lineP || ''}`
          : `【宿缘相遇·${relWrap.rel.关系}】${state.servant.名}：${lineP || ''} / ${enemyServantLabel(enemy)}：${lineE || ''}`,
        deep: true,
        day: w.day,
        emoSlot: '宿缘相遇', // 头像是你的从者（关系表台词没有表情字段，按槽位默认）
      });
    }

    const loc = o.location || w.currentLocation || '街区';
    const locType = o.locationType || w.currentLocationType || '都市';
    // 「据点」的开场句写的是己方据点被袭（警报响起、敌人逼到门前）；主动夜袭敌方据点时改用宅邸、营地这类攻入建筑的开场
    const raidingEnemyBase = o.initiator === 'player' && o.enemyDefendingBase && locType === '据点';
    let openLine = null;
    // 开场专用句（需求 15 第 3.2 节）：无主寻仇、盟友背刺、Ruler 裁定违规的一组；没有专用句时照旧按地点挑
    const openUse = o.revenge ? '无主寻仇' : (o.betrayal ? '背刺' : (rulerJudges(DATA, state, enemy, o) ? '裁定' : null));
    if (openUse) {
      const sp = pickFreshOnly(state, (DATA.combatLines || []).filter(l => l.类别 === '开场' && l.用途 === openUse));
      if (sp) openLine = renderText(DATA, state, sp.文, { targetEnemy: enemy, location: loc });
    }
    if (!openLine && raidingEnemyBase) {
      const raidLines = (DATA.combatLines || []).filter(l => l.类别 === '开场' && (l.地点类型 === '宅邸' || l.地点类型 === '营地') && !isSpecialCombatLine(l));
      const picked = pickFresh(state, raidLines);
      openLine = picked ? renderText(DATA, state, picked.文, { targetEnemy: enemy, location: loc }) : null;
    } else if (!openLine) {
      // 守据点时不论据点是什么地形，都用「据点」那一组开场句（写的是己方据点被袭）；地形照旧按据点算（需求 14 F2）
      openLine = pickCombatLine(DATA, state, '开场', { 地点类型: o.playerDefendingBase ? '据点' : locType }, { targetEnemy: enemy, location: loc });
    }
    if (openLine) pushLog(state, { type: 'combat', text: openLine, day: w.day });
    // 神殿级工房（需求 14 F2）：守方的工房借着地脉运转，第一回合压制来犯者（数值见 calcCombatPower）
    if (o.playerDefendingBase && templeWorkshopOk(DATA, state.servant, playerBase(state).灵脉, w.territory)) {
      pushLog(state, { type: 'combat', text: `据点下的地脉翻涌起来，整座工房都成了${state.servant.名}的领域。`, day: w.day });
    } else if (o.enemyDefendingBase && templeWorkshopOk(DATA, enemy.servant, enemy.baseLey, enemy.territory)) {
      pushLog(state, { type: 'combat', text: `${enemyServantLabel(enemy)}的工房借着地脉运转，整片据点都在排斥你们。`, day: w.day });
    }
    if (!o.isBoss) {
      // 御主已死的无主从者没有御主台词（以前会念死去御主的「初见 / 威胁」）
      if (!enemy.masterDead) {
        const mLine = masterLine(DATA, state, enemy, enemy.metPlayer ? '威胁' : '初见');
        if (mLine) pushLog(state, { type: 'combat', text: mLine, day: w.day });
      }
      enemy.metPlayer = true;
      // 旧识为敌（需求 15 第 3.1 节）：对面的御主是你此世的亲友，每组第一次交锋时你的从者开口
      if (enemy.fromCharRole && enemy.fromCharRole !== '无') sayServantOnce(DATA, state, '旧识为敌', `旧识为敌:${enemy.id}`, { targetEnemy: enemy });
    }

    // 远程机制先手削血（夜袭/侦察先手）
    if (o.initiator === 'player' && mechLevel(state.servant, '远程') > 0) {
      const preDmg = DATA.rules.mechanisms.远程.preemptiveHpDmgPerLevel * mechLevel(state.servant, '远程');
      enemy.servantHp = Math.max(1, enemy.servantHp - preDmg);
    }

    state.combat = {
      enemyId: enemy.id,
      isBoss: !!o.isBoss,
      bossObj: o.isBoss ? enemy : null,
      isFinalNight: isFinal,
      initiator: o.initiator || 'encounter',
      playerDefendingBase: !!o.playerDefendingBase,
      enemyDefendingBase: !!o.enemyDefendingBase,
      location: loc,
      locationType: locType,
      round: 1,
      maxRounds: isFinal ? (DATA.rules.combat.maxRoundsFinalNight || 5) : (DATA.rules.combat.maxRoundsNormal || 3),
      duelType,
      playerSupplyZero: false,
      playerSealEnhance: false,
      enemySealEnhance: false,
      playerBarrier: false,
      playerBuffPower: 0,
      enemyBuffPower: 0,
      playerDefBuffRounds: 0,
      enemyDefBuffRounds: 0,
      playerHexPower: 0,
      enemyHexPower: 0,
      playerHexDot: 0,
      enemyHexDot: 0,
      playerVeilRounds: 0,
      enemyVeilRounds: 0,
      playerTransform: '均衡',
      enemyTransform: '均衡',
      playerIntuitionUsed: false,
      enemyIntuitionUsed: false,
      playerBcUsed: false,
      enemyBcUsed: false,
      playerNpCount: 0,
      enemyNpCount: 0,
      realityMarble: null, // { owner: 'player'|'enemy', roundsLeft: 3 }
      armyField: null,     // { owner: 'player'|'enemy', roundsLeft: 3 }
      playerAllyHelp: !!o.playerAllyHelp,
      allyBonusPower: o.allyBonusPower || 0,
      playerFateBonus: o.playerFateBonus || 0, // 执着的从者直接打上目标那组：战力 +6（需求 11 第 3.2 节）
      revenge: !!o.revenge, // 无主从者为死去的御主寻仇（需求 15 第 3.4 节）
      roundLogs: [],
    };

    // 据点简易陷阱触发
    if (o.playerDefendingBase && w.trapArmed) {
      w.trapArmed = false;
      enemy.servantHp = Math.max(1, enemy.servantHp - 8);
      state.combat.trapTriggered = true;
      pushLog(state, { type: 'combat', text: `你预先埋设的简易陷阱在据点门口炸开，打乱了${enemyServantLabel(enemy)}组的阵脚！`, day: w.day });
    }

    state.step = 'combat';
    return state;
  }

  // 交锋描写的专用字段（需求 15 第 3.2 节）：句子写了「职阶」「对手职阶」「用途」，就只在调用方给了相同的值时才能用；
  // 没写的是通用句。先挑这一局没用过的专用句，挑不到再用通用句；只有专用句可挑时（如令咒句）照旧允许重复。
  // 以前这里只比较调用方传进来的字段，句子上多写的字段一律不看：在撤退、开场里加带职阶的句子，所有职阶都会抽到
  const COMBAT_LINE_EXCLUSIVE = ['职阶', '对手职阶', '用途'];
  const lcName = v => String(v == null ? '' : v).toLowerCase();
  function isSpecialCombatLine(l) {
    return COMBAT_LINE_EXCLUSIVE.some(k => l[k] != null && l[k] !== '');
  }
  // 职阶名不分大小写（数据里写的是 Alterego）
  function combatFieldEq(k, a, b) {
    return (k === '职阶' || k === '对手职阶') ? lcName(a) === lcName(b) : a === b;
  }
  function pickCombatLine(DATA, state, category, filter, extra) {
    const f = filter || {};
    const list = (DATA.combatLines || []).filter(l => {
      if (l.类别 !== category) return false;
      for (const [k, v] of Object.entries(f)) {
        if (l[k] && !combatFieldEq(k, l[k], v)) return false;
      }
      for (const k of COMBAT_LINE_EXCLUSIVE) {
        if (l[k] != null && l[k] !== '' && (f[k] == null || !combatFieldEq(k, l[k], f[k]))) return false;
      }
      return true;
    });
    const special = list.filter(isSpecialCombatLine);
    const generic = list.filter(l => !isSpecialCombatLine(l));
    let chosen = null;
    if (special.length) chosen = generic.length ? pickFreshOnly(state, special) : pickFresh(state, special);
    if (!chosen) chosen = pickFresh(state, generic);
    return chosen ? renderText(DATA, state, chosen.文, extra) : null;
  }

  // 交锋描写「职阶」：常规交锋分出高下的回合，按占上风一方（svt）的职阶补一句。
  // 「进攻」句写它攻过去占了上风，{攻方} 是它；「防守」句写它挡下对方之后占了上风，{守方} 是它。两种一起挑
  // （2026-12-10 起；以前只挑进攻句，防守句一直没用上）。
  // 写了「对手职阶」的两职阶对撞句先挑（需求 15 第 3.2 节），挑不到再用只写本职阶的句子
  function pickClassLine(DATA, state, svt, winLabel, loseLabel, oppSvt) {
    const cls = lcName(svt && svt.职阶);
    const opp = lcName(oppSvt && oppSvt.职阶);
    const base = (DATA.combatLines || []).filter(l => l.类别 === '职阶' && lcName(l.职阶) === cls && (l.方向 === '进攻' || l.方向 === '防守'));
    const pair = opp ? base.filter(l => l.对手职阶 && lcName(l.对手职阶) === opp) : [];
    const c = pickFreshOnly(state, pair) || pickFreshOnly(state, base.filter(l => !l.对手职阶));
    if (!c) return null;
    const held = c.方向 === '防守';
    return renderText(DATA, state, c.文, { attackerLabel: held ? loseLabel : winLabel, defenderLabel: held ? winLabel : loseLabel });
  }

  // Ruler 对上违规的一组（暴露达到门槛或狩猎过平民）：开场用「裁定」专用句，门槛与 Ruler 的交锋修正同源
  function rulerJudges(DATA, state, enemy, o) {
    if (o && o.isBoss) return false;
    if (!state.servant || state.servant.职阶 !== 'Ruler' || !enemy) return false;
    const th = ((DATA.rules.combat && DATA.rules.combat.rulerJudge) || {}).exposure;
    return (enemy.exposure || 0) >= (th != null ? th : 60) || !!enemy.hunted;
  }

  // 敌御主原型的台词（初见 / 威胁 / 求和 / 败北 / 临终）与监督者的台词（通告 / 交易 / 警告 / 私下）：一局里同一句不重复
  function archetypeLine(DATA, state, source, slot, extra) {
    const lines = source && source.台词 && Array.isArray(source.台词[slot]) ? source.台词[slot] : [];
    if (!lines.length) return null;
    if (!state.usedTextIds) state.usedTextIds = {};
    const fresh = lines.map((text, i) => ({ id: `${source.id}:${slot}:${i}`, text })).filter(x => !state.usedTextIds[x.id]);
    if (!fresh.length) return null;
    const c = rngPick(state, fresh);
    state.usedTextIds[c.id] = true;
    return renderText(DATA, state, c.text, extra || {});
  }
  function masterLine(DATA, state, enemy, slot) {
    if (!enemy || !enemy.archetypeId) return null;
    const arch = (DATA.masterArchetypes || []).find(a => a.id === enemy.archetypeId);
    const line = archetypeLine(DATA, state, arch, slot, { targetEnemy: enemy });
    return line ? `${enemyMasterLabel(enemy)}：${line}` : null;
  }
  function overseerLine(DATA, state, slot) {
    const ov = state.war && state.war.overseer;
    if (!ov) return null;
    const arch = (DATA.overseers || []).find(a => a.id === ov.id);
    const line = archetypeLine(DATA, state, arch, slot);
    return line ? `监督者${ov.name}：${line}` : null;
  }

  // 交锋描写「宝具」「宝具关键词」两类：宝具结算后按宝具类别与胜负（压制 / 拉锯 / 被压制）补一句场面，带特殊关键词的再补一句
  function pickNpFlavor(DATA, state, np, result, atkLabel, defLabel) {
    const out = [];
    const ctx = { attackerLabel: atkLabel, defenderLabel: defLabel };
    const byCat = (DATA.combatLines || []).filter(l => l.类别 === '宝具' && l.宝具类别 === np.类别 && (!result || l.结果 === result));
    const a = pickFreshOnly(state, byCat);
    if (a) out.push(renderText(DATA, state, a.文, ctx));
    const kws = np.关键词 || [];
    const byKw = (DATA.combatLines || []).filter(l => l.类别 === '宝具关键词' && kws.includes(l.关键词));
    const b = pickFreshOnly(state, byKw);
    if (b) out.push(renderText(DATA, state, b.文, ctx));
    return out;
  }

  // 弱点「心结」（细则 4.3；2026-12-10 用户定）：看破了对方从者的心结（情报 3 级），结盟、斡旋、终夜劝对方让出圣杯都更容易，
  // 加 weaknessExtras.心结.negotiateBonus；对方从者有精神异常时不吃这一套。不掷骰，只改概率
  function knotNegotiateBonus(DATA, enemy) {
    if (!enemy || !enemy.servant || getIntelLevel(enemy.intelToEnemy) < 3) return 0;
    if (!(enemy.servant.弱点 || []).some(wk => wk.键 === '心结') || mentalImmune(DATA, enemy.servant)) return 0;
    return ((DATA.rules.weaknessExtras || {}).心结 || {}).negotiateBonus || 0;
  }

  // 宿缘对决（需求 11，规则表 combat.relationDuel.<对决>）：死斗不能正常撤退、结盟与斡旋的概率归零；犹豫伤害打折、结盟更容易。
  // 撤退的显隐（界面）、敌我撤退判定、跑批 AI 都用 duelForbidsRetreat，不各写一遍「=== '死斗'」（需求 14 F0-4）
  function duelRule(DATA, duelType) {
    return ((DATA || DEFAULT_DATA).rules.combat.relationDuel || {})[duelType || '普通'] || {};
  }
  function duelForbidsRetreat(DATA, combat) {
    return !!duelRule(DATA, combat && combat.duelType).forbidNormalRetreat;
  }

  // 职阶修正（需求 14 F0-2）：规则表 combat.classContext.<职阶> 是一组「条件 → 固定加值」，条件与机制战力表同一套（powerCondOk），
  // 合计后夹在 combat.classContextClamp 之内。表里没有的职阶（Shielder 等）不修正。
  // 对手的固有结界改写了场地时，这一方按身处「异界」算，也不算在守据点（与改前一致）。
  function calcClassContext(DATA, state, side, opp, combat, ignoreTerrain) {
    const cRules = DATA.rules.combat;
    const rows = (cRules.classContext || {})[side.servant.职阶];
    if (!Array.isArray(rows) || !rows.length) return 0;
    const ctx = {
      state, rules: DATA.rules, opp, ignoreTerrain,
      side: ignoreTerrain ? { ...side, defendingBase: false } : side,
      combat: ignoreTerrain ? { ...combat, locationType: '异界' } : combat,
    };
    let mod = 0;
    for (const row of rows) if (powerCondOk(row.条件, ctx)) mod += row.固定 || 0;
    const [lo, hi] = cRules.classContextClamp || [-8, 8];
    return clamp(mod, lo, hi);
  }

  // 弱点「环境」「人物」在什么情况下生效（细则 §4.3；2026-12-13 起）：「参数」只给玩家看，引擎只读「触发」（数组，任一成立就生效）。
  // 以前是从描述里猜提示词、拿整句描述当名字比，53 骑新从者的弱点因此从不触发，还有几骑触发反了。
  // 词汇也给校验器用：写了这里没有的触发词，校验器直接报错。加新词要同步改这里、需求 06 第 7 节与开发指引 2.23
  const WEAK_ENV_WORDS = ['开阔', '室内', '圣地', '离开据点', '离开地下据点', '对手远程', '对手近战', '对手先手', '对手非男性', '对手感知', '持久战', '自身解放宝具'];
  const WEAK_ENV_PREFIXES = ['地点', '对手特性', '对手无特性', '对手职阶', '对手机制'];
  const WEAK_PERSON_PREFIXES = ['链接', '特性', '性别'];

  // 「链接:X」「特性:X」「性别:X」这一类写法认不认得这一骑（弱点「人物」与宝具「特攻对象」共用）。链接按前缀认，含其别的版本
  function servantSpecMatches(key, value, svt) {
    if (!svt || !value) return false;
    if (key === '特性') return (svt.特性 || []).includes(value);
    if (key === '性别') return svt.性别 === value;
    if (key === '链接') return svt.链接 === value || (svt.链接 || '').startsWith(value);
    return false;
  }
  // 旧存档里的从者是开局时复制的，没有「触发」：按链接回档案里找同一种弱点的
  function weaknessTriggers(DATA, servant, wk) {
    if (Array.isArray(wk.触发)) return wk.触发;
    const src = getIndex(DATA).servantByLink[servant && servant.链接];
    const same = ((src && src.弱点) || []).find(x => x.键 === wk.键 && Array.isArray(x.触发));
    return same ? same.触发 : [];
  }
  // weakSide = 带弱点的一方，attackerSide = 针对它的一方
  function envTriggerOk(DATA, t, weakSide, attackerSide, combat, state) {
    const loc = combat.locationType;
    const foe = attackerSide.servant || {};
    const envCfg = (DATA.rules.weaknessExtras || {}).环境 || {};
    const at = t.indexOf(':');
    if (at > 0) {
      const k = t.slice(0, at), v = t.slice(at + 1);
      if (k === '地点') return loc === v;
      if (k === '对手特性') return (foe.特性 || []).includes(v);
      if (k === '对手无特性') return !(foe.特性 || []).includes(v);
      if (k === '对手职阶') return foe.职阶 === v;
      if (k === '对手机制') return mechLevel(foe, v) > 0;
      return false;
    }
    switch (t) {
      case '开阔': return OPEN_TERRAINS.has(loc);
      case '室内': return INDOOR_TERRAINS.has(loc);
      case '圣地': {
        // 路线有「圣地克制」特权（代行者）：这一方随时能触发。敌我同规（2026-12-10 用户定）：敌方看它的御主的路线，御主死了就没有
        const exorcist = attackerSide.tag === 'player'
          ? !!(state.master && routePerks(DATA, state.master.route).圣地克制)
          : !attackerSide.masterDead && !!routePerks(DATA, attackerSide.route).圣地克制;
        return loc === '神殿' || !!(state.war && state.war.timeOfDay === '白天') || exorcist;
      }
      case '离开据点': return !weakSide.defendingBase;
      case '离开地下据点': return !weakSide.defendingBase && loc !== '地下';
      case '对手远程': return mechLevel(foe, '远程') > 0;
      case '对手近战': return (envCfg.meleeClasses || []).includes(foe.职阶);
      case '对手先手': return !!attackerSide.isInitiator;
      case '对手非男性': return !!foe.性别 && foe.性别 !== '男';
      case '对手感知': return mechLevel(foe, '直感') > 0 || mechLevel(foe, '千里眼') > 0;
      case '持久战': return combat.round >= envCfg.longFightRound;
      case '自身解放宝具': return weakSide.stance === '解放宝具' || (weakSide.buffPower || 0) > 0;
      default: return false;
    }
  }
  function weaknessEnvActive(DATA, wk, weakSide, attackerSide, combat, state) {
    return weaknessTriggers(DATA, weakSide.servant, wk).some(t => envTriggerOk(DATA, t, weakSide, attackerSide, combat, state));
  }
  // 弱点「人物」：参数本身就是从者名时可以不写触发
  function weaknessPersonMatches(DATA, wk, weakServant, attackerServant) {
    return weaknessPersonActive(wk.参数, attackerServant)
      || weaknessTriggers(DATA, weakServant, wk).some(t => { const at = t.indexOf(':'); return servantSpecMatches(t.slice(0, at), t.slice(at + 1), attackerServant); });
  }

  // 名字对不对得上：链接或名字，按前缀认别的版本（弱点「人物」的参数、宿缘的家族名共用）
  function weaknessPersonActive(param, attackerServant) {
    const p = String(param || '').trim();
    if (!p || !attackerServant) return false;
    const link = attackerServant.链接 || '';
    const nm = attackerServant.名 || '';
    return link === p || nm === p || link.startsWith(p) || nm.startsWith(p);
  }

  // ==================== 机制的交锋战力修正（需求 14 F0，规则表 mechanisms.<机制>.战力） ====================
  // 每种机制一组「条件 → 加值」，按表里机制的顺序逐条结算；新机制只要形状相同，在表里加一行就生效，不改代码。
  // 条件词汇（都写在「条件」里，全部成立才算）：
  //   回合（等于）、回合至少、发起方（是否先手发起）、守阵（是否在守据点）、姿态（其中之一）、
  //   地形（地点类型列表；'开阔' 指 OPEN_TERRAINS，'室内' 指 INDOOR_TERRAINS，可以混在列表里）、
  //   地形生效（没有被对手的固有结界改写场地）、时段（'参数' 取这条机制的参数）、对手职阶、
  //   对手特性（'参数' 取这条机制的参数）、情报级（我方对对手的情报不低于）、
  //   对手情报级（对手对我方的情报不低于）、对手情报级低于、形态（变容的攻势 / 守势）、
  //   被偷袭、终夜、宿敌（这一方是不是对上了宿敌）、御主健康低于、
  //   对手违规（对手暴露达到 combat.rulerJudge.exposure，或狩猎过平民；与 Ruler 的裁定开场同一门槛）、
  //   任一（列表里任一组条件成立）。
  // 加值：每级（× 机制等级）或固定；否则每级 = 条件不成立时的加值；耗魔每级 = 魔力够才生效并扣掉；
  // 特殊 '千里眼抵消' = 对手千里眼 1 级时减半、2 级以上归零。不认识的条件一律不成立（加新词汇要同步改这里与开发指引）
  // 词汇表也给校验器用：战力表里写了这里没有的条件或加值写法，校验器直接报错（否则那一行会悄悄失效）
  // 职阶修正表 combat.classContext 用同一套条件，每行只写「条件」和「固定」（需求 14 F0-2）
  const POWER_COND_KEYS = ['回合', '回合至少', '发起方', '守阵', '姿态', '地形', '地形生效', '时段', '对手职阶', '对手特性', '情报级',
    '对手情报级', '对手情报级低于', '形态', '被偷袭', '终夜', '宿敌', '御主健康低于', '对手违规', '任一'];
  const POWER_ROW_KEYS = ['条件', '每级', '固定', '否则每级', '耗魔每级', '特殊'];
  const POWER_SPECIALS = ['千里眼抵消'];
  const CLASS_ROW_KEYS = ['条件', '固定'];
  const TERRAIN_GROUPS = { 开阔: OPEN_TERRAINS, 室内: INDOOR_TERRAINS };
  function terrainMatch(v, loc) {
    for (const t of (Array.isArray(v) ? v : [v])) {
      if (TERRAIN_GROUPS[t] ? TERRAIN_GROUPS[t].has(loc) : t === loc) return true;
    }
    return false;
  }
  function powerCondOk(cond, ctx) {
    if (!cond) return true;
    for (const [k, v] of Object.entries(cond)) {
      switch (k) {
        case '回合': if (ctx.combat.round !== v) return false; break;
        case '回合至少': if (!(ctx.combat.round >= v)) return false; break;
        case '发起方': if (!!ctx.side.isInitiator !== !!v) return false; break;
        case '守阵': if (!!ctx.side.defendingBase !== !!v) return false; break;
        case '姿态': if (!(Array.isArray(v) ? v : [v]).includes(ctx.side.stance)) return false; break;
        case '地形': if (!terrainMatch(v, ctx.combat.locationType)) return false; break;
        case '对手情报级': if (!(ctx.opp.intelOnTargetLv >= v)) return false; break;
        case '对手情报级低于': if (!(ctx.opp.intelOnTargetLv < v)) return false; break;
        case '被偷袭': if (!!ctx.side.ambushed !== !!v) return false; break;
        case '终夜': if (!!ctx.combat.isFinalNight !== !!v) return false; break;
        case '宿敌': if (!!ctx.side.isNemesis !== !!v) return false; break;
        case '御主健康低于': if (!(ctx.side.masterHealth < v)) return false; break;
        case '对手违规': {
          const th = ((ctx.rules && ctx.rules.combat && ctx.rules.combat.rulerJudge) || {}).exposure;
          const broke = (ctx.opp.exposure || 0) >= (th != null ? th : 60) || !!ctx.opp.hunted;
          if (broke !== !!v) return false;
          break;
        }
        case '地形生效': if (!!ctx.ignoreTerrain === !!v) return false; break;
        case '时段': if ((v === '参数' ? ctx.mech.参数 : v) !== ctx.state.war.timeOfDay) return false; break;
        case '对手职阶': if (!ctx.opp.servant || ctx.opp.servant.职阶 !== v) return false; break;
        case '对手特性': {
          const t = v === '参数' ? ctx.mech.参数 : v;
          if (!t || !((ctx.opp.servant && ctx.opp.servant.特性) || []).includes(t)) return false;
          break;
        }
        case '情报级': if (!(ctx.side.intelOnTargetLv >= v)) return false; break;
        case '形态': if (ctx.side.transform !== v) return false; break;
        case '任一': if (!(Array.isArray(v) && v.some(c => powerCondOk(c, ctx)))) return false; break;
        default: return false;
      }
    }
    return true;
  }
  function mechPowerMod(DATA, state, side, opp, combat, ignoreTerrain) {
    let mod = 0;
    for (const [key, cfg] of Object.entries(DATA.rules.mechanisms || {})) {
      const rows = cfg && cfg.战力;
      if (!Array.isArray(rows) || !rows.length) continue;
      const mech = key === '特攻' ? specialMechAgainst(side.servant, opp.servant) : hasMech(side.servant, key);
      if (!mech) continue;
      const lv = mech.级 != null ? Number(mech.级) : 1;
      for (const row of rows) {
        const ok = powerCondOk(row.条件, { state, rules: DATA.rules, side, opp, combat, ignoreTerrain, mech });
        let add;
        if (ok) add = row.固定 != null ? row.固定 : (row.每级 || 0) * lv;
        else if (row.否则每级 != null) add = row.否则每级 * lv;
        else continue;
        if (ok && row.耗魔每级) {
          const cost = row.耗魔每级 * lv;
          if (side.mana < cost) continue;
          side.mana -= cost;
        }
        if (ok && row.特殊 === '千里眼抵消') {
          const oppCv = mechLevel(opp.servant, '千里眼');
          if (oppCv >= 2) add = 0;
          else if (oppCv === 1) add = Math.floor(add / 2);
        }
        mod += add;
      }
    }
    return mod;
  }

  function calcCombatPower(DATA, state, side, opp, combat, roundMods) {
    const cRules = DATA.rules.combat;
    const svt = side.servant;
    let power = side.customStrengthBase != null ? side.customStrengthBase : (cRules.baseStrength[svt.强度] || 64);

    // 职阶情境（规则表 combat.classContext，需求 14 F0-2）
    const ignoreTerrain = combat.realityMarble && combat.realityMarble.owner !== side.tag;
    power += calcClassContext(DATA, state, side, opp, combat, ignoreTerrain);

    // 机制战力修正（若被「无效化」则清零）：按规则表 mechanisms.<机制>.战力 逐条结算（需求 14 F0）
    if (!roundMods.nullified) {
      power += mechPowerMod(DATA, state, side, opp, combat, ignoreTerrain);
    }

    // 知名度补正（需求 14 F2）：以前是全局知名度加成再加地域吻合固定 +6，现在按渊源打折
    power += homelandPower(DATA, state, svt);

      // 情报战术读解：情报>=2 对战法有准备，情报>=3 无弱点也有真名洞察，有弱点则走标准弱点加成；数值见规则表
      // combat.intelReadBonus、weaknessKnownBonus 与 weaknessExtras（需求 14 F0）
      const irb = cRules.intelReadBonus || {};
      const wx = DATA.rules.weaknessExtras || {};
      if (side.intelOnTargetLv >= 3) {
        if (Array.isArray(opp.servant.弱点) && opp.servant.弱点.length) {
          power += cRules.weaknessKnownBonus ?? 12;
          for (const wk of opp.servant.弱点) {
            if (wk.键 === '时段' && wk.参数 === state.war.timeOfDay) power += (wx.时段 || {}).mismatchPowerPenalty ?? 10;
            else if (wk.键 === '环境' && weaknessEnvActive(DATA, wk, opp, side, combat, state)) power += (wx.环境 || {}).envPowerPenalty ?? 10;
            else if (wk.键 === '誓约' && combat.round === 1) power += (wx.誓约 || {}).powerPenalty ?? 12;
            else if (wk.键 === '人物' && weaknessPersonMatches(DATA, wk, opp.servant, side.servant)) power += (wx.人物 || {}).powerPenalty ?? 10;
            else if (wk.键 === '心结' && combat.round === 1 && !mentalImmune(DATA, opp.servant)) power += (wx.心结 || {}).firstRoundPowerPenalty ?? 8;
          }
        } else {
          power += irb.lv3NoWeakness ?? 6;
        }
      } else if (side.intelOnTargetLv >= 2) {
        power += irb.lv2 ?? 4;
      }

      // 强化/结界类宝具持续增益；妨害类宝具压低
      if (side.buffPower) power += side.buffPower;
      if (side.hexPower) power -= side.hexPower;

      // 此世带来的准备（魔导武装一类旗标）
      if (side.tag === 'player' && state.war.flagPower) power += state.war.flagPower;
      // 信赖（仅己方：高信赖协同加成，低信赖失调减益；规则表 combat.trustBonus、trustLowPenalty）
      if (side.tag === 'player') {
        const tb = cRules.trustBonus || {};
        const tl = cRules.trustLowPenalty || {};
        if (state.war.trust >= 90) power += tb['90'] ?? 8;
        else if (state.war.trust >= 60) power += tb['60'] ?? 4;
        else if (state.war.trust < (tl.below ?? 20)) power -= tl.power ?? 8;
      }

    // 供魔差惩罚
    const gap = side.supplyZero ? 0 : getSupplyGap(side.supplyPower, svt, state.war.moonRule, DATA);
    power -= gap * (DATA.rules.manaAndRecovery.supplyGap.combatPowerPenalty || 8);

    // 体力 < 30 惩罚
    if (side.servantHp < (cRules.lowHpThreshold || 30)) power -= (cRules.lowHpPenalty || 8);

    // 阵地防守加成
    if (!ignoreTerrain && side.defendingBase && side.territory > 0) {
      power += Math.min(cRules.territoryDefendPowerCap ?? 20, Math.floor(side.territory * (cRules.territoryDefendPowerCoeff || 0.2)));
    }
    // 神殿级工房：对手守着这样的据点时，第一回合被压制（需求 14 F2）
    if (!ignoreTerrain && opp.temple && combat.round === 1) power -= DATA.rules.leyline.temple.firstRoundSuppress;

    // 令咒强化、同盟联手、固有结界/军势、关系对决、无主惩罚、依代原主浮现、起源共振
    if (side.sealEnhance) power += cRules.commandSealEnhanceBonus || 20;
    if (side.allyBonus) power += side.allyBonus;
    if (side.fateBonus) power += side.fateBonus;
    // 固有结界与军势都是「把战斗转成场地战，发动方战力 +25」（方案 7.8 第 4 条）；同一宝具两者兼有（如王之军势）时只加一次，各自的附带效果照旧
    const ownsMarble = !!(combat.realityMarble && combat.realityMarble.owner === side.tag);
    const ownsArmy = !!(combat.armyField && combat.armyField.owner === side.tag);
    if (ownsMarble || ownsArmy) {
      power += Math.max(ownsMarble ? (cRules.np.realityMarblePowerBonus || 25) : 0, ownsArmy ? (cRules.np.armyPowerBonus || 25) : 0);
    }
    // 无主惩罚（mechanisms.单独行动.masterlessPowerPenalty）、依代原主浮现（combat.vesselPenalty）、起源共振（innateAbilities.effects.起源觉醒）——需求 14 F0。
    // 宿缘对决以前在这里给交战双方各加同一个值，互相抵消、不影响胜负，2026-12-10 删掉；死斗、犹豫的作用见 duelRule
    if (side.masterDead) power -= ((DATA.rules.mechanisms || {}).单独行动 || {}).masterlessPowerPenalty ?? 6;
    if (side.vesselPenalty) power -= cRules.vesselPenalty ?? 8;
    if (side.stance === '御主出手') power -= (cRules.masterActionGuardPenalty || 4);
    if (side.tag === 'player') {
      const innate = parseInnate(state.master.innate);
      const oe = ((DATA.rules.innateAbilities || {}).effects || {}).起源觉醒 || {};
      if (innate.type === '起源觉醒' && (combat.isFinalNight || state.master.health < (oe.resonanceHpThreshold ?? 40))) {
        power += (oe.resonancePowerPerLevel ?? 4) * innate.level;
      }
    }
    power += (roundMods.powerDelta || 0);

    // 随机波动 [-15, +15]
    power += rngInt(state, cRules.randomSwing[0], cRules.randomSwing[1]);
    return power;
  }

  function decideEnemyCombatAction(DATA, state, enemy, combat) {
    if (enemy.masterDead) {
      return { stance: '正面交锋', npIndex: 0 };
    }
    const tCfg = (DATA.rules.enemyAI.tactics && DATA.rules.enemyAI.tactics[enemy.tactic]) || DATA.rules.enemyAI.tactics['防守'];
    const npChoices = releasableNpIndices(enemy.servant);
    const canNp = state.war.moonRule !== '禁用宝具' && npChoices.length > 0;
    const intelLv = getIntelLevel(enemy.intelOnPlayer);

    // 撤退判断
    // 上一回合被你魅惑：这一回合用不了令咒（需求 14 F1）
    const sealOk = enemy.commandSeals > 0 && combat.enemySealBlockedRound !== combat.round;
    if (!combat.isFinalNight && !duelForbidsRetreat(DATA, combat) && enemy.servantHp <= (tCfg.retreatHpThreshold || 0) && enemy.tactic !== '疯狂') {
      if (sealOk && enemy.tactic === '防守' && enemy.servantHp < 30) {
        return { stance: '令咒', sealUse: '紧急转移' };
      }
      const esc = enemyEscapeMethod(DATA, state, enemy, combat);
      if (esc) return { stance: '御主出手', method: esc.id };
      return { stance: '撤退' };
    }

    // 令咒强化
    if (sealOk && !combat.enemySealEnhance && (combat.isFinalNight || (enemy.tactic === '疯狂' && combat.round === 1) || (enemy.tactic === '进攻' && enemy.servantHp < 55))) {
      return { stance: '令咒', sealUse: '强化' };
    }

    // 宝具判断
    if (canNp) {
      const shouldNp =
        (tCfg.npThresholdEnemyHp && state.war.servantHp <= tCfg.npThresholdEnemyHp) ||
        (tCfg.npThresholdSelfHp && enemy.servantHp <= tCfg.npThresholdSelfHp) ||
        (tCfg.npMinIntelLevel && intelLv >= tCfg.npMinIntelLevel) ||
        (tCfg.npMinRound && combat.round >= tCfg.npMinRound) ||
        combat.isFinalNight;
      if (shouldNp && rngChance(state, enemy.tactic === '疯狂' ? 0.55 : 0.35)) {
        const npIdx = npChoices[rngInt(state, 0, npChoices.length - 1)];
        return { stance: '解放宝具', npIndex: npIdx };
      }
    }

    // 按战术权重挑姿态
    const entries = Object.entries(tCfg.stance || { 正面交锋: 60, 牵制试探: 40 });
    const picked = rngWeightedPick(state, entries, e => e[1]);
    let stance = picked ? picked[0] : '正面交锋';
    if (stance === '解放宝具' && !canNp) stance = '正面交锋';
    if (stance === '撤退' && (combat.isFinalNight || duelForbidsRetreat(DATA, combat))) stance = '正面交锋';
    return { stance, npIndex: npChoices.length ? npChoices[0] : 0 };
  }

  function applyDamageWithMitigation(DATA, state, target, rawDmg, opts) {
    const o = opts || {};
    let dmg = Math.max(0, rawDmg);
    const svt = target.servant;

    if (!o.isErasure) {
      const MR = DATA.rules.mechanisms;
      // 同招免疫
      if (hasMech(svt, '同招免疫') && o.sourceKey && target.immuneSources[o.sourceKey]) {
        dmg = Math.round(dmg * MR.同招免疫.repeatDamageMult);
      }
      // 不死身
      const wxPart = (DATA.rules.weaknessExtras || {}).部位 || {};
      if (hasMech(svt, '不死身') && !(wxPart.breaksUndying && o.attackerIntelLv >= 3 && (svt.弱点 || []).some(w => w.键 === '部位'))) {
        dmg = Math.round(dmg * MR.不死身.unrevealedDamageMult);
      }
      // 低阶无效
      const lowLv = mechLevel(svt, '低阶无效');
      if (lowLv > 0) {
        if (o.isNp && (o.npPower || 0) < lowLv) return 0;
        if (!o.isNp) dmg = Math.round(dmg * Math.max(MR.低阶无效.normalDmgFloor, 1 - MR.低阶无效.normalDmgReducePerLevel * lowLv));
      }
      // 分身普通伤害封顶
      const clones = mechLevel(svt, '分身');
      if (clones >= MR.分身.capMinLevel && !o.isNp) {
        const cap = Math.ceil(DATA.rules.meta.servantHpMax / Math.min(MR.分身.maxCapDivisor, clones));
        dmg = Math.min(dmg, cap);
      }
      // 变容
      if (hasMech(svt, '变容')) {
        if (target.transform === '攻势') dmg = Math.round(dmg * MR.变容.attack.dmgTakenMult);
        else if (target.transform === '守势') dmg = Math.round(dmg * MR.变容.defense.dmgTakenMult);
      }
      // 阵地减伤
      if (target.defendingBase && target.territory > 0 && !o.ignoreTerrain) {
        const red = Math.min(DATA.rules.combat.territoryDefendDmgReduceCap, target.territory * DATA.rules.combat.territoryDefendDmgReduceCoeff);
        dmg = Math.round(dmg * (1 - red));
      }
      // 结界 / 礼装护符 / 防御宝具减伤
      const DM = DATA.rules.combat.damageMitigation;
      if (target.barrierActive) dmg = Math.round(dmg * (target.defendingBase ? DM.barrierDefendingBase : DM.barrier));
      if (target.defNpActive) dmg = Math.round(dmg * DM.defNp);
      if (target.wardActive) { dmg = Math.round(dmg * DM.ward); target.wardActive = false; }
      // 部位弱点额外伤害
      if (o.attackerIntelLv >= 3 && (svt.弱点 || []).some(w => w.键 === '部位')) {
        dmg += wxPart.extraHpDmg;
      }
    }

    target.servantHp = Math.max(0, target.servantHp - dmg);
    // 同招免疫：被这一招打倒、随后靠复活或战斗续行站起来的，同样记下（致死的那一招正是它要免疫的）
    if (o.sourceKey && hasMech(svt, '同招免疫') && target.immuneSources) {
      target.immuneSources[o.sourceKey] = true;
    }
    return dmg;
  }

  // 手段效果的条件：敌方特性（任一）、敌方特性不含、从者体力低于御主健康（是 / 否）。都按出手的一方来看：
  // 敌方御主出手时，「敌方」是你的从者，「从者体力、御主健康」是它自己那一组的（需求 14 F1）
  function methodCondOk(state, enemy, cond, byEnemy) {
    if (!cond) return true;
    const foe = byEnemy ? state.servant : (enemy && enemy.servant);
    const traits = (foe && foe.特性) || [];
    const selfHp = byEnemy ? enemy.servantHp : state.war.servantHp;
    const selfHealth = byEnemy ? enemy.masterHealth : state.master.health;
    for (const [k, v] of Object.entries(cond)) {
      if (k === '敌方特性' && !traits.some(t => v.includes(t))) return false;
      if (k === '敌方特性不含' && traits.some(t => v.includes(t))) return false;
      if (k === '从者体力低于御主健康' && (selfHp < selfHealth) !== v) return false;
    }
    return true;
  }
  // 这一条效果吃哪些抗性：按手段的标签和原语查规则表 masterMethod.resist（规则没写标签就不看标签）
  function methodResists(DATA, tags, prim) {
    const out = {};
    for (const [name, rule] of Object.entries(DATA.rules.masterMethod.resist || {})) {
      if (rule.标签 && !rule.标签.some(t => (tags || []).includes(t))) continue;
      if (rule.原语 && !rule.原语.includes(prim)) continue;
      out[name] = true;
    }
    return out;
  }
  // 结算一组效果原语。条件先按施展前的局面全部判定，再依次生效（治疗魔术「谁低治谁」不会因为先治了一方而改判）。
  // c.byEnemy 时是敌方御主出手：「敌」指你这一方，「己」指它自己（需求 14 F1）
  function applyMethodEffects(DATA, state, list, c) {
    const w = state.war;
    const m = state.master;
    const enemy = c.enemy;
    const byEnemy = !!c.byEnemy;
    // 挨这一招的那一方的从者：精神异常看它（对魔力、守护的倍率由调用方按它算好）
    const foeServant = byEnemy ? state.servant : enemy.servant;
    const live = (list || []).filter(e => methodCondOk(state, enemy, e.条件, byEnemy));
    for (const e of live) {
      const res = methodResists(DATA, c.tags, e.原语);
      if (res.精神异常 && mentalImmune(DATA, foeServant)) continue;
      if (METHOD_FLAG_PRIMITIVES.includes(e.原语)) {
        // 封令咒：令咒在第 1 步就结算了，所以封的是下一回合（以前写进当回合的 eMods，从来没生效过）
        if (!byEnemy) {
          if (e.原语 === '封撤退') c.eMods.retreatBlocked = true;
          else if (e.原语 === '封令咒') c.combat.enemySealBlockedRound = c.combat.round + 1;
          else if (e.原语 === '结界') c.combat.playerBarrier = true;
          else if (e.原语 === '半伤') c.pMods.halfDamage = true;
        } else {
          if (e.原语 === '封撤退') c.pMods.retreatBlocked = true;
          else if (e.原语 === '封令咒') c.combat.playerSealBlockedRound = c.combat.round + 1;
          else if (e.原语 === '结界') c.combat.enemyBarrier = true;
          else if (e.原语 === '半伤') c.eMods.halfDamage = true;
        }
        continue;
      }
      const k = (!c.scaled || e.不随倍率) ? 1 : (e.倍率上限 != null ? Math.min(e.倍率上限, c.mult) : c.mult);
      let r = 1;
      if (res.对魔力) r *= c.mrMult;
      if (res.守护) r *= c.guardMult;
      const v = e.值;
      const amt = Math.round(Math.abs(v) * k * r);
      const signed = v < 0 ? -amt : amt;
      if (!byEnemy) {
        switch (e.原语) {
          case '敌战力': c.eMods.powerDelta += signed; break;
          case '己战力': c.pMods.powerDelta += signed; break;
          case '敌御主健康': enemy.masterHealth = Math.max(0, enemy.masterHealth + signed); break;
          case '敌从者体力': enemy.servantHp = Math.max(0, enemy.servantHp + signed); break;
          case '敌阵地': enemy.territory = Math.max(0, enemy.territory + signed); break;
          case '己御主健康': addMasterHealth(DATA, state, signed); break;
          case '己从者体力': w.servantHp = clamp(w.servantHp + signed, 0, DATA.rules.meta.servantHpMax); break;
          case '暴露': w.exposure = clamp(w.exposure + signed, 0, 100); break;
          case '情报': gainIntelOnEnemy(DATA, state, enemy, (c.outcome === '大成功' && e.大成功值 != null) ? e.大成功值 : signed); break;
          case '闪避': c.pMods.dodgeBonus += v * k; break;
          // 写进当回合 pMods 的撤退加成用不上（用手段这一回合的姿态是「御主出手」），所以分成两种（2026-12-10 用户定）：
          // 下回合撤退加成存进交锋、下一回合开头取出（魔眼·未来视）；当场撤退在第 3 步直接试一次撤退（逃脱）
          case '下回合撤退加成': c.combat.playerRetreatBonusNext = (c.combat.playerRetreatBonusNext || 0) + v * k; break;
          case '当场撤退': c.pMods.retreatBonus += v * k; c.pMods.retreatNow = true; break;
        }
      } else {
        switch (e.原语) {
          case '敌战力': c.pMods.powerDelta += signed; break;
          case '己战力': c.eMods.powerDelta += signed; break;
          case '敌御主健康':
            addMasterHealth(DATA, state, signed);
            if (signed < 0 && m.health < DATA.rules.enemyAI.masterMethod.dangerHealthBelow) {
              const d = pickServantDiff(DATA, state, '御主遇险');
              if (d) pushLog(state, { type: 'servant_diff', slot: '御主遇险', text: formatDiffText(DATA, state, d), day: w.day });
            }
            break;
          case '敌从者体力': w.servantHp = Math.max(0, w.servantHp + signed); break;
          case '敌阵地': w.territory = Math.max(0, (w.territory || 0) + signed); break;
          case '己御主健康': enemy.masterHealth = clamp(enemy.masterHealth + signed, 0, enemy.masterHealthMax || 100); break;
          case '己从者体力': enemy.servantHp = clamp(enemy.servantHp + signed, 0, DATA.rules.meta.servantHpMax); break;
          case '暴露': enemy.exposure = clamp((enemy.exposure || 0) + signed, 0, 100); break;
          case '情报': gainIntelOnPlayer(DATA, state, enemy, (c.outcome === '大成功' && e.大成功值 != null) ? e.大成功值 : signed); break;
          case '闪避': c.eMods.dodgeBonus += v * k; break;
          case '下回合撤退加成': c.combat.enemyRetreatBonusNext = (c.combat.enemyRetreatBonusNext || 0) + v * k; break;
          case '当场撤退': c.eMods.retreatBonus += v * k; c.eMods.retreatNow = true; break;
        }
      }
    }
  }

  // 当场撤退的手段（逃脱）：成功效果里有「当场撤退」。md 是 routeMethods 给的条目
  function isEscapeMethod(md) {
    return !!md && !!md.cfg && (md.cfg.成功 || []).some(e => e.原语 === '当场撤退');
  }
  // 跑批 AI：想撤退时，有逃脱、而且「检定成功率 × 带加成的撤退率」高过直接撤退，就用逃脱
  function aiEscapeMethod(DATA, state) {
    const m = state.master;
    const c = state.combat;
    const enemy = c.isBoss ? c.bossObj : state.war.enemies.find(e => e.id === c.enemyId);
    const esc = routeMethods(m, m.route, DATA).find(isEscapeMethod);
    if (!esc || !enemy || m.mana < masterMethodManaCost(m, esc, DATA)) return null;
    const carry = c.playerRetreatBonusNext || 0;
    const bonus = esc.cfg.成功.filter(e => e.原语 === '当场撤退').reduce((a, e) => a + e.值, 0);
    const viaEscape = masterMethodCheck(DATA, state, esc, c).prob * playerRetreatProb(DATA, state, enemy, c, carry + bonus);
    return viaEscape > playerRetreatProb(DATA, state, enemy, c, carry) ? esc : null;
  }
  // 御主手段的检定：成功率与效果倍率（resolveMasterMethod 与跑批 AI 共用，一个规则只写一处）
  function masterMethodCheck(DATA, state, cfg, combat) {
    const m = state.master;
    const ck = DATA.rules.masterMethod.check;
    const bn = DATA.rules.masterMethod.bonuses;
    const innate = parseInnate(m.innate);
    let successBonus = 0;
    let effectScale = 1.0;
    const ie = DATA.rules.innateAbilities.effects;
    if (routePerks(DATA, m.route).魔眼专精 && innate.type.startsWith('魔眼')) {
      successBonus += ie.魔眼.methodSuccessBonusPerLevel * innate.level;
      effectScale *= (1 + ie.魔眼.effectScalePerExtraLevel * (innate.level - 1));
    }
    if (innate.type === '起源觉醒') {
      effectScale *= (1 + ie.起源觉醒.masterMethodScalePerLevel * innate.level);
    }
    if (state.war.moonRule === '御主出手加成') {
      successBonus += bn.moonRuleSuccess;
      effectScale *= bn.moonRuleScale;
    }
    // 从者指导（强化御主线）与此世带来的准备（旗标）
    const boost = state.war.masterBoost || 0;
    successBonus += bn.boostSuccessPerLevel * boost + (state.war.methodBonus || 0) + (combat && combat.masterEmpowered ? bn.empoweredSuccess : 0);
    effectScale *= (1 + bn.boostScalePerLevel * boost) * (combat && combat.masterEmpowered ? bn.empoweredScale : 1);
    // 开战前置办的装备（只给魔术使、凡人）：精良的手段更好使，简陋的打折扣
    const gear = gearTier(DATA, state);
    if (gear) { successBonus += gear.successBonus; effectScale *= gear.effectMult; }
    const statVal = m.stats[cfg.stat] || ck.defaultStat;
    const prob = clamp(ck.base + (statVal - ck.statPivot) * ck.perStat + successBonus, ck.min, ck.max);
    return { prob, effectScale, statVal };
  }
  // 御主手段的出手描写：同一手段、同一结果的几句轮着用（不掷骰：跳过这一局用过的，都用过了再从头）。
  // 以前一直取第一句，第二句以后从没出现过
  function pickRotatingLine(state, pool) {
    if (!state.usedTextIds) state.usedTextIds = {};
    const used = state.usedTextIds;
    let line = pool.find(l => !(l.id && used[l.id]));
    if (!line && pool.length) { for (const l of pool) if (l.id) delete used[l.id]; line = pool[0]; }
    if (line && line.id) used[line.id] = true;
    return line;
  }
  function pushMethodLine(DATA, state, methodId, outcome, enemy, combat) {
    const pool = (DATA.masterMethods || []).filter(mm => mm.手段 === methodId && mm.结果 === outcome);
    const line = pickRotatingLine(state, pool);
    const desc = line
      ? renderText(DATA, state, line.文, { targetEnemy: enemy, location: combat.location })
      : `你施展「${methodId}」（${outcome}）。`;
    pushLog(state, { type: 'combat_method', method: methodId, outcome, text: desc, day: state.war.day });
  }
  // 你这一方这一回合的撤退成功率（撤退判定与跑批 AI 共用）；bonus 是这一回合额外的加成
  function playerRetreatProb(DATA, state, enemy, combat, bonus) {
    const w = state.war;
    const cRules = DATA.rules.combat;
    const rt = cRules.retreat;
    const pMob = mechLevel(state.servant, '机动');
    const eMob = mechLevel(enemy.servant, '机动');
    let rProb = rt.baseProb + (pMob - eMob) * rt.mobilityDiffStep + mechLevel(state.servant, '气息遮断') * DATA.rules.mechanisms.气息遮断.retreatBonusPerLevel + bonus + (w.cloakActiveTonight ? rt.cloakBonus : 0) + (combat.playerVeilRounds > 0 ? rt.veilBonus : 0);
    if (combat.armyField && combat.armyField.owner === 'enemy') rProb -= cRules.np.armyEnemyRetreatPenalty;
    return w.moonRule === '撤退必定成功' ? 1.0 : clamp(rProb, rt.minProb, rt.maxProb);
  }

  // 敌方这一回合的撤退成功率（与 playerRetreatProb 对称）；bonus 是这一回合额外的加成
  function enemyRetreatProb(DATA, state, enemy, combat, bonus) {
    const w = state.war;
    const cRules = DATA.rules.combat;
    const rt = cRules.retreat;
    const pMob = mechLevel(state.servant, '机动');
    const eMob = mechLevel(enemy.servant, '机动');
    let rProb = rt.baseProb + (eMob - pMob) * rt.mobilityDiffStep + mechLevel(enemy.servant, '气息遮断') * DATA.rules.mechanisms.气息遮断.retreatBonusPerLevel + bonus + (combat.enemyVeilRounds > 0 ? rt.veilBonus : 0);
    if (combat.armyField && combat.armyField.owner === 'player') rProb -= cRules.np.armyEnemyRetreatPenalty;
    return w.moonRule === '撤退必定成功' ? 1.0 : clamp(rProb, rt.minProb, rt.maxProb);
  }

  // ==================== 敌方御主出手（需求 14 F1：敌我共用 routes 里的手段） ====================
  // 敌方御主按原型的路线出招，令咒巧用这类标了「敌方可用: false」的不用。没有属性值，检定按出身（enemyAI.masterMethod.checkByOrigin）。
  // 敌方御主的先天异能取自路线特权「敌方异能」（需求 14 F4）：魔眼使从这条路线「需异能」的手段里挑一只魔眼，混血是混血之血。
  // 挑哪一只按种子散列来定（不占主随机数；散列的后缀一直是「魔眼」，别改，改了会换掉已有对局的魔眼）
  function enemyInnate(DATA, state, enemy) {
    const sp = routePerks(DATA, enemy.route).敌方异能;
    if (!sp) return '无';
    if (sp.取自手段) {
      const pool = routeMethodList(DATA, enemy.route).map(md => md.需异能).filter(Boolean);
      return pool.length ? `${pool[hashSeedToUint32(`${state.seed}|${enemy.id}|魔眼`) % pool.length]}:${sp.等级}` : '无';
    }
    return `${sp.名}:${sp.等级}`;
  }
  function enemyPseudoMaster(DATA, state, enemy) {
    return { route: enemy.route, innate: enemyInnate(DATA, state, enemy) };
  }
  function enemyMethods(DATA, state, enemy) {
    return routeMethods(enemyPseudoMaster(DATA, state, enemy), enemy.route, DATA).filter(md => md.cfg.敌方可用 !== false);
  }
  function enemyMethodCheck(DATA, state, enemy, cfg) {
    const ck = DATA.rules.masterMethod.check;
    const bn = DATA.rules.masterMethod.bonuses;
    const ie = DATA.rules.innateAbilities.effects;
    const innate = parseInnate(enemyInnate(DATA, state, enemy));
    let successBonus = 0;
    let effectScale = 1.0;
    if (routePerks(DATA, enemy.route).魔眼专精 && innate.type.startsWith('魔眼')) {
      successBonus += ie.魔眼.methodSuccessBonusPerLevel * innate.level;
      effectScale *= (1 + ie.魔眼.effectScalePerExtraLevel * (innate.level - 1));
    }
    if (state.war.moonRule === '御主出手加成') {
      successBonus += bn.moonRuleSuccess;
      effectScale *= bn.moonRuleScale;
    }
    const by = DATA.rules.enemyAI.masterMethod.checkByOrigin || {};
    const statVal = by[enemy.origin] != null ? by[enemy.origin] : ck.defaultStat;
    const prob = clamp(ck.base + (statVal - ck.statPivot) * ck.perStat + successBonus, ck.min, ck.max);
    return { prob, effectScale, statVal, innate };
  }
  // 挑招：魔力够的手段里按局面加权（逃脱只在想撤退时用，见 decideEnemyCombatAction）
  function pickEnemyMethod(DATA, state, enemy) {
    const pk = DATA.rules.enemyAI.masterMethod.pick;
    const w = state.war;
    const pseudo = enemyPseudoMaster(DATA, state, enemy);
    const list = enemyMethods(DATA, state, enemy).filter(md => !isEscapeMethod(md) && (enemy.mana || 0) >= masterMethodManaCost(pseudo, md, DATA));
    if (!list.length) return null;
    const hasPrim = (md, prims) => (md.cfg.成功 || []).some(e => prims.includes(e.原语));
    return rngWeightedPick(state, list, md => {
      let x = 1;
      if (enemy.servantHp < pk.healWhenSelfHpBelow && hasPrim(md, ['己从者体力', '己御主健康'])) x *= pk.healMult;
      if (enemy.servantHp < w.servantHp && hasPrim(md, ['敌战力'])) x *= pk.hexWhenBehindMult;
      if (w.exposure >= pk.snipeWhenExposureAtLeast && hasPrim(md, ['敌御主健康'])) x *= pk.snipeMult;
      return x;
    });
  }
  // 敌方想撤退时：有逃脱、而且逃脱更有把握就用它（与跑批 AI 的 aiEscapeMethod 同一个判断）
  function enemyEscapeMethod(DATA, state, enemy, combat) {
    const esc = enemyMethods(DATA, state, enemy).find(isEscapeMethod);
    if (!esc || (enemy.mana || 0) < masterMethodManaCost(enemyPseudoMaster(DATA, state, enemy), esc, DATA)) return null;
    const carry = combat.enemyRetreatBonusNext || 0;
    const bonus = esc.cfg.成功.filter(e => e.原语 === '当场撤退').reduce((a, e) => a + e.值, 0);
    const viaEscape = enemyMethodCheck(DATA, state, enemy, esc).prob * enemyRetreatProb(DATA, state, enemy, combat, carry + bonus);
    return viaEscape > enemyRetreatProb(DATA, state, enemy, combat, carry) ? esc : null;
  }
  // 敌方出手的描写：内容包 14-A（内容/敌方手段.json，第三人称）。大成功用成功句；这一手段没写到就用「通用」句，都没有用兜底句
  function pushEnemyMethodLine(DATA, state, enemy, methodId, outcome, combat) {
    const res = outcome === '失败' ? '失败' : '成功';
    const all = DATA.enemyMasterMethods || [];
    let pool = all.filter(x => x.手段 === methodId && x.结果 === res);
    if (!pool.length) pool = all.filter(x => x.手段 === '通用' && x.结果 === res);
    const line = pickRotatingLine(state, pool);
    const label = enemyMasterLabel(enemy);
    const desc = line
      ? renderText(DATA, state, line.文, { targetEnemy: enemy, location: combat.location, vars: { 手段: methodId } })
      : (res === '失败' ? `${label}想施展「${methodId}」，没能成功。` : `${label}施展了「${methodId}」。`);
    pushLog(state, { type: 'combat', enemyMethod: methodId, outcome, text: desc, day: state.war.day });
  }
  function resolveEnemyMasterMethod(DATA, state, methodName, enemy, combat, pMods, eMods) {
    const own = enemyMethods(DATA, state, enemy);
    let cfg = methodName ? own.find(x => x.id === methodName) : null;
    if (!cfg) cfg = pickEnemyMethod(DATA, state, enemy);
    const pseudo = enemyPseudoMaster(DATA, state, enemy);
    if (!cfg || (enemy.mana || 0) < masterMethodManaCost(pseudo, cfg, DATA)) {
      pushLog(state, { type: 'combat', text: `${enemyMasterLabel(enemy)}似乎想出手，却迟迟没有动作。`, day: state.war.day });
      return;
    }
    enemy.mana -= masterMethodManaCost(pseudo, cfg, DATA);
    const ck = DATA.rules.masterMethod.check;
    const chk = enemyMethodCheck(DATA, state, enemy, cfg);
    const roll = rngNextFloat(state);
    let outcome = '失败';
    if (roll < chk.prob) {
      outcome = (chk.statVal >= ck.greatHighStat && roll < chk.prob * ck.greatHighStatRatio) || roll < chk.prob * ck.greatRatio ? '大成功' : '成功';
    }
    const mult = outcome === '大成功' ? ck.greatMult * chk.effectScale : chk.effectScale;
    // 抗性看你的从者
    const svt = state.servant;
    const mrMult = 1 - ((DATA.rules.mechanisms.对魔力.resistByLevel[String(mechLevel(svt, '对魔力'))] || 0));
    const guardMult = Math.max(DATA.rules.mechanisms.守护.masterDmgFloor, 1 - DATA.rules.mechanisms.守护.masterDmgReducePerLevel * mechLevel(svt, '守护'));
    if (outcome !== '失败' && isEscapeMethod(cfg)) eMods.escapeLog = { methodId: cfg.id, outcome };
    else pushEnemyMethodLine(DATA, state, enemy, cfg.id, outcome, combat);
    const md = cfg.cfg;
    const ectx = { byEnemy: true, enemy, combat, pMods, eMods, mult, outcome, mrMult, guardMult, scaled: outcome !== '失败', tags: md.标签 || [] };
    if (outcome === '失败') { applyMethodEffects(DATA, state, md.失败, ectx); return; }
    const Pm = md.参数 || {};
    if (md.特殊 === '异能爆发') {
      const bLv = chk.innate.type === '混血之血' ? chk.innate.level : 1;
      const hx = DATA.rules.innateAbilities.effects.混血之血;
      eMods.powerDelta += Math.round((Pm.战力 + hx.burstPowerBonusPerLevel * bLv) * mult);
      addMasterHealth(DATA, state, -Math.round(Pm.敌御主伤害 * mult * guardMult));
      enemy.masterHealth = Math.max(0, enemy.masterHealth - Math.max(Pm.自损下限, Pm.自损 - hx.burstHealthDiscountPerExtraLevel * (bLv - 1)));
      return;
    }
    applyMethodEffects(DATA, state, md.成功, ectx);
  }
  // 上一回合被敌方魅惑：这一回合你的令咒发动不了（界面把令咒抽屉置灰，跑批 AI 也避开）
  function playerSealBlocked(combat) {
    return !!combat && combat.playerSealBlockedRound === combat.round;
  }

  function resolveMasterMethod(DATA, state, methodName, enemy, combat, pMods, eMods) {
    const m = state.master;
    // 只认这一世真有的手段：魔眼使点了别的魔眼（旧存档、外部调用）时退回本世那一只
    const own = routeMethods(m, m.route, DATA);
    const cfg = own.find(x => x.id === methodName) || own[0];
    if (!cfg) return;
    const ck = DATA.rules.masterMethod.check;
    const innate = parseInnate(m.innate);
    const manaCost = masterMethodManaCost(m, cfg, DATA);
    const chk = masterMethodCheck(DATA, state, cfg, combat);

    if (m.mana < manaCost) {
      pushLog(state, { type: 'combat', text: `你的魔力不足以施展「${cfg.id}」，只能由${state.servant.名}掩护。`, day: state.war.day });
      return;
    }
    m.mana -= manaCost;

    const statVal = chk.statVal;
    const prob = chk.prob;
    const roll = rngNextFloat(state);
    let outcome = '失败';
    if (roll < prob) {
      outcome = (statVal >= ck.greatHighStat && roll < prob * ck.greatHighStatRatio) || roll < prob * ck.greatRatio ? '大成功' : '成功';
    }
    const mult = outcome === '大成功' ? ck.greatMult * chk.effectScale : chk.effectScale;

    // 对魔力与守护减免
    const enemyMrLv = mechLevel(enemy.servant, '对魔力');
    const mrMult = 1 - ((DATA.rules.mechanisms.对魔力.resistByLevel[String(enemyMrLv)] || 0));
    const enemyGuardLv = mechLevel(enemy.servant, '守护');
    const guardMult = Math.max(DATA.rules.mechanisms.守护.masterDmgFloor, 1 - DATA.rules.mechanisms.守护.masterDmgReducePerLevel * enemyGuardLv);

    // 逃脱这类当场撤退的手段：检定成功时，描写等第 3 步撤退结果出来再写，免得写了「甩掉追兵」又没跑掉
    if (outcome !== '失败' && isEscapeMethod(cfg)) pMods.escapeLog = { methodId: cfg.id, outcome };
    else pushMethodLine(DATA, state, cfg.id, outcome, enemy, combat);

    const md = cfg.cfg;
    const ectx = { enemy, combat, pMods, eMods, mult, outcome, mrMult, guardMult, scaled: outcome !== '失败', tags: md.标签 || [] };
    if (outcome === '失败') {
      applyMethodEffects(DATA, state, md.失败, ectx);
      return;
    }

    const P = md.参数 || {};
    if (md.特殊 === '异能爆发') {
      const bLv = innate.type === '混血之血' ? innate.level : 1;
      const hx = DATA.rules.innateAbilities.effects.混血之血;
      pMods.powerDelta += Math.round((P.战力 + hx.burstPowerBonusPerLevel * bLv) * mult);
      enemy.masterHealth = Math.max(0, enemy.masterHealth - Math.round(P.敌御主伤害 * mult * guardMult));
      addMasterHealth(DATA, state, -Math.max(P.自损下限, P.自损 - hx.burstHealthDiscountPerExtraLevel * (bLv - 1)));
      const tk = rngChance(state, P.倾向一概率) ? P.倾向[0] : P.倾向[1];
      m.tendencies[tk] = clamp((m.tendencies[tk] || 0) + 1, 0, 10);
      return;
    }
    if (md.特殊 === '令咒巧用') {
      if (m.commandSeals > 0) {
        m.commandSeals -= 1;
        pMods.powerDelta += P.战力;
        state.war.servantHp = clamp(state.war.servantHp + P.从者体力, 0, DATA.rules.meta.servantHpMax);
        m.mana = getManaMax(DATA, state);
        if (m.commandSeals === 0) sayServantOnce(DATA, state, '令咒用尽', '令咒用尽', { targetEnemy: enemy });
      }
      return;
    }
    applyMethodEffects(DATA, state, md.成功, ectx);
  }


  function combatTurn(state, playerCmd, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'combat' || !state.combat) throw new Error(`当前步骤不是 combat: ${state.step}`);
    const combat = state.combat;
    const w = state.war;
    const m = state.master;
    const enemy = combat.isBoss ? combat.bossObj : w.enemies.find(e => e.id === combat.enemyId);
    const cRules = DATA.rules.combat;

    let pStance = (playerCmd && playerCmd.stance) || '正面交锋';
    if (pStance === '令咒' && playerSealBlocked(combat)) {
      pStance = '正面交锋';
      pushLog(state, { type: 'combat', text: '心神还被魅惑搅得一片混乱，令咒的光纹怎么也唤不起来。', day: w.day });
    }
    if (playerCmd && playerCmd.transformMode && hasMech(state.servant, '变容')) {
      combat.playerTransform = playerCmd.transformMode;
    }

    // 狂化失控判定
    const bkLv = mechLevel(state.servant, '狂化');
    const bkR = DATA.rules.mechanisms.狂化;
    const bkProb = bkLv > 0 ? (bkR.berserkProbPerLevel * bkLv * (w.trust >= bkR.berserkTrustThreshold ? bkR.berserkHighTrustMult : 1)) : 0;
    let forcedCommand = (pStance === '令咒' && playerCmd.sealUse === '强制命令');
    if (!forcedCommand && bkProb > 0 && pStance !== '令咒' && rngChance(state, bkProb)) {
      pStance = '正面交锋';
      pushLog(state, { type: 'combat', text: `${state.servant.名}因狂化失控，无视指示直接扑向敌方！`, day: w.day });
    }

    if (w.moonRule === '禁用宝具' && pStance === '解放宝具') pStance = '正面交锋';
    if ((combat.isFinalNight || duelForbidsRetreat(DATA, combat)) && pStance === '撤退') pStance = '正面交锋';

    // 敌方 AI 决策
    const eCmd = decideEnemyCombatAction(DATA, state, enemy, combat);
    let eStance = eCmd.stance;

    const pMods = { powerDelta: 0, dodgeBonus: 0, retreatBonus: 0, retreatBlocked: false, sealBlocked: false, nullified: false, halfDamage: false, wardActive: false };
    const eMods = { powerDelta: 0, dodgeBonus: 0, retreatBonus: 0, retreatBlocked: false, sealBlocked: false, nullified: false, halfDamage: false, wardActive: false };
    // 上一回合御主手段留下的撤退加成（魔眼·未来视）只管这一回合；敌方同理（F1）
    if (combat.playerRetreatBonusNext) { pMods.retreatBonus += combat.playerRetreatBonusNext; combat.playerRetreatBonusNext = 0; }
    if (combat.enemyRetreatBonusNext) { eMods.retreatBonus += combat.enemyRetreatBonusNext; combat.enemyRetreatBonusNext = 0; }

    if (combat.trapTriggered && combat.round === 1) eMods.powerDelta -= 10;

    // ===== Step 1: 令咒宣言 =====
    // 修复灵基每场交锋只能用一次：已经用过还点，就不耗令咒，照常正面交锋
    if (pStance === '令咒' && playerCmd && playerCmd.sealUse === '修复灵基' && combat.playerSealRepaired) pStance = '正面交锋';
    if (pStance === '令咒' && m.commandSeals > 0) {
      const use = (playerCmd && playerCmd.sealUse) || '强化';
      m.commandSeals -= 1;
      const sealLine = pickCombatLine(DATA, state, '令咒', { 用途: use }, { targetEnemy: enemy });
      pushLog(state, { type: 'combat', text: sealLine || `你发动令咒「${use}」！`, day: w.day });
      if (m.commandSeals === 0) sayServantOnce(DATA, state, '令咒用尽', '令咒用尽', { targetEnemy: enemy });
      if (use === '紧急转移') {
        return endCombat(DATA, state, enemy, 'player_retreat');
      } else if (use === '补充魔力') {
        m.mana = getManaMax(DATA, state);
        combat.playerSupplyZero = true;
        pStance = '正面交锋';
      } else if (use === '强化') {
        combat.playerSealEnhance = true;
        pStance = '正面交锋';
      } else if (use === '强制命令') {
        const pen = (state.servant.性格标签 || []).includes('自由') ? -15 : -10;
        changeTrust(DATA, state, pen);
        pMods.powerDelta += 8;
        pStance = '正面交锋';
      } else if (use === '修复灵基') {
        // 第 5 种用法（吐槽对照高性价比包，用户 12-09 同意）：从者体力 +40，顺带解除诅咒；每场交锋一次
        const before = w.servantHp;
        w.servantHp = clamp(w.servantHp + DATA.rules.combat.commandSealRepairHp, 0, (DATA.rules.meta && DATA.rules.meta.servantHpMax) || 100);
        w.playerCursedDays = 0;
        combat.playerSealRepaired = true;
        pushLog(state, { type: 'combat', text: `${state.servant.名}的灵基重新接合，伤势大为好转（从者体力 ${before} → ${w.servantHp}）。`, day: w.day });
        sayServantOnce(DATA, state, '修复灵基', '修复灵基', { targetEnemy: enemy });
        pStance = '正面交锋';
      }
    }

    if (eStance === '令咒' && enemy.commandSeals > 0 && !enemy.masterDead) {
      enemy.commandSeals -= 1;
      if (eCmd.sealUse === '紧急转移' && !combat.isFinalNight) {
        pushLog(state, { type: 'combat', text: `${enemyMasterLabel(enemy)}动用令咒强制转移，带着${enemyServantLabel(enemy)}消失在夜色中。`, day: w.day });
        return endCombat(DATA, state, enemy, 'enemy_retreat');
      }
      combat.enemySealEnhance = true;
      eStance = '正面交锋';
    }

    // 强化补魔：每回合以健康换供魔，撑不住就停
    if (w.forcedSupply) {
      const g = rawSupplyGap(state, DATA);
      if (g <= 0) w.forcedSupply = false;
      else if (!forcedSupplyHolds(DATA, m.health, g)) {
        w.forcedSupply = false;
        pushLog(state, { type: 'combat', text: `你眼前一黑、险些跪倒——身体再也撑不住强行供魔，${state.servant.名}的灵基骤然一沉。`, day: w.day });
      } else {
        addMasterHealth(DATA, state, -DATA.rules.manaAndRecovery.supplyGap.forcedRoundHealthPerGap * g);
        if (combat.round === 1) pushLog(state, { type: 'combat', text: `契约另一头传来近乎贪婪的抽取，你的生命力化作魔力灌进${state.servant.名}的灵核。`, day: w.day });
      }
    }

    // ===== Step 2: 道具与御主出手 =====
    if (playerCmd && playerCmd.itemId && m.items.includes(playerCmd.itemId)) {
      m.items.splice(m.items.indexOf(playerCmd.itemId), 1);
      if (playerCmd.itemId === 'item-heal') {
        if (m.health < w.servantHp) addMasterHealth(DATA, state, 25);
        else w.servantHp = clamp(w.servantHp + 20, 0, 100);
      } else if (playerCmd.itemId === 'item-mana') {
        m.mana = clamp(m.mana + 30, 0, getManaMax(DATA, state));
      } else if (playerCmd.itemId === 'item-ward') {
        pMods.wardActive = true;
      } else if (playerCmd.itemId === 'item-intel') {
        gainIntelOnEnemy(DATA, state, enemy, 25);
      } else if (playerCmd.itemId === 'item-trap') {
        w.trapArmed = true;
      }
    }

    if (pStance === '御主出手') {
      resolveMasterMethod(DATA, state, playerCmd && playerCmd.method, enemy, combat, pMods, eMods);
      // 检查敌御主死亡
      if (!combat.isBoss && enemy.masterHealth <= 0 && !enemy.masterDead) {
        handleEnemyMasterDeath(DATA, state, enemy, 'player');
        if (!enemy.alive) return endCombat(DATA, state, enemy, 'player_win');
      }
      if (m.health <= 0) return finishEnding(DATA, state, '战死');
    }

    if (eStance === '御主出手' && !enemy.masterDead && !combat.isBoss) {
      // 敌方御主按原型的路线出招（需求 14 F1）。以前只有两种：一半概率打你 12 点健康，一半让你战力 −8
      resolveEnemyMasterMethod(DATA, state, eCmd.method, enemy, combat, pMods, eMods);
      if (m.health <= 0) return finishEnding(DATA, state, '战死');
      // 异能爆发会伤到出手的御主自己
      if (enemy.masterHealth <= 0 && !enemy.masterDead) {
        handleEnemyMasterDeath(DATA, state, enemy, null);
        if (!enemy.alive) return endCombat(DATA, state, enemy, 'player_win');
      }
    }

    // ===== Step 3: 撤退判定 =====
    const pMob = mechLevel(state.servant, '机动');
    const eMob = mechLevel(enemy.servant, '机动');
    const rt = cRules.retreat;
    const stealthRetreat = DATA.rules.mechanisms.气息遮断.retreatBonusPerLevel;
    // 逃脱（当场撤退）：这一回合的姿态虽是「御主出手」，也照样走撤退判定；描写用逃脱自己的句子
    const escape = pMods.retreatNow ? pMods.escapeLog : null;
    if ((pStance === '撤退' || pMods.retreatNow) && !pMods.retreatBlocked && !duelForbidsRetreat(DATA, combat) && !combat.isFinalNight) {
      const rProb = playerRetreatProb(DATA, state, enemy, combat, pMods.retreatBonus);
      if (rngChance(state, rProb)) {
        if (escape) pushMethodLine(DATA, state, escape.methodId, escape.outcome, enemy, combat);
        else {
          const line = pickCombatLine(DATA, state, '撤退', { 结果: '撤退成功', 职阶: state.servant.职阶 }, { targetEnemy: enemy });
          pushLog(state, { type: 'combat', text: line || `你与${state.servant.名}成功脱离了交锋。`, day: w.day });
        }
        return endCombat(DATA, state, enemy, 'player_retreat');
      }
      pMods.powerDelta -= rt.failPowerPenalty;
      if (escape) pushMethodLine(DATA, state, escape.methodId, '失败', enemy, combat);
      else {
        const line = pickCombatLine(DATA, state, '撤退', { 结果: '撤退失败', 职阶: state.servant.职阶 }, { targetEnemy: enemy });
        pushLog(state, { type: 'combat', text: line || `撤退路线被封死，你们陷入被动！`, day: w.day });
      }
    } else if (escape) {
      // 这一战退不得（死斗、终夜）：逃脱没能施展开。界面里这时逃脱是置灰的，这里只防外部调用
      pushMethodLine(DATA, state, escape.methodId, '失败', enemy, combat);
    }
    const eEscape = eMods.retreatNow ? eMods.escapeLog : null;
    if ((eStance === '撤退' || eMods.retreatNow) && !eMods.retreatBlocked && !duelForbidsRetreat(DATA, combat) && !combat.isFinalNight) {
      const rProb = enemyRetreatProb(DATA, state, enemy, combat, eMods.retreatBonus);
      if (rngChance(state, rProb)) {
        if (eEscape) pushEnemyMethodLine(DATA, state, enemy, eEscape.methodId, eEscape.outcome, combat);
        else pushLog(state, { type: 'combat', text: `${enemyServantLabel(enemy)}组见势不妙，抽身撤入了暗影之中。`, day: w.day });
        return endCombat(DATA, state, enemy, 'enemy_retreat');
      }
      eMods.powerDelta -= rt.failPowerPenalty;
      if (eEscape) pushEnemyMethodLine(DATA, state, enemy, eEscape.methodId, '失败', combat);
    } else if (eEscape) {
      pushEnemyMethodLine(DATA, state, enemy, eEscape.methodId, '失败', combat);
    }

    // 弱点「誓约」首回合封宝具
    if (((DATA.rules.weaknessExtras || {}).誓约 || {}).sealsNpOneRound && combat.round === 1 && getIntelLevel(enemy.intelToEnemy) >= 3 && (enemy.servant.弱点 || []).some(wk => wk.键 === '誓约')) {
      if (eStance === '解放宝具') eStance = '正面交锋';
    }

    // 构建双方计算快照
    const pSide = {
      tag: 'player',
      servant: state.servant,
      servantHp: w.servantHp,
      masterHealth: m.health,
      mana: m.mana,
      supplyPower: getMasterSupplyPower(state, DATA),
      supplyZero: combat.playerSupplyZero || !!w.forcedSupply,
      territory: w.territory,
      defendingBase: combat.playerDefendingBase,
      sealEnhance: combat.playerSealEnhance,
      stance: pStance,
      isInitiator: combat.initiator === 'player',
      ambushed: combat.initiator === 'enemy',
      intelOnTargetLv: getIntelLevel(enemy.intelToEnemy),
      exposure: w.exposure,
      transform: combat.playerTransform,
      allyBonus: combat.allyBonusPower,
      fateBonus: combat.playerFateBonus || 0,
      vesselPenalty: w.vesselPenaltyActive && w.storyline === '依代' && w.storylinePos === '己方',
      barrierActive: combat.playerBarrier,
      buffPower: combat.playerBuffPower || 0,
      hexPower: combat.playerHexPower || 0,
      defNpActive: (combat.playerDefBuffRounds || 0) > 0,
      wardActive: pMods.wardActive,
      immuneSources: w.servantImmuneSources,
      temple: !!combat.playerDefendingBase && templeWorkshopOk(DATA, state.servant, playerBase(state).灵脉, w.territory),
    };
    const eSide = {
      tag: 'enemy',
      servant: enemy.servant,
      servantHp: enemy.servantHp,
      masterHealth: enemy.masterHealth,
      mana: enemy.mana,
      supplyPower: enemySupplyPower(enemy, w), // 御主重伤的两天里供魔 −1
      supplyZero: false,
      territory: enemy.territory,
      defendingBase: combat.enemyDefendingBase,
      sealEnhance: combat.enemySealEnhance,
      stance: eStance,
      isInitiator: combat.initiator === 'enemy',
      ambushed: combat.initiator === 'player',
      intelOnTargetLv: getIntelLevel(enemy.intelOnPlayer),
      exposure: enemy.exposure,
      hunted: enemy.hunted,
      transform: combat.enemyTransform,
      masterDead: enemy.masterDead,
      route: enemy.route, // 御主的路线：圣地克制这类路线特权敌我同规（黑圣杯的敌人没有路线）
      vesselPenalty: w.vesselPenaltyActive && w.storyline === '依代' && w.storylinePos === '敌方' && enemy.servant.链接 === w.storylineServantLink,
      customStrengthBase: enemy.customStrengthBase,
      buffPower: combat.enemyBuffPower || 0,
      hexPower: combat.enemyHexPower || 0,
      defNpActive: (combat.enemyDefBuffRounds || 0) > 0,
      barrierActive: combat.enemyBarrier,
      immuneSources: enemy.immuneSources,
      temple: !!combat.enemyDefendingBase && templeWorkshopOk(DATA, enemy.servant, enemy.baseLey, enemy.territory),
    };

    // ===== Step 4: 宝具解放判定 =====
    let npResolvedAttack = false;
    let pSelfSacrifice = false;
    let eSelfSacrifice = false;
    let pErasureKilled = false;
    let eErasureKilled = false;

    // 只从可解放的宝具里取（常驻宝具不解放）；指定的下标不可解放时退到第一个可解放的
    const pickReleasableNp = (servant, wanted) => {
      const ok = releasableNpIndices(servant);
      if (!ok.length) return null;
      const i = ok.includes(wanted) ? wanted : ok[0];
      return servant.宝具[i];
    };
    const pNp = pStance === '解放宝具' ? pickReleasableNp(state.servant, (playerCmd && playerCmd.npIndex) || 0) : null;
    const eNp = eStance === '解放宝具' ? pickReleasableNp(enemy.servant, eCmd.npIndex || 0) : null;
    if (pStance === '解放宝具' && !pNp) { pStance = '正面交锋'; pSide.stance = pStance; }
    if (eStance === '解放宝具' && !eNp) { eStance = '正面交锋'; eSide.stance = eStance; }

    // 扣除宝具魔力与暴露/真名/崩解
    // 魔力与从者体力在本回合里以 pSide / eSide 快照为准，回合中段统一写回（m.mana = pSide.mana、w.servantHp = pSide.servantHp），
    // 所以这里一律改快照上的值，直接改 m.mana / w.servantHp 会被写回覆盖掉。
    const payNpCost = (side, np, isPlayer) => {
      const gap = side.supplyZero ? 0 : getSupplyGap(side.supplyPower, side.servant, w.moonRule, DATA);
      const rapidRepeat = (np.关键词 || []).includes('连发') && (isPlayer ? combat.playerNpCount : combat.enemyNpCount) >= 1;
      const cost = npManaCost(DATA, np.消耗, gap, rapidRepeat);
      if (isPlayer) {
        combat.playerNpCount += 1;
        if (side.mana >= cost) { side.mana -= cost; }
        else {
          const deficit = cost - side.mana;
          side.mana = 0;
          addMasterHealth(DATA, state, -Math.ceil(deficit * DATA.rules.manaAndRecovery.supplyGap.deficitToHealthRatio));
        }
        const hidden = (np.关键词 || []).includes('隐匿');
        let expAdd = CITY_LEVEL_SCALES.has(np.规模) ? 15 : 8;
        if (hidden) expAdd = Math.floor(expAdd * 0.5);
        w.exposure = clamp(w.exposure + expAdd, 0, 100);
        if (np.暴露真名 && !hidden) { enemy.intelOnPlayer = 100; w.playerNpRevealed = true; }
        if (CITY_LEVEL_SCALES.has(np.规模)) {
          w.collapse = clamp(w.collapse + (DATA.rules.collapse.perCityLevelNp || 4), 0, 100);
        }
        const npDiff = pickServantDiff(DATA, state, '宝具解放');
        pushLog(state, {
          type: 'combat_np',
          text: npDiff ? formatDiffText(DATA, state, npDiff) : `${state.servant.名}解放了宝具——【${np.名}】！`,
          deep: true,
          day: w.day,
          ...(npDiff ? { emoSlot: '宝具解放' } : {}),
        });
      } else {
        combat.enemyNpCount += 1;
        side.mana = Math.max(0, side.mana - cost);
        const hidden = (np.关键词 || []).includes('隐匿');
        if (np.暴露真名 && !hidden) {
          enemy.intelToEnemy = 100;
          enemy.nameRevealed = true;
          enemy.npRevealed = true; // 宝具亮过真名：对别的组也算现身（需求 11 第 3.1 节）
        }
        if (CITY_LEVEL_SCALES.has(np.规模)) {
          w.collapse = clamp(w.collapse + (DATA.rules.collapse.perCityLevelNp || 4), 0, 100);
        }
        // 不暴露真名的宝具（或带隐匿）在看破真名之前不报宝具名，宝具名本身就能让人认出它是谁
        const showNpName = getIntelLevel(enemy.intelToEnemy) >= 3;
        pushLog(state, { type: 'combat_np', text: showNpName ? `${enemyServantLabel(enemy)}解放了宝具——【${np.名}】！` : `${enemyServantLabel(enemy)}解放了宝具！`, day: w.day });
      }
      if ((np.关键词 || []).includes('自我牺牲')) {
        if (isPlayer) pSelfSacrifice = true; else eSelfSacrifice = true;
      }
      if ((np.关键词 || []).includes('无效化')) {
        if (isPlayer) { eMods.nullified = true; if (combat.realityMarble && combat.realityMarble.owner === 'enemy') combat.realityMarble = null; if (combat.armyField && combat.armyField.owner === 'enemy') combat.armyField = null; }
        else if (!avengerMudImmune(DATA, state, enemy)) { pMods.nullified = true; combat.playerBarrier = false; if (combat.realityMarble && combat.realityMarble.owner === 'player') combat.realityMarble = null; if (combat.armyField && combat.armyField.owner === 'player') combat.armyField = null; }
      }
      if ((np.关键词 || []).includes('复活') && !hasMech(side.servant, '复活')) {
        if (isPlayer) w.servantRevivesLeft = Math.max(w.servantRevivesLeft, 1);
        else enemy.revivesLeft = Math.max(enemy.revivesLeft, 1);
      }
      const mode = npMode(np);
      if ((np.关键词 || []).includes('治疗') || mode === '治疗') {
        const hpHeal = 15 + np.威力 * 8;
        const mHeal = 10 + np.威力 * 5;
        side.servantHp = clamp(side.servantHp + hpHeal, 0, 100);
        if (isPlayer) { addMasterHealth(DATA, state, mHeal); w.playerCursedDays = 0; }
        else { enemy.masterHealth = Math.min(enemy.masterHealthMax, enemy.masterHealth + mHeal); enemy.cursedDays = 0; }
      }
      if ((np.关键词 || []).includes('固有结界')) {
        combat.realityMarble = { owner: isPlayer ? 'player' : 'enemy', roundsLeft: cRules.np.realityMarbleDuration };
      }
      if ((np.关键词 || []).includes('军势') || (mode === '场地' && !(np.关键词 || []).includes('固有结界'))) {
        combat.armyField = { owner: isPlayer ? 'player' : 'enemy', roundsLeft: cRules.np.armyDuration };
      }
      // 强化类宝具（含不带固有结界的结界）：本场战力加成；结界护住阵地，加成略低
      if (mode === '强化') {
        const buff = (np.类别 === '结界' ? 4 : 5) * np.威力;
        if (isPlayer) { combat.playerBuffPower = Math.max(combat.playerBuffPower, buff); pSide.buffPower = combat.playerBuffPower; }
        else { combat.enemyBuffPower = Math.max(combat.enemyBuffPower, buff); eSide.buffPower = combat.enemyBuffPower; }
      }
      // 辅佐型从者的强化、治疗、隐匿、妨害宝具：这一场的加持同时落到御主身上（御主手段成功率 +10%、效果 ×1.15）
      if (isPlayer && isSupportServant(state.servant) && (mode === '强化' || mode === '治疗' || mode === '隐匿' || mode === '妨害') && !combat.masterEmpowered) {
        combat.masterEmpowered = true;
        pushLog(state, { type: 'combat', text: `${state.servant.名}的宝具也照在了你身上——这一战，你的手比平时更稳、更准。`, day: w.day });
      }
      // 隐匿类宝具：本场闪避与撤退提升，对手对己方的情报回落
      if (mode === '隐匿') {
        if (isPlayer) { combat.playerVeilRounds = 3; enemy.intelOnPlayer = Math.max(0, enemy.intelOnPlayer - 20); }
        else { combat.enemyVeilRounds = 3; enemy.intelToEnemy = Math.max(enemy.nameRevealed ? 80 : 0, enemy.intelToEnemy - 20); }
      }
      if (np.类别 === '防御' || mode === '防御' || (np.关键词 || []).includes('防御')) {
        const dur = (np.类别 === '强化' || np.类别 === '结界') ? 3 : 1;
        if (isPlayer) { combat.playerDefBuffRounds = Math.max(combat.playerDefBuffRounds, dur); pSide.defNpActive = true; }
        else { combat.enemyDefBuffRounds = Math.max(combat.enemyDefBuffRounds, dur); eSide.defNpActive = true; }
      }
    };

    if (pNp) payNpCost(pSide, pNp, true);
    if (m.health <= 0) return finishEnding(DATA, state, '战死');
    if (eNp) payNpCost(eSide, eNp, false);

    // 计算当前回合战力
    const pPower = calcCombatPower(DATA, state, pSide, eSide, combat, pMods);
    const ePower = calcCombatPower(DATA, state, eSide, pSide, combat, eMods);
    // 同步魔力放出耗魔
    m.mana = pSide.mana;
    enemy.mana = eSide.mana;

    const applyNpHitExtras = (attackerSide, defenderSide, np, isPlayerAtk) => {
      const kws = np.关键词 || [];
      // 契约破坏
      if (kws.includes('契约破坏')) {
        if (isPlayerAtk) {
          enemy.territory = 0;
          enemy.supplyPower = Math.max(1, enemy.supplyPower - 2);
          if (enemy.commandSeals > 0) enemy.commandSeals -= 1;
          else if (!combat.isBoss && rngChance(state, 0.3)) {
            // 契约被切断、又没有令咒可以重新维系：直接解体，不走复活与战斗续行（写快照，回合中段统一写回）
            defenderSide.servantHp = 0;
            eErasureKilled = true;
          }
        } else {
          w.territory = 0;
          if (m.commandSeals > 0) m.commandSeals -= 1;
        }
      }
      // 诅咒
      if (kws.includes('诅咒')) {
        const defMr = mechLevel(defenderSide.servant, '对魔力');
        if (defMr < 3) {
          if (isPlayerAtk) enemy.cursedDays = 2;
          else if (!avengerMudImmune(DATA, state, enemy)) w.playerCursedDays = 2;
        }
      }
      // 即死
      if (kws.includes('即死')) {
        const defMr = mechLevel(defenderSide.servant, '对魔力');
        const mrRes = DATA.rules.mechanisms.对魔力.resistByLevel[String(defMr)] || 0;
        const defInt = mechLevel(defenderSide.servant, '直感');
        const idProb = Math.max(0, (0.1 + np.威力 * 0.05) * (1 - mrRes) - defInt * DATA.rules.mechanisms.直感.instantDeathResistPerLevel);
        if (rngChance(state, idProb)) {
          defenderSide.servantHp = Math.max(0, defenderSide.servantHp - 60);
        }
      }
    };

    const npBaseDamage = (attackerSide, defenderSide, np) => {
      let dmg = (cRules.np.fullDamageBase || 35) + np.威力 * (cRules.np.fullDamagePerPower || 8);
      // 自我牺牲：以命换来的一击，伤害 ×1.4
      if ((np.关键词 || []).includes('自我牺牲')) dmg = Math.round(dmg * cRules.np.sacrificeDamageMult);
      const spMech = specialMechAgainst(attackerSide.servant, defenderSide.servant);
      if (spMech && spMech.参数 && (defenderSide.servant.特性 || []).includes(spMech.参数)) {
        dmg = Math.round(dmg * DATA.rules.mechanisms.特攻.npDamageMult);
      } else if (!spMech && (np.关键词 || []).includes('特攻') && npSpecialTargetMatches(np.特攻对象, defenderSide)) {
        // 宝具关键词「特攻」只对档案写明的对象生效（细则 §4.2）；没写对象的不加成
        dmg = Math.round(dmg * DATA.rules.mechanisms.特攻.npDamageMult);
      }
      return dmg;
    };
    // 特攻对象：「特性:神性」「性别:女」「链接:齐格鲁德」「状态:诅咒」，可用 | 分隔多个
    const npSpecialTargetMatches = (spec, defenderSide) => {
      if (!spec || typeof spec !== 'string') return false;
      const dSvt = defenderSide.servant || {};
      return spec.split('|').some(part => {
        const [k, v] = part.split(':').map(s => (s || '').trim());
        if (!k || !v) return false;
        if (servantSpecMatches(k, v, dSvt)) return true;
        if (k === '状态' && v === '诅咒') return defenderSide.tag === 'player' ? w.playerCursedDays > 0 : (enemy.cursedDays || 0) > 0;
        return false;
      });
    };

    // 只有直伤宝具参与对轰与轰击；强化、治疗、场地、隐匿的效果已在扣魔时生效，本回合照常进入常规交锋
    const isOffensiveNp = (np) => !!np && npMode(np) === '直伤';
    const isDefensiveNp = (np) => !!np && (npMode(np) === '防御' || np.类别 === '防御' || (np.关键词 || []).includes('防御'));
    // 宝具闪避：直感（每场一次）、千里眼、机动差、隐匿宝具，必中无视
    const npDodge = (defSide, atkNp, isPlayerDefending) => {
      if ((atkNp.关键词 || []).includes('必中')) return 0;
      let dodge = 0;
      const MR = DATA.rules.mechanisms;
      const intu = mechLevel(defSide.servant, '直感');
      const usedKey = isPlayerDefending ? 'playerIntuitionUsed' : 'enemyIntuitionUsed';
      if (intu > 0 && !combat[usedKey]) { dodge += MR.直感.dodgeBase + MR.直感.dodgePerLevel * intu; combat[usedKey] = true; }
      dodge += mechLevel(defSide.servant, '千里眼') * MR.千里眼.dodgeNpPerLevel + Math.max(0, (isPlayerDefending ? pMob - eMob : eMob - pMob)) * MR.机动.npDodgePerDiff;
      if (isPlayerDefending) {
        dodge += pMods.dodgeBonus;
        const innate = parseInnate(m.innate);
        if (innate.type === '魔眼·未来视' && !routePerks(DATA, m.route).魔眼专精) dodge += DATA.rules.innateAbilities.effects.魔眼.futureSightDodgePerLevel * innate.level;
        if (combat.playerVeilRounds > 0) dodge += cRules.np.veilDodge;
      } else {
        dodge += eMods.dodgeBonus;
        if (combat.enemyVeilRounds > 0) dodge += cRules.np.veilDodge;
      }
      return clamp(dodge, 0, cRules.np.dodgeCap);
    };
    // 妨害宝具：命中后打一半伤害，压低对手本场战力、缠身持续消耗，并附带关键词效果（契约破坏、诅咒、即死）
    const resolveHexNp = (atkSide, defSide, np, isPlayerAtk) => {
      if (rngChance(state, npDodge(defSide, np, !isPlayerAtk))) {
        pushLog(state, { type: 'combat', text: isPlayerAtk ? `${enemyServantLabel(enemy)}看穿了宝具的来路，及时脱出了它的范围。` : `${state.servant.名}察觉到异样的魔力，抢先一步跳出了敌方宝具的笼罩。`, day: w.day });
        return;
      }
      // 命中：一半宝具伤害，本场压低对手战力 5 × 威力，缠身期间每回合末再消耗 2 × 威力 体力
      const hex = 5 * (np.威力 || 1);
      const half = Math.round(npBaseDamage(atkSide, defSide, np) * 0.5);
      applyDamageWithMitigation(DATA, state, defSide, half, { isNp: true, npPower: np.威力, sourceKey: np.名, attackerIntelLv: atkSide.intelOnTargetLv });
      if (isPlayerAtk) { combat.enemyHexPower = Math.max(combat.enemyHexPower || 0, hex); eSide.hexPower = combat.enemyHexPower; combat.enemyHexDot = Math.max(combat.enemyHexDot || 0, 2 * (np.威力 || 1)); }
      else { combat.playerHexPower = Math.max(combat.playerHexPower || 0, hex); pSide.hexPower = combat.playerHexPower; combat.playerHexDot = Math.max(combat.playerHexDot || 0, 2 * (np.威力 || 1)); }
      applyNpHitExtras(atkSide, defSide, np, isPlayerAtk);
      pushLog(state, { type: 'combat_np', text: isPlayerAtk ? `【${np.名}】缠上了${enemyServantLabel(enemy)}，对方的动作明显迟滞下来。` : `敌方宝具的余韵缠住了${state.servant.名}，出手越来越沉。`, day: w.day });
      const sLabel = state.servant.显示名 || state.servant.名;
      for (const line of pickNpFlavor(DATA, state, np, '压制', isPlayerAtk ? sLabel : enemyServantLabel(enemy), isPlayerAtk ? enemyServantLabel(enemy) : sLabel)) {
        pushLog(state, { type: 'combat', text: line, day: w.day });
      }
    };

    const pOff = isOffensiveNp(pNp);
    const eOff = isOffensiveNp(eNp);
    const pLabel = state.servant.显示名 || state.servant.名;
    const eLabel = enemyServantLabel(enemy);
    // 交锋描写「宝具」「宝具关键词」：宝具结算后按类别与胜负补一句场面，带特殊关键词的再补一句
    const npFlavor = (np, result, isPlayerAtk) => {
      for (const line of pickNpFlavor(DATA, state, np, result, isPlayerAtk ? pLabel : eLabel, isPlayerAtk ? eLabel : pLabel)) {
        pushLog(state, { type: 'combat', text: line, day: w.day });
      }
    };
    // 防御宝具对上直伤宝具：防御威力不低于攻击威力就完全抵消，否则伤害减半；抹消无视防御
    const blockedByDef = (defNp, atkNp) => !!defNp && isDefensiveNp(defNp) && !(atkNp.关键词 || []).includes('抹消');

    if (pOff && eOff) {
      npResolvedAttack = true;
      const pErase = (pNp.关键词 || []).includes('抹消');
      const eErase = (eNp.关键词 || []).includes('抹消');

      if (pErase && eErase) {
        // 双抹消湮灭（引擎数值与细则 §6.2）
        const back = cRules.np.doubleErasureBacklashHp || 60;
        pSide.servantHp = Math.max(0, pSide.servantHp - back);
        eSide.servantHp = Math.max(0, eSide.servantHp - back);
        pushLog(state, { type: 'combat_np', text: `两道概念抹消在半空对撞湮灭，双方灵基同遭剧烈反噬！`, day: w.day });
      } else if (pErase) {
        eSide.servantHp = 0;
        eErasureKilled = true;
        pushLog(state, { type: 'combat_np', text: `【${pNp.名}】抹消了${eLabel}的存在！`, day: w.day });
        npFlavor(pNp, '压制', true);
      } else if (eErase) {
        pSide.servantHp = 0;
        pErasureKilled = true;
        pushLog(state, { type: 'combat_np', text: `${eLabel}的【${eNp.名}】抹消了${pLabel}的灵基！`, day: w.day });
        npFlavor(eNp, '压制', false);
      } else {
        const nc = cRules.np;
        const pScore = pNp.威力 * nc.clashPowerCoeff + (pPower - ePower) * nc.clashCombatDiffCoeff + (pSelfSacrifice ? nc.sacrificeClashBonus : 0) + rngInt(state, nc.clashRandomSwing[0], nc.clashRandomSwing[1]);
        const eScore = eNp.威力 * nc.clashPowerCoeff + (ePower - pPower) * nc.clashCombatDiffCoeff + (eSelfSacrifice ? nc.sacrificeClashBonus : 0) + rngInt(state, nc.clashRandomSwing[0], nc.clashRandomSwing[1]);
        const diff = pScore - eScore;
        if (diff >= nc.clashWinMargin) {
          const dmg = npBaseDamage(pSide, eSide, pNp);
          applyDamageWithMitigation(DATA, state, eSide, dmg, { isNp: true, npPower: pNp.威力, sourceKey: pNp.名, attackerIntelLv: pSide.intelOnTargetLv });
          applyNpHitExtras(pSide, eSide, pNp, true);
          npFlavor(pNp, '压制', true);
        } else if (diff <= -nc.clashWinMargin) {
          const dmg = npBaseDamage(eSide, pSide, eNp);
          applyDamageWithMitigation(DATA, state, pSide, dmg, { isNp: true, npPower: eNp.威力, sourceKey: eNp.名, attackerIntelLv: eSide.intelOnTargetLv });
          applyNpHitExtras(eSide, pSide, eNp, false);
          npFlavor(pNp, '被压制', true);
        } else {
          const dP = Math.round(npBaseDamage(eSide, pSide, eNp) * nc.drawDamageRatio);
          const dE = Math.round(npBaseDamage(pSide, eSide, pNp) * nc.drawDamageRatio);
          applyDamageWithMitigation(DATA, state, pSide, dP, { isNp: true, npPower: eNp.威力, sourceKey: eNp.名, attackerIntelLv: eSide.intelOnTargetLv });
          applyDamageWithMitigation(DATA, state, eSide, dE, { isNp: true, npPower: pNp.威力, sourceKey: pNp.名, attackerIntelLv: pSide.intelOnTargetLv });
          npFlavor(pNp, '拉锯', true);
        }
      }
    } else if (eOff && blockedByDef(pNp, eNp)) {
      npResolvedAttack = true;
      if (pNp.威力 < eNp.威力) {
        const dmg = Math.round(npBaseDamage(eSide, pSide, eNp) * cRules.np.defBreakthroughRatio);
        applyDamageWithMitigation(DATA, state, pSide, dmg, { isNp: true, npPower: eNp.威力, sourceKey: eNp.名, attackerIntelLv: eSide.intelOnTargetLv });
      }
      npFlavor(pNp, pNp.威力 < eNp.威力 ? '拉锯' : '压制', true);
    } else if (pOff && blockedByDef(eNp, pNp)) {
      npResolvedAttack = true;
      if (eNp.威力 < pNp.威力) {
        const dmg = Math.round(npBaseDamage(pSide, eSide, pNp) * cRules.np.defBreakthroughRatio);
        applyDamageWithMitigation(DATA, state, eSide, dmg, { isNp: true, npPower: pNp.威力, sourceKey: pNp.名, attackerIntelLv: pSide.intelOnTargetLv });
      }
      npFlavor(pNp, eNp.威力 < pNp.威力 ? '拉锯' : '被压制', true);
    } else if (pOff) {
      npResolvedAttack = true;
      const pErase = (pNp.关键词 || []).includes('抹消');
      if (!rngChance(state, npDodge(eSide, pNp, false))) {
        if (pErase) { eSide.servantHp = 0; eErasureKilled = true; }
        else {
          const dmg = npBaseDamage(pSide, eSide, pNp);
          applyDamageWithMitigation(DATA, state, eSide, dmg, { isNp: true, npPower: pNp.威力, sourceKey: pNp.名, attackerIntelLv: pSide.intelOnTargetLv });
          applyNpHitExtras(pSide, eSide, pNp, true);
        }
        npFlavor(pNp, '压制', true);
      } else {
        pushLog(state, { type: 'combat', text: `${eLabel}凭借惊人的直觉与机动，险之又险地避开了宝具直击！`, day: w.day });
      }
    } else if (eOff) {
      npResolvedAttack = true;
      const eErase = (eNp.关键词 || []).includes('抹消');
      if (!rngChance(state, npDodge(pSide, eNp, true))) {
        if (eErase) { pSide.servantHp = 0; pErasureKilled = true; }
        else {
          const dmg = npBaseDamage(eSide, pSide, eNp);
          applyDamageWithMitigation(DATA, state, pSide, dmg, { isNp: true, npPower: eNp.威力, sourceKey: eNp.名, attackerIntelLv: eSide.intelOnTargetLv });
          applyNpHitExtras(eSide, pSide, eNp, false);
        }
        npFlavor(eNp, '压制', false);
      } else {
        pushLog(state, { type: 'combat', text: `${pLabel}千钧一发地闪开了敌方宝具的轰击！`, day: w.day });
      }
    }
    // 不打伤害的宝具：妨害要判命中；强化、治疗、场地、隐匿、防御的效果已在扣魔时生效，这里只补场面
    if (pNp && !pOff) {
      if (npMode(pNp) === '妨害') resolveHexNp(pSide, eSide, pNp, true);
      else if (!isDefensiveNp(pNp) || !eOff) npFlavor(pNp, '压制', true);
    }
    if (eNp && !eOff && npMode(eNp) === '妨害') resolveHexNp(eSide, pSide, eNp, false);

    // 带自我牺牲的对军以上宝具在终夜解放：降临地上其余在场的敌组一并卷入（阿拉什的流星一条这一类，以一击终结战争）
    if (pNp && pSelfSacrifice && combat.isFinalNight && !combat.isBoss && AOE_SCALES.has(pNp.规模)) {
      combat.playerSelfSacrificed = true;
      const swept = [];
      for (const e of w.enemies) {
        if (!e.alive || e.id === enemy.id || e.id === w.allyId) continue;
        const side = { tag: 'enemy', servant: e.servant, servantHp: e.servantHp, immuneSources: e.immuneSources || {}, transform: '均衡', territory: 0, defendingBase: false };
        applyDamageWithMitigation(DATA, state, side, npBaseDamage(pSide, side, pNp), { isNp: true, npPower: pNp.威力, sourceKey: pNp.名, attackerIntelLv: getIntelLevel(e.intelToEnemy) });
        e.servantHp = side.servantHp;
        if (e.servantHp <= 0) {
          if (e.revivesLeft > 0) { e.revivesLeft -= 1; e.servantHp = DATA.rules.mechanisms.复活.reviveHp; continue; }
          e.alive = false;
          e.fellTo = 'player';
          w.defeatedCount += 1;
          w.collapse = clamp(w.collapse + (DATA.rules.collapse.perGroupEliminated || 2), 0, 100);
          swept.push(enemyServantLabel(e));
        }
      }
      if (swept.length) pushLog(state, { type: 'combat_np', text: `光芒越过整片降临地，${swept.join('、')}组也被卷进那道光里，再没能站起来。`, deep: true, day: w.day });
    } else if (pSelfSacrifice) {
      combat.playerSelfSacrificed = true;
    }

    // ===== Step 5: 常规交锋结算 =====
    if (!npResolvedAttack) {
      const d = pPower - ePower;
      const probe = (pStance === '牵制试探' || eStance === '牵制试探');
      const dmgScale = (probe ? cRules.probeDamageMult : 1.0) * (duelRule(DATA, combat.duelType).damageMult ?? 1.0);
      const [sdLo, sdHi] = cRules.stalemateDmg;
      const [awLo, awHi] = cRules.advantageWinnerDmg;
      let pDmg = 0, eDmg = 0, resTag = '拉锯';
      if (Math.abs(d) < cRules.stalemateDiff) {
        pDmg = Math.round(rngInt(state, sdLo, sdHi) * dmgScale);
        eDmg = Math.round(rngInt(state, sdLo, sdHi) * dmgScale);
        resTag = '拉锯';
      } else if (d >= cRules.stalemateDiff) {
        eDmg = Math.round((cRules.advantageLoserBase + cRules.advantageLoserCoeff * d) * dmgScale);
        pDmg = Math.round(rngInt(state, awLo, awHi) * dmgScale);
        resTag = '压制';
      } else {
        pDmg = Math.round((cRules.advantageLoserBase + cRules.advantageLoserCoeff * (-d)) * dmgScale);
        eDmg = Math.round(rngInt(state, awLo, awHi) * dmgScale);
        resTag = '被压制';
      }
      if (pMods.halfDamage) pDmg = Math.round(pDmg * DATA.rules.combat.damageMitigation.halfDamage);
      if (eMods.halfDamage) eDmg = Math.round(eDmg * DATA.rules.combat.damageMitigation.halfDamage);

      const realEDmg = applyDamageWithMitigation(DATA, state, eSide, eDmg, { isNp: false, attackerIntelLv: pSide.intelOnTargetLv, ignoreTerrain: combat.realityMarble && combat.realityMarble.owner === 'player' });
      const realPDmg = applyDamageWithMitigation(DATA, state, pSide, pDmg, { isNp: false, attackerIntelLv: eSide.intelOnTargetLv, ignoreTerrain: combat.realityMarble && combat.realityMarble.owner === 'enemy' });

      // 魔力掠夺吸血吸魔
      const pDrain = mechLevel(state.servant, '魔力掠夺');
      if (pDrain > 0 && realEDmg > 0) {
        const drainCfg = DATA.rules.mechanisms.魔力掠夺;
        m.mana = clamp(m.mana + Math.floor(realEDmg * drainCfg.manaDrainRatioPerLevel * pDrain), 0, getManaMax(DATA, state));
        pSide.servantHp = clamp(pSide.servantHp + Math.floor(realEDmg * drainCfg.hpDrainRatioPerLevel * pDrain), 0, 100);
      }

      const roundIntel = probe ? cRules.roundIntelProbe : cRules.roundIntelNormal;
      gainIntelOnEnemy(DATA, state, enemy, roundIntel);
      gainIntelOnPlayer(DATA, state, enemy, roundIntel);

      if (resTag !== '拉锯') {
        const pL = state.servant.显示名 || state.servant.名;
        const eL = enemyServantLabel(enemy);
        const clsLine = resTag === '压制' ? pickClassLine(DATA, state, state.servant, pL, eL, enemy.servant) : pickClassLine(DATA, state, enemy.servant, eL, pL, state.servant);
        if (clsLine) pushLog(state, { type: 'combat', text: clsLine, day: w.day });
      }
      const line = pickCombatLine(DATA, state, '回合', { 姿态: pStance === '牵制试探' ? '牵制试探' : '正面交锋', 结果: resTag }, { targetEnemy: enemy });
      pushLog(state, {
        type: 'combat',
        text: line || `第 ${combat.round} 回合（${resTag}）：${state.servant.名}体力 ${pSide.servantHp}，${enemyServantLabel(enemy)}体力 ${eSide.servantHp}。`,
        day: w.day,
      });
    }

    // 妨害宝具缠身的持续消耗（迷阵、毒雾、血之神殿一类）：每回合末扣体力，不会单靠它把对手磨死（最低留 1）
    if (combat.enemyHexDot > 0 && eSide.servantHp > 1) eSide.servantHp = Math.max(1, eSide.servantHp - combat.enemyHexDot);
    if (combat.playerHexDot > 0 && pSide.servantHp > 1) pSide.servantHp = Math.max(1, pSide.servantHp - combat.playerHexDot);

    // 写回体力
    w.servantHp = pSide.servantHp;
    enemy.servantHp = eSide.servantHp;

    // 自身重伤差分
    if (w.servantHp > 0 && w.servantHp < 30 && !combat.lowHpDiffShown) {
      combat.lowHpDiffShown = true;
      const d = pickServantDiff(DATA, state, '自身重伤');
      if (d) pushLog(state, { type: 'servant_diff', slot: '自身重伤', text: formatDiffText(DATA, state, d), day: w.day });
    }

    // ===== Step 6: 回合末存续判定 =====
    if (pSelfSacrifice) { w.servantHp = 0; pErasureKilled = true; }
    if (eSelfSacrifice) { enemy.servantHp = 0; eErasureKilled = true; }

    // 复活与战斗续行
    if (w.servantHp <= 0 && !pErasureKilled) {
      if (w.servantRevivesLeft > 0) {
        w.servantRevivesLeft -= 1;
        w.servantHp = DATA.rules.mechanisms.复活.reviveHp;
        pushLog(state, { type: 'combat', text: `${state.servant.名}触发「复活」，灵基重塑（体力恢复至 ${w.servantHp}）！`, day: w.day });
      } else {
        const bc = mechLevel(state.servant, '战斗续行');
        const bcR = DATA.rules.mechanisms.战斗续行;
        if (bc > 0 && !combat.playerBcUsed && rngChance(state, bcR.surviveBase + bcR.survivePerLevel * bc)) {
          combat.playerBcUsed = true;
          w.servantHp = bcR.surviveHp;
          pushLog(state, { type: 'combat', text: `${state.servant.名}以「战斗续行」硬生生撑住了致命一击！`, day: w.day });
          const bcDiff = pickServantDiff(DATA, state, '战斗续行', { ctx: { targetEnemy: enemy } });
          if (bcDiff) pushLog(state, { type: 'servant_diff', slot: '战斗续行', text: formatDiffText(DATA, state, bcDiff, { targetEnemy: enemy }), day: w.day });
        }
      }
    }
    if (enemy.servantHp <= 0 && !eErasureKilled) {
      if (enemy.revivesLeft > 0) {
        enemy.revivesLeft -= 1;
        enemy.servantHp = DATA.rules.mechanisms.复活.reviveHp;
        pushLog(state, { type: 'combat', text: `${enemyServantLabel(enemy)}触发「复活」，再度站起！`, day: w.day });
      } else {
        const bc = mechLevel(enemy.servant, '战斗续行');
        const bcR = DATA.rules.mechanisms.战斗续行;
        if (bc > 0 && !combat.enemyBcUsed && rngChance(state, bcR.surviveBase + bcR.survivePerLevel * bc)) {
          combat.enemyBcUsed = true;
          enemy.servantHp = bcR.surviveHp;
        }
      }
    }

    // 场地持续倒计时
    if (combat.realityMarble) {
      combat.realityMarble.roundsLeft -= 1;
      if (combat.realityMarble.owner === 'player') m.mana = Math.max(0, m.mana - 8);
      if (combat.realityMarble.roundsLeft <= 0) combat.realityMarble = null;
    }
    if (combat.armyField) {
      combat.armyField.roundsLeft -= 1;
      if (combat.armyField.roundsLeft <= 0) combat.armyField = null;
    }
    if (combat.playerDefBuffRounds > 0) combat.playerDefBuffRounds -= 1;
    if (combat.enemyDefBuffRounds > 0) combat.enemyDefBuffRounds -= 1;
    if (combat.playerVeilRounds > 0) combat.playerVeilRounds -= 1;
    if (combat.enemyVeilRounds > 0) combat.enemyVeilRounds -= 1;

    // 胜负判定
    if (w.servantHp <= 0 && enemy.servantHp <= 0) {
      return endCombat(DATA, state, enemy, 'mutual');
    }
    if (enemy.servantHp <= 0) {
      return endCombat(DATA, state, enemy, 'player_win');
    }
    if (w.servantHp <= 0) {
      return endCombat(DATA, state, enemy, 'player_servant_fallen');
    }

    // 回合上限
    if (combat.round >= combat.maxRounds) {
      if (combat.isFinalNight) {
        // 终夜第 5 回合体力低者溃退防死循环
        return endCombat(DATA, state, enemy, w.servantHp >= enemy.servantHp ? 'player_win' : 'player_servant_fallen');
      }
      return endCombat(DATA, state, enemy, 'draw');
    }

    combat.round += 1;
    return state;
  }

  // killer：'player' 表示御主死在你手上（暗杀得手、交锋中打到 0、终夜绕后），无主从者会来寻仇（需求 15 第 3.4 节）
  function handleEnemyMasterDeath(DATA, state, enemy, killer) {
    enemy.masterDead = true;
    if (killer) enemy.masterKilledBy = killer;
    const ia = mechLevel(enemy.servant, '单独行动');
    if (ia > 0) {
      enemy.masterlessDaysLeft = ia * DATA.rules.mechanisms.单独行动.masterlessDaysPerLevel;
      // 它知道是谁下的手：对你的情报至少到规则表给的下限
      const floor = (DATA.rules.masterlessRevenge || {}).intelFloor;
      if (killer === 'player' && floor != null && (enemy.intelOnPlayer || 0) < floor) enemy.intelOnPlayer = floor;
      pushLog(state, { type: 'combat', text: `${enemyMasterLabel(enemy)}倒下了，但${enemyServantLabel(enemy)}凭借「单独行动」仍在现世存续！`, day: state.war.day });
    } else {
      enemy.servantHp = 0;
      enemy.alive = false;
      pushLog(state, { type: 'combat', text: `${enemyMasterLabel(enemy)}毙命，失去魔力锚点的${enemyServantLabel(enemy)}随之消散！`, day: state.war.day });
    }
  }

  function endCombat(DATA, state, enemy, outcome) {
    const combat = state.combat;
    const w = state.war;
    const isFinal = combat.isFinalNight;
    const isBoss = combat.isBoss;
    state.combat = null;

    // 交锋描写「收尾」与敌御主的败北 / 临终台词
    if (!isBoss) {
      const endTag = enemy.masterDead ? '敌御主死亡'
        : outcome === 'player_win' ? '击败'
        : (outcome === 'player_servant_fallen' || outcome === 'mutual') ? '被击败'
        : state.master.health < 30 ? '御主重伤'
        : (outcome === 'enemy_retreat' || outcome === 'draw') ? '击退' : '';
      const closing = endTag ? pickFreshOnly(state, (DATA.combatLines || []).filter(l => l.类别 === '收尾' && l.结果 === endTag)) : null;
      if (closing) pushLog(state, { type: 'combat', text: renderText(DATA, state, closing.文, { targetEnemy: enemy, location: combat.location }), day: w.day });
      // 败北句是御主带着从者撤走时说的；从者倒下（击败）时不配败北句
      const mSlot = enemy.masterDead ? '临终' : outcome === 'enemy_retreat' ? '败北' : '';
      const mLine = mSlot ? masterLine(DATA, state, enemy, mSlot) : null;
      if (mLine) pushLog(state, { type: 'combat', text: mLine, day: w.day });
    }

    // 起源共振战后心志检定
    const innate = parseInnate(state.master.innate);
    const oeAfter = DATA.rules.innateAbilities.effects.起源觉醒;
    if (innate.type === '起源觉醒' && (isFinal || state.master.health < (oeAfter.resonanceHpThreshold ?? 40))) {
      if (!evalSingleCondition(DATA, state, `检定:心志 ${oeAfter.resonanceWillCheck}`)) {
        const tk = rngChance(state, 0.5) ? '禁忌' : '执念';
        state.master.tendencies[tk] = clamp((state.master.tendencies[tk] || 0) + 1, 0, 10);
      }
    }

    // 战后治疗机制
    const healLv = mechLevel(state.servant, '治疗');
    if (healLv > 0 && w.servantHp > 0) {
      w.servantHp = clamp(w.servantHp + DATA.rules.mechanisms.治疗.servantHpPerLevel * healLv, 0, DATA.rules.meta.servantHpMax);
      addMasterHealth(DATA, state, DATA.rules.mechanisms.治疗.masterHealthPerLevel * healLv);
      w.playerCursedDays = 0;
    }

    if (isBoss && enemy.id === 'boss-black-shadow') {
      if (outcome === 'player_win') {
        w.shadowSlain = true;
        pushLog(state, { type: 'storyline', text: `黑影的核心被一击贯穿，整团阴影化作一滩迅速干涸的黑水。今晚，它再也吞不下任何人了。`, deep: true, day: w.day });
      } else if (outcome === 'player_servant_fallen' || outcome === 'mutual') {
        // 你的从者被拖进泥里：一半会在终夜跟着黑泥站起来
        if (rngChance(state, 0.5)) w.corruptedFallen = (w.corruptedFallen || 0) + 1;
      } else {
        // 你脱身了，黑影转去吞掉别的组
        blackShadowDevour(DATA, state);
      }
    }
    if (outcome === 'player_win') {
      if (!isBoss) {
        enemy.alive = false;
        enemy.fellTo = 'player';
        w.defeatedCount += 1;
        w.collapse = clamp(w.collapse + (DATA.rules.collapse.perGroupEliminated || 2), 0, 100);
        if (w.moonRule === '悬赏某组' && w.moonBountyEnemyId === enemy.id) {
          state.master.commandSeals = clamp(state.master.commandSeals + 1, 0, 4);
        }
        if (enemy.fromCharRole && state.characters[enemy.fromCharRole]) {
          state.characters[enemy.fromCharRole].status = '死亡';
          markFamilyLoss(state, enemy.fromCharRole, '死亡');
        }
        // 你亲手打退的组：交锋日志里已经看着它倒下，不再另发退场通告（overseer.skipFallNoticeOnPlayerKill，2026-12-12）
        if (!overseerRules(DATA).skipFallNoticeOnPlayerKill) {
          const notice = pickNotice(DATA, state, '退场', { fallenClass: enemy.servant.职阶, fallenMaster: enemyMasterLabel(enemy) });
          if (notice) pushLog(state, { type: 'notice', text: notice, day: w.day });
        }
      }
      changeTrust(DATA, state, 8);
      const winDiff = pickServantDiff(DATA, state, '击退强敌', { ctx: { targetEnemy: enemy } });
      if (winDiff) pushLog(state, { type: 'servant_diff', slot: '击退强敌', text: formatDiffText(DATA, state, winDiff, { targetEnemy: enemy }), day: w.day });
      recordKeyEvent(state, `击败 ${isBoss ? enemy.servant.名 : `${enemy.servant.职阶}·${enemy.servant.名}`}`);
      // 联手作战时盟友同样承担战损；终夜连续战间短暂喘息恢复
      if (combat.playerAllyHelp && w.allyId) {
        const allyObj = w.enemies.find(e => e.id === w.allyId && e.alive);
        if (allyObj) allyObj.servantHp = Math.max(15, allyObj.servantHp - rngInt(state, 25, 45));
      }
      if (isFinal) {
        w.servantHp = clamp(w.servantHp + (isBoss ? 25 : 15), 1, 100);
        state.master.mana = clamp(state.master.mana + Math.floor(getManaMax(DATA, state) * 0.25), 0, getManaMax(DATA, state));
        return runFinalNightSequence(DATA, state);
      }
      return finishNightAndDawn(DATA, state);
    }

    if (outcome === 'mutual') {
      if (!isBoss) {
        enemy.alive = false;
        enemy.fellTo = 'player';
        w.defeatedCount += 1;
        w.collapse = clamp(w.collapse + (DATA.rules.collapse.perGroupEliminated || 2), 0, 100);
      }
      w.servantHp = 0;
      const d = pickServantDiff(DATA, state, '先行退场');
      if (d) pushLog(state, { type: 'servant_diff', slot: '先行退场', text: formatDiffText(DATA, state, d), day: w.day });
      // 若已无其他存活敌组，玩家存活抵达圣杯（禁用受肉/从者许愿）
      const remaining = w.enemies.filter(e => e.alive);
      if (remaining.length === 0 && !isBoss) {
        return enterEndingChoice(DATA, state, { servantGone: true });
      }
      if (!w.servantFellDay) w.servantFellDay = w.day; // 相处天数：从者退场的那一天
      state.step = 'servant_fallen';
      return state;
    }

    if (outcome === 'player_servant_fallen') {
      w.servantHp = 0;
      const d = pickServantDiff(DATA, state, '先行退场');
      if (d) pushLog(state, { type: 'servant_diff', slot: '先行退场', text: formatDiffText(DATA, state, d), day: w.day });
      // 终夜败于黑泥 -> 吞没；Avenger 不被黑泥吞下，按终夜的普通败北收场（需求 15 第 3.5 节）
      if (isBoss && enemy.id === 'boss-black-mud') {
        if (!avengerMudImmune(DATA, state, enemy)) return finishEnding(DATA, state, '吞没');
        pushLog(state, { type: 'final_night', text: `${state.servant.名}倒在泥海里，却没有被泥吞下。消散之前，它把你推出了黑泥的边缘。`, deep: true, day: w.day });
      }
      // 终夜败北有概率直接战死（从者是自我牺牲倒下的不算：它是替你挡在了前面）
      if (isFinal && !combat.playerSelfSacrificed && rngChance(state, 0.55)) {
        state.master.health = 0;
        return finishEnding(DATA, state, '战死');
      }
      if (!w.servantFellDay) w.servantFellDay = w.day; // 相处天数：从者退场的那一天
      state.step = 'servant_fallen';
      return state;
    }

    // draw / retreat
    if (outcome === 'enemy_retreat' || (outcome === 'draw' && combat.playerDefendingBase)) changeTrust(DATA, state, 4);
    else if (outcome === 'draw') changeTrust(DATA, state, 2);
    if (isFinal) return runFinalNightSequence(DATA, state);
    return finishNightAndDawn(DATA, state);
  }

  function chooseAfterServantFallen(state, choice, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'servant_fallen') throw new Error(`当前步骤不是 servant_fallen: ${state.step}`);
    if (choice === 'bystander') {
      state.war.bystanderMode = true;
      pushLog(state, { type: 'war', text: `失去了从者的你决定以旁观者的身份活到这场战争的尽头。`, day: state.war.day });
    } else {
      state.war.bystanderMode = true;
    }
    return fastForwardAsBystander(DATA, state);
  }

  // 旁观者：其余各组照常交战到终夜（方案 4 第 7 条「以旁观者身份等到战争结束」）。
  // 期间泡沫崩解照常累积，先到 100 的按泡沫崩解收场；天数推进到最后一天，前世录与成就按实际天数记。
  function fastForwardAsBystander(DATA, state) {
    const w = state.war;
    const rules = DATA.rules;
    const lastDay = warDays(DATA);
    let guard = 0;
    while (w.day < lastDay && guard++ < lastDay + 2) {
      runNpcNightPhase(DATA, state, getWarSegment(DATA, w.day));
      w.collapse = clamp(w.collapse + (rules.collapse.dailyBase || 12), 0, 100);
      if (w.collapse >= (rules.collapse.endThreshold || 100)) return finishEnding(DATA, state, '泡沫崩解');
      w.day += 1;
    }
    return finishEnding(DATA, state, '旁观者');
  }

  // ==================== 6. NPC 自主行动、淘汰节流与黎明结算 ====================
  function finishNightAndDawn(DATA, state) {
    const w = state.war;
    const m = state.master;
    const seg = getWarSegment(DATA, w.day);

    // 0. 暗杀（方案 7.14）：在 NPC 夜战之前判定；当夜已经打过交锋的不会再来，未遂不当场致命
    tryAssassination(DATA, state, seg);

    // 1. NPC 夜晚互打与软节流（引擎数值与细则 §7.3）
    runNpcNightPhase(DATA, state, seg);
    // 执着于你的从者的敌组，今夜有没有察觉它（需求 11 第 3.1 节）
    updateFateNotices(DATA, state);

    // 2. 黎明结算
    const rules = DATA.rules;
    // 魔力恢复
    const manaMax = getManaMax(DATA, state);
    // 据点在灵脉上，黎明多回魔（leyline.dawnManaPerLevel × 灵脉，需求 14 F2）
    const manaRec = Math.floor(manaMax * rules.manaAndRecovery.dawnManaRatio) + Math.floor(w.territory * rules.manaAndRecovery.dawnManaTerritoryCoeff)
      + rules.leyline.dawnManaPerLevel * (playerBase(state).灵脉 || 0);
    m.mana = clamp(m.mana + manaRec, 0, manaMax);

    // 供魔差与诅咒（强化补魔开着时从者按供魔差 0 回复，御主多付一份健康）
    const gapRaw = getSupplyGap(getMasterSupplyPower(state, DATA), state.servant, w.moonRule, DATA);
    let forced = !!w.forcedSupply && gapRaw > 0 && !w.bystanderMode;
    if (forced && !forcedSupplyHolds(DATA, m.health, gapRaw, rules.manaAndRecovery.supplyGap.forcedDawnHealthPerGap)) {
      forced = false;
      w.forcedSupply = false;
      pushLog(state, { type: 'dawn', text: `天亮前你在冷汗里醒来，身体已经撑不住强行供魔，只能先停下。`, day: w.day });
    }
    const gap = forced ? 0 : gapRaw;
    if (w.playerCursedDays > 0) {
      w.playerCursedDays -= 1;
      w.servantHp = Math.max(1, w.servantHp - 8);
    } else if (!w.bystanderMode) {
      const svtRec = gap <= 0
        ? (rules.manaAndRecovery.dawnServantHpBase + Math.floor(w.territory / 20) * rules.manaAndRecovery.dawnServantHpPerTerritory20)
        : Math.max(0, rules.manaAndRecovery.dawnServantHpBase - rules.manaAndRecovery.dawnServantHpGapPenalty * gap);
      w.servantHp = clamp(w.servantHp + svtRec, 0, rules.meta.servantHpMax);
      if (gap <= 0 && !forced && !hasFlag(state, '负伤旧患')) {
        addMasterHealth(DATA, state, rules.manaAndRecovery.dawnMasterHealthBase);
      }
    }
    if (forced) {
      addMasterHealth(DATA, state, -gapRaw * rules.manaAndRecovery.supplyGap.forcedDawnHealthPerGap);
      sayServantOnce(DATA, state, '强化补魔', '强化补魔');
    } else if (gap > 0) {
      addMasterHealth(DATA, state, -gap * rules.manaAndRecovery.supplyGap.dawnHealthPenaltyPerGap);
    }

    // 治疗机制黎明回血
    const healLv = mechLevel(state.servant, '治疗');
    if (healLv > 0 && w.servantHp > 0) {
      w.servantHp = clamp(w.servantHp + DATA.rules.mechanisms.治疗.servantHpPerLevel * healLv, 0, DATA.rules.meta.servantHpMax);
      addMasterHealth(DATA, state, DATA.rules.mechanisms.治疗.masterHealthPerLevel * healLv);
      w.playerCursedDays = 0;
    }

    // 道具作成机制定期产道具
    const icLv = mechLevel(state.servant, '道具作成');
    if (icLv > 0 && (w.day % Math.max(1, rules.mechanisms.道具作成.intervalBase - icLv) === 0) && m.items.length < (rules.meta.maxItemsHeld || 5)) {
      const item = rngPick(state, rules.items);
      if (item) {
        m.items.push(item.id);
        pushLog(state, { type: 'dawn', text: `${state.servant.名}以「道具作成」为你备好了「${item.名}」。`, day: w.day });
      }
    }

    // 暴露自然衰减 -3；斡旋来的休战倒计时
    w.exposure = clamp(w.exposure - 3, 0, 100);
    for (const k of Object.keys(w.truces || {})) { w.truces[k] -= 1; if (w.truces[k] <= 0) delete w.truces[k]; }

    // 域外线黎明心志检定
    if (w.storyline === '域外') {
      if (!evalSingleCondition(DATA, state, '检定:心志 50')) {
        m.tendencies.禁忌 = clamp((m.tendencies.禁忌 || 0) + 1, 0, 10);
        addMasterHealth(DATA, state, -5);
        pushLog(state, { type: 'storyline', text: `黎明前的梦境里传来不可名状的低语，你头痛欲裂（健康 -5）。`, day: w.day });
      }
    }

    // 依代线原主意识浮现标记
    w.vesselPenaltyActive = (w.storyline === '依代' && w.storylineStage === '揭露' && rngChance(state, 0.4));

    // 御主死亡判定
    if (m.health <= 0) return finishEnding(DATA, state, '战死');

    // 泡沫崩解每日基础 +12
    w.collapse = clamp(w.collapse + (rules.collapse.dailyBase || 12), 0, 100);
    if (w.collapse >= (rules.collapse.endThreshold || 100)) {
      return finishEnding(DATA, state, '泡沫崩解');
    }

    // 使魔每日提供情报
    for (const e of w.enemies) {
      if (e.alive && e.watched) gainIntelOnEnemy(DATA, state, e, 10);
    }
    // 灵脉上的据点好找（需求 14 F2）：据点在灵脉上的一方，对手每夜对它的情报 +nightlyIntelPerLevel × 灵脉；敌我同算，盟友不摸你的底
    const myLey = playerBase(state).灵脉 || 0;
    for (const e of w.enemies) {
      if (!e.alive) continue;
      if (e.baseLey > 0) gainIntelOnEnemy(DATA, state, e, rules.leyline.nightlyIntelPerLevel * e.baseLey, { passive: true });
      if (myLey > 0 && e.id !== w.allyId) gainIntelOnPlayer(DATA, state, e, rules.leyline.nightlyIntelPerLevel * myLey, { passive: true });
    }

    // 敌方无主存续衰减与自然回复
    for (const e of w.enemies) {
      if (!e.alive) continue;
      if (e.masterDead) {
        e.masterlessDaysLeft -= 1;
        e.servantHp = Math.max(0, e.servantHp - rules.mechanisms.单独行动.masterlessNightHpLoss);
        if (e.masterlessDaysLeft <= 0 || e.servantHp <= 0) {
          e.alive = false;
          w.collapse = clamp(w.collapse + (rules.collapse.perGroupEliminated || 2), 0, 100);
          const notice = fallNotice(DATA, state, e);
          if (notice) pushLog(state, { type: 'notice', text: notice, day: w.day });
        }
      } else {
        e.mana = clamp(e.mana + Math.floor(e.manaMax * 0.25) + rules.leyline.dawnManaPerLevel * (e.baseLey || 0), 0, e.manaMax);
        if (e.cursedDays > 0) { e.cursedDays -= 1; e.servantHp = Math.max(1, e.servantHp - 8); }
        else e.servantHp = clamp(e.servantHp + 8, 0, 100);
        e.exposure = clamp(e.exposure - 3, 0, 100);
      }
    }

    // 宿缘对象这一夜有没有现身、有没有退场（需求 11）
    checkFateEvents(DATA, state);

    // 推进天数。从这里到白天开始之间写的日志都属于新一天的黎明：w.timeOfDay 还停在「夜晚」，所以逐条标上「黎明」，
    // 免得日志显示成「第 N+1 天 · 夜晚」、深入简报写成「第 N+1 夜」
    w.day += 1;
    const nextSeg = getWarSegment(DATA, w.day);

    // 监督者：暴露 >= 60 时警告一次；有组退场的第一天黎明宣读通告
    if (w.exposure >= 60 && !w.overseerWarned) {
      const warn = overseerLine(DATA, state, '警告');
      if (warn) { pushLog(state, { type: 'notice', text: warn, day: w.day, timeOfDay: '黎明' }); w.overseerWarned = true; }
    }
    const goneNow = w.enemies.filter(e => !e.alive).length;
    if (goneNow > (w.overseerAnnounced || 0)) {
      w.overseerAnnounced = goneNow;
      // 监督者亲自宣读最多 overseer.dawnAnnounceMax 次（头一回有组退场之后）；以后的退场由退场通告或风声带过（2026-12-12）
      if ((w.overseerAnnounceCount || 0) < overseerRules(DATA).dawnAnnounceMax) {
        w.overseerAnnounceCount = (w.overseerAnnounceCount || 0) + 1;
        const ann = overseerLine(DATA, state, '通告');
        if (ann) pushLog(state, { type: 'notice', text: ann, day: w.day, timeOfDay: '黎明' });
      }
    }
    // 城市风物：新的一天开头补一句这座城市的样子（每句一局只出一次）
    const cityLines = (state.city && Array.isArray(state.city.风物)) ? state.city.风物.map((text, i) => ({ id: `${state.city.id || state.city.名}:风物:${i}`, text })) : [];
    const flavor = pickFreshOnly(state, cityLines);
    if (flavor) pushLog(state, { type: 'dawn', text: flavor.text, day: w.day, timeOfDay: '黎明' });

    // 默认随天段推进事件线阶段
    if (w.storyline === '黑圣杯') {
      if (nextSeg === '中期' && !w.storylineStage) w.storylineStage = '征兆';
      else if (nextSeg === '后期' && w.storylineStage !== '揭露' && w.storylineStage !== '终局') w.storylineStage = '揭露';
      else if (nextSeg === '终夜') w.storylineStage = '终局';
    } else if (w.storyline !== '无') {
      if (nextSeg === '中期' && w.storylineStage === '征兆') w.storylineStage = '揭露';
      else if (nextSeg === '后期' && (w.storylineStage === '征兆' || w.storylineStage === '揭露')) w.storylineStage = '抉择';
      else if (nextSeg === '终夜') w.storylineStage = '终局';
    }

    // 月下频道每晚规则轮换
    if (w.storyline === '月下频道') {
      w.moonRule = rngPick(state, MOON_RULE_LIST);
      const alive = w.enemies.filter(e => e.alive);
      if (w.moonRule === '全员情报公开一级') {
        for (const e of alive) gainIntelOnEnemy(DATA, state, e, 25);
      } else if (w.moonRule === '悬赏某组' && alive.length) {
        w.moonBountyEnemyId = rngPick(state, alive).id;
      } else if (w.moonRule === '指定两组强制休战' && alive.length) {
        w.moonTruceEnemyId = rngPick(state, alive).id;
      }
      const ruleObj = rngPick(state, (DATA.moonRules || []).filter(r => r.规则 === w.moonRule));
      pushLog(state, {
        type: 'moon_rule',
        rule: w.moonRule,
        text: ruleObj ? renderText(DATA, state, ruleObj.文) : `【月下频道·今晚特别规则】${w.moonRule}！`,
        day: w.day,
        timeOfDay: '黎明',
      });
    }

    // 监督者悬赏追加令咒（中期/后期小概率触发）：以前只发通告、不加令咒；令咒上限 4 划只有这一条来源（方案 5.1）
    if ((nextSeg === '中期' || nextSeg === '后期') && m.commandSeals < 4 && rngChance(state, overseerRules(DATA).sealBountyProb)) {
      m.commandSeals = clamp(m.commandSeals + 1, 0, (rules.meta && rules.meta.commandSealMax) || 4);
      const addNotice = pickNotice(DATA, state, '追加令咒');
      if (addNotice) pushLog(state, { type: 'notice', text: addNotice, day: w.day, timeOfDay: '黎明' });
    }

    // 若全部敌组已退场或到达最后一天 -> 终夜
    const stillAlive = w.enemies.filter(e => e.alive);
    if (stillAlive.length === 0 || w.day >= warDays(DATA)) {
      w.day = Math.min(w.day, warDays(DATA));
      return enterFinalNight(DATA, state);
    }

    w.timeOfDay = '白天';
    state.step = 'war_day';
    return state;
  }

  function runNpcNightPhase(DATA, state, seg) {
    const w = state.war;
    const pacing = DATA.rules.enemyAI.npcEliminationPacing;
    // 今夜谁在外面行动（狂化的执着靠这个嗅到对方，需求 11 第 3.1 节）：和你交过手的那组也算
    for (const e of w.enemies) e.activeTonight = false;
    if (w.nightFoughtDay === w.day && w.lastFoughtEnemyId) {
      const lf = w.enemies.find(e => e.id === w.lastFoughtEnemyId);
      if (lf) lf.activeTonight = true;
    }
    const alive = w.enemies.filter(e => e.alive && e.id !== w.lastFoughtEnemyId);
    if (alive.length < 2) return;

    const totalAliveGroups = 1 + w.enemies.filter(e => e.alive).length;
    let intensity = (pacing.encounterIntensity && pacing.encounterIntensity[seg]) || 0.7;
    if (seg === '后期' && totalAliveGroups >= (pacing.lateHighAliveBoost.minAlive || 5)) {
      intensity += (pacing.lateHighAliveBoost.intensityBonus || 0.3);
    }

    const fighters = [];
    for (const e of alive) {
      const tCfg = DATA.rules.enemyAI.tactics[e.tactic] || DATA.rules.enemyAI.tactics['防守'];
      const nAct = rngWeightedPick(state, Object.entries(tCfg.night), x => x[1])[0];
      if (nAct === '袭击' || nAct === '侦察' || nAct === '狩猎' || (seg === '后期' && totalAliveGroups >= 5)) {
        fighters.push(e);
        if (nAct === '狩猎') { e.hunted = true; e.exposure = clamp(e.exposure + 15, 0, 100); }
      } else if (nAct === '守阵') {
        e.territory = clamp(e.territory + Math.round(5 * (1 + DATA.rules.leyline.workshopMultPerLevel * (e.baseLey || 0))), 0, 100);
      } else {
        e.exposure = clamp(e.exposure - 8, 0, 100);
      }
    }

    // 中后期若活跃交战组不足但存活组偏多，补入敌方遭遇（保持终夜存活稳定落在 2–4 组）
    if ((seg === '中期' || seg === '后期') && fighters.length < 2 && alive.length >= 3) {
      const extra = rngShuffle(state, alive.filter(e => !fighters.includes(e)));
      while (fighters.length < Math.min(4, alive.length) && extra.length) fighters.push(extra.shift());
    }

    for (const e of fighters) e.activeTonight = true;

    // 斡旋挑起的一对：今晚一定撞上（不受烈度与软节流的配对影响），其余组照常配对
    let pairList = [];
    const inc = w.incitedPair;
    w.incitedPair = null;
    const incA = inc ? w.enemies.find(e => e.id === inc[0] && e.alive) : null;
    const incB = inc ? w.enemies.find(e => e.id === inc[1] && e.alive) : null;
    if (incA && incB) pairList.push([incA, incB, true]);
    // 执着（需求 11 第 3.2 节）：执着的一方察觉目标现身后，当夜一定找上门；一夜最多一对，斡旋挑起的那对优先
    const obsCands = [];
    for (const a of alive) {
      if (a === incA || a === incB) continue;
      for (const b of alive) {
        if (b === a || b === incA || b === incB) continue;
        if (obsessionOf(DATA, a.servant, b.servant) && !areFateFriends(DATA, a.servant, b.servant) && npcRevealedToNpc(a, b)) obsCands.push([a, b]);
      }
    }
    const obsPair = obsCands.length ? (obsCands.length === 1 ? obsCands[0] : rngPick(state, obsCands)) : null;
    if (obsPair) {
      pairList.push([obsPair[0], obsPair[1], true, true]);
      obsPair[0].activeTonight = true;
      obsPair[1].activeTonight = true;
    }
    const shuffled = rngShuffle(state, fighters.filter(e => e !== incA && e !== incB && !(obsPair && obsPair.includes(e))));
    for (let i = 0; i + 1 < shuffled.length; i += 2) {
      // 挚友两组不互相配对：和后面一组换一换，换不开就今晚不打（需求 11 第 3.3 节）
      if (areFateFriends(DATA, shuffled[i].servant, shuffled[i + 1].servant) && i + 2 < shuffled.length) {
        [shuffled[i + 1], shuffled[i + 2]] = [shuffled[i + 2], shuffled[i + 1]];
      }
      if (areFateFriends(DATA, shuffled[i].servant, shuffled[i + 1].servant)) continue;
      pairList.push([shuffled[i], shuffled[i + 1], false]);
    }
    for (const [a, b, forced, byObsession] of pairList) {
      if (!forced && !rngChance(state, Math.min(1, intensity))) continue;
      // 打过照面的组彼此算现身
      (a.metIds = a.metIds || {})[b.id] = true;
      (b.metIds = b.metIds || {})[a.id] = true;
      // 执着找上门的那一对按对决打：死斗时双方前期就会动用宝具
      const relAB = byObsession ? getRelationBetween(DATA, a.servant.链接, b.servant.链接) : null;
      const fierce = !!relAB && relAB.rel.对决 === '死斗';
      const baseStr = DATA.rules.combat.baseStrength;
      const pA = (baseStr[a.servant.强度] || 64) - 8 * getSupplyGap(enemySupplyPower(a, w), a.servant, w.moonRule, DATA) + rngInt(state, -18, 18);
      const pB = (baseStr[b.servant.强度] || 64) - 8 * getSupplyGap(enemySupplyPower(b, w), b.servant, w.moonRule, DATA) + rngInt(state, -18, 18);
      const diff = pA - pB;
      // 中后期 NPC 交锋会动用宝具，伤亡烈度更高；对城以上宝具同步推进泡沫崩解
      const npBonus = (seg === '前期' && !fierce) ? 0 : rngInt(state, 15, 32);
      if (seg !== '前期') {
        for (const side of [a, b]) {
          if (side.servant.宝具 && side.servant.宝具.some(np => CITY_LEVEL_SCALES.has(np.规模)) && rngChance(state, 0.35)) {
            w.collapse = clamp(w.collapse + (DATA.rules.collapse.perCityLevelNp || 4), 0, 100);
          }
        }
      }
      const dmgA = diff >= 8 ? rngInt(state, 12, 24) : (rngInt(state, 28, 48) + npBonus);
      const dmgB = diff <= -8 ? rngInt(state, 12, 24) : (rngInt(state, 28, 48) + npBonus);
      a.servantHp = Math.max(0, a.servantHp - dmgA);
      b.servantHp = Math.max(0, b.servantHp - dmgB);

      const loc = rngPick(state, (state.city && state.city.地点 && state.city.地点.战场) || [{ 名: '旧街区' }]).名;
      // 远望夜战（方案 7.14）：带千里眼的从者有 20% + 20%/级 的概率亲眼看见这场交手，两组情报各 +(3 + 3 × 级)（再乘千里眼的情报倍率），
      // 日志写成亲眼所见，替掉道听途说的传闻
      const cvLv = (!w.bystanderMode && state.servant && w.servantHp > 0) ? mechLevel(state.servant, '千里眼') : 0;
      if (cvLv > 0 && rngChance(state, 0.2 + 0.2 * cvLv)) {
        gainIntelOnEnemy(DATA, state, a, 3 + 3 * cvLv);
        gainIntelOnEnemy(DATA, state, b, 3 + 3 * cvLv);
        const lead = dmgA < dmgB ? a : (dmgB < dmgA ? b : null);
        const how = lead ? `${enemyServantLabel(lead)}组占了上风` : '双方都伤得不轻';
        // 先写看见了什么，再接从者的一句（差分里的 {敌从者} 是交手的第一组）
        pushLog(state, { type: 'watch', text: `${state.servant.名}的千里眼越过大半座城，把${loc}的那场交手看得一清二楚：${enemyServantLabel(a)}组对上${enemyServantLabel(b)}组，${how}。`, day: w.day, location: loc });
        const d = pickServantDiff(DATA, state, '远望夜战', { ctx: { targetEnemy: a } });
        if (d) pushLog(state, { type: 'servant_diff', slot: '远望夜战', text: formatDiffText(DATA, state, d, { targetEnemy: a }), day: w.day });
      } else {
        // 撞上的两组有执着或死斗的宿缘时，优先挑写宿缘的传闻；没有宿缘就只挑普通传闻（需求 11 第 5 节）
        const rumorCtx = { fatePair: [a, b] };
        const isFateRumor = r => (r.条件 || []).some(c => typeof c === 'string' && c.startsWith('宿缘'));
        const okRumors = (DATA.rumors || []).filter(r => evalConditions(DATA, state, r.条件, rumorCtx));
        const fateRumors = okRumors.filter(isFateRumor);
        const rumorObj = pickFresh(state, fateRumors.length ? fateRumors : okRumors.filter(r => !isFateRumor(r)));
        // 写执着的传闻里 {甲} 是追的那一方
        const [ra, rb] = (obsessionOf(DATA, b.servant, a.servant) && !obsessionOf(DATA, a.servant, b.servant)) ? [b, a] : [a, b];
        const rumorText = rumorObj
          ? renderText(DATA, state, rumorObj.文, { groupA: `${enemyServantLabel(ra)}组`, groupB: `${enemyServantLabel(rb)}组`, location: loc })
          : `昨夜在${loc}一带传来剧烈魔力波动，似乎是${enemyServantLabel(a)}组与${enemyServantLabel(b)}组发生了冲突。`;
        pushLog(state, { type: 'rumor', text: rumorText, day: w.day, rumorId: rumorObj ? rumorObj.id : null, enemyIds: [a.id, b.id] });
      }

      // 软节流：前期最多淘汰 1 组
      const handleNpcFall = (loser) => {
        if (loser.servantHp > 0) return;
        if (seg === '前期' && w.npcDeathsEarly >= (pacing.earlyStageMaxDeaths || 1)) {
          loser.servantHp = 18;
          return;
        }
        if (loser.revivesLeft > 0) { loser.revivesLeft -= 1; loser.servantHp = DATA.rules.mechanisms.复活.reviveHp; return; }
        loser.alive = false;
        loser.fellTo = 'other';
        if (seg === '前期') w.npcDeathsEarly += 1;
        if (w.allyId === loser.id) w.allyId = null;
        w.collapse = clamp(w.collapse + (DATA.rules.collapse.perGroupEliminated || 2), 0, 100);
        const notice = fallNotice(DATA, state, loser);
        if (notice) pushLog(state, { type: 'notice', text: notice, day: w.day });
      };
      handleNpcFall(a);
      handleNpcFall(b);
    }

    // 黑圣杯揭露之夜：玩家没走夜晚行动（旁观者快进）时，黑影在这里吞掉一组
    if (w.storyline === '黑圣杯' && w.storylineStage === '揭露' && !w.blackShadowAppeared) {
      w.blackShadowAppeared = true;
      blackShadowDevour(DATA, state);
    }
  }

  // 黑影盯上谁：落单（没有同盟）的组更容易被盯上；暴露越高、禁忌越深（>= 4）越会把它引来
  function blackShadowTargetsPlayer(state) {
    const w = state.war;
    if (w.bystanderMode || !state.servant || w.servantHp <= 0) return false;
    let p = 0.2 + w.exposure * 0.004 + ((state.master.tendencies.禁忌 || 0) >= 4 ? 0.2 : 0);
    if (w.allyId) p *= 0.5;
    return rngChance(state, clamp(p, 0.1, 0.7));
  }
  // Avenger 与黑泥（需求 15 第 3.5 节）：只在黑圣杯线终夜那场黑泥战生效——你的从者是 Avenger 时，
  // 黑泥宝具的诅咒与无效化对它无效、输了也不进「吞没」。黑影、别处的诅咒、其他事件线都不变
  function avengerMudImmune(DATA, state, enemy) {
    const bm = DATA.rules.blackGrailEnemies && DATA.rules.blackGrailEnemies.黑泥;
    return !!(bm && bm.avengerImmune && enemy && enemy.id === 'boss-black-mud' && state.servant && state.servant.职阶 === 'Avenger');
  }

  // 黑影吞掉一组落单的敌组；被吞的从者一半在终夜黑化，跟着黑泥再次站起来（细则 8.3）
  function blackShadowDevour(DATA, state) {
    const w = state.war;
    const lone = w.enemies.filter(e => e.alive && e.id !== w.allyId);
    if (!lone.length) return null;
    const victim = rngWeightedPick(state, lone, e => 1 + (e.exposure || 0));
    victim.alive = false;
    victim.fellTo = 'other';
    w.collapse = clamp(w.collapse + 4, 0, 100);
    pushLog(state, { type: 'storyline', text: `漆黑的阴影在街巷间吞噬了${enemyServantLabel(victim)}组，空气中弥漫着不祥的泥腥味。`, day: w.day });
    if (rngChance(state, ((DATA.rules.blackGrailEnemies && DATA.rules.blackGrailEnemies.黑影) || {}).corruptFallenNpcProb || 0.5)) {
      w.corruptedFallen = (w.corruptedFallen || 0) + 1;
      pushLog(state, { type: 'storyline', text: `被吞噬的${victim.servant.职阶}没有就此消散——它的灵基被拖进了地脉深处的泥里。`, day: w.day });
    }
    return victim;
  }
  function buildBlackShadow(DATA, state) {
    const sh = (DATA.rules.blackGrailEnemies && DATA.rules.blackGrailEnemies.黑影) || {};
    const w = state.war;
    return {
      id: 'boss-black-shadow',
      bossLabel: '黑影',
      masterName: '黑影',
      masterGender: '不明',
      appearance: '没有面孔的漆黑人影',
      masterHealth: 999,
      masterHealthMax: 999,
      mana: 999,
      manaMax: 999,
      supplyPower: 5,
      commandSeals: 0,
      territory: 0,
      exposure: 100,
      tactic: '疯狂',
      servant: {
        链接: '黑影', 名: '黑影', 职阶: 'Avenger', 强度: 'A', 知名度: 'E',
        地域: [], 性格标签: ['邪恶'], 特性: ['魔性'], 供魔需求: 1,
        机制: sh.mechanisms || [], 宝具: sh.np ? [sh.np] : [], 弱点: [{ 键: '部位', 参数: '核心' }],
      },
      customStrengthBase: sh.strengthBase || 88,
      servantHp: sh.hpMax || 110,
      revivesLeft: 0,
      immuneSources: {},
      alive: true,
      // 预警过的御主一眼看穿它的核心（情报 3 级：不死身失效、部位弱点生效）
      intelToEnemy: w.forewarned ? 80 : 20,
      intelOnPlayer: 100,
    };
  }

  // ==================== 7. 终夜与终局抉择 ====================
  function enterFinalNight(DATA, state) {
    const w = state.war;
    w.reachedFinalNight = true; // 成就键「本世.终夜」用（2026-12-12）
    w.timeOfDay = '夜晚';
    const descLoc = rngPick(state, (state.city && state.city.地点 && state.city.地点.降临地) || [{ 名: '灵脉圣堂', 类型: '神殿' }]);
    w.currentLocation = descLoc.名;
    w.currentLocationType = descLoc.类型;

    const fnNotice = pickNotice(DATA, state, '终夜');
    if (fnNotice) pushLog(state, { type: 'notice', text: fnNotice, day: w.day });

    const preDiff = pickServantDiff(DATA, state, '终夜之前');
    if (preDiff) pushLog(state, { type: 'servant_diff', slot: '终夜之前', text: formatDiffText(DATA, state, preDiff), deep: true, day: w.day });

    if (w.bystanderMode) {
      return finishEnding(DATA, state, '旁观者');
    }

    w.finalLineEventShown = false;
    w.finalNightEventShown = false;
    return continueFinalNight(DATA, state);
  }

  // 终夜开场的事件：先是事件线的终局事件（线阶段=终局），再是一条通用终夜事件，然后进入决战序列。
  // 事件结算后（来源 final_night）回到这里，按标记继续往下走。
  function continueFinalNight(DATA, state) {
    const w = state.war;
    const ctx = { stage: '战争', timeOfDay: '夜晚' };
    if (!w.finalLineEventShown) {
      w.finalLineEventShown = true;
      if (w.storyline && w.storyline !== '无') {
        if (w.storylineStage !== '终局') w.storylineStage = '终局';
        const linePool = w.storyline === '黑圣杯' ? DATA.warBlackGrailEvents
          : w.storyline === '依代' ? DATA.lineVesselEvents
          : w.storyline === '域外' ? DATA.lineOuterEvents
          : w.storyline === '月下频道' ? DATA.lineMoonEvents : [];
        const finale = (linePool || []).filter(e => !state.seenEventIds[e.id]
          && (e.条件 || []).some(c => typeof c === 'string' && /^线阶段=.*终局/.test(c))
          && evalConditions(DATA, state, e.条件, ctx));
        if (finale.length) {
          state.step = 'war_event';
          prepareEventForPlayer(DATA, state, rngPick(state, finale), { ...ctx, source: 'final_night' });
          return state;
        }
      }
    }
    if (!w.finalNightEventShown) {
      w.finalNightEventShown = true;
      const fnCands = (DATA.warFinalNightEvents || []).filter(e => !state.seenEventIds[e.id] && evalConditions(DATA, state, e.条件, ctx));
      if (fnCands.length) {
        state.step = 'war_event';
        prepareEventForPlayer(DATA, state, rngPick(state, fnCands), { ...ctx, source: 'final_night' });
        return state;
      }
    }
    return runFinalNightSequence(DATA, state);
  }

  // 终夜里对方让出圣杯的概率：人脉、领袖气质、对方伤势、斡旋的积累；挚友那组再 +20%（需求 11 第 3.3 节）
  function finalYieldProb(DATA, state, other) {
    const w = state.war;
    const base = clamp((state.master.stats.人脉 - 45) * 0.008 + mechLevel(state.servant, '领袖气质') * DATA.rules.mechanisms.领袖气质.finalYieldPerLevel + (other.servantHp < 35 ? 0.25 : 0) + 0.1 * (w.diplomacy || 0), 0, 0.55 + 0.05 * Math.min(3, w.diplomacy || 0));
    return Math.min(0.95, base + (areFateFriends(DATA, state.servant, other.servant) ? 0.2 : 0) + knotNegotiateBonus(DATA, other));
  }

  function runFinalNightSequence(DATA, state) {
    const w = state.war;
    // 上一场交锋或混战里退场的宿缘对象（需求 11）
    checkFateEvents(DATA, state);

    // 1. 黑圣杯终夜：黑泥在各组汇集降临地时率先涌出，存活各组联手压制黑泥（每多1组战力-8）
    if (w.storyline === '黑圣杯' && !w.blackMudDefeated) {
      w.blackMudDefeated = true;
      const bm = DATA.rules.blackGrailEnemies.黑泥;
      const survivingOthers = w.enemies.filter(e => e.alive).length;
      const coopReduce = Math.min(3, survivingOthers) * (bm.allyCoopPowerReducePerGroup || 8);
      // 其余存活组在共同对抗黑泥中也损耗体力；Avenger 组不掉（需求 15 第 3.5 节）。照常先掷骰，随机序列不变
      for (const e of w.enemies) {
        if (!e.alive) continue;
        const loss = rngInt(state, 18, 35);
        if (bm.avengerImmune && e.servant && e.servant.职阶 === 'Avenger') continue;
        e.servantHp = Math.max(20, e.servantHp - loss);
      }
      const boss = {
        id: 'boss-black-mud',
        masterName: '黑圣杯',
        masterGender: '不明',
        appearance: '涌动的黑泥',
        masterHealth: 999,
        masterHealthMax: 999,
        mana: 999,
        manaMax: 999,
        supplyPower: 5,
        commandSeals: 0,
        territory: 0,
        exposure: 100,
        servant: {
          链接: '黑泥', 名: '此世全部之恶', 职阶: 'Avenger', 强度: 'S', 知名度: 'E',
          地域: [], 性格标签: ['邪恶'], 特性: ['魔性'], 供魔需求: 1,
          机制: bm.mechanisms, 宝具: [bm.np], 弱点: [],
        },
        customStrengthBase: bm.strengthBase - coopReduce + 6 * (w.corruptedFallen || 0) - (w.shadowSlain ? 6 : 0),
        servantHp: bm.hpMax,
        revivesLeft: 0,
        immuneSources: {},
        alive: true,
        intelToEnemy: 100,
        intelOnPlayer: 100,
      };
      pushLog(state, { type: 'final_night', text: `圣杯裂开，滚烫的黑色泥流涌向整个降临地——在场存活的各组被迫暂且联手抵御！`, deep: true, day: w.day });
      if (avengerMudImmune(DATA, state, boss)) pushLog(state, { type: 'final_night', text: `漆黑的泥流漫过${state.servant.名}的脚踝，却没能在那道为复仇而生的灵基上留下半点污痕。`, day: w.day });
      if (w.corruptedFallen > 0) pushLog(state, { type: 'final_night', text: `泥海里缓缓站起${w.corruptedFallen}道漆黑的身影——是被黑影吞下的从者，如今只剩下替黑泥挥舞兵刃的躯壳。`, day: w.day });
      return startCombat(DATA, state, boss, { isFinalNight: true, isBoss: true, location: w.currentLocation, locationType: w.currentLocationType });
    }

    // 2. 多阵营混战：真正的同步轮次淘汰制（每轮玩家打 1 场的同时，其余外敌两两同步打 1 场；总场次 = ceil(log2(阵营数))）
    // 对你怀恨最深的那组先来找你（稳定排序，没有仇恨时顺序不变）
    let nonAllies = w.enemies.filter(e => e.alive && e.id !== w.allyId).sort((a, b) => (b.grudge || 0) - (a.grudge || 0));
    const ally = w.allyId ? w.enemies.find(e => e.id === w.allyId && e.alive) : null;
    // 挚友那组不与你配对：排到最后；最后只剩你们两组时，先看它肯不肯让出圣杯（需求 11 第 3.3 节）
    const isFriend = e => areFateFriends(DATA, state.servant, e.servant);
    if (nonAllies.some(isFriend)) nonAllies = [...nonAllies.filter(e => !isFriend(e)), ...nonAllies.filter(isFriend)];
    if (nonAllies.length === 1 && !ally && isFriend(nonAllies[0]) && !w.friendYieldTried) {
      w.friendYieldTried = true;
      const f = nonAllies[0];
      if (rngChance(state, finalYieldProb(DATA, state, f))) {
        f.alive = false;
        pushLog(state, { type: 'final_night', text: `降临地前只剩你们两组。${enemyServantLabel(f)}看了${state.servant.名}很久，最终没有拔出兵器，带着${enemyMasterLabel(f)}退出了圣杯之前。`, deep: true, day: w.day });
        return enterEndingChoice(DATA, state, { servantGone: w.servantHp <= 0 });
      }
    }

    if (nonAllies.length > 0) {
      // 若外敌 >= 2，在玩家本轮迎战 nonAllies[0] 的同时，其余外敌两两同步分出胜负
      const playerOpp = nonAllies[0];
      const others = nonAllies.slice(1);
      // 3 阵营（玩家 + 2 外敌）时，仅当玩家非连续蛰伏且暴露最低（或情报优势）时小概率轮空让两外敌先互拼
      if (others.length === 1 && !ally && w.consecutiveLurks === 0 && rngChance(state, 0.35)) {
        const a = playerOpp, b = others[0];
        const baseStr = DATA.rules.combat.baseStrength;
        const pA = (baseStr[a.servant.强度] || 64) + rngInt(state, -15, 15);
        const pB = (baseStr[b.servant.强度] || 64) + rngInt(state, -15, 15);
        const loser = pA >= pB ? b : a;
        const winner = pA >= pB ? a : b;
        loser.alive = false;
        winner.servantHp = clamp(winner.servantHp - rngInt(state, 18, 34) + 12, 35, 100);
        pushLog(state, { type: 'final_night', text: `终夜轮空休整期间，${enemyServantLabel(winner)}组击溃了${enemyServantLabel(loser)}组，随后转向了你！`, day: w.day });
        return startCombat(DATA, state, winner, {
          isFinalNight: true,
          location: w.currentLocation,
          locationType: w.currentLocationType,
        });
      }
      for (let i = 0; i + 1 < others.length; i += 2) {
        // 挚友两组尽量不互相配对（只剩它们两组时终夜也得分出胜负）
        if (areFateFriends(DATA, others[i].servant, others[i + 1].servant) && i + 2 < others.length) {
          [others[i + 1], others[i + 2]] = [others[i + 2], others[i + 1]];
        }
        const a = others[i], b = others[i + 1];
        const baseStr = DATA.rules.combat.baseStrength;
        const pA = (baseStr[a.servant.强度] || 64) + rngInt(state, -15, 15);
        const pB = (baseStr[b.servant.强度] || 64) + rngInt(state, -15, 15);
        const loser = pA >= pB ? b : a;
        const winner = pA >= pB ? a : b;
        loser.alive = false;
        winner.servantHp = clamp(winner.servantHp - rngInt(state, 18, 34) + 12, 35, 100);
        pushLog(state, { type: 'final_night', text: `同一时刻的终夜混战中，${enemyServantLabel(winner)}组击溃了${enemyServantLabel(loser)}组！`, day: w.day });
      }

      const allyBonus = ally ? (10 + DATA.rules.mechanisms.领袖气质.allyPowerPerLevel * Math.max(mechLevel(state.servant, '领袖气质'), mechLevel(ally.servant, '领袖气质'))) : 0;

      // 辅佐型从者的两条路在终夜的收尾（方案 7.13）：
      // 强化御主线——御主手段练到 2 级以上时，决斗前先由御主去解决对方御主（成功率 20% + 8% × 级 + 此世准备，最高 50%）；
      // 对方没有单独行动的从者就此退场，有的进入无主存续
      // 这两条收尾是给正面打不赢的从者另开的路：只给 B 档及以下的辅佐型从者
      const supportPath = isSupportServant(state.servant) && ['B', 'C', 'D'].includes(state.servant.强度);
      if (supportPath && (w.masterBoost || 0) >= 2 && !playerOpp.masterDead && !playerOpp.assassinTried) {
        playerOpp.assassinTried = true;
        if (rngChance(state, clamp(0.2 + 0.08 * w.masterBoost + (w.methodBonus || 0), 0, 0.5))) {
          playerOpp.masterHealth = 0;
          pushLog(state, { type: 'final_night', text: `${state.servant.名}替你牵住了${enemyServantLabel(playerOpp)}，你绕到降临地另一侧，亲手了结了${enemyMasterLabel(playerOpp)}。`, deep: true, day: w.day });
          handleEnemyMasterDeath(DATA, state, playerOpp, 'player');
          if (!playerOpp.alive) return runFinalNightSequence(DATA, state);
        } else {
          pushLog(state, { type: 'final_night', text: `你想绕过从者直取${enemyMasterLabel(playerOpp)}，却被对方察觉，只能退回${state.servant.名}身边。`, day: w.day });
        }
      }
      // 交际线——有盟友时由盟友在你的辅佐下代你迎战第一场（盟友战力 +6、领袖气质每级 +2）；之后的对手照常由你迎战
      if (ally && supportPath && !w.proxyUsed) {
        w.proxyUsed = true;
        const baseStr = DATA.rules.combat.baseStrength;
        const pAlly = (baseStr[ally.servant.强度] || 64) + 6 + DATA.rules.mechanisms.领袖气质.proxyAllyPowerPerLevel * mechLevel(state.servant, '领袖气质') + Math.round(ally.servantHp / 10) + rngInt(state, -15, 15);
        const pOpp = (baseStr[playerOpp.servant.强度] || 64) + Math.round(playerOpp.servantHp / 10) + rngInt(state, -15, 15);
        if (pAlly >= pOpp) {
          playerOpp.alive = false;
          w.defeatedCount += 0;
          ally.servantHp = clamp(ally.servantHp - rngInt(state, 15, 35), 20, 100);
          pushLog(state, { type: 'final_night', text: `${enemyMasterLabel(ally)}的${enemyServantLabel(ally)}在${state.servant.名}的辅佐下挡在最前面，击溃了${enemyServantLabel(playerOpp)}组。`, deep: true, day: w.day });
        } else {
          ally.alive = false;
          w.allyId = null;
          playerOpp.servantHp = clamp(playerOpp.servantHp - rngInt(state, 20, 40), 15, 100);
          pushLog(state, { type: 'final_night', text: `盟友${enemyMasterLabel(ally)}一组没能撑住，倒在了${enemyServantLabel(playerOpp)}面前——接下来只能靠你们自己了。`, deep: true, day: w.day });
        }
        return runFinalNightSequence(DATA, state);
      }

      return startCombat(DATA, state, playerOpp, {
        isFinalNight: true,
        location: w.currentLocation,
        locationType: w.currentLocationType,
        playerAllyHelp: !!ally,
        allyBonusPower: allyBonus,
      });
    }

    // 3. 若只剩玩家与盟友：优先触发 战争-同盟.json「最后两组」或按实力/羁绊决胜
    if (ally && ally.alive) {
      if (!w.finalAllyEventShown) {
        w.finalAllyEventShown = true;
        const lastTwoEvs = (DATA.warAllyEvents || []).filter(e => !state.seenEventIds[e.id] && evalConditions(DATA, state, e.条件, { stage: '战争', timeOfDay: '夜晚', targetEnemy: ally }));
        if (lastTwoEvs.length) {
          state.step = 'war_event';
          prepareEventForPlayer(DATA, state, rngPick(state, lastTwoEvs), { stage: '战争', timeOfDay: '夜晚', targetEnemy: ally, source: 'final_night' });
          return state;
        }
      }
      w.allyId = null;
      // 若高人脉/领袖气质且盟友已重伤，盟友可能主动退让
      // 交际线的终点：斡旋成功越多，盟友越愿意把圣杯让给你；挚友再 +20%
      const yieldProb = finalYieldProb(DATA, state, ally);
      if (rngChance(state, yieldProb)) {
        ally.alive = false;
        pushLog(state, { type: 'final_night', text: `残破的降临地前，${enemyMasterLabel(ally)}看着彼此的伤势，最终收起武器将圣杯让给了你。`, deep: true, day: w.day });
        return enterEndingChoice(DATA, state, { servantGone: w.servantHp <= 0 });
      }
      pushLog(state, { type: 'final_night', text: `降临地只剩下你与昔日的盟友${enemyMasterLabel(ally)}。圣杯只回应唯一的胜者——最终的决斗开始了。`, deep: true, day: w.day });
      return startCombat(DATA, state, ally, {
        isFinalNight: true,
        location: w.currentLocation,
        locationType: w.currentLocationType,
      });
    }

    return enterEndingChoice(DATA, state, { servantGone: w.servantHp <= 0 });
  }

  // 从者对御主愿望的反应。禁忌、复仇类的愿望会被正直的从者反对；与从者自己的愿望同向、或从者忠诚、信赖高时支持；
  // 冷漠或不在乎的从者沉默。没有反应差分的从者什么也不说
  const GOOD_TAGS = ['正义', '慈悲', '骑士道', '母性'];
  const ALOOF_TAGS = ['冷酷', '厌世', '怠惰'];
  function wishReaction(state, wishObj) {
    const tags = state.servant.性格标签 || [];
    const type = wishObj.类型 || '其他';
    const good = tags.some(x => GOOD_TAGS.includes(x));
    if ((type === '禁忌' || type === '复仇') && good) return '反对';
    if (type === '执念' && good && state.war && state.war.grailState === '污染') return '反对';
    if (hasMech(state.servant, '精神异常') || tags.some(x => ALOOF_TAGS.includes(x))) return '沉默';
    const svtWish = state.servant.愿望类型 || '';
    if (type === '守护' && svtWish === '守护某人') return '支持';
    if (tags.includes('忠诚') || (state.war && state.war.trust >= 50)) return '支持';
    return '沉默';
  }

  // 能否破坏圣杯：圣杯被污染（黑圣杯线），或域外线封锁了裂隙、月下频道线拆了 BB 的台（这两条线的结局里写了破坏圣杯的收场）
  function canDestroyGrail(state) {
    const w = state.war;
    if (!w) return false;
    if (w.grailState === '污染') return true;
    if (w.storyline === '域外' && hasFlag(state, '封锁裂隙')) return true;
    if (w.storyline === '月下频道' && hasFlag(state, '拆台频道')) return true;
    return false;
  }

  function enterEndingChoice(DATA, state, opts) {
    const o = opts || {};
    const w = state.war;
    state.phase = 'ending';
    state.step = 'ending_choice';

    const choices = ['夺杯许愿', '放弃圣杯'];
    if (!o.servantGone) {
      choices.push('从者许愿');
      if (w.trust >= 70 && w.grailState === '纯净') choices.push('受肉');
    }
    if (canDestroyGrail(state)) {
      choices.push('破坏圣杯');
    }
    if ((w.grailState === '污染' || w.storyline === '域外') && (state.master.tendencies.禁忌 || 0) >= 7) {
      choices.push('接纳吞没');
    }

    // 生成愿望候选
    const wishCands = (DATA.masterWishes || []).filter(wi => evalConditions(DATA, state, wi.条件, { stage: '终局' }));
    const fallbackWishes = (DATA.masterWishes || []).filter(wi => !wi.条件 || !wi.条件.length);
    const wishes = rngShuffle(state, wishCands.length ? wishCands : fallbackWishes).slice(0, 4);

    // 从者圣杯前愿望差分
    const svtWishDiff = !o.servantGone ? pickServantDiff(DATA, state, '圣杯前·愿望', { reaction: '自己的愿望' }) : null;
    if (svtWishDiff) {
      pushLog(state, { type: 'servant_diff', slot: '圣杯前·愿望', text: formatDiffText(DATA, state, svtWishDiff), deep: true, day: w.day });
    }

    state.currentEvent = {
      type: 'ending_choice',
      choices,
      wishes: wishes.map(wi => ({ id: wi.id, type: wi.类型, text: renderText(DATA, state, wi.愿望) })),
      grailState: w.grailState,
      servantGone: !!o.servantGone,
    };
    return state;
  }

  function chooseEnding(state, choice, wishId, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (state.step !== 'ending_choice') throw new Error(`当前步骤不是 ending_choice: ${state.step}`);
    const w = state.war;
    let endingType = '夺杯许愿';
    let wishObj = null;
    let isServantWish = false;

    if (choice === '受肉' && w.trust >= 70 && w.grailState === '纯净' && w.servantHp > 0) {
      endingType = '受肉';
    } else if (choice === '破坏圣杯' && canDestroyGrail(state)) {
      endingType = '破坏圣杯';
    } else if (choice === '放弃圣杯') {
      endingType = '放弃圣杯';
    } else if (choice === '接纳吞没') {
      endingType = '吞没';
    } else if (choice === '从者许愿' && w.servantHp > 0) {
      endingType = '夺杯许愿';
      isServantWish = true;
    } else {
      endingType = '夺杯许愿';
      wishObj = (DATA.masterWishes || []).find(wi => wi.id === wishId)
        || (DATA.masterWishes || []).find(wi => evalConditions(DATA, state, wi.条件, { stage: '终局' }))
        || (DATA.masterWishes && DATA.masterWishes[0]);
      // 从者听到御主的愿望：按愿望的倾向与从者的性格给出支持、反对或沉默（差分「圣杯前·愿望」的三种反应）
      if (wishObj && state.servant && w.servantHp > 0) {
        const reaction = wishReaction(state, wishObj);
        const rd = pickServantDiff(DATA, state, '圣杯前·愿望', { reaction });
        if (rd) pushLog(state, { type: 'servant_diff', slot: '圣杯前·愿望', text: formatDiffText(DATA, state, rd), deep: true, day: w.day });
        if (reaction === '支持') changeTrust(DATA, state, 2);
      }
    }

    return finishEnding(DATA, state, endingType, { wishObj, isServantWish });
  }

  function finishEnding(DATA, state, endingType, opts) {
    const o = opts || {};
    const w = state.war;
    state.phase = 'ended';
    state.step = 'ended';
    state.combat = null;
    state.currentEvent = null;

    // 离别 / 御主之死差分
    if (state.servant) {
      if (endingType === '战死') {
        const d = pickServantDiff(DATA, state, '御主之死');
        if (d) pushLog(state, { type: 'servant_diff', slot: '御主之死', text: formatDiffText(DATA, state, d), deep: true, day: w ? w.day : 0 });
      } else if (endingType !== '受肉' && endingType !== '中断' && w && w.servantHp > 0) {
        const d = pickServantDiff(DATA, state, '离别');
        if (d) pushLog(state, { type: 'servant_diff', slot: '离别', text: formatDiffText(DATA, state, d), deep: true, day: w.day });
      }
    }

    const ctx = { stage: '终局', endingType };
    // 1. 结局正文（优先事件线结局）
    let endingEntry = null;
    let isStorylineEnding = false;
    if (w && w.storyline !== '无' && DATA.lineEndings && DATA.lineEndings.length) {
      const lc = DATA.lineEndings.filter(e => e.结局 === endingType && evalConditions(DATA, state, e.条件, ctx));
      if (lc.length) { endingEntry = rngPick(state, lc); isStorylineEnding = true; }
    }
    if (!endingEntry) {
      const ec = (DATA.endings || []).filter(e => e.结局 === endingType && evalConditions(DATA, state, e.条件, ctx));
      const fallbackEc = (DATA.endings || []).filter(e => e.结局 === endingType);
      endingEntry = rngPick(state, ec.length ? ec : fallbackEc);
    }
    const endingText = endingEntry ? renderText(DATA, state, endingEntry.正文, ctx) : `第${state.lifeNumber}世以「${endingType}」落幕。`;

    // 2. 愿望实现
    let wishText = '';
    let wishOutcome = '';
    if (endingType === '夺杯许愿') {
      const purity = (w && w.grailState === '污染') ? '污染' : '纯净';
      if (o.isServantWish && state.servant) {
        wishText = state.servant.愿望 || '从者的夙愿';
        const swCands = (DATA.servantWishes || []).filter(sw => sw.愿望类型 === state.servant.愿望类型 && evalConditions(DATA, state, sw.条件, ctx));
        const sw = rngPick(state, swCands.length ? swCands : (DATA.servantWishes || []));
        wishOutcome = sw ? renderText(DATA, state, sw[purity] || sw.纯净, ctx) : '';
      } else if (o.wishObj) {
        wishText = renderText(DATA, state, o.wishObj.愿望, ctx);
        wishOutcome = renderText(DATA, state, o.wishObj[purity] || o.wishObj.纯净, ctx);
      }
    }

    // 3. 后日谈（不久之后 / 几年后 / 多年以后）
    const epilogues = [];
    for (const period of ['不久之后', '几年后', '多年以后']) {
      if (endingType === '受肉' && period === '几年后') {
        const incDiff = pickServantDiff(DATA, state, '受肉之后');
        if (incDiff) {
          epilogues.push({ period, text: formatDiffText(DATA, state, incDiff) });
          continue;
        }
      }
      const cands = (DATA.epilogues || []).filter(ep =>
        Array.isArray(ep.结局) && ep.结局.includes(endingType) &&
        ep.时期 === period && evalConditions(DATA, state, ep.条件, ctx)
      );
      const fb = (DATA.epilogues || []).filter(ep => Array.isArray(ep.结局) && ep.结局.includes(endingType) && ep.时期 === period);
      const picked = rngPick(state, cands.length ? cands : fb);
      if (picked) epilogues.push({ period, text: renderText(DATA, state, picked.文, ctx) });
    }

    // 4. 墓志铭
    const epiMatched = (DATA.epitaphs || []).filter(ep =>
      Array.isArray(ep.结局) && (ep.结局.includes(endingType) || ep.结局.includes('任意')) &&
      evalConditions(DATA, state, ep.条件, ctx)
    );
    // 「任意」结局又没有条件的那句是兜底，只在没有更贴切的墓志铭时用（以前它和其他候选平分，两成多的世拿到它）
    const epiSpecific = epiMatched.filter(ep => ep.结局.includes(endingType) || (Array.isArray(ep.条件) && ep.条件.length));
    const epiCands = epiSpecific.length ? epiSpecific : epiMatched;
    const epiFb = (DATA.epitaphs || []).filter(ep => Array.isArray(ep.结局) && (ep.结局.includes(endingType) || ep.结局.includes('任意')));
    const epiPicked = rngPick(state, epiCands.length ? epiCands : epiFb);
    const epitaph = epiPicked ? renderText(DATA, state, epiPicked.文, ctx) : `${state.master.name}，止步于${state.city ? state.city.名 : '此世'}的「${endingType}」。`;

    state.ending = {
      type: endingType,
      isWin: WIN_ENDINGS.has(endingType),
      isStorylineEnding,
      text: endingText,
      wishText,
      wishOutcome,
      epilogues,
      epitaph,
      deep: !!(endingEntry && endingEntry.深入),
    };

    pushLog(state, { type: 'ending', ending: endingType, text: endingText, deep: state.ending.deep, day: w ? w.day : 0 });
    return state;
  }

  function abandonGame(state) {
    state.phase = 'ended';
    state.step = 'ended';
    state.combat = null;
    state.currentEvent = null;
    state.ending = {
      type: '中断',
      isWin: false,
      isStorylineEnding: false,
      text: '',
      wishText: '',
      wishOutcome: '',
      epilogues: [],
      epitaph: `${state.master.name}，这一世尚未走到尽头，泡沫便提前散去。`,
      deep: false,
    };
    return state;
  }

  // ==================== 8. 存档 / 读档（PRNG 100% 复现 + 内容版本容错） ====================
  function saveState(state) {
    return deepClone({
      formatVersion: 1,
      savedAt: new Date().toISOString(),
      state,
    });
  }

  function loadState(savedPayload, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (!savedPayload || !savedPayload.state || !Array.isArray(savedPayload.state.rngState)) {
      return { ok: false, error: '存档结构损坏或缺少随机数状态', state: null, warnings: [] };
    }
    const state = deepClone(savedPayload.state);
    const warnings = [];
    const curVer = (DATA && DATA.meta && DATA.meta.contentVersion) || '1.0.0';
    if (state.contentVersion && state.contentVersion !== curVer) {
      warnings.push(`内容版本已更新（存档 ${state.contentVersion} → 当前 ${curVer}），缺失事件将自动跳过。`);
      state.contentVersion = curVer;
    }
    // 校验待处理事件队列，跳过更新后不存在的旧事件 id
    if (DATA) {
      const idx = getIndex(DATA);
      if (Array.isArray(state.stageEventQueue)) {
        state.stageEventQueue = state.stageEventQueue.filter(item => {
          if (idx.eventById[item.eventId]) return true;
          warnings.push(`跳过已移除事件：${item.eventId}`);
          return false;
        });
      }
      if (Array.isArray(state.pendingFollowups)) {
        state.pendingFollowups = state.pendingFollowups.filter(id => !!idx.eventById[id]);
      }
    }
    return { ok: true, error: null, state, warnings };
  }

  // ==================== 9. 跨局记录、成就判定与酒馆桥接 ====================
  function buildLifeHistoryRecord(state, heliosDate) {
    const endType = state.ending ? state.ending.type : '中断';
    return {
      id: state.id,
      世数: state.lifeNumber,
      日期: heliosDate || '',
      姓名: state.master.name,
      性别: state.master.gender,
      出身: state.master.origin,
      路线: state.master.route,
      城市: state.city ? state.city.名 : '',
      城市id: state.city ? state.city.id : '',
      从者: state.servant ? state.servant.链接 : '',
      从者名: state.servant ? state.servant.名 : '',
      从者职阶: state.servant ? state.servant.职阶 : '',
      从者强度: state.servant ? state.servant.强度 : '',
      从者类别: state.servant ? getServantCategory(state.servant) : '',
      事件线: state.war ? state.war.storyline : '无',
      另一个它: !!state.isAnotherSelf,
      结局: endType,
      天数: state.war ? state.war.day : 0,
      墓志铭: state.ending ? state.ending.epitaph : '',
      关键事件: state.keyEvents.slice(-3),
      保密: !!state.secretMode,
      中断: endType === '中断',
    };
  }

  function computeCumulativeStats(historyList) {
    const completed = (historyList || []).filter(r => r && !r.中断 && r.结局 !== '中断');
    const endingCounts = {};
    const svts = new Set();
    const origins = new Set();
    const cities = new Set();
    const routes = new Set();
    let winCount = 0;
    let anotherSelfCount = 0;
    const prevCompanions = {};

    for (const r of completed) {
      endingCounts[r.结局] = (endingCounts[r.结局] || 0) + 1;
      if (WIN_ENDINGS.has(r.结局)) winCount += 1;
      if (r.从者) {
        svts.add(r.从者);
        if (!prevCompanions[r.从者]) prevCompanions[r.从者] = { count: 0, won: false };
        prevCompanions[r.从者].count += 1;
        if (WIN_ENDINGS.has(r.结局)) prevCompanions[r.从者].won = true;
      }
      if (r.出身) origins.add(r.出身);
      if (r.城市) cities.add(r.城市);
      if (r.路线) routes.add(r.路线);
      if (r.另一个它) anotherSelfCount += 1;
    }

    return {
      completedLives: completed.length,
      endingCounts,
      winCount,
      uniqueServants: svts.size,
      uniqueOrigins: origins.size,
      uniqueCities: cities.size,
      uniqueRoutes: routes.size,
      anotherSelfCount,
      prevCompanions,
      unlocks: {
        canPickGender: completed.length >= 1,
        canPickOriginAndCity: completed.length >= 3,
        canToggleStoryline: winCount >= 1,
      },
    };
  }

  function evaluateAchievements(state, historyWithCurrent, unlockedIds, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    if (!state.ending || state.ending.type === '中断') return [];
    const already = new Set(unlockedIds || []);
    const cumulative = computeCumulativeStats(historyWithCurrent || [buildLifeHistoryRecord(state)]);
    const ctx = {
      achievementMode: true,
      currentLifeSummary: { ending: state.ending.type },
      cumulative,
    };
    const newlyUnlocked = [];
    for (const ach of (DATA.achievements || [])) {
      if (already.has(ach.id)) continue;
      if (evalConditions(DATA, state, ach.条件, ctx)) {
        newlyUnlocked.push({ id: ach.id, 名: ach.名, 述: ach.述, 石: ach.石, 隐藏: !!ach.隐藏 });
      }
    }
    return newlyUnlocked;
  }

  function buildSceneBrief(state, logId, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    const logItem = state.logs.find(l => l.id === logId) || state.logs[state.logs.length - 1];
    const m = state.master;
    const w = state.war;
    const svt = state.servant;
    // 按这一条日志当时的情况写：战争期的日志才带从者与对手；对手只取这条日志记下的交锋对手，不重新推算「当前目标」
    // （以前在任何节点都会把当前目标塞进「在场」，召唤前、白天日常也一样，还会推进随机数）
    const isWarLog = !!(w && logItem && (logItem.day > 0 || logItem.phase === 'war' || logItem.phase === 'ending' || logItem.phase === 'ended'));
    let target = null;
    if (isWarLog && logItem.enemyId) {
      target = (w.enemies || []).find(e => e.id === logItem.enemyId) || null;
    }
    const logAge = logItem && logItem.age != null ? logItem.age : (isWarLog ? m.warAge : m.age);
    const timeLabel = isWarLog
      ? `第${logItem.day || w.day}${(logItem.timeOfDay || w.timeOfDay) === '夜晚' ? '夜' : '日'}`
      : `${logAge}岁`;
    const lifeLoc = (state.city && state.city.地点 && state.city.地点.生活圈 && state.city.地点.生活圈[0] && state.city.地点.生活圈[0].名) || '街区';
    const loc = (logItem && logItem.location) || (isWarLog ? (w.currentLocation || lifeLoc) : lifeLoc);
    const year = isWarLog ? m.warYear : (m.birthYear + logAge);
    const season = isWarLog ? '冬' : '';

    const lines = [
      `【泡沫场景·第${state.lifeNumber}世·${timeLabel}】`,
      `时间地点：${state.city ? state.city.名 : '城市'}，${year}年${season}，${loc}（${isWarLog ? (logItem.timeOfDay || w.timeOfDay) : '日常'}）`,
      `此世的我：${m.name}（${isWarLog ? m.warAge : logAge}岁，${m.origin}出身，${m.route || '尚未确立'}路线${m.specialization && m.specialization.路线 === m.route ? `·${m.specialization.名}` : ''}）`,
    ];
    if (svt && isWarLog) {
      lines.push(`从者：${svt.名}（${svt.职阶}，信赖${w ? w.trust : 0}；性格：${(svt.性格标签 || []).join('、')}；自称「${svt.自称 || '无言'}」，称呼御主「${svt.称呼御主 || '无言'}」）`);
    }
    if (target) {
      // 敌御主的身份（例如其实是宿敌）在揭晓前不写进简报
      const known = target.nameRevealed || getIntelLevel(target.intelToEnemy) >= 2;
      const rel = known && target.fromCharRole && target.fromCharRole !== '无' && state.characters[target.fromCharRole]
        ? `（我的${target.fromCharRole}）` : '';
      lines.push(`在场：敌方 ${enemyServantLabel(target)}（${getIntelLevel(target.intelToEnemy) >= 3 ? '真名已知' : '真名未明'}）及其御主「${enemyMasterLabel(target)}」${rel}`);
    }
    lines.push(`刚才发生：${logItem ? logItem.text : '战局暂时沉寂。'}`);
    // 已定结果写的是现在的状态，只对战争期的节点有意义；人生节点的结果已经在「刚才发生」里
    if (isWarLog) {
      lines.push(`已定结果：御主健康 ${m.health}/${m.healthMax}；从者体力 ${w.servantHp}/100；令咒剩 ${m.commandSeals} 划`);
    }
    lines.push(`（想在这一幕做什么或说什么，写在下面）`);

    // 隐藏信息（供世界书 EJS 读取，不放进输入框剧透）
    const hidden = {
      enemyTrueName: target ? target.servant.名 : null,
      enemyClass: target ? target.servant.职阶 : null,
      enemyTags: target ? (target.servant.性格标签 || []) : [],
      enemyMasterName: target ? target.masterName : null,
      enemyAppearance: target ? target.appearance : null,
      storyline: isWarLog ? w.storyline : '无',
      storylineStage: isWarLog ? w.storylineStage : '',
    };

    return {
      text: lines.join('\n'),
      meta: { 世: state.lifeNumber, 节点: logItem ? logItem.id : '', 隐藏: hidden },
    };
  }

  // 返回实际生效的内容 { trustDelta, impression }：界面按它提示，不再对没生效的回响报「已收纳」
  function applySceneEcho(state, echo, dataOpt) {
    const DATA = dataOpt || DEFAULT_DATA;
    const applied = { trustDelta: 0, impression: '' };
    if (!echo) return applied;
    // 信赖只在战争期（有从者）生效；召唤前的人生节点只记下印象
    if (state.war && state.servant) {
      const rawDelta = Number(echo.信赖 || 0);
      // 单世累计回响信赖夹在 [-5, +5]（方案 §10.3）
      const nextTotal = clamp(state.echoTrustApplied + rawDelta, -5, 5);
      const actualDelta = nextTotal - state.echoTrustApplied;
      state.echoTrustApplied = nextTotal;
      if (actualDelta !== 0) changeTrust(DATA, state, actualDelta, { ignorePenalty: true });
      applied.trustDelta = actualDelta;
    }
    if (echo.印象) {
      pushLog(state, { type: 'echo', text: `【回响】${echo.印象}`, day: state.war ? state.war.day : 0 });
      applied.impression = String(echo.印象);
    }
    return applied;
  }

  function buildDigest(state) {
    // 进行中：状态栏按它把摘要放进「当前」或「最近」（保密摘要不带经过与结局，只能靠这个分）
    const ongoing = !state.ending;
    if (state.secretMode) {
      return {
        id: state.id,
        世数: state.lifeNumber,
        保密: true,
        进行中: ongoing,
        说明: '这一世的记录被格林锁了',
      };
    }
    return {
      id: state.id,
      世数: state.lifeNumber,
      保密: false,
      身份: { 姓名: state.master.name, 年龄: state.master.age, 出身: state.master.origin, 路线: state.master.route, 城市: state.city ? state.city.名 : '' },
      从者: state.servant ? { 真名: state.servant.名, 链接: state.servant.链接, 职阶: state.servant.职阶, 稀有度: state.servant.稀有度, 强度档: state.servant.强度 } : null,
      另一个它: state.isAnotherSelf ? (state.anotherSelfContractKey || state.servant.链接) : null,
      信赖: state.war ? state.war.trust : 0,
      关键事件: state.keyEvents.slice(-8),
      状态或结局: state.ending ? state.ending.type : (state.war ? `进行中（第${state.war.day}天）` : `进行中（${state.lifeStage}）`),
      进行中: ongoing,
    };
  }

  function buildWatchReplayText(state) {
    const d = buildDigest(state);
    if (d.保密) return `【观测记录·第${d.世数}世】\n这一世的记录已被设为保密。`;
    const lines = [
      `【观测记录·第${d.世数}世】`,
      `身份：${d.身份.姓名}（${d.身份.年龄}岁，${d.身份.城市}，${d.身份.出身} / ${d.身份.路线}）`,
      `从者：${d.从者 ? `${d.从者.真名}（${d.从者.职阶} · 强度${d.从者.强度档}，信赖${d.信赖}）` : '无'}${d.另一个它 ? `【另一个它：${d.另一个它}】` : ''}`,
      `结果：${d.状态或结局}`,
      `关键经过：${d.关键事件.length ? d.关键事件.join('；') : '平淡度过'}`,
    ];
    if (state.ending && state.ending.epitaph) lines.push(`墓志铭：${state.ending.epitaph}`);
    return lines.join('\n');
  }

  // 按局 id 只增不减对账（方案 §10.2）
  function reconcileWithMvu(chatStore, mvuRecord) {
    const chatHistory = (chatStore && chatStore.history) || [];
    const mvu = deepClone(mvuRecord || { 前世录: [], 成就: [], 待领奖励: [], 观测: null });
    const seenLifeIds = new Set((mvu.前世录 || []).map(x => x.id));
    const missingLives = [];
    for (const rec of chatHistory) {
      if (rec && rec.id && !seenLifeIds.has(rec.id)) {
        seenLifeIds.add(rec.id);
        missingLives.push(rec);
      }
    }
    const mergedHistory = [...(mvu.前世录 || []), ...missingLives];
    // MVU 只保留最近 20 世（方案 §10.2）
    mvu.前世录 = mergedHistory.slice(-20);

    const seenAch = new Set(mvu.成就 || []);
    const missingAch = [];
    for (const aid of ((chatStore && chatStore.achievements) || [])) {
      if (!seenAch.has(aid)) { seenAch.add(aid); missingAch.push(aid); }
    }
    mvu.成就 = [...seenAch];

    const seenRewardIds = new Set((mvu.待领奖励 || []).map(r => r.id));
    const missingRewards = [];
    for (const rw of ((chatStore && chatStore.pendingRewards) || [])) {
      if (rw && rw.id && !seenRewardIds.has(rw.id)) {
        seenRewardIds.add(rw.id);
        missingRewards.push(rw);
      }
    }
    mvu.待领奖励 = [...(mvu.待领奖励 || []), ...missingRewards];
    mvu.统计 = computeCumulativeStats(chatHistory);
    return { mvu, missingLives, missingAch, missingRewards };
  }

  // ==================== 10. 无头 AI 自动跑完整局（供 sim.js 与自测） ====================
  function playAutoGame(options) {
    const opt = options || {};
    const DATA = opt.data || DEFAULT_DATA;
    const strategy = opt.strategy || 'balanced'; // balanced | aggressive | lurk | civilian | relic
    const gameOpts = { ...opt, data: DATA };
    if (strategy === 'civilian' && !gameOpts.origin) gameOpts.origin = '平民';

    const state = createGame(gameOpts);
    let guard = 0;

    while (state.step !== 'ended' && guard < 400) {
      guard += 1;
      if (state.step === 'life_policy') {
        const avail = getAvailablePolicies(state, DATA);
        let picked = [];
        if (strategy === 'relic' && avail.includes('探寻圣遗物')) picked.push('探寻圣遗物');
        if (strategy === 'aggressive' && avail.includes('锻炼身体')) picked.push('锻炼身体');
        if (strategy === 'civilian' && avail.includes('读书求学')) picked.push('读书求学');
        const rest = rngShuffle(state, avail.filter(p => !picked.includes(p)));
        while (picked.length < 2 && rest.length) picked.push(rest.shift());
        choosePolicies(state, picked, DATA);
      } else if (state.step === 'life_milestone_pick') {
        // 几条路线同时可选：按 routeOrder（routePriorityAI 在前，没列的接在后面）挑最前的
        const order = routeOrder(DATA);
        const sorted = state.milestoneChoices.slice().sort((a, b) => order.indexOf(a.route) - order.indexOf(b.route));
        chooseMilestone(state, sorted[0].route, DATA);
      } else if (state.step === 'life_event' || state.step === 'seal_appear' || state.step === 'war_event') {
        const n = (state.currentEvent && state.currentEvent.options && state.currentEvent.options.length) || 1;
        const buyIdx = state.currentEvent && state.currentEvent.source === 'auction' && strategy === 'relic'
          ? state.currentEvent.options.findIndex(o => o.wealthCost != null) : -1;
        resolveEvent(state, buyIdx >= 0 ? buyIdx : rngInt(state, 0, n - 1), DATA);
      } else if (state.step === 'summon_ritual') {
        const optN = (state.currentEvent && state.currentEvent.options && state.currentEvent.options.length) || 0;
        performSummon(state, {
          useFirstRelic: state.relics.length > 0,
          ritualOptionIndex: optN > 0 ? rngInt(state, 0, optN - 1) : undefined,
          forceServantLink: opt.forceServantLink,
        }, DATA);
      } else if (state.step === 'war_prep') {
        confirmPrep(state, aiPrepChoice(DATA, state, strategy), DATA);
      } else if (state.step === 'command_conflict') {
        const dec = strategy === 'aggressive' ? 'persist' : (rngChance(state, 0.5) ? 'persist' : 'withdraw');
        resolveCommandConflict(state, dec, DATA);
      } else if (state.step === 'war_day') {
        // 强化补魔：供魔跟不上、身体还撑得住时打开，健康低了就关
        const gapNow = rawSupplyGap(state, DATA);
        if (strategy !== 'lurk' && gapNow >= 1 && !state.war.forcedSupply && state.master.health >= 60) setForcedSupply(state, true, DATA);
        else if (state.war.forcedSupply && state.master.health < 40) setForcedSupply(state, false, DATA);
        const avail = getAvailableDayActions(state, DATA);
        const supportSvt = isSupportServant(state.servant);
        let act = '打探';
        if (state.war.servantHp < 55 || state.master.health < 55) act = '休养';
        else if (strategy === 'bond') act = '共度时光';
        else if (strategy === 'lurk') act = rngPick(state, ['休养', '修筑工房']);
        else if (strategy === 'aggressive') act = rngPick(state, ['打探', '准备', '修筑工房', '共度时光']);
        else if (supportSvt || (state.servant && (state.servant.强度 === 'D' || state.servant.强度 === 'C'))) {
          // 弱从者与辅佐型从者倾向情报、工房、道具与共度；辅佐型从者先把御主手段练上去，再去斡旋
          const aliveN = state.war.enemies.filter(e => e.alive).length;
          act = rngWeightedPick(state, avail, a => ({
            打探: 30, 修筑工房: 20, 准备: 16, 共度时光: 18, 放出使魔: 22, 休养: 12, 拜访教会: 10,
            从者指导: (state.war.masterBoost || 0) < 3 ? 34 : 0,
            斡旋: aliveN >= 3 ? 30 : 0,
          }[a] || 10));
        } else {
          // 均衡策略：兼顾情报、共度（攒信赖到受肉线）、休养、准备
          act = rngWeightedPick(state, avail, a => ({
            打探: 26, 共度时光: 32, 休养: 14, 修筑工房: 14, 拜访教会: 8, 准备: 14, 放出使魔: 14, 斡旋: 10,
          }[a] || 10));
        }
        const aiSpend = daySpendInfo(DATA, state, act);
        const reserve = ((DATA.rules.dayActions || {}).spend || {}).aiReserve;
        chooseDayAction(state, act, { spend: !!(aiSpend && aiSpend.ok && state.master.wealth >= aiSpend.cost + (reserve != null ? reserve : 30)) }, DATA);
      } else if (state.step === 'war_night') {
        const avail = getAvailableNightActions(state, DATA);
        // 暗杀：挑最强的一组下手（真人玩家会先掏威胁最大的御主），同档挑情报多的；把握不到三成就不去
        const AI_TIER = { S: 5, A: 4, B: 3, C: 2, D: 1 };
        const assassPick = avail.includes('暗杀')
          ? assassinTargets(state, DATA).sort((a, b) => ((AI_TIER[b.servant.强度] || 0) - (AI_TIER[a.servant.强度] || 0)) || (b.intelToEnemy - a.intelToEnemy))
            .find(t => playerAssassinChance(state, t, DATA) >= 0.3)
          : null;
        // 汲取地脉：魔力不到一半、崩解还不高时才想去
        // 崩解是隐藏属性：跑批 AI 也只看得见「察觉了没有」，察觉之前照常汲取地脉
        const drainWant = state.master.mana < getManaMax(DATA, state) * 0.5 && !state.war.bubbleNoticed;
        let act = '侦察';
        if (strategy === 'lurk') {
          act = avail.includes('蛰伏') ? '蛰伏' : avail[0];
        } else if (strategy === 'aggressive') {
          act = avail.includes('袭击') ? '袭击' : avail[0];
        } else if (state.servant && (state.servant.强度 === 'D' || state.servant.强度 === 'C')) {
          const weights = {
            结盟: state.war.allyId ? 2 : 40,
            守阵: state.war.territory >= 20 ? 30 : 14,
            侦察: 24,
            追查异常: (state.war.storyline !== '无' || state.war.bubbleNoticed) ? 26 : 5,
            蛰伏: state.war.exposure >= 45 ? 18 : 6,
            袭击: 5,
            狩猎: 2,
            汲取地脉: drainWant ? 20 : 2,
            暗杀: assassPick ? 26 : 0, // 弱从者更依赖盘外招
          };
          act = rngWeightedPick(state, avail, a => (a in weights ? weights[a] : 5));
        } else {
          const weights = {
            侦察: 24,
            袭击: state.war.servantHp >= 72 ? 22 : 6,
            守阵: state.war.territory >= 20 ? 22 : 12,
            结盟: state.war.allyId ? 2 : 24,
            蛰伏: state.war.exposure >= 50 ? 18 : 6,
            狩猎: 6,
            汲取地脉: drainWant ? 20 : 2,
            追查异常: (state.war.storyline !== '无' || state.war.bubbleNoticed) ? 30 : 5,
            暗杀: assassPick ? 18 : 0,
          };
          act = rngWeightedPick(state, avail, a => (a in weights ? weights[a] : 5));
        }
        if (act === '暗杀' && !assassPick) act = avail.includes('侦察') ? '侦察' : avail[0];
        chooseNightAction(state, act, act === '暗杀' ? { targetId: assassPick.id } : {}, DATA);
      } else if (state.step === 'combat') {
        const c = state.combat;
        const m = state.master;
        const nps = state.servant.宝具 || [];
        const canNp = state.war.moonRule !== '禁用宝具' && nps.length > 0;
        const itemId = ((m.health < 55 || state.war.servantHp < 55) && m.items.includes('item-heal')) ? 'item-heal'
          : (m.mana < 20 && m.items.includes('item-mana')) ? 'item-mana'
          : ((c.isFinalNight || state.war.servantHp < 50) && m.items.includes('item-ward')) ? 'item-ward'
          : (m.items.includes('item-intel') && c.round === 1) ? 'item-intel' : undefined;

        // 宝具按结算方式挑：直伤里威力最高的打伤害；强化 / 场地 / 隐匿开场先放；治疗等受伤再放。
        // 自我牺牲的宝具留到终夜（或从者快倒下时）再用——那是用命换的一击
        const usable = releasableNpIndices(state.servant);
        const isSac = i => (nps[i].关键词 || []).includes('自我牺牲');
        // 自我牺牲的宝具只在能一击收场时用：终夜里它波及全场（对军以上），或眼前已是最后一个对手；从者快倒下时也用
        const othersLeft = state.war.enemies.filter(e => e.alive && e.id !== c.enemyId && e.id !== state.war.allyId).length;
        const sacOk = state.war.servantHp < 20 || (c.isFinalNight && !c.isBoss && (othersLeft === 0 || usable.some(i => isSac(i) && AOE_SCALES.has(nps[i].规模))));
        const atkIdxs = usable.filter(i => npMode(nps[i]) === '直伤' && (!isSac(i) || sacOk));
        let bestNpIdx = atkIdxs.length ? atkIdxs.reduce((a, b) => (nps[b].威力 > nps[a].威力 ? b : a)) : -1;
        const buffNpIdx = usable.find(i => ['强化', '场地', '隐匿', '妨害'].includes(npMode(nps[i])));
        const healNpIdx = usable.find(i => npMode(nps[i]) === '治疗');
        const defNpIdx = usable.find(i => npMode(nps[i]) === '防御' || (nps[i].关键词 || []).includes('防御'));
        const boostLv = state.war.masterBoost || 0;

        let cmd = { stance: '正面交锋', itemId };
        const isWeakSvt = state.servant && (state.servant.强度 === 'D' || state.servant.强度 === 'C');
        if (strategy === 'lurk' && !c.isFinalNight && !duelForbidsRetreat(DATA, c)) {
          cmd.stance = '撤退';
          const esc = aiEscapeMethod(DATA, state);
          if (esc) cmd = { stance: '御主出手', method: esc.id, itemId };
        } else if (!c.isFinalNight && state.war.servantHp < (isWeakSvt ? 60 : 42) && !duelForbidsRetreat(DATA, c)) {
          cmd = { stance: '撤退', itemId };
          const esc = aiEscapeMethod(DATA, state);
          if (esc) cmd = { stance: '御主出手', method: esc.id, itemId };
        } else if (m.commandSeals > 0 && !playerSealBlocked(c) && !c.playerSealRepaired && state.war.servantHp < 30 && (c.isFinalNight || duelForbidsRetreat(DATA, c))) {
          // 退不了的仗（终夜、死斗）里从者快倒下时，先用令咒修复灵基
          cmd = { stance: '令咒', sealUse: '修复灵基', itemId };
        } else if (m.commandSeals > 0 && !playerSealBlocked(c) && !c.playerSealEnhance && (c.isFinalNight || state.war.servantHp < 45)) {
          cmd = { stance: '令咒', sealUse: getSupplyGap(getMasterSupplyPower(state, DATA), state.servant, state.war.moonRule, DATA) >= 2 ? '补充魔力' : '强化', itemId };
        } else if (canNp && defNpIdx !== undefined && c.round >= 2 && !c.playerDefBuffRounds && (state.war.servantHp < 70 || c.isFinalNight) && rngChance(state, 0.6)) {
          cmd = { stance: '解放宝具', npIndex: defNpIdx, itemId };
        } else if (canNp && healNpIdx !== undefined && state.war.servantHp < 50) {
          cmd = { stance: '解放宝具', npIndex: healNpIdx, itemId };
        } else if (canNp && buffNpIdx !== undefined && !c.playerBuffPower && !c.enemyHexPower && !c.playerVeilRounds && c.round === 1) {
          cmd = { stance: '解放宝具', npIndex: buffNpIdx, itemId };
        } else if (canNp && bestNpIdx >= 0 && (c.round >= 2 || c.isFinalNight || strategy === 'aggressive' || (isSac(bestNpIdx) && sacOk)) && rngChance(state, isSac(bestNpIdx) ? 0.9 : 0.5)) {
          cmd = { stance: '解放宝具', npIndex: bestNpIdx, itemId };
        } else if (rngChance(state, isSupportServant(state.servant) ? 0.2 + 0.08 * boostLv + (c.masterEmpowered ? 0.1 : 0) : 0.24)) {
          // 只挑这一世真有的手段（魔眼使只有本世觉醒的那只魔眼）
          // 逃脱只在想撤退时用（上面两条）。随机挑手段照旧只掷一次骰；抽到逃脱就换成这条路线第一种别的手段，
          // 其余手段（例如令咒巧用）被抽中的频率和改前一样
          const own = routeMethods(m, m.route, DATA);
          if (own.length) {
            let pick = rngPick(state, own);
            if (isEscapeMethod(pick)) pick = own.find(md => !isEscapeMethod(md));
            if (pick) cmd = { stance: '御主出手', method: pick.id, itemId };
          }
        } else if (c.round === 1 && rngChance(state, 0.35)) {
          cmd = { stance: '牵制试探', itemId };
        }
        combatTurn(state, cmd, DATA);
      } else if (state.step === 'servant_fallen') {
        chooseAfterServantFallen(state, 'bystander', DATA);
      } else if (state.step === 'ending_choice') {
        const ch = state.currentEvent.choices;
        let pick = '夺杯许愿';
        if (ch.includes('破坏圣杯') && rngChance(state, 0.75)) pick = '破坏圣杯';
        else if (ch.includes('受肉') && rngChance(state, 0.65)) pick = '受肉';
        else if (ch.includes('接纳吞没') && rngChance(state, 0.5)) pick = '接纳吞没';
        else if (ch.includes('放弃圣杯') && rngChance(state, 0.15)) pick = '放弃圣杯';
        else if (ch.includes('从者许愿') && rngChance(state, 0.25)) pick = '从者许愿';
        const wishId = state.currentEvent.wishes[0] && state.currentEvent.wishes[0].id;
        chooseEnding(state, pick, wishId, DATA);
      } else {
        throw new Error(`未处理的状态机步骤: ${state.step}`);
      }
    }

    if (state.step !== 'ended') {
      throw new Error(`死锁保护触发：400 步后仍停留在 ${state.step}`);
    }
    return state;
  }

  // ==================== 导出接口 ====================
  const BubbleCore = {
    version: '1.0.0',
    LIFE_STAGES,
    BASE_CLASSES,
    TENDENCIES,
    STATS,
    routeMethodList,
    enemyMethods,
    enemyInnate,
    enemyMethodCheck,
    resolveEnemyMasterMethod,
    decideEnemyCombatAction,
    playerSealBlocked,
    applyMethodEffects,
    methodResists,
    METHOD_PRIMITIVES,
    METHOD_FLAG_PRIMITIVES,
    METHOD_RESISTS,
    METHOD_TAGS,
    METHOD_COND_KEYS,
    METHOD_ENTRY_KEYS,
    METHOD_KEYS,
    METHOD_SPECIALS,
    ROUTE_PERK_KEYS,
    DEFAULT_ROUTE,
    routePerks,
    routeOrder,
    ALL_ENDINGS,
    WIN_ENDINGS,

    // PRNG & 序列化
    initRngState,
    rngNextFloat,
    saveState,
    loadState,

    // 规则与文本工具
    evalConditions: (state, conds, ctx, dataOpt) => evalConditions(dataOpt || DEFAULT_DATA, state, conds, ctx),
    applyEffects: (state, effects, ctx, dataOpt) => applyEffects(dataOpt || DEFAULT_DATA, state, effects, ctx),
    renderText: (state, tpl, extra, dataOpt) => renderText(dataOpt || DEFAULT_DATA, state, tpl, extra),
    pickServantDiff: (state, slot, filter, dataOpt) => pickServantDiff(dataOpt || DEFAULT_DATA, state, slot, filter),
    // 台词表情（需求 12-B）
    EMOTIONS,
    // 槽位 → 默认表情（读规则表 diffSlots；旧名字保留给验收与界面用）
    get DIFF_EMO_DEFAULT() {
      const t = (DEFAULT_DATA && DEFAULT_DATA.rules && DEFAULT_DATA.rules.diffSlots) || {};
      return Object.fromEntries(Object.keys(t).map(k => [k, slotDefaultEmotion(DEFAULT_DATA, k)]));
    },
    slotDefaultEmotion,
    diffEmotion,
    getMasterSupplyPower,
    getSupplyGap,
    getManaMax: (state, dataOpt) => getManaMax(dataOpt || DEFAULT_DATA, state),
    getIntelLevel,
    getWarSegment: (day, dataOpt) => getWarSegment(dataOpt || DEFAULT_DATA, day),
    getTargetEnemy,

    // 完整状态机 API（供前端 UI 交互驱动）
    createGame,
    getAvailablePolicies,
    knowsMagic,
    choosePolicies,
    chooseMilestone,
    resolveEvent,
    performSummon,
    getAvailableDayActions,
    getAvailableNightActions,
    DAY_ACTIONS,
    NIGHT_ACTIONS,
    getDayActionStates,
    getNightActionStates,
    hasReleasableNp,
    routeMethods,
    getMasterMethodStates,
    chooseDayAction,
    chooseNightAction,
    resolveCommandConflict,
    combatTurn,
    chooseAfterServantFallen,
    chooseEnding,
    abandonGame,

    // 跨局与酒馆桥接 API
    buildLifeHistoryRecord,
    computeCumulativeStats,
    evaluateAchievements,
    buildSceneBrief,
    applySceneEcho,
    buildDigest,
    setForcedSupply,
    rawSupplyGap,
    isSupportServant,
    // 宿缘（需求 11）
    fateKind: (a, b, dataOpt) => fateKind(dataOpt || DEFAULT_DATA, a, b),
    obsessionOf: (a, b, dataOpt) => !!obsessionOf(dataOpt || DEFAULT_DATA, a, b),
    areFateFriends: (a, b, dataOpt) => areFateFriends(dataOpt || DEFAULT_DATA, a, b),
    canAssassinate,
    assassinTargets,
    playerAssassinChance,
    npMode,
    buildWatchReplayText,
    reconcileWithMvu,
    // 需求 14 F0：交锋战力表的词汇（校验器检查规则表用）与结算函数（验收用）
    POWER_COND_KEYS,
    POWER_ROW_KEYS,
    POWER_SPECIALS,
    CLASS_ROW_KEYS,
    WEAK_ENV_WORDS,
    WEAK_ENV_PREFIXES,
    WEAK_PERSON_PREFIXES,
    weaknessEnvActive: (wk, weakSide, attackerSide, combat, state, dataOpt) => weaknessEnvActive(dataOpt || DEFAULT_DATA, wk, weakSide, attackerSide, combat, state),
    weaknessPersonMatches: (wk, weakServant, attackerServant, dataOpt) => weaknessPersonMatches(dataOpt || DEFAULT_DATA, wk, weakServant, attackerServant),
    specialMechAgainst,
    fallCause,
    npManaCost,
    forcedSupplyHolds,
    duelForbidsRetreat,
    knotNegotiateBonus,
    affinityWeight,
    masterCondition,
    daySpendInfo,
    auctionCost,
    buyAuctionRelic,
    mechPowerMod,
    calcClassContext,
    // 需求 15（验收脚本直接调用）：交锋描写挑选、无主从者寻仇、Avenger 与黑泥
    pickCombatLine,
    pickClassLine,
    handleEnemyMasterDeath,
    pickRevengeChaser,
    pickBetrayer,
    avengerMudImmune,
    // 需求 14 F2：据点、灵脉、渊源与开战前置办
    DEFAULT_BASE,
    playerBase,
    locationLey,
    homelandTier,
    homelandPower,
    templeWorkshopOk,
    canDrainLeyline,
    calcCombatPower,
    masterMethodCheck,
    gainIntelOnPlayer,
    gainIntelOnEnemy,
    // 2026-12-12：别处有组退场时的消息走教会还是风声（验收直接调用）
    fallNotice,
    gearTier,
    getPrepOptions,
    confirmPrep,
    aiPrepChoice,

    // 无头自动模拟
    playAutoGame,
  };

  if (typeof globalThis !== 'undefined') globalThis.BubbleCore = BubbleCore;
  if (typeof root !== 'undefined' && root) root.BubbleCore = BubbleCore;
  if (typeof module !== 'undefined' && module.exports) module.exports = BubbleCore;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
