#!/usr/bin/env node
/**
 * AC3 预约参观主流程录屏（Playwright recordVideo + 真实鼠标/键盘输入）。
 *
 * 取证脚本不修改 app/ 下的任何业务代码与状态：
 *   - 鼠标位移/点击用 page.mouse，字段填写用 page.keyboard；
 *   - 仅向当前页面注入纯视觉叠层（#__rec-visual-layer：光标、点击水波纹、底部字幕），
 *     叠层 pointer-events:none、aria-hidden，不读写表单/状态；预约成功态由页面提交状态机真实产生。
 *   - 录制结果：docs/recordings/booking-flow.mp4（H.264/yuv420p/1440x900/25fps，无音轨）
 *   - 断言日志：docs/evidence/ac3-recording.log（逐条 PASS/FAIL，末行 SUMMARY）
 *
 * 用法：npm run record   （依赖 @playwright/test 自带 chromium 与新式 headless，原生日期分段输入需 channel chromium；
 *                        ffmpeg/ffprobe 需在 PATH，或用 FFMPEG_PATH / FFPROBE_PATH 指定）
 */
import { chromium } from "@playwright/test";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_MP4 = path.join(ROOT, "docs", "recordings", "booking-flow.mp4");
const OUT_LOG = path.join(ROOT, "docs", "evidence", "ac3-recording.log");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";
const VIEWPORT = { width: 1440, height: 900 };
const FPS = 25;

const logLines = [];
const emit = (line) => { logLines.push(line); console.log(line); };
let assertions = 0;
let failures = 0;
let videoStart = Date.now();
const t = () => ((Date.now() - videoStart) / 1000).toFixed(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clean = (value) => String(value ?? "").replace(/[\t\r\n]+/g, " ").replace(/\s+/g, " ").trim();
const pointer = { x: 1180, y: 760 };
const milestones = [];

function verdict(name, ok, expected, actual, withTime = true) {
  assertions += 1;
  if (!ok) failures += 1;
  emit(`${ok ? "PASS" : "FAIL"}\t${name}\t${withTime ? `t=${t()}s\t` : ""}expected=${JSON.stringify(clean(expected))}\tactual=${JSON.stringify(clean(actual))}`);
  return ok;
}
const assertEq = (name, expected, actual) => verdict(name, expected === actual, expected, actual);
const assertOk = (name, cond, measured = "ok") => verdict(name, Boolean(cond), "true", measured);
const assertBetween = (name, low, high, actual) => verdict(name, actual >= low && actual <= high, `[${low}, ${high}]`, String(actual));
const assertMedia = (name, ok, expected, actual) => verdict(name, ok, expected, actual, false);

function milestone(name, note = "") {
  const ms = Date.now() - videoStart;
  milestones.push({ name, ms, note });
  emit(`MILESTONE\t${name}\tt=${(ms / 1000).toFixed(2)}s${note ? `\t${note}` : ""}`);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, child, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`scripts/serve.mjs 提前退出，exit=${child.exitCode}`);
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) return;
    } catch { /* 服务尚未就绪 */ }
    await sleep(120);
  }
  throw new Error("等待静态服务超时");
}

