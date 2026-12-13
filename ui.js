// 虚数圣杯战争 — 完整响应式前端交互与酒馆桥接控制器
// 零外部框架依赖，依赖 window.BUBBLE_DATA (data.js) 与 window.BubbleCore (core.js)
(function (global) {
  'use strict';

  const DATA = global.BUBBLE_DATA;
  const Core = global.BubbleCore;

  // 战期天数只读规则表 meta.warDays（2026-12-12 起是 9 天），界面不写死「七日」
  function warDays() {
    return (DATA && DATA.rules && DATA.rules.meta && DATA.rules.meta.warDays) || 7;
  }
  function warDaysCN() {
    const n = warDays();
    return n <= 10 ? '零一二三四五六七八九十'[n] : String(n);
  }

  // ==================== 非阻塞字体加载（testingcf.jsdelivr.net） ====================
  const FONT_LIST = [
    'noto-serif-sc@5/900',
    'cinzel@5/latin-700',
    'roboto-condensed@5/latin-700',
  ];
  function loadFontsNonBlocking() {
    try {
      if (typeof document === 'undefined' || !document.head) return;
      for (const f of FONT_LIST) {
        const href = `https://testingcf.jsdelivr.net/npm/@fontsource/${f}.css`;
        if (document.querySelector(`link[href="${href}"]`)) continue;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.media = 'all';
        document.head.appendChild(link);
      }
    } catch (_) { /* 离线或无网络时静默回退系统字体 */ }
  }

  // ==================== 常量与文本映射 ====================
  const CDN_MIRRORS = [
    'https://testingcf.jsdelivr.net/gh/TheBestAlice/fgo-cdn@main/',
    'https://fastly.jsdelivr.net/gh/TheBestAlice/fgo-cdn@main/',
    'https://gcore.jsdelivr.net/gh/TheBestAlice/fgo-cdn@main/',
  ];
  const WIKI_ORIGIN = 'https://media.fgo.wiki/';

  const STORAGE_STANDALONE = 'bubble_standalone_store_v1';
  const STORAGE_SETTINGS = 'bubble_ui_settings_v1';
  const STORAGE_PENDING = 'bubble_pending';

  // 本世从者进灵基召唤池的档位（与卡里变量结构的 BUBBLE_POOL_GRADE 一致）
  const POOL_GRADE = { 夺杯许愿: '凯旋', 受肉: '凯旋', 破坏圣杯: '凯旋', 放弃圣杯: '凯旋', 战死: '落幕', 旁观者: '落幕', 吞没: '异变', 泡沫崩解: '异变' };

  // 选项说明只写方向，不写数值（用户 2026-12-09 定：别写成说明书）；具体数值在 引擎数值与细则.md
  // 哪些行动显示、哪些置灰由 Core.getDayActionStates / getNightActionStates 决定（需求 12-C：先天做不到的直接不显示）
  // short：目标选单标题里的简称
  const DAY_ACTION_META = {
    打探: { desc: '打听敌组的底细', needTarget: true, short: '打探' },
    休养: { desc: '养伤回气，恢复体力与魔力' },
    修筑工房: { desc: '加固据点，守起来更稳' },
    拜访教会: { desc: '去监督者那里换些情报' },
    共度时光: { desc: '和从者相处，加深信赖' },
    准备: { desc: '花钱置办战备道具', isShop: true },
    放出使魔: { desc: '放使魔盯住敌组的动向', needTarget: true, short: '使魔' },
    从者指导: { desc: '请从者教你本事，增强御主' },
    斡旋: { desc: '说动一组去找别组的麻烦，换几夜太平', needTarget: true, short: '斡旋' },
  };

  // 技能（机制）说明：只写这项技能管什么，不写数值（数值在 引擎数值与细则.md 第 10 节与 core.js）。新增机制键时这里要补一行，验收 Suite 6 会查
  const MECH_DESC = {
    千里眼: '看得远：情报来得快，能远远看见别处的交手，也更容易识破暗杀与夜袭',
    直感: '危机直觉：躲得开要命的一击，也能察觉暗杀与夜袭',
    气息遮断: '藏得住：出手能抢先，侦察和蛰伏不易被发现，高阶还能暗杀敌方御主',
    守护: '护主：守阵更稳，御主不容易被伤到',
    情报战: '擅长情报：摸别人的底细快，自己的底细藏得深',
    对魔力: '抗魔术：诅咒、即死与御主的魔术不太起作用，压得住 Caster',
    机动: '跑得快：开阔地占优，夜里侦察摸得多、不容易撞上人，撤退与闪避更灵活',
    远程: '远距离压制，开局就占先手',
    魔力放出: '以魔力强攻，费魔力',
    阵地作成: '擅长筑阵：工房修得快，守阵更强',
    领袖气质: '有号召力：结盟与斡旋更容易，盟友也更肯出力',
    狂化: '力气大，但难以驾驭，信赖涨得慢',
    治疗: '会疗伤，每天天亮帮你们恢复',
    召唤使役: '会使役：能放使魔盯梢，正面与守阵更强',
    道具作成: '会做道具，隔几天送你一件战备',
    特攻: '对特定的对手格外凶',
    精神异常: '心智异于常人：魅惑无效，心结打不动，信赖难涨',
    魔力掠夺: '能吸取魔力：可以狩猎，交锋中边打边回',
    低阶无效: '皮糙肉厚，弱小的宝具和攻击伤不太动它',
    不死身: '几乎打不死，除非找到弱点',
    分身: '化身众多：一次能摸好几组的底，难被一击打垮',
    同招免疫: '吃过一次的招，第二次就不怎么管用了',
    复活: '倒下了还能站起来',
    战斗续行: '受了致命伤也可能撑住不倒',
    单独行动: '耗魔少，没了御主也能撑几天',
    变容: '交锋中可以切换攻守形态',
    时段: '在合适的时段更强，反之偏弱',
  };
  function mechDesc(mc) {
    return (mc && MECH_DESC[mc.键]) || '';
  }

  const NIGHT_ACTION_META = {
    侦察: { desc: '趁夜摸清敌组动向，可能撞上对手', needTarget: true, short: '侦察' },
    袭击: { desc: '主动打上敌组的据点', needTarget: true, danger: true, short: '袭击' },
    暗杀: { desc: '趁夜绕过从者，直取敌方御主', needTarget: true, danger: true, short: '暗杀' },
    守阵: { desc: '固守工房，等人上门' },
    结盟: { desc: '找一组谈临时同盟', needTarget: true, short: '结盟' },
    蛰伏: { desc: '藏起来休整，躲久了会被找到' },
    狩猎: { desc: '汲取生者的魔力，会留下痕迹', danger: true },
    汲取地脉: { desc: '在工房里引动脚下的灵脉回魔，城市会更不安稳' },
    追查异常: { desc: '追查城里的异常', special: true },
  };
  // 目标选单的标题：只列出眼下真能点的、要选目标的行动；一个都没有时不出选单
  function targetPickerLabel(states, metaMap) {
    const names = states.filter(s => s.ok && (metaMap[s.act] || {}).needTarget).map(s => metaMap[s.act].short || s.act);
    return names.length ? `${names.join(' / ')}目标` : '';
  }

  const ITEM_DESC = {
    'item-heal': '战斗中救急，补健康或体力',
    'item-mana': '战斗中补魔力',
    'item-trap': '布在据点，给上门的人吃点苦头',
    'item-ward': '战斗中挡下一轮伤害的大半',
    'item-cloak': '夜里穿上，更难被发现',
    'item-intel': '战斗中看穿对手几分',
  };

  const SEAL_USE_LIST = [
    { id: '强化', label: '强化战力', desc: '这一场让从者大幅变强' },
    { id: '补充魔力', label: '补充魔力', desc: '魔力回满，这一场不缺供魔' },
    { id: '强制命令', label: '强制命令', desc: '强行压住从者，会伤信赖' },
    { id: '紧急转移', label: '紧急转移', desc: '立刻带从者脱离战场' },
    { id: '修复灵基', label: '修复灵基', desc: '修补灵基，从者的伤势大为好转' },
  ];
  // 令咒用法暂时用不了的原因（需求 12-C 的规矩：本来能用、只是这一回合不行的才置灰，并说一句为什么）
  function sealLockReason(su, c, w) {
    if (Core.playerSealBlocked(c)) return '被魅惑扰乱';
    if (su.id === '紧急转移' && c.isFinalNight) return '终夜无处可退';
    if (su.id === '修复灵基' && c.playerSealRepaired) return '这一场已经修复过';
    if (su.id === '修复灵基' && w.servantHp >= 100) return '从者没有受伤';
    return '';
  }

  const ENDING_BADGE = {
    夺杯许愿: 'bw-badge-gold',
    受肉: 'bw-badge-gold',
    破坏圣杯: 'bw-badge-cyan',
    放弃圣杯: 'bw-badge-green',
    战死: 'bw-badge-seal',
    旁观者: 'bw-badge-amber',
    吞没: 'bw-badge-violet',
    泡沫崩解: 'bw-badge-violet',
    中断: '',
  };

  const CLASS_COLORS = {
    Saber: '#5fa4ff',
    Archer: '#ff7066',
    Lancer: '#57d4ff',
    Rider: '#f2b866',
    Caster: '#b68aff',
    Assassin: '#8ec4b8',
    Berserker: '#ff5272',
    Ruler: '#ffe699',
    Avenger: '#c26cff',
    MoonCancer: '#ff8cd8',
    Foreigner: '#78f0d2',
    AlterEgo: '#ff96b8',
    Pretender: '#e8c47a',
    Shielder: '#9ab6f2',
  };

  // ==================== 基础工具（防 XSS + 注音渲染） ====================
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  // ==================== 像素图标（2026-12-10 像素化）====================
  // 9×9 点阵，「#」是实心格；画成 SVG（crispEdges），颜色跟随 currentColor，大小由 CSS 定
  const PX_ICONS = {
    eye: ['.........', '...###...', '.##...##.', '#...#...#', '#..###..#', '#...#...#', '.##...##.', '...###...', '.........'],
    heart: ['.........', '.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'],
    house: ['....#....', '...###...', '..#####..', '.#######.', '..#...#..', '..#.#.#..', '..#.#.#..', '..#####..', '.........'],
    cross: ['...###...', '...###...', '#########', '#########', '...###...', '...###...', '...###...', '...###...', '...###...'],
    chat: ['.........', '.#######.', '#.......#', '#.#.#.#.#', '#.......#', '.###.###.', '....##...', '....#....', '.........'],
    potion: ['...###...', '...#.#...', '...#.#...', '..#...#..', '.#.....#.', '#.#####.#', '#.#####.#', '#.#####.#', '.#######.'],
    bird: ['.........', '#.......#', '##.....##', '.##...##.', '..#####..', '...###...', '...#.#...', '.........', '.........'],
    book: ['.........', '.###.###.', '#...#...#', '#.#.#.#.#', '#...#...#', '#.#.#.#.#', '#...#...#', '.###.###.', '.........'],
    swap: ['..#......', '.##......', '#######..', '.##......', '..#...#..', '......##.', '..#######', '......##.', '......#..'],
    swords: ['#.......#', '.#.....#.', '..#...#..', '...#.#...', '....#....', '...#.#...', '..#...#..', '##.....##', '##.....##'],
    dagger: ['....#....', '....#....', '...###...', '...###...', '...###...', '...###...', '.#######.', '....#....', '...###...'],
    shield: ['.#######.', '#.......#', '#..###..#', '#..###..#', '#...#...#', '.#..#..#.', '.#.....#.', '..#...#..', '...###...'],
    chain: ['.........', '.###.....', '#...#....', '#..###...', '.###.#...', '...#.###.', '...###..#', '....#...#', '.....###.'],
    crescent: ['...####..', '..##.....', '.##......', '.##......', '.##......', '.##......', '..##.....', '...####..', '.........'],
    drop: ['....#....', '....#....', '...###...', '..#####..', '.#######.', '.#######.', '.###.###.', '..#####..', '...###...'],
    crystal: ['....#....', '...###...', '..#.#.#..', '.#..#..#.', '#########', '.#..#..#.', '..#.#.#..', '...###...', '....#....'],
    lens: ['..###....', '.#...#...', '#.....#..', '#.....#..', '#.....#..', '.#...#...', '..####...', '.....##..', '......##.'],
    target: ['...###...', '.##...##.', '.#.....#.', '#..###..#', '#..#.#..#', '#..###..#', '.#.....#.', '.##...##.', '...###...'],
    burst: ['....#....', '.#..#..#.', '..#.#.#..', '...###...', '#########', '...###...', '..#.#.#..', '.#..#..#.', '....#....'],
    seal: ['....#....', '...#.#...', '..#...#..', '.#.###.#.', '#..#.#..#', '.#.###.#.', '..#...#..', '...#.#...', '....#....'],
    orb: ['...###...', '..#...#..', '.#..#..#.', '#..###..#', '#.#####.#', '#..###..#', '.#..#..#.', '..#...#..', '...###...'],
    back: ['.........', '...#.....', '..##.....', '.########', '#########', '.########', '..##.....', '...#.....', '.........'],
    next: ['.........', '.....#...', '.....##..', '########.', '#########', '########.', '.....##..', '.....#...', '.........'],
    // 2026-12-11 第二轮：召唤星级、满月、圣杯、设置、成就、锁、泡沫、墓
    star: ['....#....', '...###...', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.##...##.', '.#.....#.'],
    fullmoon: ['..#####..', '.#######.', '###.#####', '#########', '######.##', '##.######', '#########', '.#######.', '..#####..'],
    grail: ['#########', '##.....##', '.#######.', '..#####..', '...###...', '....#....', '....#....', '..#####..', '.#######.'],
    gear: ['....#....', '.#.###.#.', '..##.##..', '.##...##.', '###...###', '.##...##.', '..##.##..', '.#.###.#.', '....#....'],
    medal: ['.##...##.', '..##.##..', '...###...', '..#####..', '.###.###.', '.##...##.', '.###.###.', '..#####..', '...###...'],
    lock: ['...###...', '..#...#..', '..#...#..', '.#######.', '.###.###.', '.###.###.', '.#######.', '.#######.', '.........'],
    unlock: ['...###...', '..#...#..', '..#......', '.#######.', '.###.###.', '.###.###.', '.#######.', '.#######.', '.........'],
    bubble: ['..#####..', '.#.....#.', '#..##...#', '#.#.....#', '#.......#', '#.......#', '#.......#', '.#.....#.', '..#####..'],
    grave: ['....#....', '....#....', '.#######.', '....#....', '....#....', '....#....', '...###...', '.#######.', '#########'],
    // 日月各两帧，CSS 轮流显示（光芒闪动、星星眨眼）
    sun: ['....#....', '.#.....#.', '...###...', '..#####..', '#.#####.#', '..#####..', '...###...', '.#.....#.', '....#....'],
    sun2: ['#.......#', '....#....', '...###...', '..#####..', '.#######.', '..#####..', '...###...', '....#....', '#.......#'],
    moon: ['..###....', '.##......', '##.....#.', '##....###', '##.....#.', '##.......', '.##......', '..###..#.', '.........'],
    moon2: ['..###..#.', '.##...###', '##.....#.', '##.......', '##.......', '##....#..', '.##......', '..###....', '.........'],
  };
  const PX_ICON_CACHE = {};
  function pxIcon(name, cls) {
    const rows = PX_ICONS[name];
    if (!rows) return '';
    if (!PX_ICON_CACHE[name]) {
      // 同一行连着的实心格合成一个矩形，少画几个元素
      let d = '';
      rows.forEach((row, y) => {
        let x = 0;
        while (x < row.length) {
          if (row[x] !== '#') { x += 1; continue; }
          let w = 1;
          while (row[x + w] === '#') w += 1;
          d += `M${x} ${y}h${w}v1h-${w}z`;
          x += w;
        }
      });
      PX_ICON_CACHE[name] = d;
    }
    return `<svg class="bw-px-icon${cls ? ` ${cls}` : ''}" viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path fill="currentColor" d="${PX_ICON_CACHE[name]}"/></svg>`;
  }
  // 行动的像素图标与分组（只管长相，规则在引擎）
  const ACTION_ICON = {
    打探: 'eye', 休养: 'heart', 修筑工房: 'house', 拜访教会: 'cross', 共度时光: 'chat', 准备: 'potion', 放出使魔: 'bird', 从者指导: 'book', 斡旋: 'swap',
    侦察: 'eye', 袭击: 'swords', 暗杀: 'dagger', 守阵: 'shield', 结盟: 'chain', 蛰伏: 'crescent', 狩猎: 'drop', 汲取地脉: 'crystal', 追查异常: 'lens',
  };
  const DAY_ACTION_GROUPS = [['谋略', ['打探', '放出使魔', '拜访教会', '斡旋']], ['整备', ['休养', '修筑工房', '准备']], ['羁绊', ['共度时光', '从者指导']]];
  // 分组的色调（CSS 的 .tone-*）
  const GROUP_TONE = { 谋略: 'cyan', 整备: 'green', 羁绊: 'pink', 出击: 'red', 固守: 'blue', 暗流: 'violet' };
  const NIGHT_ACTION_GROUPS = [['出击', ['袭击', '暗杀', '侦察']], ['固守', ['守阵', '蛰伏', '汲取地脉']], ['暗流', ['结盟', '狩猎', '追查异常']]];
  // 按分组排行动；分组里没列到的行动放进最后一组，不会丢
  function groupActions(states, groups) {
    const out = groups.map(([name, acts]) => ({ name, items: states.filter(s => acts.includes(s.act)) }));
    const listed = new Set(groups.flatMap(([, acts]) => acts));
    const rest = states.filter(s => !listed.has(s.act));
    if (rest.length) out[out.length - 1].items.push(...rest);
    return out.filter(g => g.items.length);
  }

  // ==================== 像素化第二轮（2026-12-11）：召唤阵、星级、光点、多色像素画、终幕场景 ====================
  // 召唤阵：65×65 的格子上用中点画圆法画两道圆环，中间一圈符文，里面一圈点线和七芒星（七骑）。
  // 圆环按角度切成 24 段，由 CSS 轮流点亮，看起来像在转（像素本身不旋转，不会糊）。只算一次
  let SUMMON_CIRCLE_CACHE = '';
  function summonCircleSvg() {
    if (SUMMON_CIRCLE_CACHE) return SUMMON_CIRCLE_CACHE;
    const N = 65;
    const C = 32;
    const SEG = 24;
    const TAU = Math.PI * 2;
    const cell = (x, y) => `M${x} ${y}h1v1h-1z`;
    // 角度：0 在正上方，顺时针增大
    const angleOf = (x, y) => (Math.atan2(x - C, C - y) + TAU) % TAU;
    const ringPoints = (r) => {
      const pts = new Map();
      let x = r;
      let y = 0;
      let err = 1 - r;
      while (x >= y) {
        [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]].forEach(([a, b]) => pts.set(`${C + a},${C + b}`, [C + a, C + b]));
        y += 1;
        if (err < 0) err += 2 * y + 1;
        else { x -= 1; err += 2 * (y - x) + 1; }
      }
      return [...pts.values()];
    };
    // reverse：内圈倒着编号，亮点逆时针走
    const ring = (r, cls, reverse) => {
      const segs = Array.from({ length: SEG }, () => '');
      ringPoints(r).forEach(([x, y]) => { segs[Math.floor((angleOf(x, y) / TAU) * SEG) % SEG] += cell(x, y); });
      return segs.map((d, i) => (d ? `<path class="${cls}" style="--i:${reverse ? (SEG - i) % SEG : i}" d="${d}"/>` : '')).join('');
    };
    const line = (x0, y0, x1, y1) => {
      let d = '';
      const dx = Math.abs(x1 - x0);
      const dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1;
      const sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (let guard = 0; guard < 200; guard += 1) {
        d += cell(x0, y0);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
      return d;
    };
    const RUNES = [['#.#', '.#.', '#.#'], ['###', '.#.', '.#.'], ['#..', '###', '..#'], ['.#.', '###', '.#.'], ['##.', '.#.', '.##'], ['#.#', '#.#', '###']];
    const runes = Array.from({ length: 12 }, (_, k) => {
      const a = (TAU * (k + 0.5)) / 12;
      const cx = Math.round(C + 28 * Math.sin(a));
      const cy = Math.round(C - 28 * Math.cos(a));
      let d = '';
      RUNES[k % RUNES.length].forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') d += cell(cx - 1 + x, cy - 1 + y); }));
      return `<path class="sc-rune" style="--i:${k}" d="${d}"/>`;
    }).join('');
    const dots = ringPoints(21).filter(([x, y]) => (x + y) % 2 === 0).map(([x, y]) => cell(x, y)).join('');
    const vtx = Array.from({ length: 7 }, (_, k) => [Math.round(C + 20 * Math.sin((TAU * k) / 7)), Math.round(C - 20 * Math.cos((TAU * k) / 7))]);
    const star = vtx.map((v, k) => {
      const w = vtx[(k + 2) % 7];
      return `<path class="sc-star" style="--i:${k}" d="${line(v[0], v[1], w[0], w[1])}"/>`;
    }).join('');
    const nodes = vtx.map(([x, y]) => cell(x, y) + cell(x - 1, y) + cell(x + 1, y) + cell(x, y - 1) + cell(x, y + 1)).join('');
    SUMMON_CIRCLE_CACHE = `<svg class="bw-px-circle-svg" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${ring(31, 'sc-ring', false)}${runes}${ring(25, 'sc-ring2', true)}<path class="sc-dots" d="${dots}"/>${star}<path class="sc-node" d="${nodes}"/></svg>`;
    return SUMMON_CIRCLE_CACHE;
  }

  // 召唤揭晓的星级：像素星星（星数照旧读稀有度）
  function pxStars(n) {
    const k = clamp(Math.round(Number(n) || 3), 1, 5);
    return Array.from({ length: k }, (_, i) => `<span class="bw-px-star" style="--i:${i}">${pxIcon('star')}</span>`).join('');
  }

  // 上升的光点 / 泡泡：位置与节奏写死成表，重画时不乱跳。[横向位置 %, 一轮秒数, 起始偏移秒, 大小 px]
  const PX_MOTES = [
    [12, 2.6, -0.4, 4], [21, 3.1, -1.9, 3], [29, 2.4, -1.1, 4], [37, 3.4, -2.6, 3], [45, 2.8, -0.2, 4], [53, 3.0, -1.5, 3],
    [61, 2.5, -2.2, 4], [69, 3.3, -0.8, 3], [77, 2.7, -1.7, 4], [85, 3.2, -2.9, 3], [33, 2.9, -3.1, 3], [65, 2.6, -0.6, 3],
  ];
  function pxMotes(kind) {
    return `<span class="bw-px-motes${kind ? ` ${kind}` : ''}" aria-hidden="true">${PX_MOTES.map(([x, t, d, s]) => `<i style="--x:${x}%;--t:${t}s;--d:${d}s;--s:${s}px"></i>`).join('')}</span>`;
  }

  // 多色像素画：每个字符对应一个 CSS 类，颜色在 CSS。
  // a 主色、b 亮边、c 暗边、d 杯中物；e 杯身（被污染时变成流下的黑泥）；f 杯身（被破坏时变成裂缝）
  const PX_ART = {
    grail: [
      '...............',
      '.aaaaaaaaaaaaa.',
      '.bdddddddddddc.',
      '.baeaaaafaaeac.',
      '..beaaafaaaec..',
      '..baaaaafaaec..',
      '...baaafaaec...',
      '....baafaac....',
      '.....baaac.....',
      '......bac......',
      '......bac......',
      '.....baaac.....',
      '......bac......',
      '......bac......',
      '....baaaaac....',
      '...baaaaaaac...',
    ],
  };
  const PX_ART_CACHE = {};
  function pxArt(name, mod) {
    const rows = PX_ART[name];
    if (!rows) return '';
    if (!PX_ART_CACHE[name]) {
      const byCh = {};
      rows.forEach((row, y) => {
        let x = 0;
        while (x < row.length) {
          const ch = row[x];
          if (ch === '.') { x += 1; continue; }
          let w = 1;
          while (row[x + w] === ch) w += 1;
          byCh[ch] = `${byCh[ch] || ''}M${x} ${y}h${w}v1h-${w}z`;
          x += w;
        }
      });
      PX_ART_CACHE[name] = Object.keys(byCh).map(ch => `<path class="p${ch}" d="${byCh[ch]}"/>`).join('');
    }
    return `<svg class="bw-px-art${mod ? ` ${mod}` : ''}" viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${PX_ART_CACHE[name]}</svg>`;
  }

  // 终幕场景：结局 → [天色, 中间的像素物件]（只管长相；前世录时间轴的节点颜色也用这里的天色）
  const END_SCENE = {
    夺杯许愿: ['gold', 'grail'],
    受肉: ['gold', 'heart'],
    破坏圣杯: ['cyan', 'grail-broken'],
    放弃圣杯: ['green', 'sun'],
    战死: ['seal', 'grave'],
    旁观者: ['amber', 'eye'],
    吞没: ['violet', 'grail-corrupt'],
    泡沫崩解: ['violet', 'bubble'],
    中断: ['grey', 'bubble'],
  };
  function endArt(art) {
    if (art === 'grail') return pxArt('grail');
    if (art === 'grail-broken') return pxArt('grail', 'broken');
    if (art === 'grail-corrupt') return pxArt('grail', 'corrupt');
    return pxIcon(art);
  }

  // 路线的显示名：有专精时接在后面（需求 14 F4-b，「魔术师 · 宝石魔术」）；专精不属于现在的路线时不显示
  function routeLabel(m, fallback) {
    if (!m || !m.route) return fallback == null ? '路线未定' : fallback;
    const sp = m.specialization;
    return sp && sp.路线 === m.route && sp.名 ? `${m.route} · ${sp.名}` : m.route;
  }

  function rubyHtml(text) {
    return esc(text).replace(/\u3010([^\u3010\u3011（(\n]+?)[（(]([^）)\n]+?)[）)]\u3011/g, (_, base, rt) => {
      return `<ruby>${base}<rt>${rt}</rt></ruby>`;
    });
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // 人生方针的选项说明：只写方向（用户 2026-12-09 定），具体增幅在 engine-rules.json 的 stagePolicies.gains
  const POLICY_DESC = {
    修习魔术: '钻研魔术',
    锻炼身体: '打熬筋骨，身子更结实',
    读书求学: '多读书，长学识',
    结交他人: '多交朋友，攒人脉',
    磨炼心性: '磨炼意志',
    打工谋生: '挣钱攒资财，也认识些人',
    探寻圣遗物: '四处寻找与英灵有缘的圣遗物',
  };
  function formatPolicyGain(policyName) {
    if (POLICY_DESC[policyName]) return POLICY_DESC[policyName];
    const gains = (DATA && DATA.rules && DATA.rules.stagePolicies && DATA.rules.stagePolicies.gains) || {};
    return Object.keys(gains[policyName] || {}).join('、');
  }

  // ==================== 头像多镜像加载与 SVG 职阶徽章优雅降级 ====================
  function buildServantAvatarMirrors(servant) {
    if (!servant) return [];
    let av = servant.头像 || '';
    let id = servant.图鉴id || servant.id || 0;
    if ((!av || !id) && DATA && DATA.atlas) {
      const a = DATA.atlas[servant.链接] || DATA.atlas[servant.名];
      if (a) {
        av = av || a.头像 || '';
        id = id || a.id || 0;
      }
    }
    if (!av || !id) return [];
    const pad = String(id).padStart(3, '0');
    const wikiPath = `${av.charAt(0)}/${av}/Servant${pad}.jpg`;
    const urls = CDN_MIRRORS.map(m => `${m}wiki/${wikiPath}`);
    urls.push(`${WIKI_ORIGIN}${wikiPath}`);
    return urls;
  }

  function classCrestSvg(cls, hidden) {
    const c = hidden ? '?' : (cls || '?');
    const color = hidden ? '#8ea4cc' : (CLASS_COLORS[c] || '#e6c36b');
    const paths = {
      Saber: '<path d="M24 6 L27 28 L33 28 L33 32 L26 32 L26 42 L22 42 L22 32 L15 32 L15 28 L21 28 Z" fill="currentColor"/>',
      Archer: '<path d="M16 10 Q34 24 16 38" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><line x1="16" y1="10" x2="16" y2="38" stroke="currentColor" stroke-width="1.5"/><path d="M12 24 L36 24 M30 19 L37 24 L30 29" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
      Lancer: '<path d="M10 38 L34 14 M26 12 L38 10 L36 22 Z" fill="currentColor" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>',
      Rider: '<circle cx="24" cy="24" r="13" fill="none" stroke="currentColor" stroke-width="2.8"/><path d="M24 11 L24 37 M11 24 L37 24 M15 15 L33 33 M33 15 L15 33" stroke="currentColor" stroke-width="1.6"/>',
      Caster: '<path d="M24 7 L28 19 L40 24 L28 29 L24 41 L20 29 L8 24 L20 19 Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><circle cx="24" cy="24" r="4" fill="currentColor"/>',
      Assassin: '<path d="M14 14 Q24 8 34 14 L32 30 Q24 40 16 30 Z" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M18 22 L22 24 L18 26 M30 22 L26 24 L30 26" fill="none" stroke="currentColor" stroke-width="2.2"/>',
      Berserker: '<path d="M12 14 L20 22 L24 9 L28 22 L36 14 L33 34 L24 40 L15 34 Z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>',
      Ruler: '<path d="M24 8 L24 38 M14 38 L34 38 M12 16 L36 16 M12 16 L8 26 L16 26 Z M36 16 L32 26 L40 26 Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>',
      Avenger: '<path d="M12 36 L24 10 L36 36 L24 28 Z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><line x1="16" y1="24" x2="32" y2="24" stroke="currentColor" stroke-width="2"/>',
      MoonCancer: '<path d="M30 10 A14 14 0 1 0 30 38 A10 10 0 1 1 30 10 Z" fill="currentColor"/><circle cx="31" cy="24" r="3" fill="currentColor"/>',
      Foreigner: '<circle cx="24" cy="24" r="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="4 3"/><circle cx="24" cy="24" r="5" fill="currentColor"/><path d="M24 6 L24 12 M24 36 L24 42 M6 24 L12 24 M36 24 L42 24" stroke="currentColor" stroke-width="2.2"/>',
      AlterEgo: '<circle cx="19" cy="24" r="9" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="29" cy="24" r="9" fill="none" stroke="currentColor" stroke-width="2.4"/>',
      Pretender: '<path d="M12 16 Q24 10 36 16 L34 30 Q24 38 14 30 Z" fill="none" stroke="currentColor" stroke-width="2.4"/><line x1="24" y1="12" x2="24" y2="35" stroke="currentColor" stroke-width="2"/>',
      Shielder: '<path d="M12 10 L36 10 L34 26 Q24 38 14 26 Z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><path d="M24 14 L24 30 M18 21 L30 21" stroke="currentColor" stroke-width="2.2"/>',
    };
    const body = paths[c] || '<circle cx="24" cy="24" r="13" fill="none" stroke="currentColor" stroke-width="2.4"/><text x="24" y="30" text-anchor="middle" font-size="18" font-weight="700" fill="currentColor">?</text>';
    const label = hidden ? '未知' : c.slice(0, 7);
    return `<div class="bw-avatar-svg" style="color:${color}" aria-label="${esc(label)}"><svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg><span>${esc(label)}</span></div>`;
  }

  function renderServantAvatar(servant, opts) {
    const o = opts || {};
    const sizeCls = o.size === 'lg' ? 'bw-avatar-lg' : (o.size === 'sm' ? 'bw-avatar-sm' : '');
    if (o.hidden) {
      return `<div class="bw-avatar ${sizeCls}">${classCrestSvg(o.showClass ? (servant && servant.职阶) : '?', !o.showClass)}</div>`;
    }
    const mirrors = buildServantAvatarMirrors(servant);
    const cls = (servant && servant.职阶) || '?';
    if (!mirrors.length) {
      return `<div class="bw-avatar ${sizeCls}">${classCrestSvg(cls, false)}</div>`;
    }
    return `<div class="bw-avatar ${sizeCls}" data-bw-avatar-box data-bw-cls="${esc(cls)}">
      <img src="${esc(mirrors[0])}" alt="${esc((servant && servant.名) || cls)}" loading="lazy" referrerpolicy="no-referrer"
        data-bw-avatar="1" data-bw-mirrors="${esc(JSON.stringify(mirrors))}" data-bw-idx="0">
    </div>`;
  }

  function installAvatarFallbackListener() {
    document.addEventListener('error', (e) => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG' || !img.dataset.bwAvatar) return;
      let mirrors = [];
      try { mirrors = JSON.parse(img.dataset.bwMirrors || '[]'); } catch (_) { mirrors = []; }
      const nextIdx = Number(img.dataset.bwIdx || 0) + 1;
      if (nextIdx < mirrors.length) {
        img.dataset.bwIdx = String(nextIdx);
        img.src = mirrors[nextIdx];
        return;
      }
      const box = img.closest('[data-bw-avatar-box]');
      const cls = (box && box.dataset.bwCls) || '?';
      if (box) {
        box.innerHTML = classCrestSvg(cls, false);
      } else {
        img.style.display = 'none';
      }
    }, true);
  }

  function renderCommandSealsSvg(count, maxShown) {
    const total = Math.max(3, count > 3 ? 4 : (maxShown || 3));
    const strokes = [];
    for (let i = 0; i < total; i++) {
      const active = i < count;
      const extra = i >= 3 && active;
      const cls = `bw-seal-svg${active ? '' : ' used'}${extra ? ' extra' : ''}`;
      const fill = extra ? '#ffd978' : '#e0314b';
      strokes.push(`<svg class="${cls}" viewBox="0 0 24 32" aria-hidden="true">
        <path d="M12 2 L19 10 L15 29 L12 24 L9 29 L5 10 Z" fill="${active ? fill : '#4a1b24'}" stroke="${active ? '#ffb8c4' : '#6c3440'}" stroke-width="1.2"/>
        <path d="M12 7 L14.5 13 L12 20 L9.5 13 Z" fill="${active ? '#fff2f4' : 'none'}" opacity="0.65"/>
      </svg>`);
    }
    return `<span class="bw-seals-wrap" title="剩余令咒 ${count} 划" aria-label="剩余令咒 ${count} 划">${strokes.join('')}</span>`;
  }

  function renderSealPatternEmblem(pattern) {
    const seedStr = (pattern && (pattern.id || pattern.名)) || 'seal';
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seedStr.length; i++) {
      h ^= seedStr.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    const variant = h % 4;
    const shapes = [
      '<path d="M50 10 L62 38 L86 50 L62 62 L50 90 L38 62 L14 50 L38 38 Z" fill="none" stroke="#e0314b" stroke-width="3.5"/><circle cx="50" cy="50" r="14" fill="none" stroke="#ff96a8" stroke-width="2.2"/><path d="M50 20 L50 80 M20 50 L80 50" stroke="#e0314b" stroke-width="2"/>',
      '<path d="M50 12 L78 68 L50 56 L22 68 Z" fill="none" stroke="#e0314b" stroke-width="3.5" stroke-linejoin="round"/><path d="M50 88 L26 32 L50 42 L74 32 Z" fill="none" stroke="#ff7a90" stroke-width="2.4" stroke-linejoin="round"/><circle cx="50" cy="50" r="7" fill="#e0314b"/>',
      '<circle cx="50" cy="50" r="34" fill="none" stroke="#e0314b" stroke-width="3" stroke-dasharray="18 8"/><path d="M50 14 L58 46 L86 50 L58 54 L50 86 L42 54 L14 50 L42 46 Z" fill="#e0314b" opacity="0.88"/>',
      '<path d="M24 22 Q50 4 76 22 Q56 50 76 78 Q50 96 24 78 Q44 50 24 22 Z" fill="none" stroke="#e0314b" stroke-width="3.5"/><path d="M50 16 L50 84" stroke="#ff96a8" stroke-width="2.5"/><circle cx="50" cy="50" r="9" fill="#e0314b"/>',
    ];
    return `<svg viewBox="0 0 100 100" width="84" height="84" aria-hidden="true" style="filter:drop-shadow(0 0 10px rgba(224,49,75,0.65))">${shapes[variant]}</svg>`;
  }

  // ==================== 宿主桥接与本地队列兜底（对齐方案 §10.1–10.5 与 #39） ====================
  const CTX = global.BUBBLE_CTX || null;
  const IS_TAVERN = !!CTX;

  function normalizeContracts(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList.map(c => {
      if (!c) return null;
      const name = c.名 || c.name || c.链接 || c.wiki || '';
      const link = c.链接 || c.wiki || c.名 || c.name || '';
      const cls = c.职阶 || c.cls || '';
      const bond = Number(c.好感 != null ? c.好感 : (c.aff != null ? c.aff : 0)) || 0;
      const asc = c._灵基 || c.asc || '';
      return { 名: name, 链接: link, _灵基: asc, 职阶: cls, 好感: bond };
    }).filter(Boolean).sort((a, b) => b.好感 - a.好感);
  }

  function loadSettings() {
    const def = { density: 'normal', reduceMotion: false };
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_SETTINGS) || 'null');
      return { ...def, ...(CTX && CTX.settings ? CTX.settings : {}), ...(saved || {}) };
    } catch (_) {
      return def;
    }
  }

  function saveSettings(s) {
    try { localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(s)); } catch (_) { /* ignore */ }
  }

  function applySettingsToBody(s) {
    if (!document.body) return;
    document.body.classList.toggle('bw-density-compact', s.density === 'compact');
    document.body.classList.toggle('bw-density-large', s.density === 'large');
    document.body.classList.toggle('bw-reduce-motion', !!s.reduceMotion);
  }

  function readPendingQueue() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_PENDING) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function writePendingQueue(arr) {
    try {
      localStorage.setItem(STORAGE_PENDING, JSON.stringify((arr || []).slice(-40)));
    } catch (_) { /* ignore */ }
  }

  function enqueuePending(kind, id, fields) {
    if (!IS_TAVERN) return;
    const chat = String((CTX && CTX.chat) || '');
    const q = readPendingQueue();
    // 同一 chat + kind + id 覆盖更新；顶层平铺字段以直接兼容状态栏 flushBubble() 兜底回放
    const idx = q.findIndex(item => item && item.chat === chat && item.kind === kind && item.id === id);
    const entry = { ...(fields || {}), id, chat, kind, at: Date.now() };
    if (idx >= 0) q[idx] = entry;
    else q.push(entry);
    writePendingQueue(q);
  }

  function dequeuePending(kind, id) {
    if (!IS_TAVERN) return;
    const chat = String((CTX && CTX.chat) || '');
    const q = readPendingQueue().filter(item => !(item && item.chat === chat && item.kind === kind && item.id === id));
    writePendingQueue(q);
  }

  function callParentSafe(fnName, arg) {
    try {
      const p = global.parent;
      if (p && p !== global && typeof p[fnName] === 'function') {
        return { called: true, result: Promise.resolve(p[fnName](arg)) };
      }
      if (typeof global[fnName] === 'function') {
        return { called: true, result: Promise.resolve(global[fnName](arg)) };
      }
    } catch (_) { /* 跨域或宿主帧被销毁 */ }
    return { called: false, result: Promise.resolve(false) };
  }

  function emptyStore() {
    return { save: null, history: [], achievements: [], pendingRewards: [] };
  }

  function loadInitialStore() {
    if (IS_TAVERN) {
      const cs = (CTX && CTX.chatStore && typeof CTX.chatStore === 'object') ? CTX.chatStore : {};
      return {
        save: cs.save || null,
        history: Array.isArray(cs.history) ? cs.history.slice() : [],
        achievements: Array.isArray(cs.achievements) ? cs.achievements.slice() : [],
        pendingRewards: Array.isArray(cs.pendingRewards) ? cs.pendingRewards.slice() : [],
      };
    }
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_STANDALONE) || 'null');
      if (raw && typeof raw === 'object') {
        return {
          save: raw.save || null,
          history: Array.isArray(raw.history) ? raw.history : [],
          achievements: Array.isArray(raw.achievements) ? raw.achievements : [],
          pendingRewards: Array.isArray(raw.pendingRewards) ? raw.pendingRewards : [],
        };
      }
    } catch (_) { /* ignore */ }
    return emptyStore();
  }

  function buildStatsPayload(history) {
    const s = Core.computeCumulativeStats(history || []);
    return {
      ...s,
      完成世数: s.completedLives,
      总世数: (history || []).length,
      夺杯次数: s.winCount,
      各结局次数: s.endingCounts,
      缘: s.prevCompanions,
    };
  }

  const Bridge = {
    persistStore(storeObj) {
      if (!IS_TAVERN) {
        try { localStorage.setItem(STORAGE_STANDALONE, JSON.stringify(storeObj)); } catch (_) { /* ignore */ }
        return Promise.resolve(true);
      }
      const { called, result } = callParentSafe('__bubbleSave', storeObj);
      if (!called) return Promise.resolve(false);
      return result.catch(() => false);
    },

    pushDigest(digest) {
      if (!IS_TAVERN || !digest) return Promise.resolve(false);
      const qid = `dig_${digest.id || 'cur'}`;
      enqueuePending('digest', qid, { digest });
      const { called, result } = callParentSafe('__bubbleDigest', digest);
      if (!called) return Promise.resolve(false);
      return result.then(ok => {
        if (ok !== false) dequeuePending('digest', qid);
        return ok;
      }).catch(() => false);
    },

    pushResult(payload) {
      if (!IS_TAVERN || !payload) return Promise.resolve(false);
      const pid = (payload.lifeRecord && payload.lifeRecord.id) || (payload.rewardEntry && payload.rewardEntry.id) || `res_${Date.now()}`;
      enqueuePending(payload.reconcile ? 'reconcile' : 'result', pid, payload);
      const { called, result } = callParentSafe('__bubbleResult', payload);
      if (!called) {
        callParentSafe('__bubbleFlush');
        return Promise.resolve(false);
      }
      return result.then(ok => {
        if (ok !== false) dequeuePending(payload.reconcile ? 'reconcile' : 'result', pid);
        callParentSafe('__bubbleFlush');
        return ok;
      }).catch(() => false);
    },

    triggerScene(briefPayload) {
      if (!IS_TAVERN) return Promise.resolve({ standalone: true, briefPayload });
      const { called, result } = callParentSafe('__bubbleScene', briefPayload);
      if (!called) return Promise.resolve({ standalone: true, briefPayload });
      // 宿主返回 false（例如不在最新楼层、写变量失败）= 没进入深入场景，模拟器保持打开
      return result.then(ok => (ok === false ? { standalone: false, failed: true } : { standalone: false })).catch(() => ({ standalone: false, failed: true }));
    },

    triggerReplay(text) {
      if (!IS_TAVERN) return Promise.resolve({ standalone: true, text });
      const { called, result } = callParentSafe('__bubbleReplay', text);
      if (!called) return Promise.resolve({ standalone: true, text });
      return result.then(ok => (ok === false ? { standalone: false, failed: true } : { standalone: false })).catch(() => ({ standalone: false, failed: true }));
    },

    closeOverlay() {
      if (!IS_TAVERN) return false;
      const { called } = callParentSafe('__bubbleClose');
      if (called) return true;
      try {
        const f = global.frameElement;
        if (f) {
          const wrap = f.closest('[data-bubble]') || f;
          wrap.remove();
          return true;
        }
      } catch (_) { /* ignore */ }
      return false;
    },
  };

  // ==================== 应用状态 ====================
  const App = {
    store: emptyStore(),
    settings: loadSettings(),
    contracts: normalizeContracts(CTX && CTX.contracts),
    state: null,             // 当前进行中或刚结束的一世引擎 state
    screen: 'lobby',         // lobby | play
    subScreen: null,         // null | birth_reveal | summon_reveal
    lobbyTab: 'start',       // start | history | bonds | achievements | settings
    warViewTab: 'action',    // action | intel | log | chars
    mobileSidebarOpen: false,

    // 交互草稿态
    selectedPolicies: [],
    selectedRelicId: '',     // '' = 不用触媒
    selectedRitualOpt: 0,
    selectedTargetId: '',
    selectedShopItem: '',
    useCloakTonight: false,
    spendToday: false,       // 白天「花钱办事」开关（资财与健康接入 Z1），做完一次行动就关掉
    combatDrawer: null,      // null | np | seal | method
    turnReport: null,        // 当回合实际变化，跨抽屉保留，只播一次
    chapterKey: '',
    selectedCombatItem: '',
    selectedTransform: '均衡',
    selectedWishId: '',
    pendingFeedback: null,   // { title, choice, text, deltas, logId, deep }
    newlyUnlockedAch: [],
    lastSettledId: null,
    summonFxMemo: null,      // 召唤揭晓的开场演出已经播过的那一次召唤（只看界面，不进存档）
    endFxMemo: null,         // 终幕页的开场演出已经播过的那一世
    combatStartSnap: null,   // 这一场交锋开打前的快照，打完时算整场的增减（只看界面，不进存档）
    feedbackTime: null,      // 读完结果再翻日历
    viewKey: '',             // 切场时复位滚动，同屏操作保持位置
    modal: null,             // null | { type, ... }
    toasts: [],
    newGameDraft: {
      gender: '',
      origin: '',
      cityId: '',
      allowStorylines: true,
      forceStoryline: '',
      name: '',
      seed: '',
    },
  };

  // ==================== 提示消息 ====================
  let toastSeq = 0;
  function showToast(msg, warn) {
    const id = ++toastSeq;
    App.toasts.push({ id, msg: String(msg), warn: !!warn });
    renderToasts();
    setTimeout(() => {
      App.toasts = App.toasts.filter(t => t.id !== id);
      renderToasts();
    }, 2800);
  }

  function renderToasts() {
    const el = document.getElementById('bubble-toast-root');
    if (!el) return;
    el.innerHTML = App.toasts.map(t => `<div class="bw-toast${t.warn ? ' warn' : ''}">${esc(t.msg)}</div>`).join('');
  }

  // ==================== 状态快照（计算属性增量） ====================
  function snapshotForDelta(st) {
    if (!st) return null;
    return {
      stats: { ...(st.master && st.master.stats) },
      health: st.master ? st.master.health : 0,
      wealth: st.master ? st.master.wealth : 0,
      mana: st.master ? st.master.mana : 0,
      seals: st.master ? st.master.commandSeals : 0,
      route: st.master ? st.master.route : '',
      innate: st.master ? st.master.innate : '',
      relicCount: (st.relics || []).length,
      relicNames: (st.relics || []).map(r => r.名),
      charRoles: Object.keys(st.characters || {}),
      trust: st.war ? st.war.trust : 0,
      intel: (st.war?.enemies || []).map(e => ({ id: e.id, value: e.intelToEnemy || 0 })),
      servantHp: st.war ? st.war.servantHp : 0,
      territory: st.war ? st.war.territory : 0,
      exposure: st.war ? st.war.exposure : 0,
      allyId: st.war ? st.war.allyId : null,
      storylineStage: st.war ? st.war.storylineStage : '',
    };
  }

  function computeDeltas(before, after) {
    if (!before || !after) return [];
    const out = [];
    const pushNum = (label, diff, invert) => {
      if (!diff) return;
      const good = invert ? diff < 0 : diff > 0;
      out.push({ text: `${label} ${diff > 0 ? '+' : ''}${diff}`, cls: good ? 'up' : 'down' });
    };
    for (const k of Core.STATS) {
      pushNum(k, (after.stats[k] || 0) - (before.stats[k] || 0), false);
    }
    pushNum('健康', after.health - before.health, false);
    pushNum('资财', after.wealth - before.wealth, false);
    pushNum('魔力', after.mana - before.mana, false);
    pushNum('令咒', after.seals - before.seals, false);
    if (after.trust !== before.trust) pushNum('信赖', after.trust - before.trust, false);
    if (after.servantHp !== before.servantHp) pushNum('从者体力', after.servantHp - before.servantHp, false);
    if (after.territory !== before.territory) pushNum('阵地', after.territory - before.territory, false);
    if (after.exposure !== before.exposure) pushNum('暴露', after.exposure - before.exposure, true);
    for (const intel of after.intel) {
      const old = before.intel.find(e => e.id === intel.id);
      if (old && old.value < intel.value) {
        const target = App.state.war.enemies.find(e => e.id === intel.id);
        const info = getEnemyDisplay(target);
        const levelUp = info.intelLv > Core.getIntelLevel(old.value);
        const clue = info.showClass ? info.servantName : info.masterLabel;
        out.push({text: `${enemyCode(target)} · 情报 ${old.value} → ${intel.value}${levelUp ? ' · ' + clue : ''}`, cls: 'info'});
      }
    }

    if (after.route && after.route !== before.route) {
      out.push({ text: `路线：${after.route}`, cls: 'info' });
    }
    if (after.innate && after.innate !== before.innate) {
      out.push({ text: `异能：${after.innate}`, cls: 'info' });
    }
    for (const rn of after.relicNames) {
      if (!before.relicNames.includes(rn)) {
        out.push({ text: `获得圣遗物：${rn}`, cls: 'up' });
      }
    }
    for (const role of after.charRoles) {
      if (!before.charRoles.includes(role)) {
        out.push({ text: `结识${role}`, cls: 'info' });
      }
    }
    if (after.storylineStage && after.storylineStage !== before.storylineStage) {
      out.push({ text: `事件线推进：${after.storylineStage}`, cls: 'info' });
    }
    return out;
  }

  // ==================== 存档、对账与结算 ====================
  function syncActiveSave(pushDigestToo) {
    if (App.state && App.state.step !== 'ended') {
      App.store.save = Core.saveState(App.state);
    } else if (App.state && App.state.step === 'ended') {
      App.store.save = null;
    }
    Bridge.persistStore(App.store);
    if (pushDigestToo && App.state) {
      Bridge.pushDigest(Core.buildDigest(App.state));
    }
  }

  function settleFinishedLife() {
    const st = App.state;
    if (!st || st.step !== 'ended' || App.lastSettledId === st.id) return;
    App.lastSettledId = st.id;

    const heliosDate = (CTX && CTX.heliosDate) || new Date().toISOString().slice(0, 10);
    const rec = Core.buildLifeHistoryRecord(st, heliosDate);
    if (!App.store.history.some(h => h && h.id === rec.id)) {
      App.store.history.push(rec);
    }

    let newAchs = [];
    let rewardEntry = null;
    if (!rec.中断) {
      newAchs = Core.evaluateAchievements(st, App.store.history, App.store.achievements, DATA);
      for (const a of newAchs) {
        if (!App.store.achievements.includes(a.id)) {
          App.store.achievements.push(a.id);
        }
      }
      rewardEntry = {
        id: rec.id,
        日期: heliosDate,
        // 完成时的游戏日：每日首局奖励按它记（settle 在下一次回复时才结算，那时天数可能已经推进）
        ...(CTX && Number.isInteger(Number(CTX.heliosDay)) && Number(CTX.heliosDay) > 0 ? { 游戏日: Number(CTX.heliosDay) } : {}),
        结局: rec.结局,
        中断: false,
        从者: st.servant ? st.servant.链接 : '',
        从者名: st.servant ? st.servant.名 : '',
        从者职阶: st.servant ? st.servant.职阶 : '',
        从者稀有度: st.servant ? st.servant.稀有度 : 0,
        召唤层级: st.servant ? st.servant.召唤层级 : '',
        成就: newAchs.map(a => ({ id: a.id, 名: a.名, 石: a.石 })),
      };
      if (!App.store.pendingRewards.some(r => r && r.id === rewardEntry.id)) {
        App.store.pendingRewards.push(rewardEntry);
      }
    }

    App.newlyUnlockedAch = newAchs;
    App.store.save = null;

    const digest = Core.buildDigest(st);
    const stats = buildStatsPayload(App.store.history);

    Bridge.persistStore(App.store);
    Bridge.pushDigest(digest);
    Bridge.pushResult({
      lifeRecord: rec,
      newAchievements: newAchs,
      rewardEntry,
      digest,
      stats,
    });
  }

  function bootAndReconcile() {
    App.store = loadInitialStore();
    applySettingsToBody(App.settings);

    // 读取并校验未完成存档
    if (App.store.save) {
      const loaded = Core.loadState(App.store.save, DATA);
      if (loaded.ok && loaded.state) {
        App.state = loaded.state;
        if (loaded.warnings && loaded.warnings.length) {
          showToast(loaded.warnings[0], false);
        }
      } else {
        showToast(loaded.error || '旧存档无法读取，已保留前世录', true);
        App.store.save = null;
      }
    }

    // 宿主模式对账（方案 §10.2：以聊天变量为准，MVU 缺的只增不减补写）
    if (IS_TAVERN) {
      const mvu = (CTX && CTX.mvu) || null;
      const recRes = Core.reconcileWithMvu(App.store, mvu);
      if (recRes.missingLives.length || recRes.missingAch.length || recRes.missingRewards.length) {
        const latestRec = recRes.missingLives[recRes.missingLives.length - 1] || null;
        Bridge.pushResult({
          reconcile: true,
          missingLives: recRes.missingLives,
          missingAch: recRes.missingAch,
          missingRewards: recRes.missingRewards,
          lifeRecord: latestRec,
          newAchievements: recRes.missingAch.map(id => {
            const found = (DATA.achievements || []).find(a => a.id === id);
            return found ? { id: found.id, 名: found.名, 石: found.石 } : { id, 名: id, 石: 0 };
          }),
          rewardEntry: recRes.missingRewards[recRes.missingRewards.length - 1] || null,
          stats: buildStatsPayload(App.store.history),
        });
      }

      // 若刚从「深入场景」返回且带有泡沫回响，立即应用并直接回到进行中的一世
      if (CTX && CTX.echo && App.state) {
        const echo = CTX.echo;
        const ended = App.state.step === 'ended';
        const nodeId = echo.nodeId || echo.节点 || '';
        const targetLog = nodeId ? App.state.logs.find(l => l.id === nodeId) : null;
        const alreadyUsed = targetLog && targetLog.deepUsed;
        if (!alreadyUsed) {
          if (targetLog) targetLog.deepUsed = true;
          if (Number(echo.信赖 || 0) !== 0 || echo.印象) {
            // 已经结束的一世不再改信赖，只记下印象
            const applied = Core.applySceneEcho(App.state, { 信赖: ended ? 0 : Number(echo.信赖 || 0), 印象: echo.印象 || '' }, DATA) || {};
            const td = Number(applied.trustDelta || 0);
            if (td !== 0 || applied.impression) {
              showToast(`已收纳泡沫回响${td ? `（信赖 ${td > 0 ? '+' : ''}${td}）` : ''}`);
            }
          }
          if (ended) { App.store.save = null; Bridge.persistStore(App.store); }
          else syncActiveSave(true);
        }
        App.screen = 'play';
        App.subScreen = null;
      }
    }

    updateCollapseVisual();
    render();
  }

  // 泡沫崩解是隐藏属性（2026-12-12 晚）：边缘褪色只在你察觉之后出现，从征兆线（collapse.signMin）往上慢慢加深
  function updateCollapseVisual() {
    const w = (App.screen === 'play' && App.state && App.state.war) ? App.state.war : null;
    const signMin = (DATA && DATA.rules && DATA.rules.collapse && DATA.rules.collapse.signMin) || 85;
    const val = w ? Number(w.collapse || 0) : 0;
    const ratio = (w && w.bubbleNoticed) ? clamp((val - signMin + 10) / (110 - signMin), 0.15, 1) : 0;
    document.documentElement.style.setProperty('--bw-collapse', ratio.toFixed(3));
  }

  // ==================== 游戏流程动作 ====================
  function startNewLife() {
    const stats = Core.computeCumulativeStats(App.store.history);
    const nextLifeNum = App.store.history.length + 1;
    const d = App.newGameDraft;

    const opts = {
      data: DATA,
      lifeNumber: nextLifeNum,
      allowStorylines: stats.unlocks.canToggleStoryline ? !!d.allowStorylines : true,
      heliosCtx: {
        contracts: App.contracts,
        prevCompanions: stats.prevCompanions,
      },
    };
    if (d.seed !== '' && String(d.seed).trim() !== '') {
      const trimmed = String(d.seed).trim();
      opts.seed = /^\d+$/.test(trimmed) ? Number(trimmed) : trimmed;
    }
    if (d.name && d.name.trim()) opts.name = d.name.trim().slice(0, 16);
    if (stats.unlocks.canPickGender && (d.gender === '男' || d.gender === '女')) opts.gender = d.gender;
    if (stats.unlocks.canPickOriginAndCity) {
      if (d.origin) opts.origin = d.origin;
      if (d.cityId) opts.cityId = d.cityId;
    }
    if (stats.unlocks.canToggleStoryline && d.allowStorylines && d.forceStoryline) {
      opts.forceStoryline = d.forceStoryline;
    }

    App.state = Core.createGame(opts);
    App.mobileSidebarOpen = false;
    App.combatHitMemo = null;
    App.turnReport = null;
    App.combatStartSnap = null;
    App.screen = 'play';
    App.subScreen = 'birth_reveal';
    App.warViewTab = 'action';
    App.selectedPolicies = [];
    App.selectedRelicId = '';
    App.selectedRitualOpt = 0;
    App.selectedTargetId = '';
    App.selectedShopItem = '';
    App.useCloakTonight = false;
    App.spendToday = false;
    App.combatDrawer = null;
    App.selectedCombatItem = '';
    App.selectedWishId = '';
    App.pendingFeedback = null;
    App.newlyUnlockedAch = [];
    App.lastSettledId = null;

    syncActiveSave(false);
    updateCollapseVisual();
    render();
  }

  function continueCurrentLife() {
    if (!App.state) return;
    App.screen = 'play';
    App.warViewTab = 'action';
    App.mobileSidebarOpen = false;
    App.subScreen = null;
    App.pendingFeedback = null;
    App.combatDrawer = null;
    updateCollapseVisual();
    render();
  }

  function confirmPolicies() {
    if (!App.state || App.state.step !== 'life_policy') return;
    if (App.selectedPolicies.length !== 2) {
      showToast('请选择 2 项本阶段成长方针', true);
      return;
    }
    Core.choosePolicies(App.state, App.selectedPolicies.slice(), DATA);
    App.selectedPolicies = [];
    syncActiveSave(false);
    render();
  }

  function pickEventOption(optIdx) {
    const st = App.state;
    if (!st || !['life_event', 'seal_appear', 'war_event'].includes(st.step)) return;
    const prevLogLen = st.logs.length;
    const curTitle = (st.currentEvent && st.currentEvent.title) || '';
    const before = snapshotForDelta(st);
    const prevDay = st.war ? st.war.day : 0;

    Core.resolveEvent(st, optIdx, DATA);

    const after = snapshotForDelta(st);
    const deltas = computeDeltas(before, after);
    const newLogs = st.logs.slice(prevLogLen);
    const mainLog = newLogs.find(l => l.type === 'life_event' || l.type === 'war_event') || newLogs[0] || null;
    const extraLogs = newLogs.filter(l => l !== mainLog);

    if (st.step === 'ended') {
      settleFinishedLife();
      App.pendingFeedback = null;
    } else {
      const dayChanged = st.war && st.war.day !== prevDay;
      syncActiveSave(!!dayChanged);
      App.pendingFeedback = {
        title: curTitle || '事件经过',
        choice: mainLog ? mainLog.choice : '',
        result: mainLog ? (mainLog.result || mainLog.text) : '',
        extraLogs,
        logs: newLogs,
        page: 0,
        deltas,
        logId: mainLog ? mainLog.id : null,
        deep: !!(mainLog && mainLog.deep),
        scroll: true,
      };
    }

    updateCollapseVisual();
    render();
  }

  function pickMilestoneRoute(route) {
    if (!App.state || App.state.step !== 'life_milestone_pick') return;
    Core.chooseMilestone(App.state, route, DATA);
    syncActiveSave(false);
    render();
  }

  function executeSummon() {
    const st = App.state;
    if (!st || st.step !== 'summon_ritual') return;
    const opts = {};
    if (App.selectedRelicId) opts.relicId = App.selectedRelicId;
    if (st.currentEvent && st.currentEvent.options && st.currentEvent.options.length) {
      opts.ritualOptionIndex = App.selectedRitualOpt || 0;
    }
    Core.performSummon(st, opts, DATA);
    App.subScreen = 'summon_reveal';
    App.warViewTab = 'action';
    App.selectedTargetId = '';
    syncActiveSave(true);
    updateCollapseVisual();
    render();
  }

  // 战争期的行动、交锋、分歧结束后都先弹结果卡（2026-12-11 用户反馈：没有选项的结果只进了下面的历史流，容易漏看）。
  // 以前只有「白天行动后直接入夜」「夜晚行动后直接天亮」两种情况弹卡；行动之后接事件、接交锋，交锋打完，结果都只进历史流。
  // 现在不论下一步是事件、交锋还是新的一天，都先看结果再继续；本世结束、进入终局抉择时不弹（那两页自己会讲结果）。
  // pickMain：从这一步的新日志里挑出当正文的一条，其余按先后列在下面
  // mainFirst：白天 / 夜晚行动的卡，第一页先给你自己这次行动的结果（连同紧挨在它前面的从者台词，那是行动当中说的），
  // 城里同时发生的事排在后面；引擎先写夜里别处的动静、后写你的行动小结，照日志先后排会把你的行动挤到最后一页
  function warFeedback(st, title, newLogs, deltas, pickMain, mainFirst) {
    if (!newLogs.length || st.step === 'ended' || st.step === 'ending_choice') return null;
    const main = (pickMain && pickMain(newLogs)) || newLogs[0];
    let ordered = newLogs;
    if (mainFirst) {
      const idx = newLogs.indexOf(main);
      let start = idx;
      while (start > 0 && newLogs[start - 1].type === 'servant_diff') start -= 1;
      const head = [main, ...newLogs.slice(start, idx)];
      ordered = [...head, ...newLogs.filter(l => !head.includes(l))];
    }
    return {
      title,
      choice: '',
      result: main.text,
      extraLogs: newLogs.filter(l => l !== main),
      logs: ordered,   // 分页按这个顺序（renderPendingFeedback）
      page: 0,
      deltas,
      logId: main.id,
      deep: !!main.deep,
      scroll: true,
    };
  }

  function runDayAction(action) {
    const st = App.state;
    if (!st || st.step !== 'war_day') return;
    const day0 = st.war.day;
    const before = snapshotForDelta(st);
    const prevLogLen = st.logs.length;
    const opts = {};
    // 要选目标的白天行动（打探、放出使魔、斡旋）都把选中的敌组交给引擎
    if (App.selectedTargetId && (DAY_ACTION_META[action] || {}).needTarget) {
      opts.targetId = App.selectedTargetId;
    }
    if (action === '准备' && App.selectedShopItem) {
      opts.itemId = App.selectedShopItem;
    }

    if (App.spendToday) opts.spend = true;

    Core.chooseDayAction(st, action, opts, DATA);
    App.selectedShopItem = '';
    App.spendToday = false;

    const after = snapshotForDelta(st);
    const deltas = computeDeltas(before, after);
    const newLogs = st.logs.slice(prevLogLen);

    if (st.step === 'ended') {
      settleFinishedLife();
    } else {
      syncActiveSave(false);
      // 行动本身那条（type 为 war_day）当正文；之后接事件、交锋也先看这张卡
      App.pendingFeedback = warFeedback(st, `第 ${day0} 天 · 白天行动「${action}」`, newLogs, deltas, ls => ls.find(l => l.type === 'war_day'), true);
    }
    updateCollapseVisual();
    render();
  }

  function runNightAction(action) {
    const st = App.state;
    if (!st || st.step !== 'war_night') return;
    const prevDay = st.war ? st.war.day : 0;
    const before = snapshotForDelta(st);
    const prevLogLen = st.logs.length;
    const opts = {
      useCloak: !!App.useCloakTonight,
    };
    // 要选目标的夜晚行动（侦察、袭击、暗杀、结盟）都把选中的敌组交给引擎
    if (App.selectedTargetId && (NIGHT_ACTION_META[action] || {}).needTarget) {
      opts.targetId = App.selectedTargetId;
    }

    Core.chooseNightAction(st, action, opts, DATA);
    App.useCloakTonight = false;
    App.spendToday = false;
    App.combatDrawer = null;

    const after = snapshotForDelta(st);
    const deltas = computeDeltas(before, after);
    const newLogs = st.logs.slice(prevLogLen);

    if (st.step === 'ended') {
      settleFinishedLife();
    } else {
      const dayChanged = st.war && st.war.day !== prevDay;
      syncActiveSave(!!dayChanged);
      // 行动本身那条（type 为 war_night）当正文；撞上敌组要交锋、接夜里的事件，也先看这张卡
      App.pendingFeedback = warFeedback(st, `第 ${prevDay} 夜 · 「${action}」${dayChanged ? '与黎明结算' : ''}`, newLogs, deltas, ls => ls.find(l => l.type === 'war_night'), true);
    }
    updateCollapseVisual();
    render();
  }

  function resolveConflict(decision) {
    const st = App.state;
    if (!st || st.step !== 'command_conflict') return;
    const prevDay = st.war ? st.war.day : 0;
    const before = snapshotForDelta(st);
    const prevLogLen = st.logs.length;
    Core.resolveCommandConflict(st, decision, DATA);
    if (st.step === 'ended') {
      settleFinishedLife();
    } else {
      syncActiveSave(st.war && st.war.day !== prevDay);
      App.pendingFeedback = warFeedback(st, `第 ${prevDay} 天 · 与从者的分歧`, st.logs.slice(prevLogLen), computeDeltas(before, snapshotForDelta(st)));
    }
    updateCollapseVisual();
    render();
  }

  function runCombatStance(cmd) {
    const st = App.state;
    if (!st || st.step !== 'combat') return;
    const prevDay = st.war ? st.war.day : 0;
    const tod0 = st.war ? st.war.timeOfDay : '';
    const c0 = st.combat || {};
    // 整场交锋的增减：在这一场的第一回合前记一次快照（只看界面，不进存档）
    const fightKey = `${prevDay}|${c0.enemyId || 'boss'}|${c0.isFinalNight ? 'f' : 'n'}`;
    if (!App.combatStartSnap || App.combatStartSnap.key !== fightKey) App.combatStartSnap = { key: fightKey, snap: snapshotForDelta(st) };
    const prevLogLen = st.logs.length;
    const payload = { ...cmd };
    if (App.selectedCombatItem && st.master.items.includes(App.selectedCombatItem)) {
      payload.itemId = App.selectedCombatItem;
    }
    if (App.selectedTransform && hasMechanism(st.servant, '变容')) {
      payload.transformMode = App.selectedTransform;
    }

    const foe = c0.isBoss ? c0.bossObj : st.war.enemies.find(e => e.id === c0.enemyId);
    const hp = st.war.servantHp, enemyHp = foe?.servantHp, seals = st.master.commandSeals;
    const casts = c0.playerNpCount || 0;
    Core.combatTurn(st, payload, DATA);
    // 只读已经结算的体力和消耗。被打断的宝具、没有消耗的令咒不会凭按键播出。
    const hpChange = (name, delta) => delta ? `${name} ${delta > 0 ? '+' : ''}${delta}` : '';
    const cast = (c0.playerNpCount || 0) > casts ? st.servant.宝具?.[payload.npIndex || 0]?.名 : '';
    const spent = st.master.commandSeals < seals && payload.sealUse;
    const next = st.combat;
    App.turnReport = {
      intro: true,
      title: cast || (spent ? `令咒 · ${spent}` : ''),
      seal: !!spent,
      switched: next && (next.enemyId !== c0.enemyId || !!next.isBoss !== !!c0.isBoss),
      changes: [hpChange('我方', st.war.servantHp - hp), hpChange('敌方', foe?.servantHp - enemyHp)].filter(Boolean),
    };
    App.combatDrawer = null;
    App.selectedCombatItem = '';

    if (st.step === 'ended') {
      settleFinishedLife();
    } else {
      syncActiveSave(st.war && st.war.day !== prevDay);
      // 交锋打完（不论接下来是天亮、事件还是从者倒下）：最后一回合、胜负与黎明结算都放进结果卡；还在打就不弹
      if (st.step !== 'combat') {
        const deltas = computeDeltas(App.combatStartSnap.snap, snapshotForDelta(st));
        App.combatStartSnap = null;
        App.pendingFeedback = warFeedback(st, c0.isFinalNight ? '终夜决战落幕' : `第 ${prevDay} 天 · ${tod0}的交锋落幕`, st.logs.slice(prevLogLen), deltas,
          ls => ls.filter(l => l.type === 'combat' || l.type === 'combat_np').pop());
        if (App.pendingFeedback) App.pendingFeedback.turn = App.turnReport;
      }
    }
    if (st.step !== 'combat' && !(App.turnReport.title && ['ending_choice', 'ended'].includes(st.step))) App.turnReport = null;
    updateCollapseVisual();
    render();
  }

  function pickServantFallenChoice() {
    const st = App.state;
    if (!st || st.step !== 'servant_fallen') return;
    Core.chooseAfterServantFallen(st, 'bystander', DATA);
    settleFinishedLife();
    updateCollapseVisual();
    render();
  }

  function pickEndingChoice(choice) {
    const st = App.state;
    if (!st || st.step !== 'ending_choice') return;
    const wishId = choice === '夺杯许愿'
      ? (App.selectedWishId || (st.currentEvent && st.currentEvent.wishes[0] && st.currentEvent.wishes[0].id))
      : undefined;
    Core.chooseEnding(st, choice, wishId, DATA);
    App.turnReport = null;
    settleFinishedLife();
    updateCollapseVisual();
    render();
  }

  function confirmAbandonLife() {
    if (!App.state) return;
    Core.abandonGame(App.state);
    App.modal = null;
    App.pendingFeedback = null;
    App.turnReport = null;
    App.subScreen = null;
    settleFinishedLife();
    updateCollapseVisual();
    render();
    showToast('已放弃此世，记录已归入前世录「中断」');
  }

  function toggleSecretForLife(lifeId, isSecret) {
    const rec = App.store.history.find(h => h && h.id === lifeId);
    if (rec) rec.保密 = !!isSecret;
    if (App.state && App.state.id === lifeId) {
      App.state.secretMode = !!isSecret;
    }
    Bridge.persistStore(App.store);
    // 若修改的是当前一世或最新一世，立即同步观测摘要
    if (App.state && App.state.id === lifeId) {
      Bridge.pushDigest(Core.buildDigest(App.state));
    } else if (rec && App.store.history[App.store.history.length - 1] === rec) {
      const d = isSecret
        ? { id: rec.id, 世数: rec.世数, 保密: true, 进行中: false, 说明: '这一世的记录被格林锁了' }
        : {
          id: rec.id,
          世数: rec.世数,
          保密: false,
          身份: { 姓名: rec.姓名, 年龄: 0, 出身: rec.出身, 路线: rec.路线, 城市: rec.城市 },
          从者: rec.从者 ? { 真名: rec.从者名 || rec.从者, 链接: rec.从者, 职阶: rec.从者职阶, 强度档: rec.从者强度 } : null,
          另一个它: rec.另一个它 ? rec.从者 : null,
          信赖: 0,
          关键事件: rec.关键事件 || [],
          状态或结局: rec.结局,
          进行中: false,
        };
      Bridge.pushDigest(d);
    }
    render();
    showToast(isSecret ? '已将本世观测记录设为保密' : '已解除本世记录保密');
  }

  function triggerDeepScene(logId) {
    const st = App.state;
    if (!st) return;
    const logItem = st.logs.find(l => l.id === logId);
    if (!logItem || !logItem.deep) {
      showToast('该条目不可深入', true);
      return;
    }
    if (logItem.deepUsed) {
      showToast('该节点已经深入过一次了', true);
      return;
    }
    if (App.deepBusy) return;

    syncActiveSave(true);
    // 结局页上深入终幕：保留这一世的结束状态，回到泡沫时还能回到它的结局页（开始新的一世时覆盖）
    if (st.step === 'ended') App.store.save = Core.saveState(st);
    const brief = Core.buildSceneBrief(st, logId, DATA);
    // 补充状态栏泡沫简化面板所需结构化元数据与最新存档（严格对齐状态栏 bubbleSceneFromSim）
    brief.chatStore = App.store;
    brief.meta.身份 = {
      姓名: st.master.name,
      年龄: st.war ? st.master.warAge : st.master.age,
      出身: st.master.origin,
      路线: st.master.route,
      城市: st.city ? st.city.名 : '',
    };
    brief.meta.从者 = st.servant ? {
      名: st.servant.名 || st.servant.链接,
      链接: st.servant.链接,
      职阶: st.servant.职阶,
      信赖: st.war ? st.war.trust : 0,
    } : null;
    brief.meta.天数 = st.war ? st.war.day : 0;

    if (!IS_TAVERN) {
      App.modal = { type: 'deep_preview', brief, logId };
      renderModal();
      return;
    }

    App.deepBusy = true;
    Bridge.triggerScene(brief).then(res => {
      App.deepBusy = false;
      if (res && res.standalone) {
        App.modal = { type: 'deep_preview', brief, logId };
        renderModal();
      } else if (res && res.failed) {
        showToast('酒馆没能进入深入场景：请确认模拟器是从最新楼层打开的', true);
      } else {
        Bridge.closeOverlay();
      }
    });
  }

  function triggerWatchReplay() {
    const st = App.state;
    if (!st) return;
    const text = Core.buildWatchReplayText(st);
    if (!IS_TAVERN) {
      App.modal = { type: 'replay_preview', text };
      renderModal();
      return;
    }
    if (App.replayBusy) return;
    App.replayBusy = true;
    Bridge.triggerReplay(text).then(res => {
      App.replayBusy = false;
      if (res && res.failed) {
        showToast('观测记录没能填进酒馆输入框', true);
        return;
      }
      if (res && res.standalone) {
        App.modal = { type: 'replay_preview', text };
        renderModal();
      } else {
        Bridge.closeOverlay();
      }
    });
  }

  function hasMechanism(svt, key) {
    return !!(svt && Array.isArray(svt.机制) && svt.机制.some(m => m.键 === key));
  }

  function enemyCode(enemy) {
    const i = App.state.war.enemies.findIndex(e => e.id === enemy.id);
    return i < 0 ? '敌方' : `阵营 ${String.fromCharCode(65 + i)}`;
  }

  // 打探日志的旧格式在照面时也拼上了职阶。只在界面隐藏，正式揭露看情报变化条。
  function visibleLogText(l, text = l.text || '') {
    if (l.action !== '打探' || l.type !== 'war_day') return text;
    return text.replace(/关于([A-Za-z ]+)组的线索/g, (match, cls) =>
      Object.keys(CLASS_COLORS).some(k => k.toLowerCase() === cls.toLowerCase()) ? '关于对方的线索' : match);
  }

  function getEnemyDisplay(enemy) {
    const lv = Core.getIntelLevel(enemy.intelToEnemy || 0);
    const isBoss = enemy.id === 'boss-black-mud';
    if (isBoss) {
      return {
        intelLv: 3,
        servantName: enemy.servant.名,
        servantClass: enemy.servant.职阶,
        masterLabel: enemy.masterName,
        showPortrait: false,
        showClass: true,
        showMechanisms: true,
        showFull: true,
      };
    }
    return {
      intelLv: lv,
      servantName: lv >= 3 ? (enemy.servant.显示名 || enemy.servant.名) : (lv >= 2 ? enemy.servant.职阶 : enemyCode(enemy)),
      servantClass: lv >= 2 ? enemy.servant.职阶 : '未知',
      masterLabel: lv >= 2 || enemy.nameRevealed ? enemy.masterName : (lv >= 1 ? enemy.appearance : '行踪未知'),
      showPortrait: lv >= 3,
      showClass: lv >= 2,
      showMechanisms: lv >= 2,
      showFull: lv >= 3,
    };
  }

  function estimateNpCost(state, np) {
    if (!state || !state.servant || !np) return 0;
    const supply = Core.getMasterSupplyPower(state, DATA);
    const moonRule = state.war ? state.war.moonRule : null;
    const rawGap = Core.getSupplyGap(supply, state.servant, moonRule, DATA);
    // 强化补魔开着、这一回合扣完健康还撑得住时，引擎按供魔差 0 结算宝具（combatTurn 的 supplyZero），预估要跟着走。
    // 门槛与耗魔公式都调引擎的同一个函数，不在界面里另抄一份（需求 14 F0-3）
    const forced = !!(state.war && state.war.forcedSupply) && rawGap > 0 && Core.forcedSupplyHolds(DATA, state.master.health, rawGap);
    const gap = ((state.combat && state.combat.playerSupplyZero) || forced) ? 0 : rawGap;
    const rapid = (np.关键词 || []).includes('连发') && !!state.combat && state.combat.playerNpCount >= 1;
    return Core.npManaCost(DATA, np.消耗 || 1, gap, rapid);
  }

  // ==================== 渲染器：顶栏 ====================
  // 引擎已在等待下一次决定，结果页仍停留在刚才的年岁和时段。
  function sceneTime(st) {
    if (App.pendingFeedback && App.warViewTab === 'action' && App.feedbackTime) return App.feedbackTime;
    const age = st.step === 'life_policy' ? Math.max(st.master.age, { 少年: 13, 青年: 18 }[st.lifeStage] || 0) : st.master.age;
    return { day: st.war?.day, timeOfDay: st.war?.timeOfDay, age, stage: st.lifeStage, phase: st.phase, source: st.currentEvent?.source };
  }

  function renderTopbar() {
    const st = App.screen === 'play' ? App.state : null;
    const playing = st && st.step !== 'ended';
    const fight = playing && st.step === 'combat' && !App.pendingFeedback && App.warViewTab === 'action';
    let title = '虚数圣杯战争';
    let subtitle = IS_TAVERN ? `赫利俄斯观测台 · 御主 ${CTX.master?.name || ''}` : '独立灵子观测模式';
    if (st) {
      const t = sceneTime(st);
      const label = !playing ? '终幕' : App.subScreen === 'summon_reveal' ? '召唤初见' : t.day ? `第 ${t.day} 天 · ${t.timeOfDay}`
        : t.phase === 'summon' ? '令咒与召唤' : `${t.stage} · ${t.age}岁`;
      title = `${st.city?.名 || '虚数圣杯战争'} · ${label}`;
      subtitle = fight ? `存活 ${1 + st.war.enemies.filter(e => e.alive).length} 组 · 信赖 ${st.war.trust}`
        : `第 ${st.lifeNumber} 世 · ${st.master.name} · ${routeLabel(st.master)}`;
    }

    return `<header class="bw-topbar${playing ? ' in-life' : ''}">
      <div class="bw-brand">
        <div class="bw-brand-mark" aria-hidden="true">${pxIcon('grail')}</div>
        <div style="min-width:0">
          <div class="bw-brand-title">${esc(title)}</div>
          <div class="bw-brand-meta">${esc(subtitle)}</div>
        </div>
      </div>
      <div class="bw-top-actions">
        ${fight ? '<button type="button" class="bw-btn bw-btn-sm bw-mobile-tool" data-act="war-tab" data-tab="intel">情报</button>' : ''}
        ${playing ? `<button type="button" class="bw-btn bw-btn-sm bw-mobile-tool" data-act="toggle-mobile-sidebar" aria-controls="bw-status" aria-expanded="${App.mobileSidebarOpen}">${App.mobileSidebarOpen ? '收起' : '状态'}</button>
          <button type="button" class="bw-btn bw-btn-sm" data-act="life-menu" aria-haspopup="dialog">菜单</button>` : ''}
        ${st ? '<button type="button" class="bw-btn bw-btn-sm bw-btn-ghost bw-exit" data-act="go-lobby">大厅</button>' : ''}
        ${IS_TAVERN ? '<button type="button" class="bw-btn bw-btn-sm bw-btn-cyan bw-exit" data-act="close-host">返回赫利俄斯</button>' : ''}
      </div>
    </header>`;
  }

  // ==================== 渲染器：大厅（前世录 / 缘分 / 成就 / 设置） ====================
  // 城市剪影按地名排布。美术只用本地坐标，不消耗游戏随机数。
  function pixelCity(city = '', coast = true, mode = '') {
    const seed = Array.from(city).reduce((n, ch) => n + ch.codePointAt(0), 17);
    const block = (x, y, w, h) => `M${x} ${y}h${w}v${h}h-${w}z`;
    const paths = ['', '', '', ''];
    for (let layer = 0; layer < 2; layer++) {
      for (let x = 0; x < 320;) {
        const n = ((x + 17) * 127 + seed + layer * 23) % 113;
        const w = 5 + n % 9;
        const y = (layer ? 54 : 46) - n % (layer ? 11 : 15);
        paths[layer] += block(x, y, w, 61 - y);
        if (n % 3) paths[layer] += block(x + 2, y - 2, w - 4, 2);
        if (n % 4 === 1) paths[layer] += block(x + 3, y - 6, 1, 6);
        for (let j = y + 2; j < 59; j += 3) {
          for (let i = x + 1; i < x + w - 1; i += 3) {
            if ((j * 5 + i * 7 + n) % 11 < 4 && layer) paths[2 + (i + j + n) % 2] += block(i, j, 1, 1);
          }
        }
        x += w;
      }
    }
    const water = `<path fill="var(--water)" d="M0 61h320v19H0z"/>
      <g class="bw-waterlight"><path opacity=".45" fill="var(--horizon)" d="M0 62h320v1H0z M11 66h20v1H11z M94 64h29v1H94z M139 68h44v1h-44z M195 65h17v1h-17z M264 67h36v1h-36z M62 72h44v1H62z M285 74h29v1h-29z"/>
      <path fill="var(--sun)" d="M239 63h24v1h-24z M242 65h14v1h-14z M236 67h27v1h-27z M244 69h7v1h-7z M247 72h14v1h-14z M231 75h25v1h-25z M257 77h9v1h-9z"/></g>`;
    return `<svg class="bw-city-art" viewBox="0 0 320 80" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
      <path fill="var(--horizon)" opacity=".25" d="M0 36h320v8H0z M0 44h320v17H0z"/>
      <g class="bw-city-sun" fill="var(--sun)">
        <path d="M244 9h12v2h4v3h3v4h2v12h-2v4h-3v3h-4v2h-12v-2h-4v-3h-3v-4h-2V18h2v-4h3v-3h4z"/>
        <path fill="var(--horizon)" opacity=".35" d="M241 16h3v4h-3z M244 14h3v2h-3z M253 31h4v3h-4z M258 27h2v2h-2z"/>
      </g>
      <path class="bw-cloud" fill="var(--horizon)" opacity=".72" d="M164 27h12v-2h7v-2h18v2h9v1h16v2h-62z M213 31h24v1h-24z M252 21h11v-2h13v-3h15v2h9v2h20v2h-68z M87 30h12v-3h25v2h11v2H87z"/>
      <path fill="var(--far)" d="${paths[0]}"/>
      <path fill="var(--near)" d="${paths[1]} M0 59h320v3H0z"/>
      <path fill="var(--light)" d="${paths[2]}"/>
      <path class="bw-lamps" fill="var(--sun)" d="${paths[3]}"/>
      <g fill="var(--ink)">
        <path d="M265 61V44h4v-3h4v-3h5V27h-2v-2h2v-4h2v-4h2v-6h1V4h1v7h1v6h2v4h2v4h2v2h-2v13h4v-3h2v-4h1v-5h1v5h1v4h2v6h5v3h6v15z"/>
        <path fill="var(--light)" d="M282 28h3v1h2v4h-2v1h-3v-1h-2v-4h2z M280 39h1v6h-1z M283 39h1v6h-1z M286 39h1v6h-1z M295 40h2v3h-2z M273 49h2v4h-2z M278 49h2v4h-2z M283 49h2v4h-2z"/>
        <path d="M283 29h1v2h2v1h-3z"/>
        ${coast ? water : '<path d="M0 61h320v19H0z M0 51h8v-3h12v3h10v3h7v3h13v6H0z M183 60h10v-3h12v-4h8v-1h5v4h13v3h14v5h-62z"/>'}
        <path d="M0 76h35v-2h28v2h22v2h34v2H0z M276 80v-3h17v-2h27v5z"/>
      </g>
      ${cityForeground(mode)}
    </svg>`;
  }

  function cityForeground(mode) {
    if (mode === 'quiet') {
      const cup = (x, colour) => `<g transform="translate(${x} 49)">
        <path fill="${colour}" d="M0 0h18v3h5v8h-5v2h-3v3H4v-2H2v-3H0z M18 5v4h3V5z" fill-rule="evenodd"/>
        <path fill="#763c32" d="M2 1h14v2H2z"/>
        <path fill="#fff5cf" d="M2 4h2v5H2z M-2 17h24v2H-2z"/>
        <path class="bw-steam" fill="#fff4d7" d="M7 -3v-5h3v-4h-2v-4h2v3h2v6h-3v4z"/>
      </g>`;
      return `<g><path fill="#281631" d="M184 0h4v65h-4z M277 0h5v67h-5z M172 24h148v3H172z M170 63h150v17H170z"/>
        <path fill="#944946" d="M170 63h150v9H170z"/><path fill="#e08759" d="M170 72h150v2H170z"/>
        ${cup(221, '#edd5a2')}${cup(252, '#80bccc')}</g>`;
    }
    if (mode === 'morning') return `<g>
      <path fill="#1b3439" d="M296 80V46h-5v-4h-4v-8h4v4h5V20h7v23h6v-9h3v11h-4v4h-5v31z"/>
      <path fill="#20605a" d="M274 27h5v-9h7v-6h13V9h13v4h8v24h-11v-3h-10v4h-13v-3h-12z"/>
      <path fill="#4a9862" d="M273 24h4v-7h8v-5h7V8h12v3h9v5h7v8h-9v-3h-11v4h-9v4h-9v-3h-9z"/>
      <path fill="#b8d567" d="M275 22h5v-5h6v-4h8V8h9v3h-6v4h-8v4h-6v5h-8z M301 17h6v2h-6z"/>
      <path fill="#1b3849" d="M127 72h193v2H127z M127 77h193v3H127z M198 69h3v11h-3z M236 69h3v11h-3z M274 69h3v11h-3z"/>
      <path class="bw-leaf" fill="#ffe779" d="M280 36h4v2h-4z M312 33h3v2h-3z M266 44h3v2h-3z"/></g>`;
    if (mode === 'dusk') return `<g>
      <path fill="#241839" d="M0 69h320v4H0z M193 71h8v9h-8z M258 71h8v9h-8z M309 71h7v9h-7z"/>
      <g class="bw-train">
        <path fill="#361f43" d="M0 68v-8h4v-3h106v2h4v3h3v6z"/>
        <path fill="#e05d48" d="M0 65h117v2H0z M4 57h105v1H4z"/>
        <path fill="#ffd997" d="M5 60h101v3H5z M112 64h5v2h-5z"/>
        <path stroke="#361f43" stroke-width="2" stroke-dasharray="2 4" d="M5 61h101 M5 63h101"/>
      </g>
      <path fill="#211733" d="M0 50h320v1H0z M184 45h2v25h-2z M260 45h2v25h-2z M310 45h2v25h-2z"/>
    </g>`;
    if (mode === 'night') return `<g fill="#11102d">
      <path d="M203 0h4v80h-4z M308 0h5v80h-5z M194 0h126v5H194z M203 16h109v2H203z M141 71h179v9H141z"/>
      <path fill="#6a3747" d="M212 71v-6h26v6z M215 64v-5h21v5z M298 71V58h4v13z M303 71V54h6v17z"/>
      <path fill="#c78c60" d="M216 60h18v2h-18z M214 66h22v3h-22z M282 68v-9h5v9z M279 69h11v2h-11z"/>
      <path class="bw-flame" fill="#ffdc79" d="M283 57v-4h1v-3h2v3h1v4z"/>
    </g>`;
    return '';
  }

  function renderLobby() {
    const history = App.store.history || [];
    const stats = Core.computeCumulativeStats(history);
    const totalAch = (DATA.achievements || []).length;
    const unlockedAchCount = App.store.achievements.length;
    const active = App.state && App.state.step !== 'ended' ? App.state : null;

    // 像素横幅（2026-12-11）：夜空、满月、升起的泡泡、城市剪影；数据牌带图标
    const plates = [['bubble', '已历世数', history.length], ['grail', '夺杯次数', stats.winCount], ['heart', '结缘从者', stats.uniqueServants], ['medal', '泡沫成就', `${unlockedAchCount}/${totalAch}`]];
    const onStart = App.lobbyTab === 'start';
    const hero = `<section class="bw-lobby-hero bw-px-hero bw-city night${onStart ? ' home' : ''}">
      <span class="bw-px-twinkle" aria-hidden="true"></span>
      ${onStart ? pixelCity() + '<i class="bw-shooting-star" aria-hidden="true"></i>' : '<span class="bw-px-skyline" aria-hidden="true"></span>'}
      ${pxMotes('bubbles')}
      <div class="bw-lobby-hero-grid">
        <div>
          <h1 class="bw-hero-title">虚数圣杯战争</h1>
          <p class="bw-hero-sub">赫利俄斯的一夜，泡沫里的一生。${onStart ? '' : `在${warDaysCN()}日圣杯战争与崩解的观测边界里写下自己的终幕。`}</p>
        </div>
        ${onStart ? '' : `<div class="bw-hero-stats">
          ${plates.map(([ic, lbl, val]) => `<div class="bw-stat-pill"><span class="bw-px-plate-icon" aria-hidden="true">${pxIcon(ic)}</span><span>${lbl}</span><b>${val}</b></div>`).join('')}
        </div>`}
      </div>
    </section>`;

    const tabIcon = { start: 'bubble', history: 'book', bonds: 'chain', achievements: 'medal', settings: 'gear' };
    const tabs = `<nav class="bw-tabs${onStart ? ' bw-home-nav' : ''}" aria-label="大厅视图">
      ${[
        ['start', '潜航与开局'],
        ['history', `前世录 (${history.length})`],
        ['bonds', '缘分羁绊'],
        ['achievements', `泡沫成就 (${unlockedAchCount}/${totalAch})`],
        ['settings', '设置'],
      ].filter(([id]) => !onStart || id !== 'start').map(([id, lbl]) => `<button type="button" aria-pressed="${App.lobbyTab === id}" class="bw-tab${App.lobbyTab === id ? ' active' : ''}" data-act="lobby-tab" data-tab="${id}">${pxIcon(tabIcon[id])}<span>${esc(lbl)}</span></button>`).join('')}
    </nav>`;

    let body = '';
    if (App.lobbyTab === 'start') {
      body = renderLobbyStartTab(active, stats);
    } else if (App.lobbyTab === 'history') {
      body = renderLobbyHistoryTab(history);
    } else if (App.lobbyTab === 'bonds') {
      body = renderLobbyBondsTab(stats);
    } else if (App.lobbyTab === 'achievements') {
      body = renderLobbyAchievementsTab();
    } else {
      body = renderLobbySettingsTab();
    }

    return onStart ? `<div class="bw-home">${hero}${body}${tabs}</div>` : `${hero}${tabs}${body}`;
  }

  function renderLobbyStartTab(active, stats) {
    const origins = Object.keys((DATA.rules && DATA.rules.origins) || {});
    const cities = DATA.cities || [];
    const u = stats.unlocks;
    const d = App.newGameDraft;
    const nextLife = (App.store.history || []).length + 1;

    const continueCard = active ? `<section class="bw-card bw-card-gold">
      <h2 class="bw-card-title">继续当前一世 <small>第 ${active.lifeNumber} 世</small></h2>
      <div class="bw-col">
        <div class="bw-between">
          <div>
            <div style="font-weight:700;font-size:15px">${esc(active.master.name)} <span class="bw-badge">${esc(active.master.origin)}</span> <span class="bw-badge bw-badge-cyan">${esc(routeLabel(active.master))}</span></div>
            <div class="bw-muted" style="margin-top:4px">${esc(active.city ? active.city.名 : '')} · ${active.war ? `圣杯战争 第 ${active.war.day} 天（${active.war.timeOfDay}）` : (active.phase === 'summon' ? '令咒显现与召唤阶段' : `${active.lifeStage} · ${active.master.age}岁`)}</div>
          </div>
          ${active.servant ? renderServantAvatar(active.servant, { size: 'sm' }) : ''}
        </div>
        ${active.servant ? `<div class="bw-row"><span class="bw-badge bw-badge-gold">${esc(active.servant.职阶)} · ${esc(active.servant.名)}</span><span class="bw-badge">信赖 ${active.war ? active.war.trust : 0}</span><span class="bw-badge">令咒 ${active.master.commandSeals}</span></div>` : ''}
        <div class="bw-row" style="margin-top:6px">
          <button type="button" class="bw-btn bw-btn-gold bw-btn-lg bw-px-ibtn" data-act="continue-life">${pxIcon('orb')}<span>继续第 ${active.lifeNumber} 世</span></button>
          <button type="button" class="bw-btn bw-btn-danger-ghost" data-act="open-abandon">放弃此世</button>
        </div>
      </div>
    </section>` : '';
    const unlocks = `<details class="bw-home-unlocks">
      <summary>${!u.canPickGender ? '完成第一世后，可以自选性别' : !u.canPickOriginAndCity ? '完成三世后，可以自选出身与城市' : !u.canToggleStoryline ? '首次夺杯后，可以指定事件线' : '开局选项已全部解锁'}</summary>
      <div class="bw-col">
        <div class="bw-between"><span class="bw-muted bw-px-lockrow${u.canPickGender ? ' open' : ''}">${pxIcon(u.canPickGender ? 'unlock' : 'lock')}自选性别</span><span class="bw-badge ${u.canPickGender ? 'bw-badge-green' : ''}">${u.canPickGender ? '已解锁' : '打完 1 世解锁'}</span></div>
        <div class="bw-between"><span class="bw-muted bw-px-lockrow${u.canPickOriginAndCity ? ' open' : ''}">${pxIcon(u.canPickOriginAndCity ? 'unlock' : 'lock')}自选出身与城市</span><span class="bw-badge ${u.canPickOriginAndCity ? 'bw-badge-green' : ''}">${u.canPickOriginAndCity ? '已解锁' : `打完 3 世解锁（${stats.completedLives}/3）`}</span></div>
        <div class="bw-between"><span class="bw-muted bw-px-lockrow${u.canToggleStoryline ? ' open' : ''}">${pxIcon(u.canToggleStoryline ? 'unlock' : 'lock')}事件线开关</span><span class="bw-badge ${u.canToggleStoryline ? 'bw-badge-green' : ''}">${u.canToggleStoryline ? '已解锁' : '夺杯 1 次解锁'}</span></div>
      </div>
    </details>`;

    const newCard = `<section class="bw-card bw-card-gold bw-depart">
      <h2 class="bw-card-title">这一世，你会是谁？<small>第 ${nextLife} 世</small></h2>
      <p class="bw-sub">从童年开始，在异乡长大。直到令咒浮现，与你缔约的英灵将陪你走进${warDaysCN()}日圣杯战争。</p>
      <button type="button" class="bw-btn bw-btn-gold bw-btn-lg bw-px-ibtn" data-act="start-life">${pxIcon('bubble')}<span>潜入第 ${nextLife} 世</span></button>
      <details class="bw-draft" ${d.seed || d.name || d.origin || d.gender || d.cityId || !d.allowStorylines || d.forceStoryline ? 'open' : ''}>
      <summary>${u.canPickGender ? '自定义开局' : '自定义姓名与观测种子'}</summary>
      <div class="bw-form-grid">
        <div class="bw-field">
          <label for="ng-gender">性别 ${u.canPickGender ? '' : '<span class="bw-lock-note">需完成 1 世</span>'}</label>
          <select id="ng-gender" data-draft="gender" ${u.canPickGender ? '' : 'disabled'}>
            <option value="" ${d.gender === '' ? 'selected' : ''}>随机</option>
            <option value="男" ${d.gender === '男' ? 'selected' : ''}>男</option>
            <option value="女" ${d.gender === '女' ? 'selected' : ''}>女</option>
          </select>
        </div>
        <div class="bw-field">
          <label for="ng-origin">出身 ${u.canPickOriginAndCity ? '' : '<span class="bw-lock-note">需完成 3 世</span>'}</label>
          <select id="ng-origin" data-draft="origin" ${u.canPickOriginAndCity ? '' : 'disabled'}>
            <option value="" ${d.origin === '' ? 'selected' : ''}>随机（8 种出身）</option>
            ${origins.map(o => `<option value="${esc(o)}" ${d.origin === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
          </select>
        </div>
        <div class="bw-field">
          <label for="ng-city">降生城市 ${u.canPickOriginAndCity ? '' : '<span class="bw-lock-note">需完成 3 世</span>'}</label>
          <select id="ng-city" data-draft="cityId" ${u.canPickOriginAndCity ? '' : 'disabled'}>
            <option value="" ${d.cityId === '' ? 'selected' : ''}>随机（${cities.length} 座城市）</option>
            ${cities.map(c => `<option value="${esc(c.id)}" ${d.cityId === c.id ? 'selected' : ''}>${esc(c.名)}（${esc(c.国家)}）</option>`).join('')}
          </select>
        </div>
        <div class="bw-field">
          <label for="ng-story">事件线 ${u.canToggleStoryline ? '' : '<span class="bw-lock-note">需夺杯 1 次</span>'}</label>
          <select id="ng-story" data-draft="storyMode" ${u.canToggleStoryline ? '' : 'disabled'}>
            <option value="auto" ${d.allowStorylines && !d.forceStoryline ? 'selected' : ''}>默认随机触发</option>
            <option value="off" ${!d.allowStorylines ? 'selected' : ''}>关闭事件线（纯粹圣杯战）</option>
            <option value="黑圣杯" ${d.allowStorylines && d.forceStoryline === '黑圣杯' ? 'selected' : ''}>指定：黑圣杯</option>
            <option value="依代" ${d.allowStorylines && d.forceStoryline === '依代' ? 'selected' : ''}>指定：依代</option>
            <option value="域外" ${d.allowStorylines && d.forceStoryline === '域外' ? 'selected' : ''}>指定：域外</option>
            <option value="月下频道" ${d.allowStorylines && d.forceStoryline === '月下频道' ? 'selected' : ''}>指定：月下频道</option>
          </select>
        </div>
        <div class="bw-field">
          <label for="ng-name">此世姓名（可选）</label>
          <input id="ng-name" type="text" maxlength="16" placeholder="留空按城市命名池生成" value="${esc(d.name)}" data-draft="name">
        </div>
        <div class="bw-field">
          <label for="ng-seed">观测种子（可选）</label>
          <input id="ng-seed" type="text" maxlength="24" placeholder="留空随机，同种子可复现" value="${esc(d.seed)}" data-draft="seed">
        </div>
      </div>
      </details>
    </section>`;

    return `<div class="bw-launch">${active ? continueCard : newCard}${unlocks}</div>`;
  }

  function renderLobbyHistoryTab(history) {
    if (!history.length) {
      return `<section class="bw-card"><p class="bw-muted" style="margin:0">前世录尚为空白。完成或经历一世后，每一段人生与墓志铭都会留在这里。</p></section>`;
    }
    const items = history.slice().reverse().map(rec => {
      const badgeCls = ENDING_BADGE[rec.结局] || '';
      const keyEvs = Array.isArray(rec.关键事件) ? rec.关键事件 : [];
      return `<article class="bw-history-item tone-${(END_SCENE[rec.结局] || END_SCENE.中断)[0]}">
        <div class="bw-between">
          <div class="bw-row">
            <span class="bw-badge bw-badge-gold">第 ${rec.世数} 世</span>
            <strong>${esc(rec.姓名)}</strong>
            <span class="bw-muted">${esc(rec.性别 || '')} · ${esc(rec.城市 || '')} · ${esc(rec.出身)} / ${esc(rec.路线)}</span>
            ${rec.日期 ? `<span class="bw-muted">${esc(rec.日期)}</span>` : ''}
          </div>
          <div class="bw-row">
            <span class="bw-badge ${badgeCls}">${esc(rec.结局)}</span>
            ${rec.天数 ? `<span class="bw-badge">第 ${rec.天数} 天</span>` : ''}
            ${rec.事件线 && rec.事件线 !== '无' ? `<span class="bw-badge bw-badge-violet">${esc(rec.事件线)}</span>` : ''}
            ${rec.另一个它 ? `<span class="bw-badge bw-badge-cyan">另一个它</span>` : ''}
          </div>
        </div>
        <div class="bw-between">
          <div class="bw-sub">从者：${rec.从者 ? `${esc(rec.从者职阶)} · <strong>${esc(rec.从者名 || rec.从者)}</strong>（强度 ${esc(rec.从者强度 || '?')}）` : '尚未召唤'}</div>
          <label class="bw-switch">
            <input type="checkbox" data-act="toggle-secret" data-life-id="${esc(rec.id)}" ${rec.保密 ? 'checked' : ''}>
            <span>保密本世记录</span>
          </label>
        </div>
        ${rec.墓志铭 ? `<div style="font-family:var(--bw-font-mincho);color:var(--bw-gold-bright);font-size:13.5px">「${rubyHtml(rec.墓志铭)}」</div>` : ''}
        ${keyEvs.length ? `<div class="bw-muted">关键节点：${keyEvs.map(k => esc(k)).join(' ／ ')}</div>` : ''}
      </article>`;
    }).join('');
    return `<section class="bw-card"><h2 class="bw-card-title">前世录时间轴 <small>共 ${history.length} 世</small></h2><div class="bw-timeline">${items}</div></section>`;
  }

  function renderLobbyBondsTab(stats) {
    const prev = stats.prevCompanions || {};
    const prevEntries = Object.entries(prev).sort((a, b) => (Number(b[1].won) - Number(a[1].won)) || (b[1].count - a[1].count));
    const svtByLink = Object.fromEntries((DATA.servants || []).map(s => [s.链接, s]));

    const prevHtml = prevEntries.length
      ? `<div class="bw-enemy-grid">${prevEntries.map(([link, info]) => {
        const svt = svtByLink[link] || { 链接: link, 名: link, 职阶: '' };
        const bonus = info.won ? '曾共夺圣杯，再相逢的缘分更深' : '前世并肩，更容易再相逢';
        return `<div class="bw-enemy-card">
          <div class="bw-svt-head">
            ${renderServantAvatar(svt, { size: 'sm' })}
            <div class="bw-svt-info">
              <div class="bw-svt-name">${esc(svt.名 || link)}</div>
              <div class="bw-svt-sub">
                ${svt.职阶 ? `<span class="bw-badge">${esc(svt.职阶)}</span>` : ''}
                <span class="bw-badge ${info.won ? 'bw-badge-gold' : 'bw-badge-cyan'}">并肩 ${info.count} 世</span>
              </div>
            </div>
          </div>
          <div class="bw-muted">${esc(bonus)}</div>
        </div>`;
      }).join('')}</div>`
      : '<p class="bw-muted" style="margin:0">尚未在前世录中留下并肩过的英灵记录（中途放弃的一世不计入缘）。</p>';

    const contractHtml = App.contracts.length
      ? `<div class="bw-enemy-grid">${App.contracts.map(c => {
        const svt = svtByLink[c.链接] || (DATA.atlas && DATA.atlas[c.链接]) || { 链接: c.链接, 名: c.名, 职阶: c.职阶 };
        const pct = Math.min(25, Math.round((clamp(c.好感, 0, 100) / 100) * 25));
        return `<div class="bw-enemy-card">
          <div class="bw-svt-head">
            ${renderServantAvatar(svt, { size: 'sm' })}
            <div class="bw-svt-info">
              <div class="bw-svt-name">${esc(c.名)}</div>
              <div class="bw-svt-sub">
                ${c.职阶 ? `<span class="bw-badge">${esc(c.职阶)}</span>` : ''}
                <span class="bw-badge bw-badge-cyan">好感 ${c.好感}</span>
                <span class="bw-badge">缘份额 ~${pct}%</span>
              </div>
            </div>
          </div>
        </div>`;
      }).join('')}</div>`
      : `<p class="bw-muted" style="margin:0">${IS_TAVERN ? '赫利俄斯当前没有可应召的契约英灵。' : '独立试玩模式下无赫利俄斯契约英灵列表；在酒馆内打开时会自动同步契约英灵好感。'}</p>`;

    return `<div class="bw-col">
      <section class="bw-card"><h2 class="bw-card-title">前世并肩之缘 <small>召唤总上限 50%</small></h2>${prevHtml}</section>
      <section class="bw-card"><h2 class="bw-card-title">赫利俄斯契约英灵 <small>应召将触发「另一个它」既视感</small></h2>${contractHtml}</section>
    </div>`;
  }

  function renderLobbyAchievementsTab() {
    const unlocked = new Set(App.store.achievements || []);
    const list = DATA.achievements || [];
    const cards = list.map(ach => {
      const done = unlocked.has(ach.id);
      const masked = ach.隐藏 && !done;
      return `<div class="bw-ach-card ${done ? 'unlocked' : 'locked'}">
        <span class="bw-px-medal" aria-hidden="true">${pxIcon(masked ? 'lock' : 'medal')}</span>
        <div class="bw-ach-body">
          <div class="bw-between">
            <strong style="color:${done ? 'var(--bw-gold-bright)' : 'var(--bw-sub)'}">${masked ? '？？？' : esc(ach.名)}</strong>
            <span class="bw-badge ${done ? 'bw-badge-gold' : ''}">${done ? '已达成' : (ach.隐藏 ? '隐藏' : '未达成')} · ${ach.石 || 0} 石</span>
          </div>
          <div class="bw-muted">${masked ? '隐藏成就：达成后揭示条件与铭文。' : esc(ach.述)}</div>
        </div>
      </div>`;
    }).join('');
    return `<section class="bw-card">
      <h2 class="bw-card-title">泡沫成就档案 <small>已达成 ${unlocked.size} / ${list.length}</small></h2>
      <div class="bw-ach-grid">${cards}</div>
    </section>`;
  }

  function renderLobbySettingsTab() {
    const s = App.settings;
    const counts = (DATA.meta && DATA.meta.counts) || {};
    return `<section class="bw-card">
      <h2 class="bw-card-title">显示与观测设置</h2>
      <div class="bw-col" style="gap:14px">
        <div class="bw-form-grid">
          <div class="bw-field">
            <label for="set-density">阅读字号与排版密度</label>
            <select id="set-density" data-act="set-density">
              <option value="compact" ${s.density === 'compact' ? 'selected' : ''}>紧凑</option>
              <option value="normal" ${s.density === 'normal' ? 'selected' : ''}>标准</option>
              <option value="large" ${s.density === 'large' ? 'selected' : ''}>舒适大字</option>
            </select>
          </div>
        </div>
        <label class="bw-switch">
          <input type="checkbox" data-act="set-motion" ${s.reduceMotion ? 'checked' : ''}>
          <span>减弱界面过渡动效</span>
        </label>
        <div class="bw-divider"></div>
        <div class="bw-muted">
          内核版本：v${esc(Core.version)} · 卡池从者：${counts.servants || (DATA.servants || []).length} 骑 · 城市：${counts.cities || (DATA.cities || []).length} 座 · 成就：${(DATA.achievements || []).length} 项 · 运行模式：${IS_TAVERN ? '酒馆宿主嵌入' : '独立浏览器'}
        </div>
        ${!IS_TAVERN ? `<div class="bw-row">
          <button type="button" class="bw-btn bw-btn-sm" data-act="export-standalone">导出本地存档 JSON</button>
          <button type="button" class="bw-btn bw-btn-sm bw-btn-danger-ghost" data-act="clear-standalone">清空本地独立存档</button>
        </div>` : ''}
      </div>
    </section>`;
  }

  // ==================== 渲染器：左侧状态栏 & 手机 HUD ====================
  function renderMobileHud(st) {
    const m = st.master;
    const w = st.war;
    const manaMax = Core.getManaMax(st, DATA);
    return `<div class="bw-mobile-hud">
      <div class="bw-row">
        <span class="bw-badge bw-badge-green">健康 ${m.health}/${m.healthMax}</span>
        ${renderConditionBadge(st)}
        ${w ? `<span class="bw-badge bw-badge-cyan">魔力 ${m.mana}/${manaMax}</span>` : ''}
        <span class="bw-badge">资财 ${m.wealth}</span>
        ${st.servant && w ? `<span class="bw-badge bw-badge-gold">${esc(st.servant.职阶)} 体力 ${w.servantHp} · 信赖 ${w.trust}</span>` : ''}
        ${m.commandSeals > 0 || w ? renderCommandSealsSvg(m.commandSeals) : ''}
      </div>
    </div>`;
  }

  // 御主的身体状况（资财与健康接入 J1）：负伤、重伤时在顶栏提醒，说明只写方向
  const CONDITION_DESC = { 负伤: '伤势拖慢了行动，做事不如平时顺手', 重伤: '伤得很重：行动吃力，也快供不上从者的魔力了' };
  function renderConditionBadge(st) {
    const c = Core.masterCondition(DATA, st);
    if (!c || c.名 === '正常') return '';
    return `<span class="bw-badge ${c.名 === '重伤' ? 'bw-badge-seal' : 'bw-badge-amber'}" title="${esc(CONDITION_DESC[c.名] || '')}">${esc(c.名)}</span>`;
  }

  function renderSidebar(st) {
    const m = st.master;
    const w = st.war;
    const manaMax = Core.getManaMax(st, DATA);
    const supplyPower = Core.getMasterSupplyPower(st, DATA);
    const supplyGap = st.servant ? Core.getSupplyGap(supplyPower, st.servant, w && w.moonRule, DATA) : 0;

    // 1. 御主档案与数值卡片
    const hpPct = clamp(Math.round((m.health / Math.max(1, m.healthMax)) * 100), 0, 100);
    const manaPct = clamp(Math.round((m.mana / Math.max(1, manaMax)) * 100), 0, 100);

    const masterCard = `<section class="bw-card">
      <div class="bw-between" style="margin-bottom:8px">
        <div>
          <div style="font-family:var(--bw-font-mincho);font-weight:900;font-size:16px">${esc(m.name)}</div>
          <div class="bw-muted">${esc(m.gender)} · ${sceneTime(st).age}岁 · ${esc(st.city ? st.city.名 : '')}</div>
        </div>
        <div class="bw-row" style="gap:4px">
          <span class="bw-badge">${esc(m.origin)}</span>
          <span class="bw-badge bw-badge-cyan">${esc(routeLabel(m))}</span>
        </div>
      </div>

      <div class="bw-row" style="margin-bottom:10px">
        <span class="bw-badge bw-badge-gold">回路 ${esc(m.circuit)}</span>
        <span class="bw-badge">供魔力 ${supplyPower}</span>
        ${m.innate && m.innate !== '无' ? `<span class="bw-badge bw-badge-violet">异能 ${esc(m.innate)}</span>` : ''}
        ${st.phase === 'war' || st.phase === 'summon' ? renderCommandSealsSvg(m.commandSeals) : ''}
      </div>

      <div class="bw-stats-5" style="margin-bottom:10px">
        ${Core.STATS.map(k => `<div class="bw-stat-box"><span>${esc(k)}</span><b>${m.stats[k]}</b></div>`).join('')}
      </div>

      <div class="bw-col" style="gap:7px">
        <div class="bw-bar-row">
          <div class="bw-bar-head"><span>健康 ${renderConditionBadge(st)}</span><span class="bw-num">${m.health} / ${m.healthMax}</span></div>
          <div class="bw-bar-track"><div class="bw-bar-fill hp${hpPct < 35 ? ' low' : ''}" style="width:${hpPct}%"></div></div>
        </div>
        ${w || st.phase === 'summon' ? `<div class="bw-bar-row">
          <div class="bw-bar-head"><span>魔力</span><span class="bw-num">${m.mana} / ${manaMax}</span></div>
          <div class="bw-bar-track"><div class="bw-bar-fill mana" style="width:${manaPct}%"></div></div>
        </div>` : ''}
        <div class="bw-between" style="font-size:12px;color:var(--bw-sub)">
          <span>资财 <b class="bw-num" style="color:var(--bw-gold-bright)">${m.wealth}</b></span>
          ${w ? `<span>阵地 <b class="bw-num" style="color:var(--bw-cyan)">${w.territory}</b></span><span>暴露 <b class="bw-num" style="color:${w.exposure >= 60 ? '#ff8a9c' : 'var(--bw-amber)'}">${w.exposure}</b></span>` : ''}
        </div>
        ${w && w.base && st.step !== 'war_prep' ? `<div class="bw-muted" style="font-size:12px">据点 <b>${esc(w.base.名)}</b>${w.base.灵脉 ? ` <span class="bw-badge bw-badge-cyan">${w.base.灵脉 >= 2 ? '灵脉·深' : '灵脉'}</span>` : ''}</div>` : ''}
      </div>

      ${st.relics && st.relics.length ? `<div class="bw-divider"></div><div class="bw-muted">圣遗物：${st.relics.map(r => `<span class="bw-badge bw-badge-gold">${esc(r.名)}</span>`).join(' ')}</div>` : ''}
    </section>`;

    // 2. 己方从者卡片（召唤后）
    let servantCard = '';
    if (st.servant) {
      const svt = st.servant;
      const hp = w ? w.servantHp : 100;
      const trust = w ? w.trust : 0;
      const mechs = (svt.机制 || []).map(x => `${x.键}${x.级 ? ` Lv.${x.级}` : ''}${x.参数 ? `(${x.参数})` : ''}`);
      const nps = svt.宝具 || [];
      servantCard = `<section class="bw-card bw-card-gold">
        <div class="bw-svt-head">
          ${renderServantAvatar(svt)}
          <div class="bw-svt-info">
            <div class="bw-svt-name">${esc(svt.显示名 || svt.名)}</div>
            <div class="bw-svt-sub">
              <span class="bw-badge bw-badge-gold">${esc(svt.职阶)}</span>
              <span class="bw-badge">强度 ${esc(svt.强度)}</span>
              <span class="bw-badge">供魔需求 ${svt.供魔需求}</span>
              ${st.isAnotherSelf ? '<span class="bw-badge bw-badge-cyan">另一个它</span>' : ''}
            </div>
          </div>
        </div>
        ${supplyGap > 0 ? (w && w.forcedSupply
          ? `<div class="bw-badge bw-badge-violet" style="margin-top:8px;white-space:normal">强化补魔中：按供魔差 0 作战；交锋每回合健康 -${supplyGap * 2}，黎明健康 -${supplyGap * 4}</div>`
          : `<div class="bw-badge bw-badge-seal" style="margin-top:8px;white-space:normal">供魔差 ${supplyGap}：战力 -${supplyGap * 8}，宝具耗魔 ×${(1 + 0.5 * supplyGap).toFixed(1)}，黎明健康 -${supplyGap * 3}</div>`) : ''}
        ${w && supplyGap > 0 && st.step !== 'ended' && !w.bystanderMode ? `<label class="bw-switch" style="margin-top:6px">
          <input type="checkbox" data-act="toggle-forced-supply" ${w.forcedSupply ? 'checked' : ''} ${!w.forcedSupply && st.master.health <= 20 ? 'disabled' : ''}>
          <span>强化补魔：拿自己的生命力给从者供魔，撑不住会自动停下</span>
        </label>` : ''}
        ${w ? `<div class="bw-col" style="gap:7px;margin-top:10px">
          <div class="bw-bar-row">
            <div class="bw-bar-head"><span>从者体力</span><span class="bw-num">${hp} / 100</span></div>
            <div class="bw-bar-track"><div class="bw-bar-fill hp${hp < 30 ? ' low' : ''}" style="width:${clamp(hp, 0, 100)}%"></div></div>
          </div>
          <div class="bw-bar-row">
            <div class="bw-bar-head"><span>信赖度（30 / 60 / 90）</span><span class="bw-num">${trust} / 100</span></div>
            <div class="bw-bar-track bw-trust-ticks"><div class="bw-bar-fill trust" style="width:${clamp(trust, 0, 100)}%"></div></div>
            ${trust >= 60 && hp > 0 ? '<div class="bw-muted">若圣杯纯净，信赖达到 70 时可祈愿受肉。</div>' : ''}
          </div>
          <div class="bw-row">
            ${w.servantRevivesLeft > 0 ? `<span class="bw-badge bw-badge-green">复活 ×${w.servantRevivesLeft}</span>` : ''}
            ${w.playerCursedDays > 0 ? `<span class="bw-badge bw-badge-seal">诅咒余 ${w.playerCursedDays} 日</span>` : ''}
          </div>
        </div>` : ''}
        <details class="bw-details" style="margin-top:8px">
          <summary>机制与宝具档案</summary>
          <div class="bw-col" style="gap:6px;margin-top:6px">
            <div class="bw-muted">性格：${(svt.性格标签 || []).join('、') || '—'}</div>
            ${mechs.length ? `<div class="bw-col" style="gap:4px">
              ${(svt.机制 || []).map((mc, i) => `<div style="font-size:12px;line-height:1.5"><span class="bw-badge">${esc(mechs[i])}</span> <span class="bw-muted">${esc(mechDesc(mc))}</span></div>`).join('')}
            </div>` : '<div class="bw-muted">机制：无</div>'}
            ${nps.map(np => `<div style="padding:6px 8px;border-radius:6px;background:rgba(5,11,26,0.72);border:1px solid rgba(230,195,107,0.28);font-size:12px">
              <div style="color:var(--bw-gold-bright);font-weight:700">${rubyHtml(np.名)}</div>
              <div class="bw-muted">${esc(np.类别)} · ${esc(np.规模)} · 威力 ${np.威力} · 消耗 ${np.消耗}${np.暴露真名 ? ' · 暴露真名' : ''}</div>
              ${(np.关键词 || []).length ? `<div style="margin-top:3px">${np.关键词.map(k => `<span class="bw-badge bw-badge-violet">${esc(k)}</span>`).join(' ')}</div>` : ''}
            </div>`).join('')}
          </div>
        </details>
      </section>`;
    }

    // 3. 事件线追踪 + 道具栏（战争期）
    let warExtraCard = '';
    if (w) {
      const itemsDef = Object.fromEntries(((DATA.rules && DATA.rules.items) || []).map(i => [i.id, i]));
      const heldItems = m.items || [];
      const storySteps = w.storyline === '黑圣杯' ? ['征兆', '揭露', '终局'] : ['征兆', '揭露', '抉择', '终局'];
      const curIdx = storySteps.indexOf(w.storylineStage);
      warExtraCard = `<section class="bw-card">
        ${w.storyline && w.storyline !== '无' ? `<div class="bw-storyline-bar" style="margin-bottom:10px">
          <div class="bw-between">
            <strong style="color:var(--bw-violet);font-size:13px">事件线：${esc(w.storyline)}</strong>
            <span class="bw-badge ${w.grailState === '污染' ? 'bw-badge-seal' : 'bw-badge-gold'}">圣杯${esc(w.grailState)}</span>
          </div>
          <div class="bw-story-steps">
            ${storySteps.map((s, idx) => `<span class="bw-step-pill${idx === curIdx ? ' active' : (idx < curIdx ? ' done' : '')}">${esc(s)}</span>`).join('')}
          </div>
          ${w.moonRule ? `<div class="bw-badge bw-badge-violet" style="white-space:normal">月下频道规则：${esc(w.moonRule)}</div>` : ''}
        </div>` : ''}
        <div class="bw-between" style="margin-bottom:6px">
          <strong style="font-size:13px;color:var(--bw-gold)">随身道具</strong>
          <span class="bw-muted">${heldItems.length} / 5</span>
        </div>
        ${heldItems.length
          ? `<div class="bw-col" style="gap:5px">${heldItems.map(id => {
            const it = itemsDef[id] || { 名: id };
            return `<div style="padding:6px 8px;border-radius:6px;background:rgba(5,11,26,0.72);border:1px solid rgba(166,196,238,0.18)">
              <div style="font-size:12.5px;font-weight:700">${esc(it.名)}</div>
              <div class="bw-muted" style="font-size:11px">${esc(ITEM_DESC[id] || '')}</div>
            </div>`;
          }).join('')}</div>`
          : '<div class="bw-muted">尚无战备道具（可在白天「准备」购置）</div>'}
      </section>`;
    }

    // 4. 人生阶段此世人物速览
    let charsCard = '';
    if (!w) {
      const chList = Object.values(st.characters || {});
      charsCard = `<section class="bw-card">
        <div class="bw-between" style="margin-bottom:8px">
          <strong style="font-size:13px;color:var(--bw-gold)">此世人物</strong>
          <span class="bw-muted">${chList.length} 人</span>
        </div>
        ${chList.length
          ? `<div class="bw-col" style="gap:6px">${chList.map(ch => `<div class="bw-between" style="font-size:12.5px;padding:5px 8px;border-radius:6px;background:rgba(6,13,30,0.72)">
            <span><span class="bw-badge">${esc(ch.role)}</span> ${esc(ch.name)}</span>
            <span class="bw-muted">${esc(ch.status)} · 好感 ${ch.affinity}</span>
          </div>`).join('')}</div>`
          : '<div class="bw-muted">孤身一人</div>'}
      </section>`;
    }

    return `<aside id="bw-status" class="bw-sidebar${App.mobileSidebarOpen ? '' : ' bw-mobile-collapsed'}" aria-label="御主与从者状态">
      ${masterCard}
      ${servantCard}
      ${warExtraCard}
      ${charsCard}
    </aside>`;
  }

  // ==================== 渲染器：投胎揭示 / 成长 / 令咒 / 召唤 ====================
  // 章首、事件和结果共用同一片天色。翻页和切换面板不会重播入场。
  function chapterSky(st, { label, note, mode, compact = false }) {
    const city = st.city || {};
    const t = sceneTime(st);
    const key = [st.id, mode, t.day, t.timeOfDay, t.phase, t.stage].join('|');
    const intro = App.chapterKey !== key;
    App.chapterKey = key;
    const dark = ['night', 'red', 'ritual'].includes(mode);
    const sky = dark ? '<span class="bw-px-twinkle"></span><i class="bw-shooting-star"></i>'
      : '<span class="bw-flock"><i></i><i></i><i></i></span>';
    const days = t.day && compact ? `<span class="bw-days" aria-hidden="true">${Array.from({ length: warDays() }, (_, i) =>
      `<i class="${i + 1 < t.day ? 'past' : i + 1 === t.day ? 'now' : ''}"></i>`).join('')}</span>` : '';
    const icon = t.timeOfDay === '白天' ? 'sun' : 'moon';
    return `<div class="bw-city bw-chapter ${mode}${compact ? ' compact' : ''}${intro ? ' intro' : ''}">
      <div aria-hidden="true" class="bw-panorama">${sky}${pixelCity(city.名, (city.地域 || []).includes('海洋'), compact ? '' : mode)}</div>
      <div class="bw-chapter-label">
        <h2 class="bw-px-title-main">${compact ? `<span class="bw-px-celestial ${icon}">${pxIcon(icon, 'f1')}${pxIcon(icon + '2', 'f2')}</span>` : ''}${esc(label)}</h2>
        <small>${esc(note)}</small>${days}
      </div>
    </div>`;
  }

  function lifeSky(st) {
    const t = sceneTime(st);
    if (App.subScreen === 'birth_reveal') {
      return chapterSky(st, { mode: 'dawn', label: st.city?.名, note: `${st.master.birthYear} 年 · ${st.city?.国家 || ''}` });
    }
    if (t.phase === 'summon') {
      if (st.step === 'summon_ritual' && !App.pendingFeedback) return '';
      return chapterSky(st, { mode: 'ritual', label: t.source === 'auction' ? '圣遗物拍卖' : '令咒显现', note: `${st.master.warYear} 年冬` });
    }
    const mode = { 童年: 'morning', 少年: 'dusk', 青年: 'night' }[t.stage] || 'night';
    return chapterSky(st, { mode, label: t.stage, note: `${st.city?.名 || ''} · ${st.master.birthYear + t.age} 年` });
  }

  function warSky(st, night) {
    const w = st.war;
    const eve = w.day === warDays() - 1;
    return chapterSky(st, {
      compact: true, mode: night ? (eve ? 'red' : 'night') : (eve ? 'dusk' : 'day'),
      label: night ? `第 ${w.day} 夜 · 夜晚行动` : `第 ${w.day} 天 · 白天行动`,
      note: eve ? (night ? '终夜将至' : '决战前的最后一个白天') + ' · ' + w.currentLocation : w.currentLocation,
    });
  }


  function renderBirthReveal(st) {
    const m = st.master;
    const city = st.city || {};
    const chList = Object.values(st.characters || {});
    const cap = (DATA.rules && DATA.rules.circuits && DATA.rules.circuits.magicCap && DATA.rules.circuits.magicCap[m.circuit]) || 40;
    return `<section class="bw-card bw-card-gold">
      <h2 class="bw-card-title">第 ${st.lifeNumber} 世 · 降生 <small>${m.warYear} 年冬开战（${m.warAge} 岁）</small></h2>
      <div class="bw-col" style="gap:14px">
        <div style="padding:14px;border-radius:9px;background:rgba(6,13,30,0.78);border:1px solid var(--bw-border)">
          <div class="bw-between">
            <strong style="font-family:var(--bw-font-mincho);font-size:18px;color:var(--bw-gold-bright)">${esc(m.name)}</strong>
            <div class="bw-row">${(city.地域 || []).map(r => `<span class="bw-badge bw-badge-cyan">${esc(r)}</span>`).join('')}</div>
          </div>
          <p class="bw-prose" style="margin:8px 0 0;font-size:14px">${rubyHtml(city.简介 || '')}</p>
        </div>

        <div class="bw-row">
          <span class="bw-badge bw-badge-gold">${esc(m.gender)}</span>
          <span class="bw-badge">出身：${esc(m.origin)}</span>
          <span class="bw-badge bw-badge-cyan">魔术回路：${esc(m.circuit)}（魔术上限 ${cap}）</span>
          ${m.innate && m.innate !== '无' ? `<span class="bw-badge bw-badge-violet">先天异能：${esc(m.innate)}</span>` : '<span class="bw-badge">先天异能：无</span>'}
        </div>

        <div class="bw-stats-5">
          ${Core.STATS.map(k => `<div class="bw-stat-box"><span>${esc(k)}</span><b>${m.stats[k]}</b></div>`).join('')}
        </div>

        <div>
          <div class="bw-muted" style="margin-bottom:6px">初始家庭与羁绊</div>
          <div class="bw-char-list">
            ${chList.map(ch => `<div class="bw-char-card">
              <div class="bw-between"><span class="bw-badge bw-badge-gold">${esc(ch.role)}</span><span class="bw-muted">${esc(ch.status)}</span></div>
              <strong>${esc(ch.name)}</strong>
              <div class="bw-muted">初始好感 ${ch.affinity}</div>
            </div>`).join('')}
          </div>
        </div>

        <div class="bw-row">
          <button type="button" class="bw-btn bw-btn-gold bw-btn-lg" data-act="finish-birth">踏入此世 · 开启童年</button>
        </div>
      </div>
    </section>`;
  }

  function renderLifePolicy(st) {
    const avail = Core.getAvailablePolicies(st, DATA);
    const stageIdx = Core.LIFE_STAGES.indexOf(st.lifeStage);
    const ageLabel = st.lifeStage === '童年' ? '0–12 岁' : (st.lifeStage === '少年' ? '13–17 岁' : `18–${st.master.warAge} 岁`);

    return `<section class="bw-card bw-card-gold">
      <div class="bw-stage-progress">
        ${Core.LIFE_STAGES.map((s, idx) => `<span class="bw-step-pill${idx === stageIdx ? ' active' : (idx < stageIdx ? ' done' : '')}">${esc(s)}</span>`).join('')}
      </div>
      <h2 class="bw-card-title">${esc(st.lifeStage)}方针抉择 <small>${ageLabel} · 请勾选 2 项</small></h2>
      <p class="bw-sub" style="margin:0">选两项，决定这几年主要在做什么，也会影响遇到的事。</p>
      <div class="bw-policy-grid">
        ${avail.map(p => {
          const sel = App.selectedPolicies.includes(p);
          return `<button type="button" class="bw-policy-card${sel ? ' selected' : ''}" data-act="toggle-policy" data-policy="${esc(p)}" aria-pressed="${sel}">
            <div class="bw-between">
              <span class="bw-policy-name">${esc(p)}</span>
              ${sel ? '<span class="bw-badge bw-badge-gold">已选</span>' : ''}
            </div>
            <div class="bw-policy-gain">${esc(formatPolicyGain(p))}</div>
          </button>`;
        }).join('')}
      </div>
      <div class="bw-row">
        <button type="button" class="bw-btn bw-btn-gold bw-btn-lg" data-act="confirm-policies" ${App.selectedPolicies.length === 2 ? '' : 'disabled'}>
          确定方针（已选 ${App.selectedPolicies.length} / 2）
        </button>
      </div>
    </section>`;
  }

  // 结果卡分页（2026-12-11 用户：同时发生好几件事时，一个框里一次给的信息太多）。
  // 这一步的新日志按场景分页、一页一页看：同一场交锋的几句算一页，天亮时的城中消息（传闻、通告、街景、千里眼看见的）算一页，
  // 从者的台词跟在它前面那一页，其余每条一页。增减和「继续前行」在最后一页；随时可以「跳到最后」
  const FEEDBACK_PAGE_KIND = { combat: 'combat', combat_np: 'combat', combat_method: 'combat', rumor: 'town', notice: 'town', dawn: 'town', watch: 'town' };
  const FEEDBACK_PAGE_LABEL = { war_day: '白天', war_night: '夜晚', combat: '交锋', town: '城中消息', assassination: '暗处', final_night: '终夜', storyline: '异变', war_event: '事件', conflict_resolve: '分歧', relation: '宿缘', moon_rule: '月下频道' };
  // 连着的几条同类日志讲的是同一件事，合成一页
  const FEEDBACK_GROUPED = new Set(['combat', 'town', 'storyline', 'final_night', 'assassination']);
  function feedbackPages(fb) {
    const logs = (fb.logs && fb.logs.length) ? fb.logs : [{ id: fb.logId, type: 'result', text: fb.result, deep: fb.deep }];
    const pages = [];
    let lastKind = null;
    for (const l of logs) {
      const kind = FEEDBACK_PAGE_KIND[l.type] || l.type;
      if (l.type === 'servant_diff' && pages.length) { pages[pages.length - 1].logs.push(l); continue; }
      if (pages.length && kind === lastKind && FEEDBACK_GROUPED.has(kind)) { pages[pages.length - 1].logs.push(l); continue; }
      pages.push({ kind, logs: [l] });
      lastKind = kind;
    }
    return pages;
  }

  // 只给实际抽到的台词配景。原始槽位名仍保留在完整记录内。
  const MOMENT_LABEL = {
    '共度·饮食': '同席', '共度·往事': '旧事', '共度·消遣': '闲暇',
    '信赖·初': '初识', '信赖·深': '交心', '信赖·极': '托付',
    宿缘现身: '故人重逢', 宿缘退场: '故人离场', 宿缘并肩: '再度并肩', 终夜之前: '终夜之前',
  };

  function renderPendingFeedback() {
    const fb = App.pendingFeedback;
    if (!fb) return '';
    const pages = feedbackPages(fb);
    const pi = clamp(fb.page || 0, 0, pages.length - 1);
    fb.page = pi;
    const page = pages[pi];
    const isLast = pi === pages.length - 1;
    // 正文那条（人生事件是结果句）用 fb.result，其余用日志原文；从者的台词左边放表情头像
    const textOf = l => visibleLogText(l, l.id && l.id === fb.logId ? fb.result : l.text);
    const lines = page.logs.map(l => {
      const face = (l.type === 'servant_diff' || l.emoSlot) && l.no ? renderDiffFace(l) : '';
      const body = rubyHtml(textOf(l));
      if (!face) return `<div class="bw-px-msg-line">${body}</div>`;
      const special = MOMENT_LABEL[l.slot || l.emoSlot];
      if (!special) return `<div class="bw-px-msg-line speech">${face}<div>${body}</div></div>`;
      const speaker = servantByNo(l.no) || App.state.servant;
      return `<div class="bw-px-msg-line speech spotlight">${face}<div><strong>${esc(speaker?.显示名 || speaker?.名)} · ${esc(special)}</strong>${body}</div></div>`;
    }).join('');
    const deepBtns = page.logs.filter(l => l.deep && l.id).map(l => (l.deepUsed
      ? '<span class="bw-badge">本幕已深入</span>'
      : `<button type="button" class="bw-btn bw-btn-cyan bw-px-ibtn" data-act="deep-scene" data-log-id="${esc(l.id)}">${pxIcon('chat')}<span>深入此幕</span></button>`)).join('');
    const label = FEEDBACK_PAGE_LABEL[page.kind] || '';
    const moment = page.logs.find(l => l.slot?.startsWith('共度·') && MOMENT_LABEL[l.slot]);
    const vignette = moment ? chapterSky(App.state, {
      mode: moment.slot === '共度·往事' ? 'dusk' : 'quiet',
      label: App.state.servant?.显示名 || App.state.servant?.名, note: `第 ${moment.day} 天 · ${MOMENT_LABEL[moment.slot]}`,
    }) : '';

    return `<section class="bw-card bw-card-gold bw-feedback-card">
      <h2 class="bw-card-title">${esc(fb.title)}${pages.length > 1 ? `<small>第 ${pi + 1} / ${pages.length} 条</small>` : ''}</h2>
      ${vignette}
      ${pi === 0 ? turnStrip(fb.turn) : ''}
      ${fb.choice && pi === 0 ? `<div class="bw-badge bw-badge-cyan bw-choice-note">你的抉择：${esc(fb.choice)}</div>` : ''}
      <div class="bw-px-dialog bw-px-msg">${label ? `<span class="bw-px-msg-tag">${esc(label)}</span>` : ''}${lines}</div>
      ${isLast && fb.deltas && fb.deltas.length ? `<div class="bw-delta-list">${fb.deltas.map(d => `<span class="bw-delta-pill ${d.cls}">${esc(d.text)}</span>`).join('')}</div>` : ''}
      <div class="bw-row bw-px-msg-nav">
        ${isLast
          ? `<button type="button" class="bw-btn bw-btn-gold bw-px-ibtn" data-act="dismiss-feedback">${pxIcon('next')}<span>继续前行</span></button>`
          : `<button type="button" class="bw-btn bw-btn-gold bw-px-ibtn" data-act="feedback-next">${pxIcon('next')}<span>下一条</span></button>
             ${pi < pages.length - 2 ? '<button type="button" class="bw-btn bw-btn-sm bw-btn-ghost" data-act="feedback-last">跳到最后</button>' : ''}`}
        ${pi > 0 ? '<button type="button" class="bw-btn bw-btn-sm bw-btn-ghost" data-act="feedback-prev">上一条</button>' : ''}
        ${deepBtns}
        ${pages.length > 1 ? `<span class="bw-px-pager" aria-hidden="true">${pages.map((_, i) => `<i class="${i === pi ? 'on' : (i < pi ? 'read' : '')}"></i>`).join('')}</span>` : ''}
      </div>
    </section>`;
  }

  function renderEventCard(st) {
    const ev = st.currentEvent;
    if (!ev) return '';
    const isSeal = st.step === 'seal_appear' && ev.source !== 'auction';
    const year = st.master.birthYear + (ev.age != null ? ev.age : st.master.age);
    const metaTag = st.war
      ? `第 ${st.war.day} 天 · ${st.war.timeOfDay}`
      : `${ev.age} 岁 · ${year} 年`;

    let sealHeader = '';
    if (isSeal && st.sealPattern) {
      sealHeader = `<div class="bw-oath">
        <div style="flex:0 0 auto">${renderSealPatternEmblem(st.sealPattern)}</div>
        <div>
          <div class="bw-badge bw-badge-seal">令咒显现 · ${esc(st.sealPattern.名)}</div>
          <p class="bw-sub" style="margin:6px 0 0">${rubyHtml(st.sealPattern.描述 || '')}</p>
        </div>
      </div>`;
    }

    const opts = (ev.options && ev.options.length)
      ? ev.options.map((o, idx) => `<button type="button" class="bw-option-btn" data-act="pick-option" data-idx="${idx}">
          <span class="bw-option-main">${rubyHtml(o.text)}</span>
          ${o.hint ? `<span class="bw-option-hint">倾向 / 提示：${esc(o.hint)}</span>` : ''}
          ${o.wealthCost != null ? `<span class="bw-badge bw-badge-gold" style="align-self:flex-start;margin-top:4px">资财 −${o.wealthCost}</span>` : ''}
          ${o.specialization ? `<span class="bw-badge bw-badge-cyan" style="align-self:flex-start;margin-top:4px">专精 · ${esc(o.specialization)}</span>` : ''}
        </button>`).join('')
      : `<button type="button" class="bw-btn bw-btn-gold" data-act="pick-option" data-idx="0">继续</button>`;

    return `<section class="bw-card bw-event-page ${isSeal ? 'bw-card-seal' : 'bw-card-gold'}${ev.isMilestone ? ' milestone' : ''}">
      <h2 class="bw-card-title">
        <span>${ev.isMilestone ? `<span class="bw-badge bw-badge-gold" style="margin-right:6px">路线里程碑 · ${esc(ev.milestoneRoute || '')}</span>` : ''}${rubyHtml(ev.title || (isSeal ? '令咒显现' : '人生转折'))}</span>
        <small>${esc(metaTag)}</small>
      </h2>
      ${sealHeader}
      <div class="bw-prose">${rubyHtml(ev.body)}</div>
      <div class="bw-options">${opts}</div>
    </section>`;
  }

  function renderMilestonePick(st) {
    const choices = st.milestoneChoices || [];
    return `<section class="bw-card bw-card-gold">
      <h2 class="bw-card-title">成长路线抉择 <small>${esc(st.lifeStage)}末里程碑</small></h2>
      <p class="bw-sub" style="margin:0">你同时满足了多条道路的契机。选择此世将要迈入的路线，这将决定战时的「御主出手」手段。</p>
      <div class="bw-milestone-grid">
        ${choices.map(c => {
          const methods = Core.routeMethods(st.master, c.route, DATA).map(x => x.id).join('、');
          return `<button type="button" class="bw-milestone-card" data-act="pick-milestone" data-route="${esc(c.route)}">
            <div class="bw-between">
              <strong style="font-family:var(--bw-font-mincho);font-size:17px;color:var(--bw-gold-bright)">${esc(c.route)}</strong>
              <span class="bw-badge bw-badge-cyan">${esc(c.kind)}</span>
            </div>
            <div style="font-weight:600;font-size:13.5px">${rubyHtml(c.title || '')}</div>
            <div class="bw-muted">战时手段：${esc(methods || '—')}</div>
          </button>`;
        }).join('')}
      </div>
    </section>`;
  }

  function renderSummonRitual(st) {
    const ev = st.currentEvent || {};
    const relics = st.relics || [];
    const ritualOpts = ev.options || [];

    return `<section class="bw-card bw-ritual ${st.isFullMoon ? 'bw-card-violet' : 'bw-card-gold'}">
      <h2 class="bw-card-title">
        <span>英灵召唤仪式</span>
        <small>${st.master.warYear} 年冬${st.isFullMoon ? ' · 满月之夜' : ''}</small>
      </h2>
      ${st.isFullMoon ? '<div class="bw-badge bw-badge-violet" style="margin-bottom:10px">满月高悬：今夜魔力潮汐异常活跃</div>' : ''}
      <div class="bw-prose">${rubyHtml(ev.body || '')}</div>
      ${ev.chant ? `<blockquote class="bw-chant"><div class="bw-rite-ring" aria-hidden="true">${summonCircleSvg()}</div><span>${rubyHtml(ev.chant)}</span></blockquote>` : ''}

      ${ritualOpts.length ? `<div style="margin-top:12px">
        <div class="bw-muted" style="margin-bottom:6px">仪式姿态（微调召唤相性）</div>
        <div class="bw-col">${ritualOpts.map((o, i) => `<label class="bw-option-btn" style="flex-direction:row;align-items:center;gap:10px;border-color:${App.selectedRitualOpt === i ? 'var(--bw-gold)' : 'var(--bw-border)'}">
          <input type="radio" name="ritual-opt" value="${i}" data-act="pick-ritual-opt" ${App.selectedRitualOpt === i ? 'checked' : ''}>
          <span><span class="bw-option-main">${rubyHtml(o.text)}</span>${o.hint ? `<br><span class="bw-option-hint">${esc(o.hint)}</span>` : ''}</span>
        </label>`).join('')}</div>
      </div>` : ''}

      <div style="margin-top:14px">
        <div class="bw-muted" style="margin-bottom:6px">选择召唤触媒</div>
        <div class="bw-item-grid">
          <button type="button" class="bw-item-card${App.selectedRelicId === '' ? ' selected' : ''}" data-act="pick-relic" data-relic-id="">
            <strong>不使用触媒</strong>
            <span class="bw-muted">凭自身相性与前世/赫利俄斯之缘呼唤</span>
          </button>
          ${relics.map(r => `<button type="button" class="bw-item-card${App.selectedRelicId === r.id ? ' selected' : ''}" data-act="pick-relic" data-relic-id="${esc(r.id)}">
            <div class="bw-between"><strong>${esc(r.名)}</strong><span class="bw-badge bw-badge-gold">${esc(r.拍卖 ? '拍品' : (r.稀有 || '圣遗物'))}</span></div>
            <span class="bw-muted">${r.拍卖 ? '封存未启的遗物，不知会呼唤哪一位英灵' : `${r.地域 ? `${esc(r.地域)} · ` : ''}${r.通用 ? '地域通用触媒' : '专属圣遗物，召来的多半是那一位'}`}</span>
          </button>`).join('')}
        </div>
      </div>

      <div class="bw-row" style="margin-top:16px">
        <button type="button" class="bw-btn bw-btn-gold bw-btn-lg bw-px-ibtn" data-act="do-summon">${pxIcon('seal')}<span>发动召唤仪式</span></button>
      </div>
    </section>`;
  }

  function renderSummonReveal(st) {
    const svt = st.servant;
    if (!svt) return '';
    const isBB = st.summonSource === 'BB劫持' || svt.链接 === 'BB';
    const isVessel = svt.召唤类别 === '凭依者';
    const summonLog = st.logs.find(l => l.type === 'summon' && l.day === 1 && l.deep) || st.logs.filter(l => l.type === 'summon').pop();
    const extraLogs = st.logs.filter(l => l.day === 1 && l !== summonLog);
    const supplyGap = Core.getSupplyGap(Core.getMasterSupplyPower(st, DATA), svt, st.war && st.war.moonRule, DATA);
    const cardCls = isBB ? 'bw-card-violet' : 'bw-card-gold';

    let banner = `召唤成立 · 来源「${st.summonSource || '相性'}」`;
    if (isBB) banner = '★ BB 月下劫持 · 召唤阵已被强行改写 ★';
    else if (isVessel) banner = `凭依者现界 · 依代「${svt.依代 || '原主'}」上门缔约`;

    // 开场演出（画阵、光柱、显形）只播一次：同一次召唤里重画（开弹窗、深入）不重播。只看界面，不进存档
    const fxKey = `${st.id}|${svt.链接}`;
    const intro = App.summonFxMemo !== fxKey;
    App.summonFxMemo = fxKey;
    const stageCls = ['bw-px-summon', isBB ? 'bb' : '', isVessel ? 'vessel' : '', st.isAnotherSelf ? 'echo' : ''].filter(Boolean).join(' ');
    // 凭依者不经召唤阵，是依代本人上门：画一扇打开的门
    const sigil = isVessel
      ? '<div class="bw-px-door" aria-hidden="true"><span class="bw-px-door-light"></span><span class="bw-px-door-leaf l"></span><span class="bw-px-door-leaf r"></span></div>'
      : `${summonCircleSvg()}<span class="bw-px-beam" aria-hidden="true"></span>`;

    return `<section class="bw-card ${cardCls} bw-summon-reveal${intro ? ' intro' : ''}">
      <div class="${stageCls}" style="--cls:${CLASS_COLORS[svt.职阶] || '#ffe699'}">
        <span class="bw-px-twinkle" aria-hidden="true"></span>
        <span class="bw-px-moon" aria-hidden="true">${pxIcon(st.isFullMoon ? 'fullmoon' : 'moon')}</span>
        <div class="bw-px-summon-top">
          <span class="bw-badge ${isBB ? 'bw-badge-violet' : 'bw-badge-gold'}">${esc(banner)}</span>
          ${st.isAnotherSelf ? '<span class="bw-badge bw-badge-cyan">赫利俄斯共鸣 · 另一个它</span>' : ''}
        </div>
        <div class="bw-px-sigil${isVessel ? ' door' : ''}">
          ${sigil}
          <div class="bw-px-summon-avatar">${renderServantAvatar(svt, { size: 'lg' })}</div>
        </div>
        ${pxMotes()}
        <span class="bw-px-flash" aria-hidden="true"></span>
        <div class="bw-px-nameplate">
          <div class="bw-px-stars" role="img" aria-label="${esc(`${svt.稀有度 || 3} 星`)}">${pxStars(svt.稀有度)}</div>
          <div class="bw-px-svt-name">${esc(svt.显示名 || svt.名)}</div>
          <div class="bw-px-svt-class">${esc(svt.职阶)}</div>
        </div>
      </div>

      <div class="bw-px-reveal-info">
        <div class="bw-svt-sub">
          <span class="bw-badge bw-badge-cyan">强度档 ${esc(svt.强度)}</span>
          <span class="bw-badge">供魔需求 ${svt.供魔需求}</span>
          <span class="bw-badge">初始信赖 ${st.war ? st.war.trust : 0}</span>
        </div>
        <div class="bw-row">${supplyGap > 0 ? `<div class="bw-badge bw-badge-seal" style="white-space:normal">供魔差 ${supplyGap}：战斗力 -${supplyGap * 8}，宝具耗魔倍率 ×${(1 + 0.5 * supplyGap).toFixed(1)}，黎明健康 -${supplyGap * 3}</div>` : '<div class="bw-badge bw-badge-green">魔力供给充足（供魔差 0）</div>'}</div>

        ${summonLog ? `<div class="bw-chant bw-px-dialog">${rubyHtml(summonLog.text)}</div>` : ''}

        <div class="bw-muted">机制：${(svt.机制 || []).map(x => `<span class="bw-badge">${esc(x.键)}${x.级 ? ` Lv.${x.级}` : ''}${x.参数 ? `(${esc(x.参数)})` : ''}</span>`).join(' ') || '无'}</div>
        ${(svt.宝具 || []).map(np => `<div class="bw-px-np">
          <span class="bw-px-np-icon" aria-hidden="true">${pxIcon('burst')}</span>
          <div class="bw-px-np-name">${rubyHtml(np.名)}</div>
          <div class="bw-muted">${esc(np.类别)} · ${esc(np.规模)} · 威力 ${np.威力} · 消耗 ${np.消耗} ${(np.关键词 || []).map(k => `· [${esc(k)}]`).join(' ')}</div>
        </div>`).join('')}

        ${extraLogs.length ? `<div class="bw-col">${extraLogs.map(l => `<div class="bw-log-item type-${esc(l.type)}"><div class="bw-log-text">${rubyHtml(l.text)}</div></div>`).join('')}</div>` : ''}

        <div class="bw-row" style="margin-top:6px">
          <button type="button" class="bw-btn bw-btn-gold bw-btn-lg bw-px-ibtn" data-act="finish-summon-reveal">${pxIcon('swords')}<span>步入${warDaysCN()}日圣杯战争</span></button>
          ${summonLog && summonLog.deep && !summonLog.deepUsed ? `<button type="button" class="bw-btn bw-btn-cyan bw-px-ibtn" data-act="deep-scene" data-log-id="${esc(summonLog.id)}">${pxIcon('chat')}<span>深入召唤初见</span></button>` : ''}
        </div>
      </div>
    </section>`;
  }

  // ==================== 渲染器：圣杯战争主控台 ====================
  function renderWarMain(st) {
    const w = sceneTime(st);
    const aliveEnemies = (st.war.enemies || []).filter(e => e.alive);
    // 导出的接口参数顺序是 (天数, DATA)，和引擎内部的 getWarSegment(DATA, 天数) 相反
    const seg = Core.getWarSegment(w.day, DATA);

    // 战争期子视图导航
    const tabs = `<div class="bw-between bw-war-tabs">
      <div class="bw-row">
        <span class="bw-badge bw-badge-gold">第 ${w.day} / ${warDays()} 天 · ${esc(seg)} · ${esc(w.timeOfDay)}</span>
        <span class="bw-badge">存活 ${1 + aliveEnemies.length} / 7 组</span>
        ${st.war.allyId ? `<span class="bw-badge bw-badge-green">已结盟</span>` : ''}
      </div>
      <div class="bw-row" role="tablist">
        ${[
          ['action', App.pendingFeedback ? '行动结果' : st.step === 'combat' ? '交锋战场' : '当前行动'],
          ['intel', `敌方情报 (${aliveEnemies.length}/6)`],
          ['log', `观测日志 (${st.logs.length})`],
          ['chars', '此世人物'],
        ].map(([id, lbl]) => `<button type="button" role="tab" aria-selected="${App.warViewTab === id}" class="bw-btn bw-btn-sm ${App.warViewTab === id ? 'bw-btn-gold' : 'bw-btn-ghost'}" data-act="war-tab" data-tab="${id}"><span class="bw-wide-label">${esc(lbl)}</span><span class="bw-narrow-label">${id === 'action' ? lbl : {intel:'情报',log:'日志',chars:'人物'}[id]}</span></button>`).join('')}
      </div>
    </div>`;

    let panel = '';
    if (App.warViewTab === 'intel') {
      panel = renderEnemyIntelPanel(st);
    } else if (App.warViewTab === 'log') {
      panel = renderLogsPanel(st);
    } else if (App.warViewTab === 'chars') {
      panel = renderCharactersPanel(st);
    } else {
      // 主行动面板
      if (App.pendingFeedback) {
        panel = renderPendingFeedback();
      } else if (st.step === 'command_conflict') {
        panel = renderCommandConflict(st);
      } else if (st.step === 'combat') {
        panel = renderCombatArena(st);
      } else if (st.step === 'war_event') {
        const finalSky = w.day === warDays() ? chapterSky(st, {
          mode: 'red', label: '终夜', note: st.war.currentLocation,
        }) : '';
        panel = finalSky + renderEventCard(st);
      } else if (st.step === 'servant_fallen') {
        panel = renderServantFallen(st);
      } else if (st.step === 'war_prep') {
        panel = renderWarPrepPanel(st);
      } else if (st.step === 'war_day') {
        panel = renderWarDayPanel(st);
      } else if (st.step === 'war_night') {
        panel = renderWarNightPanel(st);
      }
      // 分页期间不要把后面几页的内容提前铺到下面。
      if (!['combat', 'servant_fallen'].includes(st.step) && !App.pendingFeedback) {
        panel += renderRecentFeed(st, 6);
      }
    }

    return `${tabs}${panel}`;
  }

  function renderTargetPicker(st, labelText) {
    const alive = (st.war && st.war.enemies || []).filter(e => e.alive);
    if (!alive.length) return '';
    return `<div class="bw-field" style="margin-top:8px">
      <label for="war-target-sel">${esc(labelText)}</label>
      <select id="war-target-sel" data-act="pick-target">
        <option value="" ${App.selectedTargetId === '' ? 'selected' : ''}>自动选择推荐目标</option>
        ${alive.map(e => {
          const disp = getEnemyDisplay(e);
          const tags = [];
          if (st.war.allyId === e.id) tags.push('盟友');
          if (e.watched) tags.push('监视中');
          if (st.war.moonRule === '悬赏某组' && st.war.moonBountyEnemyId === e.id) tags.push('悬赏');
          if (st.war.moonRule === '指定两组强制休战' && st.war.moonTruceEnemyId === e.id) tags.push('休战');
          if ((e.grudge || 0) > 0) tags.push('记恨你');
          // 能暗杀时标出可以下手的组和把握大小（只写大小，不写数）
          if (Core.canAssassinate(st.servant, DATA) && Core.assassinTargets(st, DATA).includes(e)) {
            const p = Core.playerAssassinChance(st, e, DATA);
            tags.push(p >= 0.45 ? '可暗杀·把握大' : p < 0.25 ? '可暗杀·把握小' : '可暗杀');
          }
          return `<option value="${esc(e.id)}" ${App.selectedTargetId === e.id ? 'selected' : ''}>${enemyCode(e)} · ${disp.showClass ? esc(disp.servantName) + ' · ' : ''}${esc(disp.masterLabel)}（情报 Lv.${disp.intelLv}${tags.length ? ' · ' + tags.join('/') : ''}）</option>`;
        }).join('')}
      </select>
    </div>`;
  }

  // 花钱办事的说明：只写方向（资财与健康接入 Z1）；花多少由 Core.getDayActionStates 给出，界面不另算
  const DAY_SPEND_DESC = {
    打探: '花钱买消息，打听得更多',
    拜访教会: '向教会捐献，替你压下目击的说法',
    休养: '去私人诊所，伤好得更快',
    修筑工房: '买齐材料，工房修得更快',
  };
  // 开战前置办（需求 14 F2、资财与健康接入 Z2）：说明只写方向；花多少钱是决策读数，照写
  const PREP_BASE_META = {
    住处: { label: '普通住处', desc: '找个普通的地方落脚，不花钱，也没什么讲究。' },
    安全屋: { label: '安全屋网络', desc: '几处互不相干的落脚点轮着住，敌人摸清你的底细更慢，也更少找上门。' },
    老宅: { label: '灵脉上的老宅', desc: '据点建在灵脉上，结界起点高、天亮时魔力回得多；只是这种地方好找，更容易被人盯上。', freeDesc: '家里有现成的老宅，祖辈的结界还在。' },
  };
  const PREP_GEAR_META = {
    简陋: { label: '凑合着用', desc: '手头有什么用什么，御主出手时难免打折扣。' },
    寻常: { label: '像样的装备', desc: '备齐一套顺手的家伙。' },
    精良: { label: '精良装备', desc: '托门路弄来的好东西，御主出手更有把握。' },
  };
  function prepChoiceOf(opts) {
    const c = App.prepChoice || {};
    const base = opts.bases.find(b => b.kind === c.base) || opts.bases.find(b => b.cost === 0);
    const gear = opts.gear.length ? (opts.gear.find(g => g.tier === c.gear) || opts.gear.find(g => g.cost === 0)) : null;
    const items = (c.items || []).filter(id => opts.items.some(it => it.id === id)).slice(0, opts.itemRoom);
    const total = base.cost + (gear ? gear.cost : 0) + items.reduce((s, id) => s + opts.items.find(it => it.id === id).cost, 0);
    return { base, gear, items, total };
  }
  function renderWarPrepPanel(st) {
    const opts = Core.getPrepOptions(DATA, st);
    const ch = prepChoiceOf(opts);
    const left = opts.wealth - ch.total;
    const costBadge = (cost, free) => free ? '<span class="bw-badge bw-badge-green">家里现成</span>'
      : (cost ? `<span class="bw-badge bw-badge-gold">资财 −${cost}</span>` : '<span class="bw-badge">不花钱</span>');
    const baseCards = opts.bases.map(b => {
      const meta = PREP_BASE_META[b.kind] || { label: b.kind, desc: '' };
      const sel = ch.base.kind === b.kind;
      const where = b.spot.名 && !meta.label.includes(b.spot.名) ? `<span class="bw-muted">落脚处：${esc(b.spot.名)}</span>` : '';
      return `<button type="button" class="bw-item-card${sel ? ' selected' : ''}" data-act="prep-base" data-kind="${esc(b.kind)}" aria-pressed="${sel}" ${b.ok ? '' : 'disabled'}>
        <div class="bw-between"><strong>${esc(meta.label)}</strong>${b.ok ? costBadge(b.cost, b.free) : '<span class="bw-badge">钱不够</span>'}</div>
        <span class="bw-muted">${esc(b.free && meta.freeDesc ? meta.freeDesc : meta.desc)}</span>${where}
      </button>`;
    }).join('');
    const gearCards = opts.gear.map(g => {
      const meta = PREP_GEAR_META[g.tier] || { label: g.tier, desc: '' };
      const sel = ch.gear && ch.gear.tier === g.tier;
      return `<button type="button" class="bw-item-card${sel ? ' selected' : ''}" data-act="prep-gear" data-tier="${esc(g.tier)}" aria-pressed="${sel}" ${g.ok ? '' : 'disabled'}>
        <div class="bw-between"><strong>${esc(meta.label)}</strong>${g.ok ? costBadge(g.cost, false) : '<span class="bw-badge">钱不够</span>'}</div>
        <span class="bw-muted">${esc(meta.desc)}</span>
      </button>`;
    }).join('');
    const itemCards = opts.items.map(it => {
      const sel = ch.items.includes(it.id);
      const can = sel || (ch.items.length < opts.itemRoom && it.cost <= left);
      return `<button type="button" class="bw-item-card${sel ? ' selected' : ''}" data-act="prep-item" data-item-id="${esc(it.id)}" aria-pressed="${sel}" ${can ? '' : 'disabled'}>
        <div class="bw-between"><strong>${esc(it.名)}</strong><span class="bw-badge bw-badge-gold">资财 −${it.cost}</span></div>
        <span class="bw-muted">${esc(ITEM_DESC[it.id] || '')}</span>
      </button>`;
    }).join('');
    return `<section class="bw-card bw-card-gold">
      <h2 class="bw-card-title">开战前置办 <small>当前资财 ${opts.wealth}</small></h2>
      <p class="bw-muted">召唤已经完成。正式开战之前，用手头的钱置办据点${opts.gear.length ? '、装备' : ''}和道具。</p>
      <div class="bw-muted" style="margin:12px 0 6px">据点</div>
      <div class="bw-item-grid">${baseCards}</div>
      ${opts.gear.length ? `<div class="bw-muted" style="margin:12px 0 6px">装备</div><div class="bw-item-grid">${gearCards}</div>` : ''}
      <div class="bw-muted" style="margin:12px 0 6px">道具（还能带 ${opts.itemRoom - ch.items.length} 件）</div>
      <div class="bw-item-grid">${itemCards}</div>
      <div class="bw-between" style="margin-top:16px">
        <span class="bw-muted">${ch.total ? `合计 资财 −${ch.total}，剩下 ${left}` : `暂不花钱，资财 ${left}`}</span>
        <button type="button" class="bw-btn bw-btn-gold bw-btn-lg" data-act="prep-confirm" ${left >= 0 ? '' : 'disabled'}>就这样开战</button>
      </div>
    </section>`;
  }
  function confirmWarPrep() {
    const st = App.state;
    if (!st || st.step !== 'war_prep') return;
    const ch = prepChoiceOf(Core.getPrepOptions(DATA, st));
    Core.confirmPrep(st, { base: ch.base.kind, gear: ch.gear ? ch.gear.tier : undefined, items: ch.items }, DATA);
    App.prepChoice = null;
    App.warViewTab = 'action';
    syncActiveSave(true);
    render();
  }

  function renderWarDayPanel(st) {
    const states = Core.getDayActionStates(st, DATA);
    const canSpend = states.some(s => s.spend && s.spend.ok);
    const pickerLabel = targetPickerLabel(states, DAY_ACTION_META);
    const items = (DATA.rules && DATA.rules.items) || [];
    const fullBag = (st.master.items || []).length >= 5;

    const shopBlock = App.selectedShopItem === '__open__' || items.some(i => i.id === App.selectedShopItem)
      ? `<div class="bw-subdrawer">
          <div class="bw-between">
            <strong style="color:var(--bw-gold-bright)">战备购置（当前资财 ${st.master.wealth}，持有 ${(st.master.items || []).length}/5）</strong>
            <button type="button" class="bw-btn bw-btn-sm bw-btn-ghost" data-act="close-shop">取消</button>
          </div>
          ${fullBag ? '<div class="bw-muted" style="color:var(--bw-amber)">道具栏已满（5/5），无法继续购置。</div>' : ''}
          <div class="bw-item-grid">
            ${items.map(it => {
              const canBuy = !fullBag && st.master.wealth >= it.资财;
              return `<button type="button" class="bw-item-card" data-act="buy-item" data-item-id="${esc(it.id)}" ${canBuy ? '' : 'disabled'}>
                <div class="bw-between"><strong>${esc(it.名)}</strong><span class="bw-badge bw-badge-gold">${it.资财} 资财</span></div>
                <span class="bw-muted">${esc(ITEM_DESC[it.id] || '')}</span>
              </button>`;
            }).join('')}
          </div>
        </div>`
      : '';

    const dayTile = ({ act, spend }) => {
      const meta = DAY_ACTION_META[act] || {};
      const bond = act === '共度时光' && st.servant;
      const showSpend = App.spendToday && spend;
      const spendBadge = showSpend ? (spend.ok ? `<span class="bw-badge bw-badge-gold">资财 −${spend.cost}</span>` : '<span class="bw-badge">钱不够</span>') : '';
      const desc = showSpend && spend.ok ? (DAY_SPEND_DESC[act] || meta.desc || '') : (meta.desc || '');
      return `<button type="button" class="bw-action-btn${bond ? ' bw-bond-invite' : ''}" data-act="${meta.isShop ? 'open-shop' : 'day-action'}" data-action="${esc(act)}">
        ${bond ? renderServantAvatar(bond, {size:'sm'}) : `<span class="bw-px-tile-icon">${pxIcon(ACTION_ICON[act] || 'orb')}</span>`}
        <span class="bw-px-tile-body">
          <span class="bw-action-name"><span>${esc(act)}</span>${spendBadge}</span>
          <span class="bw-action-desc">${bond ? `和${esc(bond.显示名 || bond.名)}相处，加深信赖` : esc(desc)}</span>
        </span>
        ${bond ? `<span class="bw-bond-readout">${pxIcon('heart')} ${st.war.trust}</span>` : ''}
      </button>`;
    };

    return `<section class="bw-card bw-card-gold bw-px-daypanel">
      ${warSky(st, false)}
      ${pickerLabel ? renderTargetPicker(st, pickerLabel) : ''}
      ${canSpend ? `<label class="bw-switch" style="margin-top:8px">
        <input type="checkbox" data-act="toggle-spend" ${App.spendToday ? 'checked' : ''}>
        <span>今天花钱办事（当前资财 ${st.master.wealth}）</span>
      </label>` : ''}
      <div class="bw-px-board">
        ${groupActions(states, DAY_ACTION_GROUPS).map(g => `<div class="bw-px-group tone-${GROUP_TONE[g.name] || 'cyan'}">
          <div class="bw-px-group-head"><span>${esc(g.name)}</span></div>
          <div class="bw-action-grid">${g.items.map(dayTile).join('')}</div>
        </div>`).join('')}
      </div>
      ${shopBlock}
    </section>`;
  }

  function renderWarNightPanel(st) {
    const w = st.war;
    const states = Core.getNightActionStates(st, DATA);
    const pickerLabel = targetPickerLabel(states, NIGHT_ACTION_META);
    const hasCloak = (st.master.items || []).includes('item-cloak');

    const nightTile = ({ act, ok, reason }) => {
      const meta = NIGHT_ACTION_META[act] || {};
      const extraCls = meta.special ? ' special' : (meta.danger ? ' danger' : '');
      return `<button type="button" class="bw-action-btn${extraCls}" data-act="night-action" data-action="${esc(act)}" ${ok ? '' : 'disabled'}>
        <span class="bw-px-tile-icon">${pxIcon(ACTION_ICON[act] || 'orb')}</span>
        <span class="bw-px-tile-body">
          <span class="bw-action-name"><span>${esc(act)}</span>${!ok ? '<span class="bw-badge">暂不可用</span>' : ''}</span>
          <span class="bw-action-desc">${esc(ok ? meta.desc : reason)}</span>
        </span>
      </button>`;
    };

    return `<section class="bw-card bw-card-gold bw-px-nightpanel">
      ${warSky(st, true)}
      ${w.moonRule ? `<div class="bw-badge bw-badge-violet" style="margin-bottom:8px;white-space:normal">今晚月下频道特别规则：${esc(w.moonRule)}</div>` : ''}
      ${pickerLabel ? renderTargetPicker(st, pickerLabel) : ''}
      ${hasCloak ? `<label class="bw-switch" style="margin-top:8px">
        <input type="checkbox" data-act="toggle-cloak" ${App.useCloakTonight ? 'checked' : ''}>
        <span>今夜穿戴「隐匿斗篷」（消耗 1 件，暴露增幅减半且潜行/撤退 +20%）</span>
      </label>` : ''}
      <div class="bw-px-board">
        ${groupActions(states, NIGHT_ACTION_GROUPS).map(g => `<div class="bw-px-group tone-${GROUP_TONE[g.name] || 'cyan'}">
          <div class="bw-px-group-head"><span>${esc(g.name)}</span></div>
          <div class="bw-action-grid">${g.items.map(nightTile).join('')}</div>
        </div>`).join('')}
      </div>
    </section>`;
  }

  function renderCommandConflict(st) {
    const cf = st.pendingConflict || {};
    const svt = st.servant;
    const freeTag = svt && (svt.性格标签 || []).includes('自由');
    return `<section class="bw-card bw-card-seal">
      <h2 class="bw-card-title">从者命令冲突 <small>抗议类型：${esc(cf.conflictType || '违背本性')}</small></h2>
      <div class="bw-svt-head" style="margin-bottom:10px">
        ${cf.emo && cf.no ? renderDiffFace({ no: cf.no, emo: cf.emo }) : renderServantAvatar(svt)}
        <div class="bw-svt-info">
          <div class="bw-svt-name">${esc(svt ? svt.名 : '从者')} 提出了异议</div>
          <div class="bw-muted">原定指令：${esc((cf.pending && cf.pending.action) || '')}</div>
        </div>
      </div>
      <blockquote class="bw-chant" style="border-left-color:var(--bw-seal)">${rubyHtml(cf.text || '')}</blockquote>
      <div class="bw-options">
        <button type="button" class="bw-option-btn" data-act="conflict-resolve" data-decision="persist">
          <span class="bw-option-main">坚持命令</span>
          <span class="bw-option-hint">照原定的去做，会伤信赖</span>
        </button>
        <button type="button" class="bw-option-btn" data-act="conflict-resolve" data-decision="withdraw">
          <span class="bw-option-main">收回重选</span>
          <span class="bw-option-hint">听从从者，换个行动</span>
        </button>
        <button type="button" class="bw-option-btn" data-act="conflict-resolve" data-decision="seal" ${st.master.commandSeals > 0 ? '' : 'disabled'}>
          <span class="bw-option-main">动用令咒强制执行（剩余 ${st.master.commandSeals} 划）</span>
          <span class="bw-option-hint">用一划令咒压下去，伤信赖更重${freeTag ? '（它向来不服管）' : ''}</span>
        </button>
      </div>
    </section>`;
  }

  function renderServantFallen(st) {
    const recent = st.logs.slice(-3);
    return `<section class="bw-card bw-card-seal">
      <h2 class="bw-card-title">从者先行退场 <small>第 ${st.war.day} 天</small></h2>
      ${st.servant ? `<div class="bw-farewell">${pxMotes('end')}${renderServantAvatar(st.servant, { size: 'lg' })}
        <strong>${esc(st.servant.显示名 || st.servant.名)}</strong><span>${esc(st.servant.职阶)} · 信赖 ${st.war.trust}</span></div>` : ''}
      <div class="bw-col">
        ${recent.map(renderLogItem).join('')}
      </div>
      <p class="bw-sub" style="margin:12px 0">你的从者已化作灵子消散，而你仍保有性命。在这场尚未落幕的圣杯战争里，你只能退居场外。</p>
      <button type="button" class="bw-btn bw-btn-gold bw-btn-lg" data-act="servant-fallen-bystander">以旁观者身份等到战争结束</button>
    </section>`;
  }

  // ==================== 渲染器：交锋与宝具激突面板 ====================
  function turnStrip(turn) {
    if (!turn) return '';
    const intro = turn.intro;
    turn.intro = false;
    const title = turn.title || (turn.switched ? '下一组入场' : '上回合');
    const burst = turn.title && intro ? `<div class="bw-vow-burst${turn.seal ? ' seal' : ''}" aria-hidden="true">
      ${turn.seal ? renderSealPatternEmblem(App.state.sealPattern) : summonCircleSvg()}
      <span>${rubyHtml(title)}</span></div>` : '';
    return `${burst}<div class="bw-turn-strip${intro ? ' intro' : ''}${turn.title ? ' special' : ''}${turn.seal ? ' seal' : ''}" role="status">
      <strong>${pxIcon(turn.seal ? 'seal' : turn.title ? 'burst' : 'swords')}${rubyHtml(title)}</strong>
      <span>${esc(turn.changes.join('　') || '双方体力未变')}</span></div>`;
  }

  function renderCombatArena(st) {
    const c = st.combat;
    const w = st.war;
    const m = st.master;
    const svt = st.servant;
    const enemy = c.isBoss ? c.bossObj : w.enemies.find(e => e.id === c.enemyId);
    const eDisp = enemy ? getEnemyDisplay(enemy) : { servantName: '敌方', masterLabel: '未知', intelLv: 0 };

    const activeFields = [];
    if (c.duelType && c.duelType !== '普通') activeFields.push(`<span class="bw-badge bw-badge-seal">宿缘 · ${esc(c.duelType)}</span>`);
    if (c.revenge) activeFields.push('<span class="bw-badge bw-badge-seal">无主寻仇</span>');
    if (c.playerDefendingBase) activeFields.push('<span class="bw-badge bw-badge-cyan">己方守阵</span>');
    if (c.enemyDefendingBase) activeFields.push('<span class="bw-badge bw-badge-amber">敌方据点</span>');
    if (c.playerAllyHelp) activeFields.push(`<span class="bw-badge bw-badge-green">盟友助阵 +${c.allyBonusPower}</span>`);
    if (c.playerSealEnhance) activeFields.push('<span class="bw-badge bw-badge-seal">令咒强化 +20</span>');
    if (c.playerSupplyZero) activeFields.push('<span class="bw-badge bw-badge-cyan">供魔差归零</span>');
    if (c.playerBarrier) activeFields.push('<span class="bw-badge bw-badge-cyan">防御结界</span>');
    if (c.realityMarble) activeFields.push(`<span class="bw-badge bw-badge-violet">${c.realityMarble.owner === 'player' ? '我方' : '敌方'}固有结界（余 ${c.realityMarble.roundsLeft} 回合）</span>`);
    if (c.armyField) activeFields.push(`<span class="bw-badge bw-badge-violet">${c.armyField.owner === 'player' ? '我方' : '敌方'}军势展开（余 ${c.armyField.roundsLeft} 回合）</span>`);

    // 没有可主动解放的宝具（全是常驻）就不出「解放宝具」；有但当夜禁用宝具时置灰（需求 12-C）
    const hasNp = Core.hasReleasableNp(svt);
    const canNp = hasNp && w.moonRule !== '禁用宝具';
    const methodStates = Core.getMasterMethodStates(st, DATA);
    const canRetreat = !c.isFinalNight && !Core.duelForbidsRetreat(DATA, c);
    const combatItems = (m.items || []).filter(id => id !== 'item-cloak');
    const itemsDef = Object.fromEntries(((DATA.rules && DATA.rules.items) || []).map(i => [i.id, i]));
    const hasTransform = hasMechanism(svt, '变容');

    // 子抽屉（宝具 / 令咒 / 御主手段）
    let subDrawer = '';
    if (App.combatDrawer === 'np' && canNp) {
      subDrawer = `<div class="bw-subdrawer">
        <div class="bw-between"><strong style="color:var(--bw-gold-bright)">选择要解放的宝具</strong><button type="button" class="bw-btn bw-btn-sm bw-btn-ghost" data-act="combat-drawer" data-drawer="">关闭</button></div>
        ${(svt.宝具 || []).map((np, i) => {
          if (!np || np.常驻) return ''; // 常驻宝具一直生效，不进解放列表
          const cost = estimateNpCost(st, np);
          const deficit = Math.max(0, cost - m.mana);
          return `<button type="button" class="bw-option-btn" data-act="combat-np" data-np-idx="${i}">
            <span class="bw-option-main">${rubyHtml(np.名)} <span class="bw-badge bw-badge-gold">${esc(np.类别)} · ${esc(np.规模)} · 威力 ${np.威力}</span></span>
            <span class="bw-option-hint">预计耗魔 ${cost}（当前魔力 ${m.mana}${deficit > 0 ? `，不足部分将透支约 ${Math.ceil(deficit * 0.6)} 点健康` : ''}）${np.暴露真名 ? ' · 会暴露真名' : ''}${(np.关键词 || []).length ? ' · ' + np.关键词.join(' / ') : ''}</span>
          </button>`;
        }).join('')}
      </div>`;
    } else if (App.combatDrawer === 'seal' && m.commandSeals > 0) {
      subDrawer = `<div class="bw-subdrawer">
        <div class="bw-between"><strong style="color:#ff9eac">发动令咒（剩余 ${m.commandSeals} 划）</strong><button type="button" class="bw-btn bw-btn-sm bw-btn-ghost" data-act="combat-drawer" data-drawer="">关闭</button></div>
        <div class="bw-item-grid">
          ${SEAL_USE_LIST.map(su => {
            const lock = sealLockReason(su, c, w);
            return `<button type="button" class="bw-item-card" data-act="combat-seal" data-seal-use="${esc(su.id)}" ${lock ? 'disabled' : ''}>
            <strong style="color:#ffbac4">${esc(su.label)}</strong>
            <span class="bw-muted">${esc(lock || su.desc)}</span>
          </button>`;
          }).join('')}
        </div>
      </div>`;
    } else if (App.combatDrawer === 'method' && methodStates.length) {
      // 魔眼使只列本世觉醒的那只魔眼；魔力或令咒不够的置灰
      subDrawer = `<div class="bw-subdrawer">
        <div class="bw-between"><strong style="color:var(--bw-cyan)">御主路线手段 · ${esc(routeLabel(m))}</strong><button type="button" class="bw-btn bw-btn-sm bw-btn-ghost" data-act="combat-drawer" data-drawer="">关闭</button></div>
        <div class="bw-item-grid">
          ${methodStates.map(md => `<button type="button" class="bw-item-card" data-act="combat-method" data-method="${esc(md.id)}" ${md.ok ? '' : 'disabled'}>
              <strong>${esc(md.id)}</strong>
              <span class="bw-muted">属性：${esc(md.stat)}（${m.stats[md.stat] || 0}） · 耗魔 ${md.cost}${md.reason ? ` · ${esc(md.reason)}` : ''}</span>
            </button>`).join('')}
        </div>
      </div>`;
    }

    // 战中最近日志
    const combatLogs = st.logs.slice(-8).reverse();

    // 受击演出：和上一次画面比，哪一方体力掉了就给它播一次像素火花与震动；同一画面重画（开抽屉等）不重播。只看界面，不进存档
    const hitKey = `${st.id}|${w.day}|${c.enemyId || 'boss'}|${c.isFinalNight ? 'f' : 'n'}`;
    const eHpNow = enemy ? enemy.servantHp : 0;
    const prevHit = App.combatHitMemo && App.combatHitMemo.key === hitKey ? App.combatHitMemo : null;
    const pHit = !!prevHit && w.servantHp < prevHit.p;
    const eHit = !!prevHit && eHpNow < prevHit.e;
    const clash = !!prevHit && c.round !== prevHit.round;
    App.combatHitMemo = { key: hitKey, p: w.servantHp, e: eHpNow, round: c.round };

    return `<section class="bw-card bw-card-seal bw-combat-arena">
      <div class="bw-between">
        <h2 class="bw-card-title" style="margin:0;border:0;padding:0">
          ${c.isFinalNight ? `终夜决战 · 第 ${c.round} 回合` : `交锋 · ${c.round} / ${c.maxRounds} 回合`}
        </h2>
        <span class="bw-badge bw-badge-amber">${esc(c.location)} · ${esc(c.locationType)}</span>
      </div>
      ${activeFields.length ? `<div class="bw-row">${activeFields.join('')}</div>` : ''}

      <div class="bw-px-stage${c.isFinalNight ? ' final' : ''}${!prevHit ? ' intro' : ''}">
      <span class="bw-px-twinkle" aria-hidden="true"></span><span class="bw-px-moon" aria-hidden="true">${pxIcon('moon')}</span>
      ${turnStrip(App.turnReport)}
      ${clash ? '<i class="bw-impact" aria-hidden="true"></i>' : ''}
      <div class="bw-versus-grid">
        <div class="bw-fighter-box player${pHit ? ' hit' : ''}">
          <div class="bw-svt-head">
            ${renderServantAvatar(svt, { size: 'sm' })}
            <div class="bw-svt-info">
              <div class="bw-svt-name">${esc(svt.名)}</div>
              <div class="bw-muted">${esc(svt.职阶)} · 强度 ${esc(svt.强度)}<span class="bw-wide-label"> · 御主 ${esc(m.name)}</span></div>
            </div>
          </div>
          <div class="bw-bar-row">
            <div class="bw-bar-head"><span>从者体力</span><span class="bw-num">${w.servantHp} / 100</span></div>
            <div class="bw-bar-track"><div class="bw-bar-fill hp${w.servantHp < 30 ? ' low' : ''}" style="width:${clamp(w.servantHp, 0, 100)}%"></div></div>
          </div>
          <div class="bw-between" style="font-size:12px">
            <span>御主健康 <b class="bw-num">${m.health}/${m.healthMax}</b></span>
            <span>魔力 <b class="bw-num">${m.mana}</b></span>
            ${renderCommandSealsSvg(m.commandSeals)}
          </div>
        </div>

        <div class="bw-vs-badge${clash ? ' clash' : ''}" aria-hidden="true">${pxIcon('swords', 'bw-vs-swords')}<span>VS</span></div>

        <div class="bw-fighter-box enemy${eHit ? ' hit' : ''}">
          <div class="bw-svt-head">
            ${enemy ? renderServantAvatar(enemy.servant, { size: 'sm', hidden: !eDisp.showPortrait, showClass: eDisp.showClass }) : ''}
            <div class="bw-svt-info">
              <div class="bw-svt-name">${esc(eDisp.servantName)}</div>
              <div class="bw-muted">${eDisp.showFull ? `${esc(eDisp.servantClass)} · ` : ''}${esc(eDisp.masterLabel)} · 情报 Lv.${eDisp.intelLv}</div>
            </div>
          </div>
          <div class="bw-bar-row">
            <div class="bw-bar-head"><span>敌从者体力</span><span class="bw-num">${enemy ? enemy.servantHp : 0} / ${c.isBoss ? 140 : 100}</span></div>
            <div class="bw-bar-track"><div class="bw-bar-fill hp low" style="width:${enemy ? clamp(Math.round((enemy.servantHp / (c.isBoss ? 140 : 100)) * 100), 0, 100) : 0}%"></div></div>
          </div>
          ${eDisp.showFull && enemy && (enemy.servant.弱点 || []).length
            ? `<details class="bw-weakness" ${window.matchMedia('(min-width: 960px)').matches ? 'open' : ''}><summary>看破弱点 · ${enemy.servant.弱点.map(wk => esc(wk.键)).join('、')}</summary>
                ${enemy.servant.弱点.map(wk => `<div>${esc(wk.键)}${wk.参数 ? ` · ${esc(wk.参数)}` : ''}</div>`).join('')}
              </details>`
            : `<div class="bw-muted">${eDisp.showFull ? '真名已看破（战术读解加成生效）' : eDisp.showClass ? '已识别职阶 · 真名与弱点待查' : '提高情报等级可看破职阶、机制与弱点'}</div>`}
        </div>
      </div>
      </div>

      ${combatItems.length || hasTransform ? `<div class="bw-row bw-px-tray">
        ${combatItems.length ? `<div class="bw-row" style="flex:1">
          <span class="bw-muted">随手附带道具：</span>
          <select data-act="pick-combat-item" style="background:#081228;border:1px solid var(--bw-border);border-radius:6px;padding:4px 8px">
            <option value="">不使用道具</option>
            ${combatItems.map(id => `<option value="${esc(id)}" ${App.selectedCombatItem === id ? 'selected' : ''}>${esc((itemsDef[id] && itemsDef[id].名) || id)}</option>`).join('')}
          </select>
        </div>` : ''}
        ${hasTransform ? `<div class="bw-row">
          <span class="bw-muted">变容姿态：</span>
          ${['均衡', '攻势', '守势'].map(mode => `<button type="button" class="bw-btn bw-btn-sm ${App.selectedTransform === mode ? 'bw-btn-gold' : 'bw-btn-ghost'}" data-act="pick-transform" data-mode="${mode}">${mode}</button>`).join('')}
        </div>` : ''}
      </div>` : ''}

      <div class="bw-px-console" role="group" aria-label="交锋指令">
        <div class="bw-px-cmd-main">
          <button type="button" class="bw-btn bw-btn-gold bw-px-cmd" data-act="combat-stance" data-stance="正面交锋">${pxIcon('swords')}<span>正面交锋</span></button>
          <button type="button" class="bw-btn bw-btn-cyan bw-px-cmd" data-act="combat-stance" data-stance="牵制试探">${pxIcon('target')}<span>牵制试探</span></button>
        </div>
        <div class="bw-px-cmd-sub">
          ${hasNp ? `<button type="button" class="bw-btn bw-btn-seal bw-px-cmd" data-act="combat-drawer" data-drawer="np" ${canNp ? '' : 'disabled'}>${pxIcon('burst')}<span>解放宝具${canNp ? '' : '（今夜禁用）'}</span></button>` : ''}
          <button type="button" class="bw-btn bw-btn-seal bw-px-cmd" data-act="combat-drawer" data-drawer="seal" ${m.commandSeals > 0 ? '' : 'disabled'}>${pxIcon('seal')}<span>发动令咒 (${m.commandSeals})</span></button>
          ${methodStates.length ? `<button type="button" class="bw-btn bw-px-cmd" data-act="combat-drawer" data-drawer="method">${pxIcon('orb')}<span>御主出手</span></button>` : ''}
          <button type="button" class="bw-btn bw-btn-ghost bw-px-cmd" data-act="combat-stance" data-stance="撤退" ${canRetreat ? '' : 'disabled'}>${pxIcon('back')}<span>撤退${!canRetreat ? '（不可）' : ''}</span></button>
        </div>
      </div>

      ${subDrawer}

      <div class="bw-divider"></div>
      <div class="bw-log-list" style="max-height:260px">
        ${combatLogs.map(renderLogItem).join('')}
      </div>
    </section>`;
  }

  // ==================== 渲染器：敌方六组情报 / 日志 / 人物 ====================
  function renderEnemyIntelPanel(st) {
    const w = st.war;
    const enemies = (w && w.enemies) || [];
    const cards = enemies.map(e => {
      const disp = getEnemyDisplay(e);
      const isAlly = w.allyId === e.id;
      const isTargeted = App.selectedTargetId === e.id;
      const lvNames = ['0 未知', '1 照面', '2 战法', '3 真名'];
      const mechs = disp.showFull
        ? (e.servant.机制 || [])
        : (disp.showMechanisms ? (e.servant.机制 || []).slice(0, 2) : []);

      return `<article class="bw-enemy-card${isAlly ? ' ally' : ''}${isTargeted ? ' targeted' : ''}${e.alive ? '' : ' fallen'}">
        <div class="bw-svt-head">
          ${renderServantAvatar(e.servant, { size: 'sm', hidden: !disp.showPortrait, showClass: disp.showClass })}
          <div class="bw-svt-info">
            <div class="bw-between">
              <div class="bw-svt-name">${disp.showClass ? enemyCode(e) + ' · ' : ''}${esc(disp.servantName)}</div>
              <span class="bw-badge ${e.alive ? (isAlly ? 'bw-badge-green' : 'bw-badge-amber') : ''}">${e.alive ? (isAlly ? '盟友' : '存活') : '已退场'}</span>
            </div>
            <div class="bw-muted">御主：${esc(disp.masterLabel)}${e.fromCharRole && e.fromCharRole !== '无' && disp.intelLv >= 1 ? `（此世${esc(e.fromCharRole)}）` : ''}</div>
          </div>
        </div>

        <div class="bw-bar-row">
          <div class="bw-bar-head"><span>情报等级：${lvNames[disp.intelLv]}</span><span class="bw-num">${e.intelToEnemy} / 100</span></div>
          <div class="bw-bar-track"><div class="bw-bar-fill mana" style="width:${clamp(e.intelToEnemy, 0, 100)}%"></div></div>
        </div>

        <div class="bw-row">
          ${disp.showClass ? `<span class="bw-badge bw-badge-gold">${esc(disp.servantClass)}</span>` : ''}
          ${disp.showFull ? `<span class="bw-badge">强度 ${esc(e.servant.强度)}</span>` : ''}
          ${e.watched ? '<span class="bw-badge bw-badge-cyan">使魔监视中</span>' : ''}
          ${!e.metByPlayer && disp.intelLv >= 1 ? '<span class="bw-badge" title="没跟这一组直接打过交道：传闻和灵脉漏出的消息，最多让你认出对方的样子">未曾交手</span>' : ''}
          ${w.moonRule === '悬赏某组' && w.moonBountyEnemyId === e.id ? '<span class="bw-badge bw-badge-violet">月下悬赏</span>' : ''}
          ${w.moonRule === '指定两组强制休战' && w.moonTruceEnemyId === e.id ? '<span class="bw-badge bw-badge-violet">强制休战</span>' : ''}
          ${e.alive && (e.grudge || 0) > 0 ? `<span class="bw-badge bw-badge-seal">${['', '记恨你', '恨你入骨', '不共戴天'][Math.min(3, e.grudge)]}</span>` : ''}
          ${e.alive && e.masterDead ? '<span class="bw-badge">御主已死</span>' : (e.alive && (e.woundedUntilDay || 0) >= w.day ? '<span class="bw-badge bw-badge-amber">御主重伤</span>' : '')}
        </div>

        ${disp.showMechanisms ? `<div class="bw-muted">据点：${esc(e.baseLocation)} · 路线：${esc(e.route)}</div>` : ''}
        ${mechs.length ? `<div class="bw-muted">机制：${mechs.map(x => disp.showFull
          ? `<span title="${esc(mechDesc(x))}" style="text-decoration:underline dotted;cursor:help">${esc(x.键)}${x.级 ? ` ${x.级}` : ''}</span>`
          : esc(x.键)).join('、')}${!disp.showFull && (e.servant.机制 || []).length > 2 ? '…' : ''}</div>` : ''}
        ${disp.showFull ? `<div class="bw-muted">宝具：${(e.servant.宝具 || []).map(np => esc(np.名)).join(' / ')}</div>` : ''}
        ${disp.showFull && (e.servant.弱点 || []).length ? `<div class="bw-muted" style="color:var(--bw-gold)">弱点：${e.servant.弱点.map(wk => `${esc(wk.键)}${wk.参数 ? `(${esc(wk.参数)})` : ''}`).join('、')}</div>` : ''}

        ${e.alive ? `<div class="bw-row" style="margin-top:auto">
          <button type="button" class="bw-btn bw-btn-sm ${isTargeted ? 'bw-btn-cyan' : 'bw-btn-ghost'}" data-act="pin-target" data-enemy-id="${esc(e.id)}">
            ${isTargeted ? '已设为优先目标' : '设为行动目标'}
          </button>
        </div>` : ''}
      </article>`;
    }).join('');

    return `<section class="bw-card">
      <h2 class="bw-card-title">敌方六组情报档案 <small>未达 3 级绝不泄露真名</small></h2>
      <div class="bw-enemy-grid">${cards}</div>
    </section>`;
  }

  function renderLogItem(l) {
    const typeLabel = {
      birth: '降生',
      life_event: '人生',
      summon: '召唤',
      servant_diff: l.slot || '从者差分',
      notice: '教会通告',
      rumor: '夜战传闻',
      watch: '千里眼',
      assassination: '暗杀',
      war_day: '白天行动',
      war_night: '夜晚行动',
      war_event: '战时事件',
      combat: '交锋',
      combat_np: '宝具解放',
      combat_method: '御主出手',
      conflict: '命令冲突',
      relation: '宿缘',
      moon_rule: '月下频道',
      storyline: '事件线',
      final_night: '终夜',
      ending: '结局',
      echo: '泡沫回响',
    }[l.type] || '记录';

    const timeTag = l.day > 0 ? `第 ${l.day} 天${l.timeOfDay ? ` · ${l.timeOfDay}` : ''}` : (l.age != null ? `${l.age} 岁` : '');
    // 从者说的话左边放表情头像（需求 12-B；旧存档里的台词没有图鉴编号，照旧不放）。
    // 宝具解放、命令冲突、宿缘相遇这类日志带 emoSlot，同样放（需求 15 第 3.3 节）
    const face = (l.type === 'servant_diff' || l.emoSlot) && l.no ? renderDiffFace(l) : '';

    const body = `<div class="bw-log-meta">
        <span><span class="bw-badge">${esc(typeLabel)}</span> ${esc(timeTag)}</span>
        ${l.deep ? (l.deepUsed
          ? '<span class="bw-badge">已深入</span>'
          : `<button type="button" class="bw-btn bw-btn-sm bw-btn-cyan" data-act="deep-scene" data-log-id="${esc(l.id)}">深入此幕</button>`) : ''}
      </div>
      <div class="bw-log-text">${rubyHtml(visibleLogText(l))}</div>`;
    return face
      ? `<div class="bw-log-item has-face type-${esc(l.type || 'misc')}">${face}<div class="bw-log-body">${body}</div></div>`
      : `<div class="bw-log-item type-${esc(l.type || 'misc')}">${body}</div>`;
  }

  // ==================== 台词表情头像（需求 12-B） ====================
  // 酒馆模式向状态栏要正文发言对话框同一套表情（__bubbleFace，泡沫里的从者取第 1 阶段的表情格）；
  // 独立模式没有酒馆的图片库，用从者头像，不直连 Atlas。拿不到表情时状态栏先退回默认脸，再不行这里留着头像，不留空白框
  const FaceCache = new Map();   // 「图鉴编号|表情」→ 图片地址；'' 表示拿不到，一直用头像
  const FacePending = new Map();
  const faceKey = (no, emo) => `${no}|${emo || '平静'}`;
  function servantByNo(no) {
    const n = Number(no);
    return ((DATA && DATA.servants) || []).find(s => Number(s.图鉴id) === n) || null;
  }
  function renderDiffFace(l) {
    const key = faceKey(l.no, l.emo);
    const got = FaceCache.get(key);
    const inner = got
      ? `<img src="${esc(got)}" alt="" referrerpolicy="no-referrer">`
      : renderServantAvatar(servantByNo(l.no) || (App.state && App.state.servant));
    return `<div class="bw-log-face" data-face="${esc(key)}" title="${esc(l.emo || '平静')}">${inner}</div>`;
  }
  function requestFace(key) {
    if (FacePending.has(key)) return FacePending.get(key);
    const [no, emo] = key.split('|');
    const { called, result } = callParentSafe('__bubbleFace', { no: Number(no), emo });
    const job = (called ? result : Promise.resolve(null))
      .then(u => (typeof u === 'string' && u ? u : ''), () => '')
      .then(u => { FaceCache.set(key, u); FacePending.delete(key); return u; });
    FacePending.set(key, job);
    return job;
  }
  // 每次渲染之后补表情：缓存里已有的渲染时就直接用了，这里只给还没问过的格子去要一次
  function hydrateFaces() {
    if (!IS_TAVERN) return;
    document.querySelectorAll('.bw-log-face[data-face]:not([data-face-asked])').forEach(box => {
      box.setAttribute('data-face-asked', '1');
      const key = box.getAttribute('data-face');
      if (FaceCache.has(key)) return;
      requestFace(key).then(url => {
        if (!url) return;
        document.querySelectorAll('.bw-log-face[data-face]').forEach(b => {
          if (b.getAttribute('data-face') === key) b.innerHTML = `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer">`;
        });
      });
    });
  }

  function renderRecentFeed(st, limit) {
    const list = st.logs.slice(-(limit || 6)).reverse();
    if (!list.length) return '';
    return `<section class="bw-card">
      <h2 class="bw-card-title">近期观测流 <small>带「深入此幕」的节点可在酒馆展开</small></h2>
      <div class="bw-log-list">${list.map(renderLogItem).join('')}</div>
    </section>`;
  }

  function renderLogsPanel(st) {
    const list = st.logs.slice().reverse();
    return `<section class="bw-card">
      <h2 class="bw-card-title">完整观测日志 <small>共 ${list.length} 条</small></h2>
      <div class="bw-log-list" style="max-height:620px">${list.map(renderLogItem).join('')}</div>
    </section>`;
  }

  function renderCharactersPanel(st) {
    const list = Object.values(st.characters || {});
    return `<section class="bw-card">
      <h2 class="bw-card-title">此世人物关系 <small>${list.length} 人</small></h2>
      ${list.length ? `<div class="bw-char-list">${list.map(ch => `<div class="bw-char-card">
        <div class="bw-between"><span class="bw-badge bw-badge-gold">${esc(ch.role)}</span><span class="bw-badge ${ch.status === '死亡' ? 'bw-badge-seal' : (ch.status === '敌方御主' ? 'bw-badge-amber' : 'bw-badge-green')}">${esc(ch.status)}</span></div>
        <strong>${esc(ch.name)}</strong>
        <div class="bw-muted">好感：${ch.affinity}</div>
      </div>`).join('')}</div>` : '<p class="bw-muted">此世尚无记录在册的人物。</p>'}
    </section>`;
  }

  // ==================== 渲染器：终局抉择与醒来结算页 ====================
  function renderEndingChoice(st) {
    const ev = st.currentEvent || {};
    const choices = ev.choices || [];
    const wishes = ev.wishes || [];
    const isCorrupted = ev.grailState === '污染';
    const svt = st.servant;
    if (!App.selectedWishId && wishes[0]) App.selectedWishId = wishes[0].id;

    return `<section class="bw-card ${isCorrupted ? 'bw-card-seal' : 'bw-card-gold'}">
      <h2 class="bw-card-title">终局抉择 · 圣杯降临 <small>${isCorrupted ? '圣杯已被黑泥污染' : '圣杯纯净'}</small></h2>
      ${App.turnReport ? `<div class="bw-coda">${turnStrip(App.turnReport)}</div>` : ''}
      <div class="bw-px-endstage compact tone-${isCorrupted ? 'seal' : 'gold'}">
        <span class="bw-px-twinkle" aria-hidden="true"></span>
        ${pxMotes('end')}
        <div class="bw-px-end-art" aria-hidden="true">${pxArt('grail', isCorrupted ? 'corrupt' : '')}</div>
      </div>
      <p class="bw-prose">硝烟散尽，黄金之杯（${isCorrupted ? '翻涌着漆黑泥流' : '流淌着澄澈光辉'}）悬于你面前。做出最终的决断吧。</p>

      ${choices.includes('夺杯许愿') ? `<div style="margin:12px 0;padding:12px;border-radius:9px;background:rgba(6,13,30,0.78);border:1px solid var(--bw-border-strong)">
        <div class="bw-muted" style="margin-bottom:8px">选择你的愿望（夺杯许愿时生效）：</div>
        <div class="bw-col">
          ${wishes.map(wi => `<label class="bw-option-btn" style="flex-direction:row;align-items:center;gap:10px;border-color:${App.selectedWishId === wi.id ? 'var(--bw-gold)' : 'var(--bw-border)'}">
            <input type="radio" name="ending-wish" value="${esc(wi.id)}" data-act="pick-wish" ${App.selectedWishId === wi.id ? 'checked' : ''}>
            <span><span class="bw-option-main">${rubyHtml(wi.text)}</span><br><span class="bw-muted">类型：${esc(wi.type)}</span></span>
          </label>`).join('')}
        </div>
        <button type="button" class="bw-btn bw-btn-gold" style="margin-top:10px" data-act="choose-ending" data-choice="夺杯许愿">以此愿望夺杯许愿</button>
      </div>` : ''}

      <div class="bw-options">
        ${choices.includes('从者许愿') ? `<button type="button" class="bw-option-btn" data-act="choose-ending" data-choice="从者许愿">
          <span class="bw-option-main">将圣杯托付给 ${esc(svt ? svt.名 : '从者')} 许愿</span>
          <span class="bw-option-hint">从者的愿望：${rubyHtml((svt && svt.愿望) || '未曾言明的夙愿')}</span>
        </button>` : ''}

        ${choices.includes('受肉') ? `<button type="button" class="bw-option-btn" style="border-color:var(--bw-gold)" data-act="choose-ending" data-choice="受肉">
          <span class="bw-option-main" style="color:var(--bw-gold-bright)">祈愿受肉 · 与 ${esc(svt ? svt.名 : '从者')} 共度余生</span>
          <span class="bw-option-hint">让从者真正留在此世</span>
        </button>` : (!ev.servantGone ? `<div class="bw-muted" style="padding:4px 2px">受肉条件未满足：需信赖 ≥ 70（当前 ${st.war.trust}）且圣杯纯净（当前${esc(ev.grailState)}）。</div>` : '')}

        ${choices.includes('破坏圣杯') ? `<button type="button" class="bw-option-btn" style="border-color:var(--bw-cyan)" data-act="choose-ending" data-choice="破坏圣杯">
          <span class="bw-option-main" style="color:var(--bw-cyan)">破坏被污染的圣杯</span>
          <span class="bw-option-hint">拒绝扭曲的许愿，以宝具彻底粉碎黑泥</span>
        </button>` : ''}

        ${choices.includes('接纳吞没') ? `<button type="button" class="bw-option-btn" style="border-color:var(--bw-violet)" data-act="choose-ending" data-choice="接纳吞没">
          <span class="bw-option-main" style="color:var(--bw-violet)">张开双臂，接纳深渊吞没</span>
          <span class="bw-option-hint">禁忌已深入骨髓，不再抗拒门后的存在</span>
        </button>` : ''}

        ${choices.includes('放弃圣杯') ? `<button type="button" class="bw-option-btn" data-act="choose-ending" data-choice="放弃圣杯">
          <span class="bw-option-main">放弃圣杯，转身离开</span>
          <span class="bw-option-hint">不向圣杯索取任何事物，独自走回尘世</span>
        </button>` : ''}
      </div>
    </section>`;
  }

  // 从这一次实际发生的事情中选片段，不另写结局，不额外调用酒馆。
  function renderLifeMemories(st) {
    const moments = st.logs.filter(l => l.type === 'life_event' && l.title && l.age != null);
    const childhood = moments.find(l => l.age <= 12);
    const turning = moments.find(l => l.age > 12 && l.deep) || moments.find(l => l.age > 12);
    const lastVoice = st.logs.slice().reverse().find(l => l.type === 'servant_diff' && /^(共度·|信赖·|终夜之前|宿缘)/.test(l.slot))
      || st.logs.find(l => l.type === 'summon' && l.deep);
    const picks = [childhood, turning, lastVoice].filter(Boolean);
    if (!picks.length) return '';
    return `<section class="bw-rewind">
      <h2 class="bw-px-section-head">此世回望</h2>
      <div class="bw-reel">${picks.map((l, i) => {
        const voice = l === lastVoice;
        const when = voice ? `第 ${l.day || 1} 天` : `${l.age} 岁`;
        const title = voice ? (st.servant?.显示名 || st.servant?.名 || '从者') : l.title;
        return `<details style="--i:${i}">
          <summary>${pxIcon(voice ? 'heart' : i ? 'book' : 'star')}<span>${esc(when)}</span> ${rubyHtml(title)}</summary>
          <div>${rubyHtml(voice ? l.text : [l.choice, l.result].filter(Boolean).join('　') || l.body)}</div>
        </details>`;
      }).join('')}</div>
    </section>`;
  }

  function renderEndedScreen(st) {
    const end = st.ending || { type: '中断', epitaph: '' };
    const endLog = st.logs.slice().reverse().find(l => l.type === 'ending');
    const isAbandoned = end.type === '中断';
    const [tone, art] = END_SCENE[end.type] || END_SCENE.中断;
    // 开场演出（物件浮现、印章落下、成就弹出）只播一次：切保密开关等重画不重播。只看界面，不进存档
    const fxKey = `${st.id}|${end.type}`;
    const intro = App.endFxMemo !== fxKey;
    App.endFxMemo = fxKey;

    return `<div class="bw-col bw-px-ending${intro ? ' intro' : ''}" style="gap:14px">
      <div class="bw-px-endstage tone-${tone}">
        <span class="bw-px-twinkle" aria-hidden="true"></span>
        <div class="bw-last-city" aria-hidden="true">${pixelCity(st.city?.名, false)}</div>
        ${tone === 'grey' ? '' : pxMotes('end')}
        <div class="bw-px-end-art" aria-hidden="true">${endArt(art)}</div>
        <div class="bw-px-end-title">
          <span class="bw-px-end-kicker">第 ${st.lifeNumber} 世 · 终幕</span>
          <span class="bw-px-end-stamp">${esc(end.type)}</span>
          ${end.isStorylineEnding ? `<span class="bw-badge bw-badge-violet">${esc(st.war && st.war.storyline)}结局</span>` : ''}
        </div>
      </div>

      <section class="bw-card ${end.isWin ? 'bw-card-gold' : (isAbandoned ? '' : 'bw-card-seal')}">
        ${App.turnReport ? `<div class="bw-coda">${turnStrip(App.turnReport)}</div>` : ''}
        ${endLog && endLog.deep && !endLog.deepUsed ? `<div class="bw-row" style="justify-content:flex-end;margin-bottom:8px"><button type="button" class="bw-btn bw-btn-sm bw-btn-cyan bw-px-ibtn" data-act="deep-scene" data-log-id="${esc(endLog.id)}">${pxIcon('chat')}<span>深入终幕</span></button></div>` : ''}

        ${end.text ? `<div class="bw-prose">${rubyHtml(end.text)}</div>` : '<p class="bw-muted">这一世在抵达终点之前便已中断，泡沫提前散去，不计入奖励与前世之缘。</p>'}

        ${end.wishText ? `<div class="bw-chant bw-px-dialog" style="margin-top:14px"><div style="font-size:12px;color:var(--bw-gold);margin-bottom:4px">愿望：${rubyHtml(end.wishText)}</div><div>${rubyHtml(end.wishOutcome || '')}</div></div>` : ''}

        ${(end.epilogues && end.epilogues.length) ? `<div class="bw-col" style="margin-top:14px">
          <strong class="bw-px-section-head">后日谈</strong>
          ${end.epilogues.map(ep => `<div class="bw-px-page">
            <span class="bw-badge bw-badge-cyan" style="margin-bottom:5px">${esc(ep.period)}</span>
            <div class="bw-prose" style="font-size:13.5px">${rubyHtml(ep.text)}</div>
          </div>`).join('')}
        </div>` : ''}
      </section>

      ${isAbandoned ? '' : renderLifeMemories(st)}
      <div class="bw-px-tomb-wrap">
        <section class="bw-epitaph-card bw-px-tomb">
          <div class="bw-px-tomb-plate">观测墓志铭 · 第 ${st.lifeNumber} 世</div>
          <div class="bw-epitaph-quote">「${rubyHtml(end.epitaph || '')}」</div>
          <div class="bw-muted">
            ${esc(st.master.name)}（${esc(st.city ? st.city.名 : '')} · ${esc(st.master.origin)} / ${esc(routeLabel(st.master, ''))}）
            ${st.servant ? ` · 契约从者：${esc(st.servant.职阶)} ${esc(st.servant.名)}` : ''}
            ${st.war ? ` · 历经 ${st.war.day} 天` : ''}
          </div>
          ${st.servant && !isAbandoned && POOL_GRADE[end.type] ? `<div class="bw-muted" style="margin-top:6px">回到赫利俄斯后，${esc(st.servant.名)}若尚未契约，会以「${POOL_GRADE[end.type]}」进入灵基召唤池${POOL_GRADE[end.type] === '凯旋' ? '（UP）' : ''}。</div>` : ''}
        </section>
      </div>

      ${App.newlyUnlockedAch.length ? `<section class="bw-card bw-card-gold">
        <h2 class="bw-card-title">本世新达成泡沫成就 <small>合计 +${App.newlyUnlockedAch.reduce((s, a) => s + (a.石 || 0), 0)} 圣晶石</small></h2>
        <div class="bw-ach-grid">
          ${App.newlyUnlockedAch.map((a, i) => `<div class="bw-ach-card unlocked" style="--i:${i}">
            <span class="bw-px-medal" aria-hidden="true">${pxIcon('medal')}</span>
            <div class="bw-ach-body">
              <div class="bw-between"><strong style="color:var(--bw-gold-bright)">${esc(a.名)}</strong><span class="bw-badge bw-badge-gold">+${a.石 || 0} 石</span></div>
              <div class="bw-muted">${esc(a.述)}</div>
            </div>
          </div>`).join('')}
        </div>
      </section>` : ''}

      <section class="bw-card">
        <div class="bw-between">
          <label class="bw-switch">
            <input type="checkbox" data-act="toggle-secret" data-life-id="${esc(st.id)}" ${st.secretMode ? 'checked' : ''}>
            <span>保密本世记录（不向赫利俄斯住户公开细节）</span>
          </label>
          <div class="bw-row">
            <button type="button" class="bw-btn bw-btn-cyan bw-px-ibtn" data-act="watch-replay">${pxIcon('eye')}<span>把观测记录发给大家（看录像）</span></button>
            <button type="button" class="bw-btn bw-btn-gold bw-px-ibtn" data-act="go-lobby">${pxIcon('bubble')}<span>返回大厅 · 开启下一世</span></button>
            ${IS_TAVERN ? `<button type="button" class="bw-btn bw-btn-ghost bw-px-ibtn" data-act="close-host">${pxIcon('back')}<span>醒来（返回赫利俄斯）</span></button>` : ''}
          </div>
        </div>
      </section>
    </div>`;
  }

  // ==================== 渲染器：游戏中总容器 ====================
  function renderPlayScreen() {
    const st = App.state;
    if (!st) {
      App.screen = 'lobby';
      return renderLobby();
    }

    if (st.step === 'ended') {
      return renderEndedScreen(st);
    }

    let mainHtml = '';
    if (App.subScreen === 'birth_reveal') {
      mainHtml = renderBirthReveal(st);
    } else if (App.subScreen === 'summon_reveal') {
      mainHtml = renderSummonReveal(st);
    } else if (st.phase === 'war') {
      mainHtml = renderWarMain(st);
    } else if (st.step === 'ending_choice') {
      mainHtml = renderEndingChoice(st);
    } else if (App.pendingFeedback) {
      mainHtml = renderPendingFeedback();
    } else if (st.step === 'life_policy') {
      mainHtml = renderLifePolicy(st);
    } else if (st.step === 'life_milestone_pick') {
      mainHtml = renderMilestonePick(st);
    } else if (st.step === 'summon_ritual') {
      mainHtml = renderSummonRitual(st);
    } else if (st.step === 'life_event' || st.step === 'seal_appear') {
      mainHtml = renderEventCard(st);
    } else {
      mainHtml = `<section class="bw-card"><p class="bw-muted">未知阶段：${esc(st.step)}</p></section>`;
    }

    const fight = st.step === 'combat' && !App.pendingFeedback && App.warViewTab === 'action';
    const sky = !st.war ? lifeSky(st) : '';
    return `${fight || App.subScreen ? '' : renderMobileHud(st)}
      <div class="bw-shell">
        ${renderSidebar(st)}
        <main class="bw-main${fight ? ' bw-fighting' : ''}">${sky}${mainHtml}</main>
      </div>`;
  }

  // ==================== 渲染器：弹窗 ====================
  // 焦点：打开时移进弹窗并记下是哪个按钮打开的，Tab 只在弹窗里转，关闭（Esc / 按钮 / 点背景）后回到那个按钮（整页重画过就按 data-act 找回）
  let modalShown = false;
  let modalReturn = null;
  let lastTrigger = null;
  function focusMark(el) {
    if (!el || el === document.body || !el.dataset) return null;
    return { el, id: el.id || '', act: el.dataset.act || '', logId: el.dataset.logId || '', lifeId: el.dataset.lifeId || '' };
  }
  function restoreFocus(mark) {
    if (!mark) return;
    let el = mark.el && mark.el.isConnected ? mark.el : null;
    if (!el && mark.id) el = document.getElementById(mark.id);
    if (!el && mark.act) {
      el = Array.from(document.querySelectorAll('[data-act]')).find(x => x.dataset.act === mark.act
        && (x.dataset.logId || '') === mark.logId && (x.dataset.lifeId || '') === mark.lifeId) || null;
    }
    if (el && typeof el.focus === 'function') { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
  }
  function modalFocusables() {
    const box = document.querySelector('#bubble-modal-root .bw-modal');
    if (!box) return [];
    return Array.from(box.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'))
      .filter(el => el.offsetParent !== null);
  }
  function renderModal() {
    const root = document.getElementById('bubble-modal-root');
    if (!root) return;
    const m = App.modal;
    if (!m) {
      root.innerHTML = '';
      if (modalShown) {
        modalShown = false;
        const back = modalReturn;
        modalReturn = null;
        restoreFocus(back);
      }
      return;
    }

    let content = '';
    if (m.type === 'life_menu') {
      const war = App.state?.phase === 'war' && !App.subScreen;
      content = `<h3 class="bw-card-title">此世菜单</h3>
        <button type="button" class="bw-btn bw-btn-gold" data-act="close-modal">继续此世</button>
        <label class="bw-switch"><input type="checkbox" data-act="set-motion" ${App.settings.reduceMotion ? 'checked' : ''}>减弱界面过渡动效</label>
        ${war ? `<div class="bw-menu-grid">${[['action', '返回行动'], ['intel', '敌方情报'], ['log', '观测日志'], ['chars', '此世人物']].map(([id, name]) =>
          `<button type="button" class="bw-btn" data-act="war-tab" data-tab="${id}">${name}</button>`).join('')}</div>` : ''}
        <button type="button" class="bw-btn" data-act="go-lobby">保存并返回大厅</button>
        ${IS_TAVERN ? '<button type="button" class="bw-btn bw-btn-cyan" data-act="close-host">返回赫利俄斯</button>' : ''}
        <button type="button" class="bw-btn bw-btn-danger-ghost" data-act="open-abandon">放弃此世</button>`;
    } else if (m.type === 'abandon_confirm') {
      content = `<h3 class="bw-card-title" style="margin:0">确认放弃当前一世？</h3>
        <p class="bw-sub" style="margin:0">放弃后本世将以「中断」记入前世录（世数照常增加），不会获得每日首局圣晶石或泡沫成就，本世从者也不会进入灵基召唤池或增加前世之缘。</p>
        <div class="bw-row" style="justify-content:flex-end">
          <button type="button" class="bw-btn bw-btn-ghost" data-act="close-modal">取消</button>
          <button type="button" class="bw-btn bw-btn-seal" data-act="confirm-abandon">确定放弃此世</button>
        </div>`;
    } else if (m.type === 'deep_preview') {
      const brief = m.brief;
      content = `<h3 class="bw-card-title" style="margin:0">深入此幕 · 简报预览 <small>独立模式</small></h3>
        <p class="bw-muted" style="margin:0">在酒馆内点击「深入此幕」会自动切换至泡沫阶段并填入输入框；在独立试玩模式下，你可以在此复制简报或模拟返回回响。</p>
        <textarea rows="9" readonly id="bw-brief-text">${esc(brief.text)}</textarea>
        <details class="bw-details">
          <summary>查看世界书隐藏信息（剧透预警：酒馆内由 EJS 读取，不放入输入框）</summary>
          <pre style="margin-top:6px">${esc(JSON.stringify(brief.meta, null, 2))}</pre>
        </details>
        <div class="bw-row" style="justify-content:space-between">
          <button type="button" class="bw-btn bw-btn-cyan" data-act="copy-text" data-target="bw-brief-text">复制简报</button>
          <div class="bw-row">
            ${IS_TAVERN ? '' : `<button type="button" class="bw-btn bw-btn-gold" data-act="sim-echo" data-log-id="${esc(m.logId)}">模拟返回回响 (+2 信赖)</button>`}
            <button type="button" class="bw-btn bw-btn-ghost" data-act="close-modal">关闭</button>
          </div>
        </div>`;
    } else if (m.type === 'replay_preview') {
      content = `<h3 class="bw-card-title" style="margin:0">观测记录（看录像） <small>独立模式</small></h3>
        <p class="bw-muted" style="margin:0">在酒馆内点击「把观测记录发给大家」会自动把下方文本填入输入框供大家围观吐槽。</p>
        <textarea rows="8" readonly id="bw-replay-text">${esc(m.text)}</textarea>
        <div class="bw-row" style="justify-content:flex-end">
          <button type="button" class="bw-btn bw-btn-cyan" data-act="copy-text" data-target="bw-replay-text">复制观测记录</button>
          <button type="button" class="bw-btn bw-btn-ghost" data-act="close-modal">关闭</button>
        </div>`;
    } else if (m.type === 'export_json') {
      content = `<h3 class="bw-card-title" style="margin:0">导出独立存档 JSON</h3>
        <textarea rows="10" readonly id="bw-export-text">${esc(m.json)}</textarea>
        <div class="bw-row" style="justify-content:flex-end">
          <button type="button" class="bw-btn bw-btn-cyan" data-act="copy-text" data-target="bw-export-text">复制 JSON</button>
          <button type="button" class="bw-btn bw-btn-ghost" data-act="close-modal">关闭</button>
        </div>`;
    }

    root.innerHTML = `<div class="bw-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="bw-modal-title" data-act="backdrop-close">
      <div class="bw-modal" tabindex="-1">${content.replace('<h3 class="bw-card-title"', '<h3 id="bw-modal-title" class="bw-card-title"')}</div>
    </div>`;
    if (!modalShown) {
      modalShown = true;
      modalReturn = lastTrigger || focusMark(document.activeElement);
      lastTrigger = null;
      const first = modalFocusables()[0] || root.querySelector('.bw-modal');
      if (first) { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }
    }
  }

  // ==================== 总渲染 ====================
  function render() {
    const appEl = document.getElementById('bubble-app');
    if (!appEl) return;
    if (!DATA || !Core) {
      appEl.innerHTML = `<div class="bw-boot"><div class="bw-boot-title">数据未就绪</div><div class="bw-boot-sub">未检测到 BUBBLE_DATA 或 BubbleCore，请确认 data.js 与 core.js 已正确加载（网络不稳时可关闭后重试）。</div>${IS_TAVERN ? '<button type="button" class="bw-btn bw-btn-gold" data-act="close-host" style="margin-top:14px">关闭并返回酒馆</button>' : ''}</div>`;
      return;
    }
    const st = App.screen === 'play' ? App.state : null;
    const fb = App.pendingFeedback;
    if (st && !fb) App.feedbackTime = sceneTime(st);
    const key = !st ? 'lobby-' + App.lobbyTab : [st.id, App.subScreen, App.warViewTab,
      st.step, st.logs.length, fb ? 'fb' + fb.page : 'play'].join('|');
    const changed = key !== App.viewKey;
    App.viewKey = key;
    if (changed) App.mobileSidebarOpen = false;
    const sideScroll = appEl.querySelector('.bw-sidebar')?.scrollTop || 0;
    const content = st ? renderPlayScreen() : renderLobby();
    appEl.innerHTML = `${renderTopbar()}${content}`;
    if (changed) appEl.querySelector('.bw-main')?.classList.add('bw-enter');
    const sidebar = appEl.querySelector('.bw-sidebar');
    if (sidebar && !changed) sidebar.scrollTop = sideScroll;
    renderModal();
    hydrateFaces();
    // 切场不继承上一个长页面的阅读位置。购物、挑选仪式姿态、展开详情留在原处。
    if (changed) window.scrollTo(0, 0);
    if (fb && (fb.scroll || changed) && App.warViewTab === 'action') {
      fb.scroll = false;
      scrollIntoViewIfNeeded(appEl.querySelector('.bw-feedback-card'));
    } else if (App.combatDrawer || App.selectedShopItem === '__open__') {
      scrollIntoViewIfNeeded(appEl.querySelector('.bw-main .bw-subdrawer'));
    }
  }

  // 短屏只在完整内容放不下时对准结果或展开项。
  function scrollIntoViewIfNeeded(el) {
    if (!el || typeof window === 'undefined') return;
    const bar = document.querySelector('.bw-topbar');
    const offset = (bar ? bar.getBoundingClientRect().height : 0) + 8;
    const { top, bottom } = el.getBoundingClientRect();
    if (top >= offset && bottom <= window.innerHeight) return;
    window.scrollTo(0, Math.max(0, window.scrollY + top - offset));
  }

  // ==================== 统一事件委派 ====================
  function copyTextFromId(elId) {
    const el = document.getElementById(elId);
    if (!el) return;
    const text = el.value || el.textContent || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('已复制到剪贴板')).catch(() => {
        el.select();
        showToast('请手动按 Ctrl+C 复制');
      });
    } else {
      el.select();
      showToast('已选中文本，请按 Ctrl+C 复制');
    }
  }

  function handleClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (!btn.closest('#bubble-modal-root')) lastTrigger = focusMark(btn);

    if (act === 'backdrop-close') {
      if (e.target === btn) { App.modal = null; renderModal(); }
      return;
    }
    if (act === 'close-modal') { App.modal = null; renderModal(); return; }
    if (act === 'life-menu') { App.modal = { type: 'life_menu' }; renderModal(); return; }
    if (App.modal?.type === 'life_menu' && btn.tagName === 'BUTTON') { App.modal = null; renderModal(); }
    if (act === 'copy-text') { copyTextFromId(btn.dataset.target); return; }

    if (act === 'lobby-tab') {
      App.lobbyTab = btn.dataset.tab || 'start';
      render();
      return;
    }
    if (act === 'go-lobby') {
      syncActiveSave(false);
      App.turnReport = null;
      App.screen = 'lobby';
      App.lobbyTab = 'start';
      updateCollapseVisual();
      render();
      return;
    }
    if (act === 'close-host') {
      if (DATA && Core) syncActiveSave(true);
      if (!Bridge.closeOverlay()) showToast('当前为独立模式，无宿主窗口可关闭');
      return;
    }
    if (act === 'start-life') { startNewLife(); return; }
    if (act === 'continue-life') { continueCurrentLife(); return; }
    if (act === 'open-abandon') { App.modal = { type: 'abandon_confirm' }; renderModal(); return; }
    if (act === 'confirm-abandon') { confirmAbandonLife(); return; }

    if (act === 'finish-birth') { App.subScreen = null; render(); return; }
    if (act === 'finish-summon-reveal') { App.subScreen = null; render(); return; }
    if (act === 'toggle-mobile-sidebar') {
      App.mobileSidebarOpen = !App.mobileSidebarOpen;
      render();
      window.scrollTo(0, 0);
      return;
    }

    if (act === 'toggle-policy') {
      const p = btn.dataset.policy;
      const idx = App.selectedPolicies.indexOf(p);
      if (idx >= 0) App.selectedPolicies.splice(idx, 1);
      else if (App.selectedPolicies.length < 2) App.selectedPolicies.push(p);
      else { App.selectedPolicies.shift(); App.selectedPolicies.push(p); }
      render();
      return;
    }
    if (act === 'confirm-policies') { confirmPolicies(); return; }
    if (act === 'pick-option') { pickEventOption(Number(btn.dataset.idx || 0)); return; }
    if (act === 'dismiss-feedback') { App.pendingFeedback = null; render(); return; }
    // 结果卡翻页：翻完把焦点放回下一个翻页键（键盘连按 Enter 就能一路看下去）
    if (act === 'feedback-prev' && App.pendingFeedback) {
      App.pendingFeedback.page = Math.max(0, App.pendingFeedback.page - 1);
      render();
      return;
    }
    if (act === 'feedback-next' || act === 'feedback-last') {
      if (App.pendingFeedback) App.pendingFeedback.page = act === 'feedback-last'
        ? feedbackPages(App.pendingFeedback).length - 1 : (App.pendingFeedback.page || 0) + 1;
      render();
      const nav = document.querySelector('.bw-feedback-card [data-act="feedback-next"], .bw-feedback-card [data-act="dismiss-feedback"]');
      if (nav) { try { nav.focus({ preventScroll: true }); } catch (_) { nav.focus(); } }
      return;
    }
    if (act === 'pick-milestone') { pickMilestoneRoute(btn.dataset.route); return; }

    if (act === 'pick-relic') { App.selectedRelicId = btn.dataset.relicId || ''; render(); return; }
    if (act === 'do-summon') { executeSummon(); return; }

    if (act === 'war-tab') { App.warViewTab = btn.dataset.tab || 'action'; App.mobileSidebarOpen = false; render(); return; }
    if (act === 'prep-base' || act === 'prep-gear' || act === 'prep-item') {
      const c = App.prepChoice = App.prepChoice || {};
      if (act === 'prep-base') c.base = btn.dataset.kind;
      else if (act === 'prep-gear') c.gear = btn.dataset.tier;
      else { const id = btn.dataset.itemId; c.items = (c.items || []).includes(id) ? c.items.filter(x => x !== id) : [...(c.items || []), id]; }
      render();
      return;
    }
    if (act === 'prep-confirm') { confirmWarPrep(); return; }
    if (act === 'open-shop') { App.selectedShopItem = '__open__'; render(); return; }
    if (act === 'close-shop') { App.selectedShopItem = ''; render(); scrollIntoViewIfNeeded(document.querySelector('[data-act="open-shop"]')); return; }
    if (act === 'buy-item') { App.selectedShopItem = btn.dataset.itemId || ''; runDayAction('准备'); return; }
    if (act === 'day-action') { runDayAction(btn.dataset.action); return; }
    if (act === 'night-action') { runNightAction(btn.dataset.action); return; }
    if (act === 'conflict-resolve') { resolveConflict(btn.dataset.decision); return; }
    if (act === 'pin-target') {
      const eid = btn.dataset.enemyId || '';
      App.selectedTargetId = App.selectedTargetId === eid ? '' : eid;
      App.warViewTab = 'action';
      render();
      showToast(App.selectedTargetId ? '已设为优先行动目标' : '已恢复自动推荐目标');
      return;
    }

    if (act === 'combat-drawer') {
      const dr = btn.dataset.drawer || '';
      App.combatDrawer = App.combatDrawer === dr ? null : (dr || null);
      render();
      if (!App.combatDrawer) scrollIntoViewIfNeeded(document.querySelector('.bw-px-console'));
      return;
    }
    if (act === 'combat-stance') { runCombatStance({ stance: btn.dataset.stance }); return; }
    if (act === 'combat-np') { runCombatStance({ stance: '解放宝具', npIndex: Number(btn.dataset.npIdx || 0) }); return; }
    if (act === 'combat-seal') { runCombatStance({ stance: '令咒', sealUse: btn.dataset.sealUse }); return; }
    if (act === 'combat-method') { runCombatStance({ stance: '御主出手', method: btn.dataset.method }); return; }
    if (act === 'pick-transform') { App.selectedTransform = btn.dataset.mode || '均衡'; render(); return; }

    if (act === 'servant-fallen-bystander') { pickServantFallenChoice(); return; }
    if (act === 'choose-ending') { pickEndingChoice(btn.dataset.choice); return; }

    if (act === 'deep-scene') { triggerDeepScene(btn.dataset.logId); return; }
    if (act === 'watch-replay') { triggerWatchReplay(); return; }
    if (act === 'sim-echo') {
      if (IS_TAVERN) return; // 酒馆里回响只能由深入场景带回
      const logId = btn.dataset.logId;
      if (App.state) {
        const logObj = App.state.logs.find(l => l.id === logId);
        if (logObj) logObj.deepUsed = true;
        if (App.state.war) {
          Core.applySceneEcho(App.state, { 信赖: 2, 印象: '那一幕之后，彼此的呼吸似乎更合拍了。' }, DATA);
        }
        syncActiveSave(true);
      }
      App.modal = null;
      render();
      showToast('已模拟收纳泡沫回响并标记本节点已深入');
      return;
    }

    if (act === 'export-standalone') {
      App.modal = { type: 'export_json', json: JSON.stringify(App.store, null, 2) };
      renderModal();
      return;
    }
    if (act === 'clear-standalone') {
      if (!IS_TAVERN) {
        App.store = emptyStore();
        App.state = null;
        App.screen = 'lobby';
        try { localStorage.removeItem(STORAGE_STANDALONE); } catch (_) { /* ignore */ }
        render();
        showToast('已清空本地独立存档');
      }
      return;
    }
  }

  function handleChange(e) {
    const el = e.target;
    if (!el) return;
    if (el.dataset.draft) {
      const k = el.dataset.draft;
      if (k === 'storyMode') {
        if (el.value === 'off') { App.newGameDraft.allowStorylines = false; App.newGameDraft.forceStoryline = ''; }
        else if (el.value === 'auto') { App.newGameDraft.allowStorylines = true; App.newGameDraft.forceStoryline = ''; }
        else { App.newGameDraft.allowStorylines = true; App.newGameDraft.forceStoryline = el.value; }
      } else {
        App.newGameDraft[k] = el.value;
      }
      return;
    }
    const act = el.dataset.act;
    if (act === 'pick-ritual-opt') { App.selectedRitualOpt = Number(el.value || 0); render(); return; }
    if (act === 'pick-target') { App.selectedTargetId = el.value || ''; return; }
    if (act === 'toggle-cloak') { App.useCloakTonight = !!el.checked; return; }
    if (act === 'toggle-spend') { App.spendToday = !!el.checked; render(); return; }
    if (act === 'pick-combat-item') { App.selectedCombatItem = el.value || ''; return; }
    if (act === 'pick-wish') { App.selectedWishId = el.value || ''; render(); return; }
    if (act === 'toggle-secret') { toggleSecretForLife(el.dataset.lifeId, !!el.checked); return; }
    if (act === 'toggle-forced-supply' && App.state) { Core.setForcedSupply(App.state, !!el.checked); syncActiveSave(false); render(); return; }
    if (act === 'set-density') {
      App.settings.density = el.value || 'normal';
      saveSettings(App.settings);
      applySettingsToBody(App.settings);
      return;
    }
    if (act === 'set-motion') {
      App.settings.reduceMotion = !!el.checked;
      saveSettings(App.settings);
      applySettingsToBody(App.settings);
      return;
    }
  }

  function handleKeydown(e) {
    if (!App.modal) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      App.modal = null;
      renderModal();
      return;
    }
    if (e.key === 'Tab') {
      const list = modalFocusables();
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0];
      const last = list[list.length - 1];
      const cur = document.activeElement;
      const inside = !!(cur && cur.closest && cur.closest('#bubble-modal-root .bw-modal'));
      if (e.shiftKey && (cur === first || !inside)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (cur === last || !inside)) { e.preventDefault(); first.focus(); }
    }
  }

  // ==================== 启动挂载 ====================
  function init() {
    loadFontsNonBlocking();
    installAvatarFallbackListener();
    document.addEventListener('click', handleClick);
    document.addEventListener('change', handleChange);
    document.addEventListener('input', (e) => {
      if (e.target && e.target.dataset && (e.target.dataset.draft === 'name' || e.target.dataset.draft === 'seed')) {
        App.newGameDraft[e.target.dataset.draft] = e.target.value;
      }
    });
    document.addEventListener('keydown', handleKeydown);

    if (DATA && Core) {
      bootAndReconcile();
      global.__BUBBLE_UI_READY = true;
    } else {
      render();
    }
  }

  // 导出调试与自动化验收挂钩
  global.BubbleUI = {
    getApp: () => App,
    render,
    startNewLife,
    rubyHtml,
    buildServantAvatarMirrors,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
