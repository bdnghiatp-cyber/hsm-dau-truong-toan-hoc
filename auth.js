/**
 * auth.js - Hệ thống xác thực tài khoản học sinh dùng chung (Khối 6-9)
 * Dùng chung cho index.html và các file game trong thư mục games/
 *
 * Cách dùng trong mỗi file game (ví dụ game Khối 6):
 *   <script src="../auth.js"></script>
 *   <script>
 *     AuthSystem.init({
 *       requiredGrade: 6, // null nếu ở trang chủ index.html
 *       homeUrl: '../index.html',
 *       onReady: (account) => {
 *         // account = { username, fullName, className, grade, mustChangePassword }
 *         console.log('Đã đăng nhập:', account);
 *       }
 *     });
 *   </script>
 */

(function (window) {
  const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwIAPf-_SYUZpyZ-TKGW-CnE8li-Fhs6-XRrddqjgWkYox7xuz-Wq3dVFIzlY1HYS60DQ/exec";
  const SESSION_KEY = "hsm_student_session_v1";
  const BRUTE_FORCE_KEY = "hsm_login_bruteforce_v1";
  const MAX_FAILED_ATTEMPTS = 5;
  const LOCK_DURATION_MS = 60 * 60 * 1000; // 1 giờ

  let currentConfig = { requiredGrade: null, homeUrl: "../index.html", onReady: null };

  function injectStyles() {
    if (document.getElementById("hsm-auth-styles")) return;
    const style = document.createElement("style");
    style.id = "hsm-auth-styles";
    style.textContent = `
      .hsm-auth-overlay {
        position: fixed; inset: 0; z-index: 99999;
        background: rgba(7, 13, 31, 0.88);
        backdrop-filter: blur(8px);
        display: flex; align-items: center; justify-content: center;
        padding: 16px; font-family: 'Be Vietnam Pro', system-ui, sans-serif;
      }
      .hsm-auth-card {
        width: 100%; max-width: 420px;
        background: linear-gradient(165deg, #101d3b, #0b132b);
        border: 1.5px solid rgba(251, 191, 36, 0.45);
        border-radius: 22px; padding: 24px 26px; color: #f8fafc;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
      }
      .hsm-auth-card h2 { font-size: 1.35rem; font-weight: 800; color: #fde047; margin: 0 0 6px; }
      .hsm-auth-card p { font-size: 0.86rem; color: #cbd5e1; margin: 0 0 16px; line-height: 1.5; }
      .hsm-auth-field { margin-bottom: 12px; }
      .hsm-auth-field label { display: block; font-size: 0.8rem; font-weight: 700; color: #e2e8f0; margin-bottom: 5px; }
      .hsm-auth-field input {
        width: 100%; box-sizing: border-box; padding: 11px 14px;
        border-radius: 12px; border: 1.5px solid #334155;
        background: #0f172a; color: #fff; font-size: 0.95rem; font-weight: 600; outline: none;
      }
      .hsm-auth-field input:focus { border-color: #38bdf8; }
      .hsm-auth-btn {
        width: 100%; padding: 12px 16px; border: none; border-radius: 12px;
        background: linear-gradient(135deg, #2563eb, #4f46e5);
        color: #fff; font-weight: 800; font-size: 0.95rem; cursor: pointer;
        margin-top: 4px;
      }
      .hsm-auth-btn:disabled { opacity: 0.55; cursor: not-allowed; }
      .hsm-auth-btn-sec {
        width: 100%; padding: 10px 14px; border-radius: 12px;
        border: 1.5px solid #475569; background: transparent;
        color: #e2e8f0; font-weight: 700; font-size: 0.88rem; cursor: pointer; margin-top: 8px;
        text-decoration: none; display: inline-block; text-align: center; box-sizing: border-box;
      }
      .hsm-auth-err {
        background: rgba(220, 38, 38, 0.18); border: 1px solid #ef4444;
        color: #fecaca; border-radius: 10px; padding: 8px 12px;
        font-size: 0.82rem; font-weight: 700; margin-bottom: 12px; display: none;
      }
      .hsm-auth-ok {
        background: rgba(16, 185, 129, 0.18); border: 1px solid #10b981;
        color: #a7f3d0; border-radius: 10px; padding: 8px 12px;
        font-size: 0.82rem; font-weight: 700; margin-bottom: 12px; display: none;
      }
      .hsm-user-bar {
        position: fixed; bottom: 12px; right: 12px; z-index: 9990;
        background: rgba(11, 19, 43, 0.88); backdrop-filter: blur(8px);
        border: 1px solid rgba(251, 191, 36, 0.4); border-radius: 999px;
        padding: 6px 12px; display: flex; align-items: center; gap: 8px;
        font-size: 0.78rem; color: #f8fafc; font-family: 'Be Vietnam Pro', system-ui, sans-serif;
        box-shadow: 0 8px 20px rgba(0,0,0,0.4);
      }
      .hsm-user-bar button {
        background: rgba(255,255,255,0.12); color: #fde047; border: none;
        border-radius: 999px; padding: 4px 9px; font-size: 0.74rem; font-weight: 700; cursor: pointer;
      }
    `;
    document.head.appendChild(style);
  }

  function getSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setSession(account) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(account));
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
  }

  async function apiPost(payload) {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    return await res.json();
  }


  function getBruteMap() {
    try {
      const raw = localStorage.getItem(BRUTE_FORCE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function saveBruteMap(map) {
    try {
      localStorage.setItem(BRUTE_FORCE_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function getDeviceLockState(username) {
    const map = getBruteMap();
    const now = Date.now();
    const keys = ["__device__", username ? String(username).trim().toLowerCase() : ""].filter(Boolean);
    let maxLockedUntil = 0;

    for (const k of keys) {
      const rec = map[k];
      if (!rec) continue;
      if (rec.lockedUntil && rec.lockedUntil > now) {
        if (rec.lockedUntil > maxLockedUntil) maxLockedUntil = rec.lockedUntil;
      } else if (rec.lockedUntil && rec.lockedUntil <= now) {
        delete map[k];
        saveBruteMap(map);
      }
    }

    if (maxLockedUntil > now) {
      return { locked: true, remainingMs: maxLockedUntil - now, lockedUntil: maxLockedUntil };
    }
    return { locked: false, remainingMs: 0, lockedUntil: 0 };
  }

  function recordFailedAttempt(username) {
    const map = getBruteMap();
    const now = Date.now();
    const normUser = String(username || "").trim().toLowerCase();
    const keys = ["__device__", normUser].filter(Boolean);
    let lockedUntil = 0;

    for (const k of keys) {
      const rec = map[k] || { count: 0, lockedUntil: 0 };
      if (rec.lockedUntil && rec.lockedUntil > now) {
        lockedUntil = Math.max(lockedUntil, rec.lockedUntil);
        continue;
      }
      rec.count = (rec.count || 0) + 1;
      if (rec.count >= MAX_FAILED_ATTEMPTS) {
        rec.lockedUntil = now + LOCK_DURATION_MS;
        rec.count = 0;
        lockedUntil = Math.max(lockedUntil, rec.lockedUntil);
      }
      map[k] = rec;
    }
    saveBruteMap(map);
    return lockedUntil > now ? { locked: true, remainingMs: lockedUntil - now } : { locked: false, remainingMs: 0 };
  }

  function clearFailedAttempts(username) {
    const map = getBruteMap();
    const normUser = String(username || "").trim().toLowerCase();
    delete map["__device__"];
    if (normUser) delete map[normUser];
    saveBruteMap(map);
  }

  function formatRemaining(ms) {
    const totalSec = Math.max(1, Math.ceil(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (mins > 0) return `${mins} phút ${secs} giây`;
    return `${secs} giây`;
  }

  function removeOverlays() {
    const old = document.getElementById("hsm-auth-overlay");
    if (old) old.remove();
  }

  function showLoginModal() {
    removeOverlays();
    const wrap = document.createElement("div");
    wrap.id = "hsm-auth-overlay";
    wrap.className = "hsm-auth-overlay";
    wrap.innerHTML = `
      <div class="hsm-auth-card">
        <h2>🔐 Đăng Nhập Học Sinh</h2>
        <p>Nhập tên đăng nhập (ví dụ: <b>anh_thu</b>) và mật khẩu do thầy cấp để vào làm bài đúng khối lớp của em.</p>
        <div id="hsm-login-err" class="hsm-auth-err"></div>
        <div class="hsm-auth-field">
          <label>Tên đăng nhập</label>
          <input id="hsm-user-inp" type="text" placeholder="Ví dụ: anh_thu" autocomplete="username">
        </div>
        <div class="hsm-auth-field">
          <label>Mật khẩu</label>
          <input id="hsm-pass-inp" type="password" placeholder="Nhập mật khẩu" autocomplete="current-password">
        </div>
        <button id="hsm-login-btn" class="hsm-auth-btn">Đăng nhập</button>
        <a href="${currentConfig.homeUrl}" class="hsm-auth-btn-sec">🏠 Về Trang Chủ</a>
      </div>
    `;
    document.body.appendChild(wrap);

    const btn = document.getElementById("hsm-login-btn");
    const errEl = document.getElementById("hsm-login-err");
    const passInp = document.getElementById("hsm-pass-inp");

    let lockCountdownTimer = null;
    const renderLockState = (lockInfo) => {
      btn.disabled = true;
      passInp.disabled = true;
      const updateMsg = () => {
        const rem = lockInfo.lockedUntil - Date.now();
        if (rem <= 0) {
          clearInterval(lockCountdownTimer);
          lockCountdownTimer = null;
          btn.disabled = false;
          passInp.disabled = false;
          errEl.style.display = "none";
          btn.textContent = "Đăng nhập";
          return;
        }
        btn.textContent = `Đã khóa (${formatRemaining(rem)})`;
        errEl.textContent = `Máy tính này đã nhập sai quá ${MAX_FAILED_ATTEMPTS} lần. Tạm khóa 1 giờ, còn ${formatRemaining(rem)}.`;
        errEl.style.display = "block";
      };
      updateMsg();
      if (lockCountdownTimer) clearInterval(lockCountdownTimer);
      lockCountdownTimer = setInterval(updateMsg, 1000);
    };

    const initialLock = getDeviceLockState("");
    if (initialLock.locked) {
      renderLockState(initialLock);
    }

    const doLogin = async () => {
      const username = document.getElementById("hsm-user-inp").value.trim().toLowerCase();
      const password = passInp.value;
      if (!username || !password) {
        errEl.textContent = "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.";
        errEl.style.display = "block";
        return;
      }

      const preLock = getDeviceLockState(username);
      if (preLock.locked) {
        renderLockState(preLock);
        return;
      }

      errEl.style.display = "none";
      btn.disabled = true;
      btn.textContent = "Đang kiểm tra...";
      try {
        const data = await apiPost({ action: "login", username, password });
        if (!data || !data.ok) {
          if (data?.error === "LOCKED") {
            errEl.textContent = "Tài khoản này đang bị tạm khóa. Em liên hệ giáo viên nhé.";
            errEl.style.display = "block";
            btn.disabled = false;
            btn.textContent = "Đăng nhập";
            return;
          }
          const lockResult = recordFailedAttempt(username);
          if (lockResult.locked) {
            const afterLock = getDeviceLockState(username);
            renderLockState(afterLock);
            return;
          }
          const map = getBruteMap();
          const left = Math.max(1, MAX_FAILED_ATTEMPTS - ((map["__device__"] && map["__device__"].count) || 0));
          errEl.textContent = `Sai tên đăng nhập hoặc mật khẩu. Còn ${left} lần thử trước khi khóa máy 1 giờ.`;
          errEl.style.display = "block";
          btn.disabled = false;
          btn.textContent = "Đăng nhập";
          return;
        }
        clearFailedAttempts(username);
        if (lockCountdownTimer) clearInterval(lockCountdownTimer);
        setSession(data.account);
        handlePostLogin(data.account);
      } catch (e) {
        errEl.textContent = "Không kết nối được máy chủ xác thực. Kiểm tra lại đường truyền hoặc Google Apps Script.";
        errEl.style.display = "block";
        btn.disabled = false;
        btn.textContent = "Đăng nhập";
      }
    };

    btn.onclick = doLogin;
    passInp.addEventListener("keydown", (e) => { if (e.key === "Enter") doLogin(); });
    setTimeout(() => document.getElementById("hsm-user-inp")?.focus(), 80);
  }

  function showChangePasswordModal(account, forceChange = false) {
    removeOverlays();
    const wrap = document.createElement("div");
    wrap.id = "hsm-auth-overlay";
    wrap.className = "hsm-auth-overlay";
    wrap.innerHTML = `
      <div class="hsm-auth-card">
        <h2>🔑 Đổi Mật Khẩu</h2>
        <p>${forceChange ? "Đây là lần đầu đăng nhập (hoặc mật khẩu vừa được Admin đặt lại). Em vui lòng đổi mật khẩu mới trước khi vào chơi." : "Đổi mật khẩu mới cho tài khoản <b>" + account.username + "</b>."}</p>
        <div id="hsm-cp-err" class="hsm-auth-err"></div>
        <div id="hsm-cp-ok" class="hsm-auth-ok"></div>
        <div class="hsm-auth-field">
          <label>Mật khẩu hiện tại</label>
          <input id="hsm-old-pass" type="password" placeholder="Nhập mật khẩu cũ">
        </div>
        <div class="hsm-auth-field">
          <label>Mật khẩu mới (tối thiểu 6 ký tự)</label>
          <input id="hsm-new-pass" type="password" placeholder="Nhập mật khẩu mới">
        </div>
        <div class="hsm-auth-field">
          <label>Nhập lại mật khẩu mới</label>
          <input id="hsm-new-pass2" type="password" placeholder="Xác nhận mật khẩu mới">
        </div>
        <button id="hsm-cp-btn" class="hsm-auth-btn">Lưu mật khẩu mới</button>
        ${forceChange ? "" : '<button id="hsm-cp-cancel" class="hsm-auth-btn-sec">Đóng</button>'}
      </div>
    `;
    document.body.appendChild(wrap);

    const btn = document.getElementById("hsm-cp-btn");
    const errEl = document.getElementById("hsm-cp-err");
    const okEl = document.getElementById("hsm-cp-ok");
    if (!forceChange) {
      document.getElementById("hsm-cp-cancel").onclick = removeOverlays;
    }

    btn.onclick = async () => {
      const oldPassword = document.getElementById("hsm-old-pass").value;
      const newPassword = document.getElementById("hsm-new-pass").value;
      const newPassword2 = document.getElementById("hsm-new-pass2").value;
      errEl.style.display = "none";
      okEl.style.display = "none";

      if (!oldPassword || newPassword.length < 6) {
        errEl.textContent = "Mật khẩu mới phải có ít nhất 6 ký tự.";
        errEl.style.display = "block";
        return;
      }
      if (newPassword !== newPassword2) {
        errEl.textContent = "Hai lần nhập mật khẩu mới chưa khớp nhau.";
        errEl.style.display = "block";
        return;
      }
      btn.disabled = true;
      btn.textContent = "Đang cập nhật...";
      try {
        const data = await apiPost({
          action: "changePassword",
          username: account.username,
          oldPassword,
          newPassword
        });
        if (!data || !data.ok) {
          errEl.textContent = data?.error === "WRONG_OLD_PASSWORD" ? "Mật khẩu hiện tại không đúng." : "Không đổi được mật khẩu.";
          errEl.style.display = "block";
          btn.disabled = false;
          btn.textContent = "Lưu mật khẩu mới";
          return;
        }
        account.mustChangePassword = false;
        setSession(account);
        okEl.textContent = "Đổi mật khẩu thành công!";
        okEl.style.display = "block";
        setTimeout(() => {
          removeOverlays();
          if (forceChange) handlePostLogin(account);
        }, 850);
      } catch (e) {
        errEl.textContent = "Lỗi kết nối máy chủ.";
        errEl.style.display = "block";
        btn.disabled = false;
        btn.textContent = "Lưu mật khẩu mới";
      }
    };
  }

  function showWrongGradeModal(account) {
    removeOverlays();
    const wrap = document.createElement("div");
    wrap.id = "hsm-auth-overlay";
    wrap.className = "hsm-auth-overlay";
    wrap.innerHTML = `
      <div class="hsm-auth-card" style="text-align:center;">
        <h2>⛔ Không Đúng Khối Lớp</h2>
        <p>Tài khoản <b>${account.fullName}</b> (${account.className}) thuộc <b>Khối ${account.grade}</b>.<br>Bài học này chỉ dành cho học sinh <b>Khối ${currentConfig.requiredGrade}</b>.</p>
        <a href="${currentConfig.homeUrl}" class="hsm-auth-btn" style="display:inline-block;text-decoration:none;box-sizing:border-box;">🏠 Về Trang Chủ</a>
        <button id="hsm-wg-logout" class="hsm-auth-btn-sec">Đăng xuất</button>
      </div>
    `;
    document.body.appendChild(wrap);
    document.getElementById("hsm-wg-logout").onclick = () => {
      clearSession();
      showLoginModal();
    };
  }

  function renderUserBar(account) {
    const old = document.getElementById("hsm-user-bar");
    if (old) old.remove();
    const bar = document.createElement("div");
    bar.id = "hsm-user-bar";
    bar.className = "hsm-user-bar";
    bar.innerHTML = `
      <span>👤 <b>${account.fullName}</b> (${account.className})</span>
      <button id="hsm-bar-cp">Đổi MK</button>
      <button id="hsm-bar-out">Thoát</button>
    `;
    document.body.appendChild(bar);
    document.getElementById("hsm-bar-cp").onclick = () => showChangePasswordModal(account, false);
    document.getElementById("hsm-bar-out").onclick = () => {
      clearSession();
      bar.remove();
      showLoginModal();
    };
  }

  function handlePostLogin(account) {
    if (account.mustChangePassword) {
      showChangePasswordModal(account, true);
      return;
    }
    if (currentConfig.requiredGrade !== null && Number(account.grade) !== Number(currentConfig.requiredGrade)) {
      showWrongGradeModal(account);
      return;
    }
    removeOverlays();
    renderUserBar(account);
    if (typeof currentConfig.onReady === "function") {
      currentConfig.onReady(account);
    }
  }

  window.AuthSystem = {
    init(config = {}) {
      currentConfig = Object.assign({ requiredGrade: null, homeUrl: "../index.html", onReady: null }, config);
      injectStyles();
      const session = getSession();
      if (session && session.username) {
        handlePostLogin(session);
      } else {
        showLoginModal();
      }
    },
    getAccount: getSession,
    openChangePassword() {
      const s = getSession();
      if (s) showChangePasswordModal(s, false);
    },
    logout() {
      clearSession();
      document.getElementById("hsm-user-bar")?.remove();
      showLoginModal();
    }
  };
})(window);
