require('./env'); // يقرأ .env
const {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, EmbedBuilder, Options,
  PermissionFlagsBits, ChannelType, MessageFlags, Events,
} = require('discord.js');
const fs = require('fs');
const path = require('path');

/* تقليل استهلاك الذاكرة: ما نخزّن إلا اللي يحتاجه البوت فعلاً */
const LEAN = {
  makeCache: Options.cacheWithLimits({ MessageManager: 0, GuildEmojiManager: 0, GuildStickerManager: 0, StageInstanceManager: 0, GuildScheduledEventManager: 0, GuildInviteManager: 0, GuildBanManager: 0, PresenceManager: 0, ReactionManager: 0, ReactionUserManager: 0, GuildMemberManager: { maxSize: 100, keepOverLimit: m => m.id === m.client.user?.id } }),
  sweepers: { users: { interval: 3600, filter: () => u => u.id !== u.client.user?.id } },
};

/* حفظ مؤجّل وآمن: يجمّع الكتابات (مرة كل 3 ثواني كحد أقصى) ويحفظ فوراً عند الإغلاق */
const saveLater = (() => {
  const timers = new Map(), pend = new Map();
  const flush = f => { const g = pend.get(f); if (!g) return; pend.delete(f); try { fs.writeFileSync(f + '.tmp', JSON.stringify(g())); fs.renameSync(f + '.tmp', f); } catch (e) { console.error('save failed:', e.message); } };
  process.on('exit', () => { for (const f of [...pend.keys()]) flush(f); });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
  return (f, get, ms = 3000) => { pend.set(f, get); if (!timers.has(f)) timers.set(f, setTimeout(() => { timers.delete(f); flush(f); }, ms).unref()); };
})();

/* قراءة آمنة: لو الملف تالف ننقله باسم .bad ونبدأ من جديد بدل ما يتوقف البوت */
const load = f => {
  if (!fs.existsSync(f)) return {};
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { console.error(`⚠️ ${f} تالف، تم نقله إلى ${f}.bad:`, e.message); try { fs.renameSync(f, f + '.bad'); } catch {} return {}; }
};

const DIR = __dirname;
const DB_FILE = path.join(DIR, 'levels.json');          // { "guild:user": { xp, lvl } }
const SET_FILE = path.join(DIR, 'level-settings.json'); // { guildId: { ...إعدادات } }
const db = load(DB_FILE), settings = load(SET_FILE);
const saveDb = () => saveLater(DB_FILE, () => db);
const saveSettings = () => saveLater(SET_FILE, () => settings);

const DEFAULTS = () => ({ channel: null, announce: true, min: 15, max: 25, cooldown: 60, message: '🎉 {user} وصل المستوى **{level}**', ignore: [], rewards: [] });
const cfg = gid => { const s = (settings[gid] ||= DEFAULTS()); for (const [k, v] of Object.entries(DEFAULTS())) if (s[k] === undefined) s[k] = v; return s; };

const clamp = (n, a, b) => Math.min(Math.max(n, a), b);
const need = l => 5 * l * l + 50 * l + 100;
const bar = (v, max, n = 12) => { const f = clamp(Math.round((v / max) * n), 0, n); return '█'.repeat(f) + '░'.repeat(n - f); };
const key = (g, u) => g + ':' + u;
const user = (g, u) => (db[key(g, u)] ||= { xp: 0, lvl: 0 });
const guildRows = g => Object.entries(db).filter(([k]) => k.startsWith(g + ':')).sort((a, b) => b[1].lvl - a[1].lvl || b[1].xp - a[1].xp);
const EPH = MessageFlags.Ephemeral;
const COLOR = 0x5865f2;

/* رفع المستوى (يدعم القفز لعدة مستويات) ويرجع كم مستوى ارتفع */
function addXp(u, amount) {
  u.xp += amount; let up = 0;
  while (u.xp >= need(u.lvl)) { u.xp -= need(u.lvl); u.lvl++; up++; }
  return up;
}
/* إعطاء كل رتب المكافآت المستحقة للمستوى (ما تُسحب رتب أبداً) */
async function giveRewards(member, lvl, s) {
  if (!member) return 0;
  const ids = s.rewards.filter(r => r.level <= lvl).map(r => r.role).filter(id => !member.roles.cache.has(id));
  if (!ids.length) return 0;
  try { await member.roles.add(ids, 'Level reward'); return ids.length; }
  catch (e) { console.error('تعذّر إعطاء الرتب (تأكد أن رتبة البوت أعلى منها وعنده Manage Roles):', e.message); return 0; }
}

