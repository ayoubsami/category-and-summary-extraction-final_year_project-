/* ============================================================
   ArabicNLP AI — script.js
   Backend integration preserved. UI layer polished.
   ============================================================ */

'use strict';

const apiUrl = 'http://127.0.0.1:8000/analyze';

// ── Loading Steps ──────────────────────────────────────────
const LOADING_STEPS = [
    'يتم معالجة النص...',
    'يتم تحليل اللغة...',
    'يتم تصنيف المقال...',
    'يتم توليد الملخص...',
    'اللمسات الأخيرة...',
];

// ── Particle Canvas ────────────────────────────────────────
(function initCanvas() {
    const canvas = document.getElementById('bgCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let W, H, particles;
    const COUNT  = 65;
    const COLORS = ['rgba(96,165,250,', 'rgba(129,140,248,', 'rgba(45,212,191,'];

    function resize() {
        W = canvas.width  = window.innerWidth;
        H = canvas.height = window.innerHeight;
    }

    function createParticle() {
        const color = COLORS[Math.floor(Math.random() * COLORS.length)];
        return {
            x:  Math.random() * W,
            y:  Math.random() * H,
            r:  Math.random() * 1.6 + 0.3,
            dx: (Math.random() - 0.5) * 0.22,
            dy: (Math.random() - 0.5) * 0.22,
            a:  Math.random() * 0.5 + 0.08,
            da: (Math.random() - 0.5) * 0.003,
            color,
        };
    }

    function initParticles() {
        particles = Array.from({ length: COUNT }, createParticle);
    }

    function draw() {
        ctx.clearRect(0, 0, W, H);
        particles.forEach(p => {
            p.x += p.dx;
            p.y += p.dy;
            p.a += p.da;
            if (p.a <= 0.05 || p.a >= 0.65) p.da *= -1;
            if (p.x < 0) p.x = W;
            if (p.x > W) p.x = 0;
            if (p.y < 0) p.y = H;
            if (p.y > H) p.y = 0;

            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fillStyle = p.color + p.a + ')';
            ctx.fill();
        });
        requestAnimationFrame(draw);
    }

    resize();
    initParticles();
    draw();
    window.addEventListener('resize', resize);
})();

// ── Toast Notifications ────────────────────────────────────
function showToast(message, type = 'info', duration = 4000) {
    const container = document.getElementById('toastContainer');
    const toast     = document.createElement('div');
    const icons     = { success: '✓', error: '⚠', info: 'ℹ' };

    toast.className = `toast ${type}`;
    toast.innerHTML = `
        <span class="toast-icon" aria-hidden="true">${icons[type] || 'ℹ'}</span>
        <span>${message}</span>
    `;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('removing');
        toast.addEventListener('animationend', () => toast.remove(), { once: true });
    }, duration);
}

// ── Character Counter ──────────────────────────────────────
(function initCharCounter() {
    const textarea    = document.getElementById('articleText');
    const counter     = document.getElementById('charCount');
    const counterWrap = counter && counter.closest('.char-counter');
    const clearBtn    = document.getElementById('clearBtn');

    if (!textarea) return;

    function update() {
        const len = textarea.value.length;
        if (counter)     counter.textContent = len.toLocaleString('ar-EG');
        if (counterWrap) counterWrap.classList.toggle('active', len > 0);
        if (clearBtn)    clearBtn.classList.toggle('visible', len > 0);
    }

    textarea.addEventListener('input', update);

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            textarea.value = '';
            update();
            textarea.focus();
        });
    }

    update();
})();

// ── Loading Step Cycling ───────────────────────────────────
let stepInterval     = null;
let progressInterval = null;

function startLoadingAnimation() {
    const stepEl  = document.getElementById('loadingStep');
    const barEl   = document.getElementById('progressBar');
    let stepIndex = 0;
    let progress  = 0;

    if (stepEl) {
        stepInterval = setInterval(() => {
            stepIndex = (stepIndex + 1) % LOADING_STEPS.length;
            stepEl.style.animation = 'none';
            void stepEl.offsetWidth; // force reflow
            stepEl.style.animation = 'textFade 0.45s ease both';
            stepEl.textContent     = LOADING_STEPS[stepIndex];
        }, 1600);
    }

    if (barEl) {
        progressInterval = setInterval(() => {
            // Approach 95 asymptotically — never reaches 100 before real response
            progress += (95 - progress) * 0.04;
            barEl.style.width = Math.min(progress, 95) + '%';
        }, 80);
    }
}

function stopLoadingAnimation() {
    clearInterval(stepInterval);
    clearInterval(progressInterval);
    stepInterval     = null;
    progressInterval = null;

    const barEl = document.getElementById('progressBar');
    if (barEl) {
        barEl.style.width = '100%';
        setTimeout(() => { if (barEl) barEl.style.width = '0%'; }, 500);
    }
}

