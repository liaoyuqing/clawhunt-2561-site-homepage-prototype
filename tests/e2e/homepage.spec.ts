import { test, expect, type Page, type Locator } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SHOT_DIR = path.join(ROOT, "docs", "screenshots");
const EVID_DIR = path.join(ROOT, "docs", "evidence");
fs.mkdirSync(SHOT_DIR, { recursive: true });
fs.mkdirSync(EVID_DIR, { recursive: true });

const LOG_FILES = ["ac-states.log", "ac-AC1-states.log", "ac-AC2-states.log", "ac-AC3-states.log", "ac-AC4-states.log", "ac-STATES-states.log"];
for (const name of LOG_FILES) fs.writeFileSync(path.join(EVID_DIR, name), "");

const stamp = new Date().toISOString();
for (const name of LOG_FILES) {
  fs.appendFileSync(path.join(EVID_DIR, name), `# run_at ${stamp}\n# 字段：AC\t状态项\t期望值\t实测值\t证据文件\n`);
}

function record(ac: string, item: string, expected: string, actual: string, evidence: string) {
  const line = `${ac}\t${item}\t期望=${expected}\t实测=${actual}\t证据=${evidence}`;
  fs.appendFileSync(path.join(EVID_DIR, `ac-${ac}-states.log`), line + "\n");
  fs.appendFileSync(path.join(EVID_DIR, "ac-states.log"), line + "\n");
}

async function snap(page: Page, name: string, target?: Locator) {
  const file = path.join(SHOT_DIR, name);
  if (target) await target.screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: true });
  return await logShot(name);
}

async function snapViewport(page: Page, name: string) {
  const file = path.join(SHOT_DIR, name);
  await page.screenshot({ path: file, fullPage: false });
  await logShot(name);
}

function logShot(name: string) {
  const size = fs.statSync(path.join(SHOT_DIR, name)).size;
  fs.appendFileSync(path.join(EVID_DIR, "screenshots.txt"), `${name}\t${size} bytes\n`);
  return size;
}

/* ============ AC1 双画板 + 汉堡菜单 ============ */
test.describe("AC1 桌面 1440 与移动 375 两套画板，移动端汉堡菜单", () => {
  test("AC1 双视口画板与汉堡展开收起", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.locator(".nav-links")).toBeVisible();
    await expect(page.locator("#hamburger")).toBeHidden();
    const shotDesktop = await snap(page, "board-desktop-1440.png");
    record("AC1", "viewports", "2", "2", "board-desktop-1440.png");
    record("AC1", "nav_visible_desktop", "1", (await page.locator(".nav-links").isVisible()) ? "1" : "0", "board-desktop-1440.png");
    record("AC1", "nav_items_desktop", "5", String(await page.locator(".nav-links a").count()), "board-desktop-1440.png");
    record("AC1", "desktop_png_bytes", ">0", String(shotDesktop), "board-desktop-1440.png");

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(page.locator("#hamburger")).toBeVisible();
    await expect(page.locator(".nav-links")).toBeHidden();
    const widths = await page.evaluate(() => ({
      html: document.documentElement.scrollWidth,
      body: document.body.scrollWidth
    }));
    expect(widths.html).toBe(375);
    record("AC1", "no_horizontal_scroll", "375", String(widths.html), "board-mobile-375.png");
    record("AC1", "hamburger_on_mobile", "1", (await page.locator("#hamburger").isVisible()) ? "1" : "0", "board-mobile-375.png");
    await snap(page, "board-mobile-375.png");

    await page.locator("#hamburger").click();
    await expect(page.locator("#mobile-drawer")).toBeVisible();
    await expect(page.locator("#hamburger")).toHaveAttribute("aria-expanded", "true");
    record("AC1", "menu_toggle", "aria-expanded true + 抽屉可见", "aria-expanded=true, drawer=true", "mobile-menu-open.png");
    record("AC1", "drawer_links", "5 links + 1 apply button", `${await page.locator("#mobile-drawer .drawer-links a").count()} links, ${await page.locator("#mobile-drawer .drawer-apply").count()} button`, "mobile-menu-open.png");
    await page.waitForFunction(() => {
      const drawer = document.getElementById("mobile-drawer");
      if (!drawer) return false;
      const rect = drawer.getBoundingClientRect();
      return drawer.classList.contains("is-open") && rect.right <= window.innerWidth + 1 && rect.left >= 0;
    });
    await page.waitForTimeout(350);
    const drawerBox = await page.locator("#mobile-drawer").boundingBox();
    record("AC1", "drawer_geometry", `left>=0, width=330@375`, `left=${Math.round(drawerBox?.x || 0)}, width=${Math.round(drawerBox?.width || 0)}`, "mobile-menu-open.png");
    await snapViewport(page, "mobile-menu-open.png");

    await page.locator("#drawer-close").click();
    await expect(page.locator("#hamburger")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#mobile-drawer")).toBeHidden();
    record("AC1", "menu_toggle_closed", "aria-expanded false + 抽屉隐藏", `aria-expanded=${await page.locator("#hamburger").getAttribute("aria-expanded")}, drawer hidden=${await page.locator("#mobile-drawer").isHidden()}`, "board-mobile-375.png");

    await page.setViewportSize({ width: 769, height: 900 });
    await page.goto("/");
    await expect(page.locator(".nav-links")).toBeVisible();
    record("AC1", "breakpoint_769", "1", (await page.locator(".nav-links").isVisible()) ? "1" : "0", "e2e-run.log");
    await page.setViewportSize({ width: 767, height: 900 });
    await expect(page.locator("#hamburger")).toBeVisible();
    record("AC1", "breakpoint_767", "1", (await page.locator("#hamburger").isVisible()) ? "1" : "0", "e2e-run.log");
  });
});