const client = new Client({ ...LEAN, intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });
const last = new Map();
setInterval(() => { const old = Date.now() - 600000; for (const [k, t] of last) if (t < old) last.delete(k); }, 300000).unref(); /* تنظيف الذاكرة */

const adminOnly = b => b.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setDMPermission(false);
const cmds = [
  new SlashCommandBuilder().setName('rank').setDescription('مستواك أو مستوى عضو').setDMPermission(false)
    .addUserOption(o => o.setName('user').setDescription('العضو')),
  new SlashCommandBuilder().setName('top').setDescription('أعلى 10 أعضاء في السيرفر').setDMPermission(false),
  adminOnly(new SlashCommandBuilder().setName('setup').setDescription('إعدادات المستويات (بدون خيارات = عرض الإعدادات الحالية)')
    .addChannelOption(o => o.setName('channel').setDescription('روم إعلان الترقيات (الافتراضي: نفس روم الرسالة)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addBooleanOption(o => o.setName('announce').setDescription('إعلان الترقيات (تشغيل/إيقاف)'))
    .addIntegerOption(o => o.setName('xp_min').setDescription('أقل خبرة لكل رسالة (1-100)').setMinValue(1).setMaxValue(100))
    .addIntegerOption(o => o.setName('xp_max').setDescription('أعلى خبرة لكل رسالة (1-100)').setMinValue(1).setMaxValue(100))
    .addIntegerOption(o => o.setName('cooldown').setDescription('ثواني الانتظار بين كل رسالة تحسب (10-600)').setMinValue(10).setMaxValue(600))
    .addStringOption(o => o.setName('message').setDescription('رسالة الترقية، المتغيرات: {user} {level}').setMaxLength(200))
    .addChannelOption(o => o.setName('ignore_channel').setDescription('روم لا يعطي خبرة (اختره مرة ثانية لإلغاء التجاهل)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice))),
  adminOnly(new SlashCommandBuilder().setName('levelroles').setDescription('رتب المكافآت عند الوصول لمستوى معيّن')
    .addSubcommand(s => s.setName('add').setDescription('إضافة رتبة مكافأة')
      .addIntegerOption(o => o.setName('level').setDescription('المستوى المطلوب').setRequired(true).setMinValue(1).setMaxValue(500))
      .addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('حذف رتبة مكافأة')
      .addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('عرض رتب المكافآت'))),
  adminOnly(new SlashCommandBuilder().setName('xp').setDescription('إدارة خبرة الأعضاء')
    .addSubcommand(s => s.setName('set-level').setDescription('تحديد مستوى عضو')
      .addUserOption(o => o.setName('user').setDescription('العضو').setRequired(true))
      .addIntegerOption(o => o.setName('level').setDescription('المستوى').setRequired(true).setMinValue(0).setMaxValue(500)))
    .addSubcommand(s => s.setName('reset').setDescription('تصفير خبرة عضو')
      .addUserOption(o => o.setName('user').setDescription('العضو').setRequired(true)))),
];

const ok = text => ({ embeds: [new EmbedBuilder().setColor(0x2ecc71).setDescription('✅ ' + text)], flags: EPH });
const bad = text => ({ embeds: [new EmbedBuilder().setColor(0xe74c3c).setDescription('❌ ' + text)], flags: EPH });

/* ---- كسب الخبرة من الرسائل ---- */
client.on(Events.MessageCreate, async m => {
  try {
    if (m.author.bot || !m.guild) return;
    const s = cfg(m.guild.id);
    if (s.ignore.includes(m.channelId ?? m.channel?.id)) return;
    const k = key(m.guild.id, m.author.id), now = Date.now();
    if (now - (last.get(k) || 0) < s.cooldown * 1000) return;
    last.set(k, now);
    const u = user(m.guild.id, m.author.id);
    const gain = s.min + Math.floor(Math.random() * (s.max - s.min + 1));
    const up = addXp(u, gain);
    saveDb();
    if (!up) return;
    await giveRewards(m.member, u.lvl, s);
    if (!s.announce) return;
    const ch = s.channel ? await client.channels.fetch(s.channel).catch(() => null) : m.channel;
    if (!ch || !ch.isTextBased()) return;
    const text = s.message.replaceAll('{user}', `<@${m.author.id}>`).replaceAll('{level}', String(u.lvl));
    ch.send({ content: text, allowedMentions: { users: [m.author.id] } }).catch(() => {});
  } catch (e) { console.error('messageCreate:', e.message); }
});

/* ---- الأوامر ---- */
async function onRank(i) {
  const t = i.options.getUser('user') || i.user, u = db[key(i.guildId, t.id)] || { xp: 0, lvl: 0 };
  const pos = guildRows(i.guildId).findIndex(([k]) => k === key(i.guildId, t.id)) + 1;
  const n = need(u.lvl);
  return i.reply({ embeds: [new EmbedBuilder().setColor(COLOR).setTitle(t.username)
    .setDescription(`المستوى **${u.lvl}**${pos ? ` • الترتيب **#${pos}**` : ''}\n${bar(u.xp, n)} ${u.xp}/${n}`)] });
}
async function onTop(i) {
  const rows = guildRows(i.guildId).slice(0, 10), medal = ['🥇', '🥈', '🥉'];
  return i.reply({ embeds: [new EmbedBuilder().setColor(COLOR).setTitle('🏆 المتصدرين')
    .setDescription(rows.map(([k, u], n) => `${medal[n] || `**${n + 1}.**`} <@${k.split(':')[1]}> — المستوى ${u.lvl} (${u.xp} خبرة)`).join('\n') || 'لا أحد بعد')],
  allowedMentions: { parse: [] } });
}
async function onSetup(i) {
  const s = cfg(i.guildId), o = i.options;
  const ch = o.getChannel('channel'), an = o.getBoolean('announce'), mn = o.getInteger('xp_min'), mx = o.getInteger('xp_max');
  const cd = o.getInteger('cooldown'), msg = o.getString('message'), ig = o.getChannel('ignore_channel');
  const changed = [];
  if (ch) { s.channel = ch.id; changed.push('روم الإعلان'); }
  if (an !== null && an !== undefined) { s.announce = an; changed.push('الإعلان'); }
  if (mn) { s.min = mn; changed.push('أقل خبرة'); }
  if (mx) { s.max = mx; changed.push('أعلى خبرة'); }
  if (s.min > s.max) { if (mx) s.min = s.max; else s.max = s.min; }
  if (cd) { s.cooldown = cd; changed.push('الانتظار'); }
  if (msg) { s.message = msg; changed.push('الرسالة'); }
  if (ig) { const at = s.ignore.indexOf(ig.id); if (at >= 0) s.ignore.splice(at, 1); else s.ignore.push(ig.id); changed.push('الرومات المتجاهلة'); }
  if (changed.length) saveSettings();
  const lines = [
    `📣 الإعلان: **${s.announce ? 'شغّال' : 'متوقف'}** ${s.channel ? `في <#${s.channel}>` : '(في نفس روم الرسالة)'}`,
    `✨ الخبرة لكل رسالة: **${s.min}–${s.max}** كل **${s.cooldown}** ثانية`,
    `💬 رسالة الترقية: ${s.message}`,
    `🚫 رومات بلا خبرة: ${s.ignore.length ? s.ignore.map(id => `<#${id}>`).join(' ') : 'لا يوجد'}`,
    `🎁 رتب المكافآت: **${s.rewards.length}** (استخدم /levelroles)`,
  ];
  return i.reply({ embeds: [new EmbedBuilder().setColor(COLOR).setTitle(changed.length ? '✅ تم حفظ الإعدادات' : '⚙️ إعدادات المستويات').setDescription(lines.join('\n'))], flags: EPH });
}
async function onLevelRoles(i) {
  const s = cfg(i.guildId), sub = i.options.getSubcommand();
  if (sub === 'list') {
    const rows = [...s.rewards].sort((a, b) => a.level - b.level);
    return i.reply({ embeds: [new EmbedBuilder().setColor(COLOR).setTitle('🎁 رتب المكافآت').setDescription(rows.map(r => `المستوى **${r.level}** ← <@&${r.role}>`).join('\n') || 'ما فيه رتب مكافآت بعد.')], flags: EPH, allowedMentions: { parse: [] } });
  }
  const role = i.options.getRole('role');
  if (sub === 'remove') {
    const before = s.rewards.length; s.rewards = s.rewards.filter(r => r.role !== role.id);
    if (s.rewards.length === before) return i.reply(bad('هذي الرتبة مو ضمن المكافآت.'));
    saveSettings(); return i.reply(ok(`تم حذف ${role} من المكافآت.`));
  }
  if (role.managed || role.id === i.guildId) return i.reply(bad('ما أقدر أعطي هذي الرتبة (رتبة بوت أو @everyone).'));
  const me = i.guild.members?.me;
  if (me && role.position >= me.roles.highest.position) return i.reply(bad('رتبة البوت لازم تكون أعلى من هذي الرتبة في ترتيب الرتب.'));
  if (s.rewards.length >= 25) return i.reply(bad('وصلت الحد الأقصى (25 رتبة).'));
  const level = i.options.getInteger('level');
  s.rewards = s.rewards.filter(r => r.role !== role.id); s.rewards.push({ level, role: role.id });
  saveSettings(); return i.reply(ok(`من المستوى **${level}** يحصل العضو على ${role}.`));
}
async function onXp(i) {
  const sub = i.options.getSubcommand(), t = i.options.getUser('user');
  if (t.bot) return i.reply(bad('البوتات ما تكسب خبرة.'));
  if (sub === 'reset') { delete db[key(i.guildId, t.id)]; saveDb(); return i.reply(ok(`تم تصفير خبرة ${t}.`)); }
  const level = i.options.getInteger('level'), u = user(i.guildId, t.id);
  u.lvl = level; u.xp = 0; saveDb();
  const member = await i.guild.members.fetch(t.id).catch(() => null);
  const given = await giveRewards(member, level, cfg(i.guildId));
  return i.reply(ok(`تم تحديد مستوى ${t} إلى **${level}**${given ? ` وإعطاؤه ${given} رتبة مكافأة` : ''}.`));
}

const HANDLERS = { rank: onRank, top: onTop, setup: onSetup, levelroles: onLevelRoles, xp: onXp };
const ADMIN = new Set(['setup', 'levelroles', 'xp']);
client.on(Events.InteractionCreate, async i => {
  if (!i.isChatInputCommand() || !i.guildId) return;
  const h = HANDLERS[i.commandName]; if (!h) return;
  try {
    /* حماية إضافية: الصلاحيات تُفحص هنا حتى لو غيّر أحد إعدادات ظهور الأمر */
    if (ADMIN.has(i.commandName) && !i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return await i.reply(bad('تحتاج صلاحية Manage Server.'));
    await h(i);
  } catch (e) {
    console.error(`/${i.commandName}:`, e);
    const m = bad('صار خطأ، حاول مرة ثانية.');
    (i.deferred || i.replied ? i.followUp(m) : i.reply(m)).catch(() => {});
  }
});

client.once(Events.ClientReady, async () => {
  try { await new REST().setToken(process.env.DISCORD_TOKEN).put(Routes.applicationCommands(client.user.id), { body: cmds.map(c => c.toJSON()) }); }
  catch (e) { console.error('فشل تسجيل الأوامر:', e.message); }
  console.log('Ready:', client.user.tag);
});
client.on(Events.Error, e => console.error('Client error:', e.message));
process.on('unhandledRejection', e => console.error('Unhandled rejection:', e));
if (!process.env.DISCORD_TOKEN) { console.error('❌ ضع التوكن في .env (DISCORD_TOKEN) أو في متغير البيئة'); process.exit(1); }
client.login(process.env.DISCORD_TOKEN);
