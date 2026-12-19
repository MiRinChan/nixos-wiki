(function () {
  const darkMQ = window.matchMedia("(prefers-color-scheme: dark)");
  const reduceMotionMQ = window.matchMedia("(prefers-reduced-motion: reduce)");
  let hlCanvas;
  let hlCtx;

  // Reading the viewport before the first paint forces layout of the entire article.
  function initHighlightCanvas() {
    hlCanvas = document.createElement("canvas");
    hlCanvas.style.cssText =
      "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999;";
    hlCanvas.setAttribute("aria-hidden", "true");
    hlCtx = hlCanvas.getContext("2d");
    if (!hlCtx) return;
    function resize() {
      hlCanvas.width = window.innerWidth;
      hlCanvas.height = window.innerHeight;
    }
    function updateBlendMode() {
      hlCanvas.style.mixBlendMode = darkMQ.matches ? "screen" : "multiply";
    }
    resize();
    updateBlendMode();
    document.body.appendChild(hlCanvas);
    window.addEventListener("resize", resize, { passive: true });
    darkMQ.addEventListener("change", updateBlendMode);
    reduceMotionMQ.addEventListener("change", function () {
      if (!reduceMotionMQ.matches) return;
      if (hlRAF) cancelAnimationFrame(hlRAF);
      hlRAF = null;
      hlCtx.clearRect(0, 0, hlCanvas.width, hlCanvas.height);
    });
  }

  let hlTarget = null;
  let hlRAF = null;
  let highlightTimer = null;
  let highlightedStyle = null;

  function highlightTarget(target) {
    if (highlightTimer) window.clearTimeout(highlightTimer);
    if (highlightedStyle) {
      highlightedStyle.target.style.outline = highlightedStyle.outline;
      highlightedStyle.target.style.outlineOffset = highlightedStyle.outlineOffset;
      highlightedStyle.target.style.borderRadius = highlightedStyle.borderRadius;
      highlightedStyle = null;
    }

    highlightedStyle = {
      target,
      outline: target.style.outline,
      outlineOffset: target.style.outlineOffset,
      borderRadius: target.style.borderRadius,
    };
    target.style.outline = "3px solid #ff8205";
    target.style.outlineOffset = "4px";
    target.style.borderRadius = "2px";
    highlightTimer = window.setTimeout(() => {
      if (!highlightedStyle || highlightedStyle.target !== target) return;
      target.style.outline = highlightedStyle.outline;
      target.style.outlineOffset = highlightedStyle.outlineOffset;
      target.style.borderRadius = highlightedStyle.borderRadius;
      highlightedStyle = null;
      highlightTimer = null;
    }, 7000);

    if (reduceMotionMQ.matches) return;
    if (!hlCanvas) initHighlightCanvas();
    if (!hlCtx) return;
    hlTarget = target;
    if (hlRAF) cancelAnimationFrame(hlRAF);
    const duration = 7000;
    const fadeInEnd = 300;
    const holdEnd = 5000;
    const start = performance.now();
    function draw(now) {
      const elapsed = now - start;
      hlCtx.clearRect(0, 0, hlCanvas.width, hlCanvas.height);
      if (elapsed >= duration) return;
      const rect = hlTarget.getBoundingClientRect();
      let alpha;
      if (elapsed < fadeInEnd) {
        alpha = elapsed / fadeInEnd;
      } else if (elapsed < holdEnd) {
        alpha = 1;
      } else {
        alpha = 1 - (elapsed - holdEnd) / (duration - holdEnd);
      }
      const pad = 4;
      hlCtx.save();
      hlCtx.globalAlpha = alpha;
      hlCtx.shadowColor = "#ff8205";
      hlCtx.shadowBlur = 15;
      hlCtx.fillStyle = "rgba(255,130,5,0.15)";
      hlCtx.fillRect(
        rect.left - pad, rect.top - pad,
        rect.width + pad * 2, rect.height + pad * 2,
      );
      hlCtx.restore();
      hlRAF = requestAnimationFrame(draw);
    }
    hlRAF = requestAnimationFrame(draw);
  }

  function maxScrollTop() {
    return Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight,
    );
  }

  function clampScrollTop(top) {
    return Math.min(Math.max(0, top), maxScrollTop());
  }

  let scrollEndTimer = null;

  function setProgrammaticScroll(active) {
    window.__wikiProgrammaticScroll = active;
    document.dispatchEvent(
      new CustomEvent("wiki:programmatic-scroll", {
        detail: { active },
      }),
    );
  }

  function finishProgrammaticScroll() {
    window.clearTimeout(scrollEndTimer);
    scrollEndTimer = null;
    window.removeEventListener("scroll", resetProgrammaticScrollTimer);
    setProgrammaticScroll(false);
  }

  function resetProgrammaticScrollTimer() {
    window.clearTimeout(scrollEndTimer);
    scrollEndTimer = window.setTimeout(finishProgrammaticScroll, 180);
  }

  function decodeHash(hash) {
    try {
      return decodeURIComponent(hash.slice(1));
    } catch (_err) {
      return null;
    }
  }

  function fragmentFocusTarget(target) {
    if (target.matches("h1,h2,h3,h4,h5,h6") && target.childNodes.length === 1 &&
        target.firstElementChild?.matches("a[href]")) return target.firstElementChild;

    // Orca reads only the list marker when focus lands on a footnote's <li>.
    if (!target.matches("[data-footnotes] > ol > li")) return target;
    const paragraph = target.querySelector(":scope > p:first-child");
    if (!paragraph) return target;

    if (paragraph.hasAttribute("aria-labelledby")) return paragraph;
    const nodes = [];
    for (const node of paragraph.childNodes) {
      if (node.matches?.("[data-footnote-backref]")) break;
      nodes.push(node);
    }
    const content = nodes.filter(node => node.nodeType === Node.ELEMENT_NODE || node.textContent.trim());
    if (!content.length) return target;
    if (content.length === 1 && content[0].matches?.("a[href]")) return content[0];

    // Orca can repeat a plain aria-label and omit inline code. Reference the
    // original text, excluding the return links, and preserve the inline markup.
    const text = document.createElement("span");
    text.id = "wiki-note-" + target.id;
    text.append(...nodes);
    paragraph.prepend(text);
    paragraph.setAttribute("role", "note");
    paragraph.setAttribute("aria-labelledby", text.id);
    return paragraph;
  }

  function scrollToHash(hash) {
    if (!hash || hash === "#") return;
    const id = decodeHash(hash);
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return false;

    for (let parent = target.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === "DETAILS") parent.open = true;
    }
    const focusTarget = fragmentFocusTarget(target);
    if (!focusTarget.matches("a[href], button, input, select, textarea, [tabindex]")) {
      focusTarget.tabIndex = -1;
    }
    focusTarget.focus({ preventScroll: true });

    const top = clampScrollTop(
      target.getBoundingClientRect().top +
        window.scrollY -
        window.innerHeight * 0.25,
    );

    if (scrollEndTimer) finishProgrammaticScroll();
    setProgrammaticScroll(true);
    window.addEventListener("scroll", resetProgrammaticScrollTimer, {
      passive: true,
    });
    resetProgrammaticScrollTimer();
    window.scrollTo({
      top,
      behavior: reduceMotionMQ.matches ? "auto" : "smooth",
    });
    if (!target.matches("main")) highlightTarget(target);
    return true;
  }

  window.wikiScrollToHash = scrollToHash;
  window.wikiIsProgrammaticScrollActive = function () {
    return Boolean(window.__wikiProgrammaticScroll);
  };

  document.addEventListener("click", function (e) {
    if (
      e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey ||
      e.shiftKey || e.altKey
    ) return;
    const link = e.target.closest("a");
    if (!link) return;
    if (link.target && link.target !== "" && link.target !== "_self") return;
    if (link.hasAttribute("download")) return;
    const raw = link.getAttribute("href");
    if (!raw) return;

    let url;
    try {
      url = new URL(raw, location.href);
    } catch (_err) {
      return;
    }
    if (
      !url.hash || url.hash === "#" ||
      url.origin !== location.origin ||
      url.pathname !== location.pathname ||
      url.search !== location.search
    ) return;

    if (!document.getElementById(decodeHash(url.hash))) return;
    e.preventDefault();
    if (location.hash !== url.hash) {
      history.replaceState({ ...history.state, scrollX, scrollY,
        linkIndex: Array.prototype.indexOf.call(document.links, link),
        linkHref: link.href,
      }, "");
      history.pushState({}, "", url.hash);
    }
    scrollToHash(url.hash);
  });

  if (location.hash) {
    // Native fragment navigation can reset focus after DOMContentLoaded.
    const initialHash = location.hash;
    window.addEventListener("load", () => requestAnimationFrame(() => {
      const target = document.getElementById(decodeHash(initialHash));
      if (location.hash !== initialHash || !target) return;
      if (document.activeElement === document.body || target.contains(document.activeElement)) {
        scrollToHash(initialHash);
      }
    }), { once: true });
  }
})();
