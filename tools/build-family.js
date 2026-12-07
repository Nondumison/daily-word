// Builds the family copy of Daily Word into ../daily-word-family.
// It leaves out Nondu's own prayers and confessions (from her Word documents) and keeps
// Ps L Sifuba's devotionals, scripture, topics and every feature. Run: node tools/build-family.js
const fs = require("fs"), path = require("path");
const SRC = path.resolve(__dirname, ".."), OUT = path.resolve(SRC, "../daily-word-family");
const COPY = ["index.html", "app.js", "styles.css", "theme.js", "parse.js", "nkjv.js", "sw.js", "manifest.webmanifest", "icons", "vendor", "bible"];

function copy(rel) {
  const a = path.join(SRC, rel), b = path.join(OUT, rel), st = fs.statSync(a);
  if (st.isDirectory()) { fs.mkdirSync(b, { recursive: true }); fs.readdirSync(a).forEach(f => copy(path.join(rel, f))); }
  else fs.copyFileSync(a, b);
}
fs.mkdirSync(OUT, { recursive: true });
COPY.forEach(copy);

// ---- content: drop personal items ----
const text = fs.readFileSync(path.join(SRC, "content.js"), "utf8");
const window = {}; eval(text);
const LIB = window.LIB;
// The declarations list starts with the sections taken from Nondu's Word documents
// (Beauty & marriage, Career, Exams, Health). They end where "Wealth confessions" begins.
const lines = text.split("\n");
const start = lines.findIndex(l => /^\s*declarations:\s*\[/.test(l));
const stop = lines.findIndex((l, i) => i > start && /\/\/ Wealth confessions/.test(l));
if (start < 0 || stop < 0) throw new Error("Couldn't find the declaration sections in content.js");
const personalCount = lines.slice(start, stop).filter(l => /^\s*\["/.test(l)).length;
const alsoPersonal = [/^My world is expanding/, /^I am God's daughter/];
const before = { d: LIB.declarations.length, p: LIB.prayers.length };
LIB.declarations = LIB.declarations.filter((d, i) => i >= personalCount && !alsoPersonal.some(r => r.test(d[0])));
LIB.prayers = LIB.prayers.filter(p => p.src !== "My prayers");

// General scripture declarations so every topic still has plenty.
LIB.declarations.push(
  ["I commit my work to the Lord, and my plans succeed.", "Proverbs 16:3", ["career", "success"]],
  ["Whatever I do, I work at it with all my heart, as working for the Lord.", "Colossians 3:23", ["career", "excellence"]],
  ["I find favour and good understanding in the sight of God and people.", "Proverbs 3:4", ["career", "success"]],
  ["The Lord teaches me to profit and leads me in the way I should go.", "Isaiah 48:17", ["career", "provision"]],
  ["I study to show myself approved, a worker who does not need to be ashamed.", "2 Timothy 2:15", ["exams", "excellence"]],
  ["God gives me knowledge and skill in all learning and wisdom.", "Daniel 1:17", ["exams", "wisdom"]],
  ["When I lack wisdom, I ask God, and He gives generously.", "James 1:5", ["exams", "wisdom"]],
  ["God has not given me a spirit of fear, but of power, love and a sound mind.", "2 Timothy 1:7", ["exams", "peace"]],
  ["By His stripes I am healed.", "Isaiah 53:5", ["healing"]],
  ["The Lord takes sickness away from the midst of me.", "Exodus 23:25", ["healing"]],
  ["I shall not die, but live, and declare the works of the Lord.", "Psalm 118:17", ["healing"]],
  ["The Lord forgives all my sins and heals all my diseases.", "Psalm 103:3", ["healing"]],
  ["I am fearfully and wonderfully made.", "Psalm 139:14", ["beauty", "identity"]],
  ["My beauty is the hidden person of the heart, a gentle and quiet spirit, precious to God.", "1 Peter 3:4", ["beauty"]],
  ["God makes everything beautiful in its time, including my life.", "Ecclesiastes 3:11", ["beauty", "joy"]],
  ["The favour of the Lord surrounds me like a shield.", "Psalm 5:12", ["beauty", "success"]],
  ["Love is patient and kind in my home. Love never fails.", "1 Corinthians 13:4-8", ["marriage", "family"]],
  ["Unless the Lord builds the house, we labour in vain. The Lord builds my house.", "Psalm 127:1", ["marriage", "family"]],
  ["Like Daniel, an excellent spirit is in me.", "Daniel 6:3", ["excellence", "career"]],
  ["I do everything with excellence, for the glory of God.", "1 Corinthians 10:31", ["excellence"]],
  ["I am diligent, and I stand before kings, not before obscure people.", "Proverbs 22:29", ["excellence", "career"]],
  ["The Holy Spirit teaches me all things and brings them to my remembrance.", "John 14:26", ["exams", "wisdom"]],
  ["Above all, I put on love, which binds everything together in perfect harmony.", "Colossians 3:14", ["marriage", "family"]]
);
fs.writeFileSync(path.join(OUT, "content.js"),
  "// Built-in library for the family copy: Ps L Sifuba's In One Accord devotionals and scripture.\n" +
  "window.LIB = " + JSON.stringify(LIB, null, 1) + ";\n");

// ---- this copy's own name for its data, so it never mixes with another copy on the same phone ----
fs.writeFileSync(path.join(OUT, "edition.js"),
  "// Which copy of the app this is. Each copy keeps its own data on the phone.\n" +
  'self.EDITION = { id: "family", prefix: "dwf.", cache: "dwfam", defaultName: "", welcome: true };\n');
fs.writeFileSync(path.join(OUT, "README.md"),
  "# Daily Word\n\nDaily verse, declarations and prayer, the Bible, a journal and testimonies. Works offline.\n" +
  "Devotionals: In One Accord, Ps L Sifuba. Everything you add stays on your own phone.\n");
console.log(`Family copy written to ${OUT}`);
console.log(`Declarations: ${before.d} → ${LIB.declarations.length} · Prayers: ${before.p} → ${LIB.prayers.length} · Devotionals: ${LIB.words.length}`);
