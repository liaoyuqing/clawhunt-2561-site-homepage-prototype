/* S1-PROTO-033 官网首页原型交互脚本（无框架、无网络请求、无真实提交） */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);
  var bookingShouldFail = params.get("booking") === "fail";
  var eventsShouldBeEmpty = params.get("events") === "none";

  /* ---------- 导航吸顶 ---------- */
  var siteNav = document.querySelector(".site-nav");
  if (siteNav) {
    var onScroll = function () {
      siteNav.classList.toggle("is-scrolled", window.scrollY > 8);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ---------- 移动端抽屉 ---------- */
  var hamburger = document.getElementById("hamburger");
  var drawer = document.getElementById("mobile-drawer");
  var backdrop = document.getElementById("drawer-backdrop");
  var drawerClose = document.getElementById("drawer-close");

  function setDrawer(open) {
    if (!drawer || !hamburger) return;
    if (open) {
      drawer.hidden = false;
      if (backdrop) backdrop.hidden = false;
      window.requestAnimationFrame(function () { drawer.classList.add("is-open"); });
      hamburger.setAttribute("aria-expanded", "true");
      hamburger.setAttribute("aria-label", "收起导航菜单");
      document.body.style.overflow = "hidden";
    } else {
      drawer.classList.remove("is-open");
      hamburger.setAttribute("aria-expanded", "false");
      hamburger.setAttribute("aria-label", "展开导航菜单");
      document.body.style.overflow = "";
      window.setTimeout(function () {
        drawer.hidden = true;
        if (backdrop) backdrop.hidden = true;
      }, 200);
    }
  }

  if (hamburger && drawer) {
    hamburger.addEventListener("click", function () {
      setDrawer(hamburger.getAttribute("aria-expanded") !== "true");
    });
    if (drawerClose) drawerClose.addEventListener("click", function () { setDrawer(false); });
    if (backdrop) backdrop.addEventListener("click", function () { setDrawer(false); });
    drawer.querySelectorAll("a, button").forEach(function (node) {
      node.addEventListener("click", function () { setDrawer(false); });
    });
    window.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && hamburger.getAttribute("aria-expanded") === "true") setDrawer(false);
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 768 && hamburger.getAttribute("aria-expanded") === "true") setDrawer(false);
    });
  }

  /* ---------- 弹层通用开关 ---------- */
  function openDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "open");
    }
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  document.querySelectorAll("[data-open]").forEach(function (trigger) {
    trigger.addEventListener("click", function () {
      var name = trigger.getAttribute("data-open");
      if (name === "booking") { resetBooking(); openDialog(document.getElementById("booking-dialog")); }
    });
  });

  document.querySelectorAll("[data-close]").forEach(function (trigger) {
    trigger.addEventListener("click", function () {
      var name = trigger.getAttribute("data-close");
      if (name === "booking") closeDialog(document.getElementById("booking-dialog"));
      if (name === "event") closeDialog(document.getElementById("event-dialog"));
    });
  });

  ["booking-dialog", "event-dialog"].forEach(function (id) {
    var dialog = document.getElementById(id);
    if (!dialog) return;
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) closeDialog(dialog);
    });
  });

  /* ---------- 近期活动：空数据整块隐藏 ---------- */
  var eventsSection = document.querySelector('[data-section="events"]');
  var eventList = document.getElementById("event-list");
  if (eventsSection && (eventsShouldBeEmpty || !eventList || eventList.children.length === 0)) {
    eventsSection.hidden = true;
    eventsSection.setAttribute("data-empty", "true");
  }

  /* ---------- 活动详情弹层 ---------- */
  var eventDialog = document.getElementById("event-dialog");
  var eventDescMap = {
    salon: "围绕会员空间的日常运营、活动排期与转化路径做一次闭门交流，现场含 20 分钟自由讨论。",
    podcast: "创始人对谈现场录制，讨论从场地运营走向资源连接的关键动作，观众席开放 40 个名额。",
    live: "六家会员企业依次发布合作需求，直播间同步开放提问与对接登记，活动回放仅对会员开放。"
  };

  document.querySelectorAll("[data-event-open]").forEach(function (button) {
    button.addEventListener("click", function () {
      var key = button.getAttribute("data-event-open");
      var row = button.closest(".event-row");
      if (!row || !eventDialog) return;
      document.getElementById("event-dialog-title").textContent = row.getAttribute("data-title") || "活动详情";
      document.getElementById("event-dialog-type").textContent = "CALENDAR / " + (row.getAttribute("data-type") || "活动");
      document.getElementById("event-detail-time").textContent = (row.getAttribute("data-date") || "") + " " + (row.getAttribute("data-time") || "");
      document.getElementById("event-detail-venue").textContent = row.getAttribute("data-venue") || "示例场地";
      document.getElementById("event-detail-type-text").textContent = row.getAttribute("data-type") || "活动";
      document.getElementById("event-detail-desc").textContent = eventDescMap[key] || "示例活动描述。";
      openDialog(eventDialog);
    });
  });

  /* ---------- 播客播放态 ---------- */
  document.querySelectorAll(".play-btn").forEach(function (button) {
    button.addEventListener("click", function () {
      var playing = button.getAttribute("aria-pressed") === "true";
      button.setAttribute("aria-pressed", playing ? "false" : "true");
      var icon = button.querySelector(".play-icon");
      var text = button.querySelector(".play-text");
      if (icon) icon.textContent = playing ? "▶" : "❚❚";
      if (text) text.textContent = playing ? "播放" : "暂停";
    });
  });

  /* ---------- 图片加载失败回退 ---------- */
  var venuePhoto = document.getElementById("venue-photo");
  var imgFallback = document.getElementById("img-fallback");
  if (venuePhoto && imgFallback) {
    var showFallback = function () {
      venuePhoto.hidden = true;
      imgFallback.hidden = false;
    };
    venuePhoto.addEventListener("error", showFallback);
    if (venuePhoto.complete && venuePhoto.naturalWidth === 0) showFallback();
  }

  /* ---------- 预约参观表单 ---------- */
  var bookingDialog = document.getElementById("booking-dialog");
  var bookingForm = document.getElementById("booking-form");
  var formPanel = document.getElementById("booking-form-panel");
  var loadingPanel = document.getElementById("booking-loading");
  var resultPanel = document.getElementById("booking-result");
  var errorPanel = document.getElementById("booking-error");
  var submitBtn = document.getElementById("booking-submit");
  var statusLine = document.getElementById("booking-form-status");
  var retryBtn = document.getElementById("booking-retry");
  var submitTimer = null;
  var bookingState = "idle";

  var fields = {
    name: document.getElementById("bk-name"),
    phone: document.getElementById("bk-phone"),
    company: document.getElementById("bk-company"),
    date: document.getElementById("bk-date")
  };

  function isoToday() {
    var now = new Date();
    var offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  }

  if (fields.date) {
    var tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    fields.date.min = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  var validators = {
    name: function (value) { var v = value.trim(); return v.length >= 2 && v.length <= 20; },
    phone: function (value) { return /^1[3-9][0-9]{9}/.test(value.trim()) && value.trim().length === 11; },
    company: function (value) { var v = value.trim(); return v.length >= 2 && v.length <= 40; },
    date: function (value) { return Boolean(value) && value > isoToday(); }
  };

  function isFieldValid(key) {
    var input = fields[key];
    if (!input) return false;
    return validators[key](input.value);
  }

  function isValidForm() {
    return Object.keys(fields).every(function (key) { return isFieldValid(key); });
  }

  function paintValidity() {
    Object.keys(fields).forEach(function (key) {
      var input = fields[key];
      if (!input) return;
      var value = input.value.trim();
      if (value === "") input.removeAttribute("aria-invalid");
      else input.setAttribute("aria-invalid", isFieldValid(key) ? "false" : "true");
    });
    var valid = isValidForm();
    if (submitBtn) submitBtn.disabled = !valid;
    if (statusLine) {
      statusLine.textContent = valid ? "四项信息已填写完整，可以提交。" : "请完整填写四项信息后提交。";
    }
  }

  function resetBooking() {
    if (submitTimer) { window.clearTimeout(submitTimer); submitTimer = null; }
    bookingState = "idle";
    Object.keys(fields).forEach(function (key) {
      if (fields[key]) fields[key].disabled = false;
    });
    if (submitBtn) {
      submitBtn.textContent = "提交预约";
      submitBtn.setAttribute("aria-busy", "false");
    }
    if (bookingForm) {
      bookingForm.reset();
      bookingForm.hidden = false;
    }
    if (formPanel) formPanel.hidden = false;
    if (loadingPanel) loadingPanel.hidden = true;
    if (resultPanel) resultPanel.hidden = true;
    if (errorPanel) errorPanel.hidden = true;
    if (bookingDialog) bookingDialog.setAttribute("data-booking-state", "form");
    paintValidity();
  }

  function setLoading(isLoading) {
    if (submitBtn) {
      submitBtn.disabled = isLoading || !isValidForm();
      submitBtn.textContent = isLoading ? "提交中…" : "提交预约";
      submitBtn.setAttribute("aria-busy", isLoading ? "true" : "false");
    }
    Object.keys(fields).forEach(function (key) {
      if (fields[key]) fields[key].disabled = isLoading;
    });
    if (loadingPanel) loadingPanel.hidden = !isLoading;
    if (statusLine && isLoading) statusLine.textContent = "正在提交，请稍候…";
    if (bookingDialog) bookingDialog.setAttribute("data-booking-state", isLoading ? "loading" : "form");
  }

  function showSuccess() {
    var data = {};
    Object.keys(fields).forEach(function (key) { data[key] = fields[key] ? fields[key].value.trim() : ""; });
    var recap = {
      name: document.getElementById("recap-name"),
      phone: document.getElementById("recap-phone"),
      company: document.getElementById("recap-company"),
      date: document.getElementById("recap-date")
    };
    if (recap.name) recap.name.textContent = data.name;
    if (recap.phone) recap.phone.textContent = data.phone;
    if (recap.company) recap.company.textContent = data.company;
    if (recap.date) recap.date.textContent = data.date;
    if (bookingForm) bookingForm.hidden = true;
    if (formPanel) formPanel.hidden = true;
    if (loadingPanel) loadingPanel.hidden = true;
    if (errorPanel) errorPanel.hidden = true;
    if (resultPanel) { resultPanel.hidden = false; resultPanel.scrollTop = 0; }
    if (bookingDialog) bookingDialog.setAttribute("data-booking-state", "done");
    var closeButton = resultPanel ? resultPanel.querySelector("[data-close=booking]") : null;
    if (closeButton) closeButton.focus();
  }

  function showFailure() {
    if (formPanel) formPanel.hidden = true;
    if (loadingPanel) loadingPanel.hidden = true;
    if (resultPanel) resultPanel.hidden = true;
    if (errorPanel) errorPanel.hidden = false;
    if (bookingDialog) bookingDialog.setAttribute("data-booking-state", "error");
  }

  function submitBooking() {
    if (bookingState === "submitting") return;
    if (!isValidForm()) return;
    bookingState = "submitting";
    setLoading(true);
    submitTimer = window.setTimeout(function () {
      submitTimer = null;
      setLoading(false);
      if (bookingShouldFail) { bookingState = "error"; showFailure(); }
      else { bookingState = "done"; showSuccess(); }
    }, 1400);
  }

  if (bookingForm) {
    Object.keys(fields).forEach(function (key) {
      if (!fields[key]) return;
      fields[key].addEventListener("input", paintValidity);
      fields[key].addEventListener("change", paintValidity);
    });
    bookingForm.addEventListener("submit", function (event) {
      event.preventDefault();
      submitBooking();
    });
    paintValidity();
  }

  if (retryBtn) {
    retryBtn.addEventListener("click", function () {
      bookingState = "idle";
      if (errorPanel) errorPanel.hidden = true;
      if (formPanel) formPanel.hidden = false;
      if (bookingForm) bookingForm.hidden = false;
      if (bookingDialog) bookingDialog.setAttribute("data-booking-state", "form");
      paintValidity();
    });
  }

  if (bookingDialog) {
    bookingDialog.addEventListener("close", function () {
      /* 关闭弹层即取消进行中的定时器并复位，避免提交中关闭后迟到写入 */
      resetBooking();
    });
  }

  /* ---------- 空间页锚点高亮 ---------- */
  var anchorBlocks = document.querySelectorAll(".anchor-block");
  function highlightAnchor() {
    var hash = window.location.hash.replace("#", "");
    anchorBlocks.forEach(function (block) {
      block.classList.toggle("is-target", Boolean(hash) && block.id === hash);
    });
    if (hash) {
      var target = document.getElementById(hash);
      if (target) target.scrollIntoView({ block: "center" });
    }
  }
  if (anchorBlocks.length) {
    window.addEventListener("hashchange", highlightAnchor);
    highlightAnchor();
  }
})();