/* ============ AC2 8 个区块 ============ */
test.describe("AC2 导航/首屏/数据条/空间卡/近期活动/Logo 墙/播客专区/页脚", () => {
  test("AC2 八区块齐全、顺序正确且各自可见", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const sections = page.locator("[data-section]");
    await expect(sections).toHaveCount(8);
    const names = await sections.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-section-name")));
    expect(names).toEqual(["导航", "首屏", "数据条", "空间类型卡", "近期活动", "Logo 墙", "播客专区", "页脚"]);
    record("AC2", "sections", "8", String(names.length), "board-desktop-1440.png");
    record("AC2", "section_names_exact", "8 逐字一致", names.join(" / "), "board-desktop-1440.png");

    const pairs: Array<[string, string]> = [["nav", "导航"], ["hero", "首屏"], ["stats", "数据条"], ["spaces", "空间类型卡"], ["events", "近期活动"], ["logos", "Logo 墙"], ["podcasts", "播客专区"], ["footer", "页脚"]];
    for (const [key, name] of pairs) {
      await expect(page.locator(`[data-section="${key}"]`)).toBeVisible();
      record("AC2", `section_visible_${key}`, name, "可见", "board-desktop-1440.png");
    }

    await expect(page.locator("#stat-list .stat-item")).toHaveCount(4);
    const statItems = await page.locator("#stat-list .stat-item").evaluateAll((nodes) =>
      nodes.map((node) => {
        const label = (node.querySelector(".stat-label")?.textContent || "").trim();
        const value = (node.querySelector(".stat-value")?.textContent || "").replace(/\s+/g, "");
        return { stat: node.getAttribute("data-stat"), label, value };
      })
    );
    expect(statItems.map((item) => item.label)).toEqual(["在驻会员企业数", "举办活动场次", "促成对接次数", "可用工位数"]);
    expect(statItems.map((item) => item.value)).toEqual(["96家", "412场", "2,860次", "128个"]);
    record("AC2", "stats_values", "在驻会员企业数96家/举办活动场次412场/促成对接次数2,860次/可用工位数128个", statItems.map((item) => item.label + item.value).join("；"), "board-desktop-1440.png");
    await expect(page.locator(".space-grid .space-card")).toHaveCount(4);
    await expect(page.locator("#event-list .event-row")).toHaveCount(3);
    await expect(page.locator("#logo-grid .logo-cell")).toHaveCount(12);
    await expect(page.locator(".podcast-grid .podcast-card")).toHaveCount(3);
    record("AC2", "data_items", "4", String(await page.locator("#stat-list .stat-item").count()), "board-desktop-1440.png");
    record("AC2", "space_cards", "4", String(await page.locator(".space-grid .space-card").count()), "board-desktop-1440.png");
    record("AC2", "recent_events", "3", String(await page.locator("#event-list .event-row").count()), "board-desktop-1440.png");
    record("AC2", "logo_wall", "12", String(await page.locator("#logo-grid .logo-cell").count()), "board-desktop-1440.png");
    record("AC2", "podcasts", "3", String(await page.locator(".podcast-grid .podcast-card").count()), "board-desktop-1440.png");
    record("AC2", "stats_note", "含虚构标注", (await page.locator(".stats-note").innerText()).trim(), "board-desktop-1440.png");
    record("AC2", "icp_text", "示例备案号", (await page.locator("#icp-note").innerText()).trim(), "board-desktop-1440.png");
  });
});