function run(cmd, args, timeout = 240000) {
  const result = spawnSync(cmd, args, { encoding: "utf8", timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${cmd} exit=${result.status}: ${(result.stderr || "").slice(0, 1500)}`);
  return result;
}

/* ---------- 纯视觉叠层：光标、点击水波纹、底部字幕 ---------- */
async function installOverlay(page) {
  await page.evaluate(() => {
    const style = document.createElement("style");
    style.id = "__rec-visual-style";
    style.textContent = `
      #__rec-visual-layer { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 2147483647; font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif; }
      #__rec-cursor { position: absolute; left: 1180px; top: 760px; width: 26px; height: 30px; transform: translate(-2px, -2px); filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5)); }
      #__rec-cursor svg { display: block; }
      #__rec-caption { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); max-width: calc(100vw - 48px); box-sizing: border-box; padding: 9px 22px 10px; border-radius: 3px; background: rgba(15, 15, 15, 0.9); color: #ffffff; font-size: 21px; font-weight: 600; line-height: 1.45; letter-spacing: 0.02em; white-space: nowrap; text-align: center; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25); }
      .__rec-ripple { position: absolute; width: 18px; height: 18px; margin-left: -9px; margin-top: -9px; border-radius: 50%; border: 3px solid rgba(255, 208, 0, 0.95); background: rgba(255, 208, 0, 0.25); box-sizing: border-box; animation: __rec-ripple 560ms ease-out forwards; }
      @keyframes __rec-ripple { 0% { transform: scale(0.5); opacity: 1; } 100% { transform: scale(3.2); opacity: 0; } }
    `;
    document.head.appendChild(style);

    const layer = document.createElement("div");
    layer.id = "__rec-visual-layer";
    layer.setAttribute("aria-hidden", "true");
    layer.innerHTML = [
      '<div id="__rec-cursor">',
      '<svg viewBox="0 0 24 28" width="26" height="30" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">',
      '<path d="M2 2 L2 22 L8 17 L12 26 L16 24 L12 15.5 L20 15 Z" fill="#ffffff" stroke="#111111" stroke-width="2" stroke-linejoin="round"/>',
      "</svg>",
      "</div>",
      '<div id="__rec-caption"></div>'
    ].join("");
    document.body.appendChild(layer);

    const cursor = layer.querySelector("#__rec-cursor");
    const setCursor = (x, y) => { cursor.style.left = x + "px"; cursor.style.top = y + "px"; };
    document.addEventListener("mousemove", (event) => setCursor(event.clientX, event.clientY), true);
    document.addEventListener("mousedown", (event) => {
      const ripple = document.createElement("span");
      ripple.className = "__rec-ripple";
      ripple.style.left = event.clientX + "px";
      ripple.style.top = event.clientY + "px";
      layer.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 700);
    }, true);

    // 原生 dialog 位于 top layer，会盖住普通 z-index 叠层；弹层打开时把叠层移入 dialog 内（fixed 仍相对视口）。
    const dialog = document.getElementById("booking-dialog");
    const place = () => {
      if (!dialog) return;
      if (dialog.open) { if (layer.parentElement !== dialog) dialog.appendChild(layer); }
      else if (layer.parentElement !== document.body) document.body.appendChild(layer);
    };
    window.__recSetCaption = (text) => { const el = document.getElementById("__rec-caption"); if (el) el.textContent = text; };
    // 字幕跟随页面真实状态切换（只读 open / data-booking-state，仅改叠层字幕）：弹层打开、加载、成功与字幕同帧更新，避免字幕滞后造成误读。
    const syncCaptionWithState = () => {
      const state = dialog ? dialog.getAttribute("data-booking-state") : null;
      if (state === "loading") window.__recSetCaption("⑤ 提交中…：输入框与按钮禁用，加载条显示「正在提交预约，请稍候…」");
      else if (state === "done") window.__recSetCaption("⑥ 已收到：页面显示「已收到您的预约」与「已收到，工作人员将联系你。」并回显四项");
      else if (dialog && dialog.open) window.__recSetCaption("② 预约参观弹层打开：标题「预约参观」，四个字段待填写");
    };
    if (dialog) new MutationObserver(() => { place(); syncCaptionWithState(); }).observe(dialog, { attributes: true, attributeFilter: ["open", "data-booking-state"] });
  });
  await caption(page, "会员空间平台原型 · AC3 预约参观：填写 → 提交 → 已收到");
}

async function caption(page, text) {
  await page.evaluate((value) => { const el = document.getElementById("__rec-caption"); if (el) el.textContent = value; }, text);
}

/* ---------- 真实鼠标平滑移动（逐步派发 mousemove，叠层光标随之移动） ---------- */
async function glideTo(page, target, duration = 600) {
  const from = { x: pointer.x, y: pointer.y };
  const start = Date.now();
  for (;;) {
    const k = Math.min(1, (Date.now() - start) / duration);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    await page.mouse.move(from.x + (target.x - from.x) * e, from.y + (target.y - from.y) * e);
    if (k >= 1) break;
    await page.waitForTimeout(15);
  }
  pointer.x = target.x;
  pointer.y = target.y;
}

async function centerOf(locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("目标控件未渲染，无法定位");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

let browser = null;
let context = null;
let server = null;
let rawDir = null;

async function main() {
  const startedAt = new Date();
  emit("AC3 RECORDING EVIDENCE — 2561 S1-PROTO-033 预约参观主流程");
  emit(`started_local=${startedAt.toISOString()}`);
  emit(`target=docs/recordings/booking-flow.mp4 fps=${FPS} viewport=${VIEWPORT.width}x${VIEWPORT.height}`);
  emit("overlay=visual only: simulated cursor + click ripple + bottom caption (#__rec-visual-layer, pointer-events:none, aria-hidden); business state untouched, success comes from the real page submit state machine");
  emit("input=Playwright page.mouse (move/click) + page.keyboard (type/ArrowRight/Tab); date is typed into the native date input as year/month/day segments");

  run(FFMPEG, ["-hide_banner", "-version"]);
  run(FFPROBE, ["-version"]);

  const port = await getFreePort();
  server = spawn(process.execPath, [path.join(ROOT, "scripts", "serve.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
    stdio: "ignore",
    windowsHide: true
  });
  const url = `http://127.0.0.1:${port}/`;
  emit("static_server=scripts/serve.mjs on an ephemeral loopback port");
  await waitForServer(url, server);

  // 示例数据：全部为页面提示允许的虚构演示值；日期取运行日 +7 天（始终晚于今天）。
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
  const pad2 = (n) => String(n).padStart(2, "0");
  const sample = {
    name: "示例用户",
    phone: "13800001234",
    company: "示例科技",
    date: `${target.getFullYear()}-${pad2(target.getMonth() + 1)}-${pad2(target.getDate())}`
  };
  emit(`sample_data=name:${sample.name} phone:${sample.phone} company:${sample.company} date:${sample.date} (run date + 7 days)`);

  browser = await chromium.launch({ channel: "chromium", headless: true });
  emit(`browser=Chromium ${browser.version()} channel=chromium headless`);

  rawDir = fs.mkdtempSync(path.join(os.tmpdir(), "clawhunt-2561-rec-"));
  videoStart = Date.now();
  context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    colorScheme: "light",
    recordVideo: { dir: rawDir, size: VIEWPORT }
  });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    let path = "";
    try { path = new URL(message.location().url).pathname; } catch { path = message.location().url || ""; }
    consoleErrors.push({ text: message.text(), url: path });
  });

  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await installOverlay(page);
  await page.waitForTimeout(900);

  const entry = page.locator("#hero-booking");
  const dialog = page.locator("#booking-dialog");
  const submit = page.locator("#booking-submit");
  const loading = page.locator("#booking-loading");
  const result = page.locator("#booking-result");
  const formStatus = page.locator("#booking-form-status");
  const fieldIds = ["bk-name", "bk-phone", "bk-company", "bk-date"];
  const readValues = () => Promise.all(fieldIds.map((id) => page.locator("#" + id).inputValue()));
  const attr = (id, name) => page.evaluate(([elId, attrName]) => document.getElementById(elId)?.getAttribute(attrName), [id, name]);
  const dialogState = () => attr("booking-dialog", "data-booking-state");

  /* ===== 0. 首页首屏，入口可见 ===== */
  assertEq("page_title", "会员空间平台 · 官网首页（灰度原型 · 虚构示例）", clean(await page.title()));
  assertEq("hero_entry_text", "预约参观", clean(await entry.innerText()));
  assertEq("hero_entry_visible", "true", String(await entry.isVisible()));
  assertEq("dialog_closed_initially", "true", String(await dialog.isHidden()));

  /* ===== 1. 点击「预约参观」 ===== */
  await caption(page, "① 点击首页首屏的「预约参观」按钮");
  const entryPoint = await centerOf(entry);
  await glideTo(page, { x: entryPoint.x, y: entryPoint.y }, 700);
  await page.waitForTimeout(520);
  milestone("entry_pointer_at_button", "pointer over 预约参观");
  await page.mouse.click(entryPoint.x, entryPoint.y, { delay: 90 });
  await dialog.waitFor({ state: "visible", timeout: 3000 });
  await page.waitForFunction(() => document.getElementById("booking-dialog").open === true);
  await page.waitForTimeout(450);
  milestone("dialog_opened", "clicked 预约参观 with real mouse");

  /* ===== 2. 弹层打开 ===== */
  await caption(page, "② 预约参观弹层打开：标题「预约参观」，四个字段待填写");
  assertEq("click_entry_opens_dialog", "true", String(await dialog.isVisible()));
  assertEq("dialog_open_property", "true", String(await page.evaluate(() => document.getElementById("booking-dialog").open)));
  assertEq("dialog_title", "预约参观", clean(await page.locator("#booking-title").innerText()));
  for (const id of fieldIds) assertEq(`field_visible_${id}`, "true", String(await page.locator("#" + id).isVisible()));
  assertEq("field_values_empty", "@@@@", (await readValues()).map((v) => (v === "" ? "@" : v)).join(""));
  assertEq("submit_disabled_when_empty", "true", String(await submit.isDisabled()));
  assertEq("submit_label_idle", "提交预约", clean(await submit.innerText()));
  assertEq("status_when_empty", "请完整填写四项信息后提交。", clean(await formStatus.innerText()));
  assertEq("dialog_state_form", "form", await dialogState());
  let dbox = await dialog.boundingBox();
  let fit = dbox && dbox.x >= 0 && dbox.y >= 0 && dbox.x + dbox.width <= VIEWPORT.width + 0.5 && dbox.y + dbox.height <= VIEWPORT.height + 0.5;
  assertEq("dialog_empty_fits_in_frame", "true", String(Boolean(fit)));
  emit(`OBSERVED\tdialog_box_on_open\tx=${Math.round(dbox.x)} y=${Math.round(dbox.y)} w=${Math.round(dbox.width)} h=${Math.round(dbox.height)}`);
  await page.waitForTimeout(950);

  /* ===== 3. 用真实键盘填写四项 ===== */
  async function fillText(label, id, value, delay) {
    await caption(page, `③ 填写${label}：${value}`);
    const locator = page.locator("#" + id);
    const spot = await centerOf(locator);
    await glideTo(page, { x: spot.x, y: spot.y }, 520);
    await page.waitForTimeout(300);
    await page.mouse.click(spot.x, spot.y, { delay: 80 });
    await page.waitForTimeout(160);
    assertEq(`focus_${id}`, id, await page.evaluate(() => document.activeElement && document.activeElement.id));
    await page.keyboard.type(value, { delay });
    await page.waitForTimeout(220);
    assertEq(`value_${id}`, value, await locator.inputValue());
    assertEq(`aria_invalid_${id}`, "false", String(await locator.getAttribute("aria-invalid")));
  }

  await fillText("姓名", "bk-name", sample.name, 150);
  await page.waitForTimeout(550);
  await fillText("手机号", "bk-phone", sample.phone, 95);
  await page.waitForTimeout(550);
  await fillText("企业名称", "bk-company", sample.company, 150);
  await page.waitForTimeout(550);
  assertEq("submit_still_disabled_after_3_of_4", "true", String(await submit.isDisabled()));

  // 原生 date 输入：真实键盘按 年 → 月 → 日 分段填写（新式 headless 才会按键分段落到原生控件）。
  await caption(page, `③ 填写期望日期：${sample.date}`);
  {
    const dateLocator = page.locator("#bk-date");
    const spot = await centerOf(dateLocator);
    await glideTo(page, { x: spot.x, y: spot.y }, 520);
    await page.waitForTimeout(300);
    await page.mouse.click(spot.x, spot.y, { delay: 80 });
    await page.waitForTimeout(160);
    assertEq("focus_bk-date", "bk-date", await page.evaluate(() => document.activeElement && document.activeElement.id));
    await page.keyboard.type(String(target.getFullYear()), { delay: 110 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type(pad2(target.getMonth() + 1), { delay: 110 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type(pad2(target.getDate()), { delay: 110 });
    await page.keyboard.press("Tab");
    await page.waitForTimeout(260);
    assertEq("value_bk-date", sample.date, await dateLocator.inputValue());
    assertEq("aria_invalid_bk-date", "false", String(await dateLocator.getAttribute("aria-invalid")));
  }
  await page.waitForFunction(() => { const b = document.getElementById("booking-submit"); return b && !b.disabled; }, null, { timeout: 2500 });
  assertEq("submit_enabled_when_all_valid", "true", String(await submit.isEnabled()));
  assertEq("status_when_all_valid", "四项信息已填写完整，可以提交。", clean(await formStatus.innerText()));
  assertEq("all_four_values", [sample.name, sample.phone, sample.company, sample.date].join("|"), (await readValues()).join("|"));
  await caption(page, "③ 四项已填写完整：姓名 / 手机号 / 企业名称 / 期望日期，提交按钮启用");
  milestone("form_filled_valid", `name=${sample.name} phone=${sample.phone} company=${sample.company} date=${sample.date}`);
  await page.waitForTimeout(1250);

  /* ===== 4. 点击提交 ===== */
  await caption(page, "④ 点击「提交预约」按钮");
  const sb = await centerOf(submit);
  const clickPoint = { x: sb.box.x + sb.box.width - 16, y: sb.y };
  await glideTo(page, clickPoint, 680);
  await page.waitForTimeout(420);
  milestone("submit_pointer_at_button", "pointer over 提交预约");
  await page.mouse.click(clickPoint.x, clickPoint.y, { delay: 90 });
  const clickDoneMs = Date.now();
  milestone("submit_clicked", "real mouse click on 提交预约");

  /* ===== 5. 提交中 ===== */
  await loading.waitFor({ state: "visible", timeout: 1500 });
  const loadingVisibleMs = Date.now();
  milestone("loading_visible", "提交中 state visible");
  await caption(page, "⑤ 提交中…：输入框与按钮禁用，加载条显示「正在提交预约，请稍候…」");
  assertEq("state_loading_attr", "loading", await dialogState());
  assertEq("loading_panel_visible", "true", String(await loading.isVisible()));
  assertEq("loading_text", "正在提交预约，请稍候…", clean(await loading.locator("p").innerText()));
  assertEq("submit_disabled_while_loading", "true", String(await submit.isDisabled()));
  assertEq("submit_label_while_loading", "提交中…", clean(await submit.innerText()));
  assertEq("submit_aria_busy_while_loading", "true", String(await submit.getAttribute("aria-busy")));
  assertEq("status_while_loading", "正在提交，请稍候…", clean(await formStatus.innerText()));
  const disabledFlags = await Promise.all(fieldIds.map((id) => page.locator("#" + id).isDisabled()));
  assertEq("inputs_disabled_while_loading", "true,true,true,true", disabledFlags.join(","));
  assertEq("result_not_shown_during_loading", "true", String(await result.isHidden()));
  assertEq("spinner_visible", "true", String(await page.locator("#booking-loading .spinner").isVisible()));
  // 点击后把指针移开按钮文字，避免叠层光标遮挡「提交中…」；不触碰任何业务状态。
  await glideTo(page, { x: clickPoint.x + 120, y: clickPoint.y + 56 }, 280);

  /* ===== 6. 已收到（由页面 1.4 s 提交状态机真实产生） ===== */
  await result.waitFor({ state: "visible", timeout: 8000 });
  const doneMs = Date.now();
  const loadingToDoneMs = doneMs - clickDoneMs;
  milestone("success_visible", "已收到 state visible");
  await caption(page, "⑥ 已收到：页面显示「已收到您的预约」与「已收到，工作人员将联系你。」并回显四项");
  assertBetween("real_timer_ms_click_to_done", 1200, 2600, loadingToDoneMs);
  assertEq("state_done_attr", "done", await dialogState());
  assertEq("result_visible", "true", String(await result.isVisible()));
  assertEq("result_heading", "已收到您的预约", clean(await page.locator("#booking-result h3").innerText()));
  assertEq("result_text_exact", "已收到，工作人员将联系你。", clean(await page.locator("#booking-result .result-text").innerText()));
  assertOk("result_text_contains_required_phrase", (await page.locator("#booking-result .result-text").innerText()).includes("已收到，工作人员将联系你"), "contains 已收到，工作人员将联系你");
  assertEq("recap_name", sample.name, clean(await page.locator("#recap-name").innerText()));
  assertEq("recap_phone", sample.phone, clean(await page.locator("#recap-phone").innerText()));
  assertEq("recap_company", sample.company, clean(await page.locator("#recap-company").innerText()));
  assertEq("recap_date", sample.date, clean(await page.locator("#recap-date").innerText()));
  assertEq("form_panel_hidden_after_done", "true", String(await page.locator("#booking-form-panel").isHidden()));
  assertEq("loading_panel_hidden_after_done", "true", String(await loading.isHidden()));
  dbox = await dialog.boundingBox();
  fit = dbox && dbox.x >= 0 && dbox.y >= 0 && dbox.x + dbox.width <= VIEWPORT.width + 0.5 && dbox.y + dbox.height <= VIEWPORT.height + 0.5;
  assertEq("dialog_done_fits_in_frame", "true", String(Boolean(fit)));
  emit(`OBSERVED\tdialog_box_on_done\tx=${Math.round(dbox.x)} y=${Math.round(dbox.y)} w=${Math.round(dbox.width)} h=${Math.round(dbox.height)}`);
  emit(`OBSERVED\tclick_to_done_ms\t${loadingToDoneMs}\tloading_visible_after_click_ms\t${loadingVisibleMs - clickDoneMs}`);
  await glideTo(page, { x: 150, y: 780 }, 650);
  milestone("success_hold_start", "pointer parked outside modal; success screen stays visible");
  await page.waitForTimeout(4600);
  milestone("success_hold_end", "4.6 s hold complete");

  assertEq("page_errors", "0", String(pageErrors.length));
  // 唯一允许的控制台报错是浏览器自动请求 /favicon.ico 的 404（页面未声明站点图标，属取证环境的基础设施噪声，与预约流程/业务状态无关）；其余任何控制台报错都计为失败。
  const benignFavicon404 = consoleErrors.filter((e) => e.url === "/favicon.ico" && /404/.test(e.text));
  const appConsoleErrors = consoleErrors.filter((e) => !benignFavicon404.includes(e));
  emit(`OBSERVED\tconsole_errors_raw\t${consoleErrors.length}\tapp_console_errors=${appConsoleErrors.length}\tbenign_favicon_404=${benignFavicon404.length}`);
  if (consoleErrors.length) emit(`OBSERVED\tconsole_error_messages\t${clean(consoleErrors.map((e) => e.url + " -> " + e.text).join(" ; "))}`);
  assertEq("console_errors_only_benign_favicon_404", String(consoleErrors.length), String(benignFavicon404.length));
  assertEq("console_errors_app", "0", String(appConsoleErrors.length));
  assertEq("dialog_still_done_at_end", "done", await dialogState());

  const video = page.video();
  if (!video) throw new Error("recordVideo 未返回视频对象");
  const wallEnd = Date.now();
  milestone("recording_end", "context closes; recording finalized");
  await context.close();
  context = null;
  const rawPath = await video.path();
  if (!fs.existsSync(rawPath)) throw new Error("未找到 Playwright 录制的原始 webm");
  const rawBytes = fs.statSync(rawPath).size;

  /* ===== 7. ffprobe 原始 webm，转码 H.264 MP4 ===== */
  const rawProbe = JSON.parse(run(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height,r_frame_rate,avg_frame_rate", "-show_entries", "format=format_name,duration", "-of", "json", rawPath]).stdout);
  const rawStream = rawProbe.streams[0];
  emit(`RAW\tplaywright_recordVideo\tcontainer=${clean(rawProbe.format.format_name)}\tcodec=${rawStream.codec_name}\t${rawStream.width}x${rawStream.height}\tavg_fps=${rawStream.avg_frame_rate}\tr_fps=${rawStream.r_frame_rate}\tduration_s=${Number(rawProbe.format.duration).toFixed(2)}\tbytes=${rawBytes}`);

  fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });
  const tmpOut = path.join(path.dirname(OUT_MP4), "booking-flow.tmp.mp4");
  fs.rmSync(tmpOut, { force: true });
  try {
    run(FFMPEG, [
      "-y", "-hide_banner", "-loglevel", "error",
      "-i", rawPath,
      "-an",
      "-vf", `fps=${FPS}`,
      "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", String(FPS), "-g", "50",
      "-movflags", "+faststart",
      "-map_metadata", "-1",
      tmpOut
    ]);
    fs.renameSync(tmpOut, OUT_MP4);
  } finally {
    fs.rmSync(tmpOut, { force: true });
  }

  const probe = JSON.parse(run(FFPROBE, ["-v", "error", "-count_frames", "-show_entries", "stream=index,codec_type,codec_name,profile,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_read_frames,duration,bit_rate", "-show_entries", "format=format_name,duration,size,bit_rate", "-of", "json", OUT_MP4]).stdout);
  const streams = probe.streams || [];
  const v = streams.find((s) => s.codec_type === "video") || {};
  const audio = streams.filter((s) => s.codec_type === "audio");
  const bytes = fs.statSync(OUT_MP4).size;
  const sha256 = crypto.createHash("sha256").update(fs.readFileSync(OUT_MP4)).digest("hex");
  const durationS = Number(probe.format.duration);
  const frames = Number(v.nb_read_frames);
  const expectedFrames = Math.round(durationS * FPS);

  emit("MEDIA\tffprobe docs/recordings/booking-flow.mp4");
  assertEq("mp4_container", "mp4", String(probe.format.format_name).split(",").find((x) => x === "mp4")) ;
  assertEq("mp4_video_stream_count", "1", String(streams.filter((s) => s.codec_type === "video").length));
  assertEq("mp4_audio_stream_count", "0", String(audio.length));
  assertEq("mp4_codec", "h264", v.codec_name);
  assertEq("mp4_width", "1440", String(v.width));
  assertEq("mp4_height", "900", String(v.height));
  assertEq("mp4_pix_fmt", "yuv420p", v.pix_fmt);
  assertEq("mp4_avg_frame_rate", "25/1", v.avg_frame_rate);
  assertEq("mp4_r_frame_rate", "25/1", v.r_frame_rate);
  assertEq("mp4_frames_readable", "true", String(Number.isInteger(frames) && frames > 0));
  assertBetween("mp4_frames_match_25fps_duration", expectedFrames - 1, expectedFrames + 1, frames);
  assertBetween("mp4_duration_reasonable_s", 12, 180, Math.round(durationS * 100) / 100);
  assertEq("mp4_faststart_detected", "true", String(fs.readFileSync(OUT_MP4).subarray(0, 4096).includes(Buffer.from("moov"))));
  assertEq("mp4_bytes_match_stat", String(bytes), String(probe.format.size));
  emit(`MEDIA\tcontainer=${probe.format.format_name}\tcodec=${v.codec_name}\tprofile=${v.profile}\t${v.width}x${v.height}\tpix_fmt=${v.pix_fmt}\tavg_fps=${v.avg_frame_rate}\tr_fps=${v.r_frame_rate}\tframes=${frames}\tduration_s=${durationS.toFixed(2)}\tbit_rate=${v.bit_rate}\tbytes=${bytes}\tsha256=${sha256}`);
  emit(`MEDIA\tsize_vs_frames\texpected_frames=${expectedFrames}\tactual_frames=${frames}`);

  // 校准时间轴：context 创建到录制结束的墙钟跨度 - 成片时长 ≈ 录屏起步延迟。
  const wallSpanS = (wallEnd - videoStart) / 1000;
  const leadInS = Math.max(0, wallSpanS - durationS);
  emit(`TIMEBASE\tcontext_created_to_end_s=${wallSpanS.toFixed(2)}\tvideo_duration_s=${durationS.toFixed(2)}\tapprox_lead_in_s=${leadInS.toFixed(2)}`);
  for (const m of milestones) {
    const videoT = Math.max(0, m.ms / 1000 - leadInS);
    emit(`VIDEO_TIMELINE\t${m.name}\tvideo_t=${videoT.toFixed(2)}s\tscript_t=${(m.ms / 1000).toFixed(2)}s${m.note ? `\t${m.note}` : ""}`);
  }

  return `SUMMARY ${failures === 0 ? "PASS" : "FAIL"} assertions=${assertions} failed=${failures} mp4=docs/recordings/booking-flow.mp4 bytes=${bytes} sha256=${sha256} duration_s=${durationS.toFixed(2)} resolution=1440x900 fps=25 codec=h264 pix_fmt=yuv420p frames=${frames} audio=none`;
}

let summaryLine = null;
try {
  summaryLine = await main();
} catch (error) {
  failures += 1;
  emit(`ERROR\t${clean(error && error.stack ? error.stack : error)}`);
} finally {
  if (context) { try { await context.close(); } catch { /* ignore */ } }
  if (browser) { try { await browser.close(); } catch { /* ignore */ } }
  if (server) { try { server.kill(); } catch { /* ignore */ } }
  if (rawDir) { try { fs.rmSync(rawDir, { recursive: true, force: true }); } catch { /* ignore */ } }
  if (!summaryLine) summaryLine = `SUMMARY FAIL assertions=${assertions} failed=${failures}`;
  logLines.push(summaryLine);
  console.log(summaryLine);
  fs.mkdirSync(path.dirname(OUT_LOG), { recursive: true });
  fs.writeFileSync(OUT_LOG, logLines.join("\n") + "\n", "utf8");
  process.exitCode = failures === 0 ? 0 : 1;
}
