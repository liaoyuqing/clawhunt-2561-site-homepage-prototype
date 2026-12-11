/* 静态自检：区块顺序与数量、虚构标注、联系方式与禁词扫描。 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const indexHtml = read("app/index.html");
const spaceHtml = read("app/space.html");
const css = read("app/styles.css");
const js = read("app/app.js");

const out = [];
let failures = 0;
function line(name, expected, actual, ok) {
  out.push(`${ok ? "PASS" : "FAIL"}\t${name}\t期望=${expected}\t实测=${actual}`);
  if (!ok) failures += 1;
}

/* 1. 区块 */
const sections = [...indexHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
line("section_count", "8", String(sections.length), sections.length === 8);
const expectedOrder = ["nav", "hero", "stats", "spaces", "events", "logos", "podcasts", "footer"];
line("section_order", expectedOrder.join(">"), sections.join(">"), sections.join(">") === expectedOrder.join(">"));

/* 2. 数量 */
const countAll = (source, pattern) => [...source.matchAll(pattern)].length;
const statItems = [...indexHtml.matchAll(/<li class="stat-item"[\s\S]*?<\/li>/g)].map((m) => m[0]);
const statExpected = [
  ["members", "在驻会员企业数", "96", "家"],
  ["events", "举办活动场次", "412", "场"],
  ["matches", "促成对接次数", "2,860", "次"],
  ["desks", "可用工位数", "128", "个"]
];
const statOk = statItems.length === 4 && statExpected.every(([key, label, num, unit]) => {
  const item = statItems.find((raw) => raw.includes('data-stat="' + key + '"')) || "";
  return item.includes('data-stat="' + key + '"') && item.includes('<span class="stat-label">' + label + "</span>") && item.includes('<strong class="stat-value">' + num + '<span class="stat-unit">' + unit + "</span>");
});
line("stat_items", "4 项：在驻会员企业数96家/举办活动场次412场/促成对接次数2,860次/可用工位数128个", String(statItems.length), statOk);
line("space_cards", "4", String(countAll(indexHtml, /class="space-card"/g)), countAll(indexHtml, /class="space-card"/g) === 4);
line("event_rows", "3", String(countAll(indexHtml, /class="event-row"/g)), countAll(indexHtml, /class="event-row"/g) === 3);
line("logo_cells", "12", String(countAll(indexHtml, /class="logo-cell"/g)), countAll(indexHtml, /class="logo-cell"/g) === 12);
line("podcast_cards", "3", String(countAll(indexHtml, /class="podcast-card"/g)), countAll(indexHtml, /class="podcast-card"/g) === 3);
const navBlock = indexHtml.match(/<nav class="nav-links"[\s\S]*?<\/nav>/)?.[0] || "";
const navLinks = [...navBlock.matchAll(/<a href=/g)].length;
line("nav_links", "5", String(navLinks), navLinks === 5);
line("form_fields", "4", String(countAll(indexHtml, /<input/g)), countAll(indexHtml, /<input/g) === 4);
const bookingTriggers = countAll(indexHtml, /data-open="booking"/g);
line("booking_entrypoints", "4（导航/抽屉/首屏申请入会/首屏预约参观）", String(bookingTriggers), bookingTriggers === 4);
const applyLeft = countAll(indexHtml, /apply-dialog|data-open="apply"/g);
line("apply_dialog_removed", "0", String(applyLeft), applyLeft === 0);
const guardOk = js.includes('bookingState === "submitting"') && js.includes('bookingDialog.addEventListener("close"');
line("booking_state_guard", "1（提交入口二次校验 + 关闭复位）", guardOk ? "1" : "0", guardOk);

/* 3. 虚构标注 */
line("fiction_note_stats", "1", String(indexHtml.includes("虚构示例值") ? 1 : 0), indexHtml.includes("虚构示例值"));
line("fiction_note_logos", "1", String(indexHtml.includes("全部为虚构名称与图形") ? 1 : 0), indexHtml.includes("全部为虚构名称与图形"));
line("icp", "示例备案号", indexHtml.match(/备案号：[^<]+/)?.[0] || "缺失", Boolean(indexHtml.match(/备案号：示例 ICP 备 00000000 号/)));

/* 4. 外部依赖 */
const externalRefs = [...indexHtml.matchAll(/<(?:script|link|img)[^>]+(?:src|href)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
line("external_assets", "0", String(externalRefs.length), externalRefs.length === 0);

/* 5. 联系方式与地址扫描 */
const patterns = [
  ["phone_hits", /1[3-9][0-9]{9}/g],
  ["landline_hits", /0[0-9]{2,3}[- ]?[0-9]{7,8}/g],
  ["email_hits", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
  ["address_hits", /[\u4e00-\u9fa5]{2,10}(路|街|大道|巷)\s*[0-9]{0,4}\s*号|\b[0-9]{1,3}\s*号\s*(楼|室|院)/g],
  ["domain_hits", /(?:https?:\/\/|www\.)[^\s"<>]+|\b[a-z0-9.-]+\.[a-z]{2,6}\.(com|cn|net|org)\b/gi],
  ["tel_link_hits", /(?:href|action)="(?:tel|mailto):/g]
];
const haystack = [indexHtml, spaceHtml, css, js].join("\n");
for (const [name, re] of patterns) {
  const hits = [...haystack.matchAll(re)].map((m) => m[0]);
  line(name, "0", String(hits.length), hits.length === 0);
  if (hits.length) out.push(`  hits=${JSON.stringify(hits)}`);
}

/* 6. 禁词 */
const banned = [["placeholder_word", /placeholder/gi], ["todo_word", /TODO/g], ["xxx_word", /\bxxx\b/gi], ["collect_word", /占位/g]];
for (const [name, re] of banned) line(name, "0", String([...haystack.matchAll(re)].length), [...haystack.matchAll(re)].length === 0);

/* 7. 页面路径与视口 */
line("viewport_meta", "1", String(indexHtml.includes("width=device-width") ? 1 : 0), indexHtml.includes("width=device-width"));
line("mobile_breakpoint", "1", String(css.includes("@media (max-width: 768px)") ? 1 : 0), css.includes("@media (max-width: 768px)"));
line("space_anchors", "4", String(countAll(spaceHtml, /class="space-card anchor-block"/g)), countAll(spaceHtml, /class="space-card anchor-block"/g) === 4);

const summary = failures === 0 ? "ALL PASS" : `${failures} FAIL`;
out.push(`SUMMARY\t${summary}\tchecks=${out.length - 1}`);
const text = out.join("\n") + "\n";
console.log(text);
fs.mkdirSync(path.join(ROOT, "docs", "evidence"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "docs", "evidence", "static-verify.log"), text);
process.exit(failures === 0 ? 0 : 1);