/* ============ AC3 预约参观三步 ============ */
test.describe("AC3 预约参观：填写 → 提交 → 已收到", () => {
  test("AC3 表单校验、提交中、已收到与回显", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.locator("#hero-booking").click();
    await expect(page.locator("#booking-dialog")).toBeVisible();
    await expect(page.locator("#booking-submit")).toBeDisabled();
    record("AC3", "button_disabled_until_valid", "1", "1（空表单禁用）", "booking-form.png");

    await page.locator("#bk-name").fill("示例用户");
    await page.locator("#bk-company").fill("示例科技有限公司");
    await page.locator("#bk-date").fill("2027-01-20");
    await page.locator("#bk-phone").fill("1380000123");
    await expect(page.locator("#booking-submit")).toBeDisabled();
    record("AC3", "disabled_at_10_digits", "1", "1（10 位手机号仍禁用）", "booking-form.png");

    await page.locator("#bk-phone").fill("13800001234");
    await expect(page.locator("#booking-submit")).toBeEnabled();
    record("AC3", "enabled_at_11_digits", "1", "1", "booking-form.png");
    await snap(page, "booking-form.png", page.locator("#booking-dialog"));

    await page.locator("#booking-submit").click();
    await expect(page.locator("#booking-loading")).toBeVisible();
    record("AC3", "state_submitting", "提交中可见", "提交中可见", "booking-submitting.png");
    await snap(page, "booking-submitting.png", page.locator("#booking-dialog"));

    await expect(page.locator("#booking-result")).toBeVisible({ timeout: 8000 });
    const doneText = await page.locator("#booking-result .result-text").innerText();
    expect(doneText).toContain("已收到，工作人员将联系你");
    record("AC3", "booking_flow_steps", "3", "3（表单→提交中→已收到）", "booking-done.png");
    record("AC3", "submitted_text", "已收到，工作人员将联系你", doneText.trim(), "booking-done.png");
    record("AC3", "recap_phone", "回显 13800001234", (await page.locator("#recap-phone").innerText()).trim(), "booking-done.png");
    await snap(page, "booking-done.png", page.locator("#booking-dialog"));
    await page.locator("#booking-result [data-close=booking]").click();
    await expect(page.locator("#booking-dialog")).toBeHidden();
  });

  test("AC3 提交失败状态保留输入并可重试", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?booking=fail");
    await page.locator("#hero-booking").click();
    await page.locator("#bk-name").fill("示例用户");
    await page.locator("#bk-phone").fill("13800001234");
    await page.locator("#bk-company").fill("示例科技有限公司");
    await page.locator("#bk-date").fill("2027-01-20");
    await page.locator("#booking-submit").click();
    await expect(page.locator("#booking-error")).toBeVisible({ timeout: 8000 });
    await expect(page.locator("#booking-error .result-text")).toContainText("ERR-SITE-5011");
    await snap(page, "booking-error.png", page.locator("#booking-dialog"));
    await page.locator("#booking-retry").click();
    await expect(page.locator("#booking-form-panel")).toBeVisible();
    await expect(page.locator("#bk-phone")).toHaveValue("13800001234");
    record("AC3", "error_keep_input", "1", "1（重试后手机号保留）", "booking-error.png");
  });

  test("AC3 导航、首屏与抽屉入口统一打开同一个预约弹层", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.locator('.nav-actions [data-open="booking"]').click();
    await expect(page.locator("#booking-dialog")).toBeVisible();
    await expect(page.locator("#booking-title")).toHaveText("预约参观");
    record("AC3", "nav_entry_same_dialog", "预约参观弹层", "#booking-dialog 可见", "e2e-run.log");
    await page.locator('#booking-dialog .dialog-close[data-close="booking"]').click();
    await expect(page.locator("#booking-dialog")).toBeHidden();

    await page.locator('.hero-actions .btn-primary[data-open="booking"]').click();
    await expect(page.locator("#booking-dialog")).toBeVisible();
    record("AC3", "hero_entry_same_dialog", "预约参观弹层", "#booking-dialog 可见", "e2e-run.log");
    await page.locator('#booking-dialog .dialog-close[data-close="booking"]').click();
    await expect(page.locator("#booking-dialog")).toBeHidden();

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await page.locator("#hamburger").click();
    await page.locator("#mobile-drawer .drawer-apply").click();
    await expect(page.locator("#booking-dialog")).toBeVisible();
    record("AC3", "drawer_entry_same_dialog", "预约参观弹层", "#booking-dialog 可见", "e2e-run.log");
  });

  test("AC3 提交幂等：连点两次只发生一次 loading 与一次 done", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.locator("#hero-booking").click();
    await page.locator("#bk-name").fill("示例用户");
    await page.locator("#bk-phone").fill("13800001234");
    await page.locator("#bk-company").fill("示例科技有限公司");
    await page.locator("#bk-date").fill("2027-01-20");
    await page.evaluate(() => {
      const dialog = document.getElementById("booking-dialog");
      const states: string[] = [];
      (window as unknown as { __bookingStates: string[] }).__bookingStates = states;
      if (dialog) {
        new MutationObserver(() => states.push(dialog.getAttribute("data-booking-state") || "")).observe(dialog, { attributes: true, attributeFilter: ["data-booking-state"] });
      }
      const form = document.getElementById("booking-form") as HTMLFormElement | null;
      if (form) { form.requestSubmit(); form.requestSubmit(); }
    });
    await expect(page.locator("#booking-submit")).toBeDisabled();
    await expect(page.locator("#booking-loading")).toBeVisible();
    await expect(page.locator("#booking-result")).toBeVisible({ timeout: 8000 });
    const states = await page.evaluate(() => (window as unknown as { __bookingStates: string[] }).__bookingStates);
    expect(states).toEqual(["loading", "done"]);
    await expect(page.locator("#booking-result .result-text")).toHaveCount(1);
    record("AC3", "double_submit_idempotent", "states loading→done 各 1 次，结果文案 1 处", states.join("→") + "，结果文案 1 处", "e2e-run.log");
  });

  test("AC3 提交中关闭弹层取消定时器，重开后可正常提交", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.locator("#hero-booking").click();
    await page.locator("#bk-name").fill("示例用户");
    await page.locator("#bk-phone").fill("13800001234");
    await page.locator("#bk-company").fill("示例科技有限公司");
    await page.locator("#bk-date").fill("2027-01-20");
    await page.locator("#booking-submit").click();
    await expect(page.locator("#booking-loading")).toBeVisible();
    await page.locator('#booking-dialog .dialog-close[data-close="booking"]').click();
    await expect(page.locator("#booking-dialog")).toBeHidden();
    await page.waitForTimeout(1700);
    await expect(page.locator("#booking-result")).toBeHidden();
    await expect(page.locator("#booking-dialog")).toHaveAttribute("data-booking-state", "form");
    record("AC3", "close_during_submit_cancels_timer", "关闭后 1.7s 无迟到成功态", (await page.locator("#booking-result").isHidden()) ? "无迟到成功态" : "出现迟到成功态", "e2e-run.log");

    await page.locator("#hero-booking").click();
    await expect(page.locator("#booking-dialog")).toBeVisible();
    await expect(page.locator("#booking-form-panel")).toBeVisible();
    await page.locator("#bk-name").fill("示例用户");
    await page.locator("#bk-phone").fill("13800001234");
    await page.locator("#bk-company").fill("示例科技有限公司");
    await page.locator("#bk-date").fill("2027-02-10");
    await page.locator("#booking-submit").click();
    await expect(page.locator("#booking-result")).toBeVisible({ timeout: 8000 });
    record("AC3", "resubmit_after_close", "重开后提交成功", "已收到", "e2e-run.log");
  });
});

