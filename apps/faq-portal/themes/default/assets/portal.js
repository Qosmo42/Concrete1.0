(function () {
  // 1. Helpful feedback submission
  var feedbackBox = document.querySelector('.od-feedback-box[data-faq-slug]');
  if (feedbackBox) {
    var slug = feedbackBox.getAttribute('data-faq-slug');
    var apiBase = (document.body.getAttribute('data-feedback-api') || '/api/v1/public/faqs').replace(/\/+$/, '');
    var controls = document.getElementById('od-feedback-controls');
    feedbackBox.querySelectorAll('[data-helpful]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var helpful = btn.getAttribute('data-helpful') === 'true';
        fetch(apiBase + '/' + encodeURIComponent(slug) + '/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ helpful: helpful }),
        })
          .then(function () {
            if (controls) {
              controls.innerHTML =
                '<span style="color:var(--brand);font-weight:600;font-size:13px;">感谢您的反馈！AI 引擎将持续完善本篇内容。</span>';
            }
          })
          .catch(function () {});
      });
    });
  }

  // 2. Code block one-click copy button
  document.querySelectorAll('.od-prose pre').forEach(function (pre) {
    var code = pre.querySelector('code');
    if (!code) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'od-copy-code-btn';
    btn.textContent = '复制';
    btn.addEventListener('click', function () {
      var text = code.innerText || code.textContent || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          btn.textContent = '已复制';
          setTimeout(function () {
            btn.textContent = '复制';
          }, 1600);
        });
      }
    });
    pre.appendChild(btn);
  });

  // 3. TOC active heading tracking
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('[data-toc-id]'));
  if (tocLinks.length > 0 && 'IntersectionObserver' in window) {
    var linkMap = {};
    var targets = [];
    tocLinks.forEach(function (a) {
      var id = a.getAttribute('data-toc-id');
      var el = id ? document.getElementById(id) : null;
      if (el) {
        linkMap[id] = a;
        targets.push(el);
      }
    });
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            tocLinks.forEach(function (a) {
              a.classList.remove('is-active');
            });
            var activeLink = linkMap[entry.target.id];
            if (activeLink) activeLink.classList.add('is-active');
          }
        });
      },
      { rootMargin: '-72px 0px -65% 0px', threshold: 0.1 },
    );
    targets.forEach(function (t) {
      observer.observe(t);
    });
  }

  // 4. Open embedded AIChat Widget
  document.querySelectorAll('[data-open-widget="true"]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (window.OmniDesk && typeof window.OmniDesk.open === 'function') {
        window.OmniDesk.open();
      } else {
        var launcher = document.querySelector('#omnidesk-widget-root button, .od-launcher');
        if (launcher && typeof launcher.click === 'function') {
          launcher.click();
        }
      }
    });
  });
})();
