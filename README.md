# Levels & XP Bot

> A Discord levels bot: members earn XP from their messages (once a minute to stop spam) and level up with a congratulation message. /rank shows your level or another member's, and /top shows the top 10. Data is saved in levels.json, no database needed. Version 2 adds in-Discord settings (/setup), role rewards at chosen levels (/levelroles), admin tools (/xp), and a progress bar with your server rank in /rank.

[🌐 Live page / صفحة المشروع](https://ahmadds.qzz.io/w/level-bot) · [⬇️ Download / تحميل](https://ahmadds.qzz.io/files/level_bot.zip)

**Version:** 2.0.0  
**Language:** JavaScript  
`Discord` `Bot` `JavaScript` `Node.js` `discord.js` `Slash Commands` `Dark Studio` `Levels` `XP` `Leaderboard`

## 🚀 Setup
1. Download the project and extract it, then install Node.js (18 or newer) on your PC, or make sure it's on your hosting
2. Create a bot in the Discord Developer Portal and copy its token (no special intents needed)
3. Invite it to your server with the `bot` and `applications.commands` scopes
4. Set the token in `DISCORD_TOKEN`
5. Open a terminal in the project folder, then install the packages with the {{Install packages command}}
6. Start it with the {{Run command}}
7. Commands: `/rank` shows a level and `/top` shows the top 10
8. After it starts, use /setup to set the announcement channel and XP rate, and /levelroles to add reward roles (the bot role must be above them).

```bash
# Install packages command
npm install
# Run command
node index.js
```

## 🚀 طريقة التشغيل
1. نزّل المشروع وفك الضغط عنه، وثبّت Node.js (الإصدار 18 أو أحدث) على جهازك أو تأكد إنه مثبت على الاستضافة
2. أنشئ بوتًا من Discord Developer Portal وانسخ التوكن (ما يحتاج Intents خاصة)
3. ادعُ البوت للسيرفر بصلاحيتي `bot` و`applications.commands`
4. أضف التوكن إلى `DISCORD_TOKEN`
5. افتح الـ cmd داخل مجلد المشروع، ثم نزّل الحزم عن طريق {{أمر تثبيت الحزم}}
6. شغّل المشروع عن طريق {{أمر التشغيل}}
7. الأوامر: `/rank` لعرض المستوى، و`/top` لأعلى 10 أعضاء
8. بعد التشغيل استخدم /setup لضبط روم الإعلان ومقدار الخبرة، و/levelroles لإضافة رتب المكافآت (رتبة البوت لازم تكون أعلى منها).

## 📝 بالعربي

**بوت مستويات وخبرة**

بوت ديسكورد نظام مستويات: كل عضو يكسب خبرة من رسائله (مرة كل دقيقة لمنع السبام) ويترقى مستوى مع رسالة تهنئة. أمر /rank يعرض مستواك أو مستوى عضو، و/top يعرض أعلى 10 أعضاء. البيانات تنحفظ في ملف levels.json ولا يحتاج قاعدة بيانات. النسخة 2 فيها إعدادات من داخل ديسكورد (/setup)، ورتب مكافآت عند مستويات معيّنة (/levelroles)، وأدوات إدارة (/xp)، وشريط تقدم وترتيب في /rank.

---
Made with ❤️ — more projects at https://ahmadds.qzz.io

📦 [All versions / كل الإصدارات](https://github.com/lnmx7/level-bot/releases)