/* ============ AC4 无真实联系方式 ============ */
function scanContacts(raw: string) {
  const patterns: Array<[string, RegExp]> = [
    ["phone_hits", /1[3-9][0-9]{9}/g],
    ["landline_hits", /0[0-9]{2,3}[- ]?[0-9]{7,8}/g],
    ["email_hits", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
    ["address_hits", /[\u4e00-\u9fa5]{2,10}(路|街|大道|巷)\s*[0-9]{0,4}\s*号|\b[0-9]{1,3}\s*号\s*(楼|室|院)/g],
    ["domain_hits", /(?:https?:\/\/|www\.)[^\s"'<>]+|\b[a-z0-9.-]+\.[a-z]{2,6}\.(com|cn|net|org)\b/gi]
  ];
  const out: Record<string, string[]> = {};
  for (const [key, re] of patterns) out[key] = [...raw.matchAll(re)].map((m) => m[0]);
  return out;
}

test.describe("AC4 画板中不出现真实地址、手机号或真实联系方式", () => {
  test("AC4 首页与空间锚点页文本属性扫描为 0 命中", async ({ page }) => {
    const raws: string[] = [];
    const visited: string[] = [];
    for (const url of ["/", "/space.html"]) {
      await page.goto(url);
      visited.push(url);
      raws.push(await page.evaluate(() => document.documentElement.outerHTML));
    }
    const raw = raws.join("\n");
    const hits = scanContacts(raw);
    const total = Object.values(hits).reduce((sum, list) => sum + list.length, 0);
    expect(total).toBe(0);
    for (const [key, list] of Object.entries(hits)) {
      record("AC4", key, "0", String(list.length), "ac-AC4-states.log");
    }
    record("AC4", "no_real_contact", "1", total === 0 ? "1" : "0", "ac-AC4-states.log");
    record("AC4", "pages_scanned", "2", visited.join(" + "), "ac-AC4-states.log");
    fs.writeFileSync(path.join(EVID_DIR, "contact-scan.log"), `${new Date().toISOString()} pages=${visited.join(",")} total_hits=${total} ${JSON.stringify(hits)}\n`);

    await page.goto("/");
    const telMail = await page.evaluate(() => document.querySelectorAll('a[href^="tel:"], a[href^="mailto:"]').length);
    expect(telMail).toBe(0);
    record("AC4", "tel_mailto_links", "0", String(telMail), "ac-AC4-states.log");
  });

  test("AC4 反向对照：故意写入手机号与地址时检查必须变红", async ({ page }) => {
    await page.goto("/");
    const injected = await page.evaluate(() => {
      const node = document.createElement("div");
      node.id = "negative-control";
      node.style.display = "none";
      node.textContent = "13800001234 示例路 88 号 demo@example.com www.example-shop.com";
      document.body.appendChild(node);
      return document.documentElement.outerHTML;
    });
    const hits = scanContacts(injected);
    const expectedMin: Record<string, number> = { phone_hits: 1, address_hits: 1, email_hits: 1, domain_hits: 1 };
    for (const [key, min] of Object.entries(expectedMin)) {
      expect(hits[key].length).toBeGreaterThanOrEqual(min);
      record("AC4", `negative_${key}`, `>=${min}`, String(hits[key].length), "ac-AC4-states.log");
    }
    record("AC4", "negative_control_red", "1", "1", "ac-AC4-states.log");
  });
});

/* ============ 状态：活动为空 / 图片加载失败 ============ */
test.describe("状态覆盖：近期活动为空、图片加载失败", () => {
  test("近期活动为空时整块隐藏", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?events=none");
    await expect(page.locator('[data-section="events"]')).toBeHidden();
    record("STATES", "events_empty_hidden", "1（整块隐藏）", (await page.locator('[data-section="events"]').isHidden()) ? "1" : "0", "events-empty.png");
    await snap(page, "events-empty.png", page.locator('[data-section="spaces"]'));
  });

  test("图片加载失败显示纹理回退", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.evaluate(() => {
      const img = document.getElementById("venue-photo");
      if (img) img.src = "/assets/missing-for-error-state.png";
    });
    await expect(page.locator("#img-fallback")).toBeVisible();
    const fallbackText = await page.locator("#img-fallback").innerText();
    expect(fallbackText).toContain("图片未能加载，已显示示意纹理");
    record("STATES", "image_error_fallback", "1（显示纹理回退）", "1", "image-error-fallback.png");
    await snap(page, "image-error-fallback.png", page.locator(".venue-photo"));
  });
});

/* ============ 导航吸顶、锚点滚动、空间卡跳转 ============ */
test.describe("交互：导航吸顶、锚点滚动、空间卡锚点跳转、播客播放态", () => {
  test("导航吸顶与同页锚点滚动", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.evaluate(() => window.scrollTo(0, 1600));
    const box = await page.locator(".site-nav").boundingBox();
    expect(box && box.y).toBe(0);
    await expect(page.locator(".site-nav")).toHaveClass(/is-scrolled/);
    record("STATES", "sticky_nav", "吸顶 y=0 + is-scrolled", `y=${box?.y}`, "e2e-run.log");
    await page.locator('.nav-links a[href="#events"]').click();
    const topOf = () => page.locator('[data-section="events"]').evaluate((node) => Math.round(node.getBoundingClientRect().top));
    await expect.poll(topOf, { timeout: 6000 }).toBeLessThan(300);
    const eventsTop = await topOf();
    expect(eventsTop).toBeLessThan(300);
    record("STATES", "anchor_scroll", "活动区块进入视口", `top=${Math.round(eventsTop)}`, "e2e-run.log");
  });

  test("空间卡跳转到空间页对应锚点并高亮", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.locator('.space-card[data-anchor="open-desk"]').click();
    await expect(page).toHaveURL(/space\.html#open-desk$/);
    await expect(page.locator("#open-desk")).toHaveClass(/is-target/);
    const landed = new URL(page.url());
    record("STATES", "space_anchor_jump", "/space.html#open-desk + 目标高亮", landed.pathname + landed.hash, "space-anchor-open-desk.png");
    await snap(page, "space-anchor-open-desk.png");
  });

  test("播客播放按钮切换播放态", async ({ page }) => {
    await page.goto("/");
    const btn = page.locator(".play-btn").first();
    await btn.click();
    await expect(btn).toHaveAttribute("aria-pressed", "true");
    await expect(btn.locator(".play-text")).toHaveText("暂停");
    record("STATES", "podcast_toggle_on", "true", "true", "e2e-run.log");
    await btn.click();
    await expect(btn).toHaveAttribute("aria-pressed", "false");
    record("STATES", "podcast_toggle_off", "false", "false", "e2e-run.log");
  });
});
