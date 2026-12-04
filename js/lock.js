import { getPrefs, updatePrefs, hashPin } from './prefs.js';

export function createPinLockController({ onDone, onToast }) {
  const overlay = document.getElementById('pinLockOverlay');
  const titleEl = document.getElementById('pinLockTitle');
  const hintEl = document.getElementById('pinLockHint');
  const dotsEl = document.getElementById('pinDots');
  const errEl = document.getElementById('pinLockError');
  const cancelBtn = document.getElementById('pinCancelBtn');
  const keypad = document.getElementById('pinKeypad');

  let mode = null; // 'unlock' | 'setup-first' | 'setup-confirm' | 'disable'
  let buffer = '';
  let firstEntry = '';
  let hiddenSince = 0;

  function renderDots() {
    const dots = dotsEl.querySelectorAll('.pin-dot');
    dots.forEach((dot, idx) => {
      dot.classList.toggle('filled', idx < buffer.length);
    });
  }

  function showError(msg) {
    errEl.textContent = msg;
    errEl.hidden = false;
    dotsEl.classList.remove('is-shake');
    void dotsEl.offsetWidth;
    dotsEl.classList.add('is-shake');
    buffer = '';
    renderDots();
  }

  function closeOverlay() {
    mode = null;
    buffer = '';
    firstEntry = '';
    errEl.hidden = true;
    overlay.hidden = true;
    renderDots();
  }

  function open(nextMode) {
    mode = nextMode;
    buffer = '';
    firstEntry = '';
    errEl.hidden = true;
    if (nextMode === 'unlock') {
      titleEl.textContent = '输入访问密码';
      hintEl.textContent = '个人私人账簿，请输入 4 位数字密码';
      cancelBtn.hidden = true;
    } else if (nextMode === 'setup-first') {
      titleEl.textContent = '设置 4 位密码';
      hintEl.textContent = '开启后每次打开或切后台超 1 分钟需输入密码';
      cancelBtn.hidden = false;
    } else if (nextMode === 'disable') {
      titleEl.textContent = '验证原密码';
      hintEl.textContent = '输入当前 4 位密码以关闭开屏锁';
      cancelBtn.hidden = false;
    }
    renderDots();
    overlay.hidden = false;
  }

  async function handleComplete(pin) {
    if (mode === 'unlock') {
      const hashed = await hashPin(pin);
      if (hashed === getPrefs().pinHash) {
        closeOverlay();
      } else {
        showError('密码不正确，请重试');
      }
      return;
    }

    if (mode === 'setup-first') {
      firstEntry = pin;
      mode = 'setup-confirm';
      buffer = '';
      errEl.hidden = true;
      titleEl.textContent = '再次确认密码';
      hintEl.textContent = '请再输入一次刚才的 4 位数字';
      renderDots();
      return;
    }

    if (mode === 'setup-confirm') {
      if (pin !== firstEntry) {
        mode = 'setup-first';
        firstEntry = '';
        titleEl.textContent = '设置 4 位密码';
        hintEl.textContent = '两次输入不一致，请重新输入';
        showError('两次密码不一致');
        return;
      }
      const hashed = await hashPin(pin);
      updatePrefs({ pinHash: hashed });
      closeOverlay();
      onToast?.('已开启 4 位数字开屏密码锁');
      onDone?.();
      return;
    }

    if (mode === 'disable') {
      const hashed = await hashPin(pin);
      if (hashed !== getPrefs().pinHash) {
        showError('原密码不正确');
        return;
      }
      updatePrefs({ pinHash: '' });
      closeOverlay();
      onToast?.('已关闭开屏密码锁');
      onDone?.();
    }
  }

  function pushKey(val) {
    if (!mode) return;
    errEl.hidden = true;
    if (val === 'clear') {
      buffer = '';
      renderDots();
      return;
    }
    if (val === 'back') {
      buffer = buffer.slice(0, -1);
      renderDots();
      return;
    }
    if (/^\d$/.test(val) && buffer.length < 4) {
      buffer += val;
      renderDots();
      if (buffer.length === 4) {
        const entered = buffer;
        setTimeout(() => handleComplete(entered), 80);
      }
    }
  }

  keypad.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pin]');
    if (!btn) return;
    pushKey(btn.dataset.pin);
  });

  cancelBtn.addEventListener('click', () => {
    if (mode !== 'unlock') closeOverlay();
  });

  window.addEventListener('keydown', (e) => {
    if (!mode || overlay.hidden) return;
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      pushKey(e.key);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      pushKey('back');
    } else if (e.key === 'Escape' && mode !== 'unlock') {
      e.preventDefault();
      closeOverlay();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenSince = Date.now();
    } else if (hiddenSince && Date.now() - hiddenSince > 60 * 1000) {
      hiddenSince = 0;
      if (getPrefs().pinHash && !mode) open('unlock');
    }
  });

  return {
    lockIfEnabled() {
      if (getPrefs().pinHash) open('unlock');
    },
    startSetup() {
      open('setup-first');
    },
    startDisable() {
      open('disable');
    },
    isLocked() {
      return !overlay.hidden;
    }
  };
}