// ── UI Helpers ─────────────────────────────────────────────
function showElement(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
}

function hideElement(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
}

function resetAnimation(el) {
    if (!el) return;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = null;
}

// ── Main Analysis Function ─────────────────────────────────
async function analyzeArticle() {
    const textarea   = document.getElementById('articleText');
    const analyzeBtn = document.getElementById('analyzeBtn');
    const errorText  = document.getElementById('errorText');
    const textInput  = textarea ? textarea.value.trim() : '';

    // Reset previous state
    hideElement('errorMsg');
    hideElement('resultsSection');

    // Validation
    if (!textInput) {
        showElement('errorMsg');
        if (errorText) errorText.textContent = 'يجب إدخال نص المقال!';
        showToast('الرجاء إدخال نص المقال أولاً.', 'error');
        textarea && textarea.focus();
        return;
    }

    if (textInput.length < 20) {
        showElement('errorMsg');
        if (errorText) errorText.textContent = 'النص قصير جداً، الرجاء إدخال مقال كامل.';
        showToast('النص قصير جداً للتحليل.', 'error');
        textarea && textarea.focus();
        return;
    }

    // Show loading
    showElement('loadingState');
    if (analyzeBtn) analyzeBtn.disabled = true;
    startLoadingAnimation();
    showToast('جاري تحليل المقال...', 'info', 8000);

    try {
        const response = await fetch(apiUrl, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ text: textInput }),
        });

        if (!response.ok) {
            throw new Error(`خطأ في الخادم: ${response.status}`);
        }

        const data = await response.json();

        const categoryEl = document.getElementById('categoryResult');
        const summaryEl  = document.getElementById('summaryResult');

        if (categoryEl) {
            resetAnimation(categoryEl);
            categoryEl.textContent = data.category || 'غير معروف';
        }
        if (summaryEl) {
            resetAnimation(summaryEl);
            summaryEl.textContent = data.summary || 'لا يوجد تلخيص';
        }

        stopLoadingAnimation();
        hideElement('loadingState');
        showElement('resultsSection');
        showToast('اكتمل التحليل بنجاح!', 'success');

        // Attach tilt to newly revealed result cards
        attachTilt(document.querySelectorAll('.result-card'));

        // Smooth scroll
        const section = document.getElementById('resultsSection');
        if (section) {
            setTimeout(() => section.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
        }

    } catch (error) {
        console.error('Analysis error:', error);
        stopLoadingAnimation();
        hideElement('loadingState');
        showElement('errorMsg');
        if (errorText) {
            errorText.textContent = error.message.includes('خطأ في الخادم')
                ? error.message
                : 'حدث خطأ أثناء الاتصال بالخادم. تأكد من تشغيل الباك إند.';
        }
        showToast('فشل الاتصال بالخادم.', 'error');
    } finally {
        if (analyzeBtn) analyzeBtn.disabled = false;
    }
}

// ── Reset UI ───────────────────────────────────────────────
function resetUI() {
    hideElement('resultsSection');
    hideElement('loadingState');
    hideElement('errorMsg');

    const textarea = document.getElementById('articleText');
    if (textarea) {
        textarea.value = '';
        textarea.dispatchEvent(new Event('input'));
        setTimeout(() => textarea.focus(), 100);
    }

    const inputCard = document.getElementById('inputCard');
    if (inputCard) {
        inputCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

// ── Keyboard Shortcut: Ctrl/Cmd + Enter ───────────────────
document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        analyzeArticle();
    }
});

// ── Liquid Glass Tilt Effect ───────────────────────────────
function attachTilt(elements) {
    elements.forEach(card => {
        // Prevent duplicate listeners
        if (card._tiltAttached) return;
        card._tiltAttached = true;

        card.addEventListener('mousemove', (e) => {
            const rect = card.getBoundingClientRect();
            const cx   = rect.left + rect.width  / 2;
            const cy   = rect.top  + rect.height / 2;
            const dx   = (e.clientX - cx) / rect.width;
            const dy   = (e.clientY - cy) / rect.height;
            const tilt = 3.5;
            card.style.transform  = `perspective(900px) rotateY(${dx * tilt}deg) rotateX(${-dy * tilt}deg) translateY(-3px)`;
            card.style.transition = 'transform 0.08s ease';
        });

        card.addEventListener('mouseleave', () => {
            card.style.transform  = '';
            card.style.transition = 'transform 0.45s ease, border-color 0.32s ease, box-shadow 0.32s ease';
        });
    });
}

// Init tilt on static cards
(function initTilt() {
    attachTilt(document.querySelectorAll('.glass-card, .loading-card'));
})();
