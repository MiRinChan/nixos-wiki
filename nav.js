/* AJAX page navigation — vanilla JS, no dependencies.
// Intercepts same-origin links, fetches the target page, and swaps the
// content / heading / footer in place instead of doing a full reload.
*/

(function () {
    const content = document.getElementById("wiki-content");
    const progress = document.getElementById("wiki-progress");
    const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!content || !progress || !window.fetch || !window.DOMParser) return;

    // Only overflowing blocks need a keyboard stop for horizontal scrolling.
    const blocks = window.ResizeObserver && new ResizeObserver((entries) => {
        for (const { target } of entries) {
            if (target.scrollWidth > target.clientWidth) target.tabIndex = 0;
            else target.removeAttribute("tabindex");
        }
    });
    function observeBlocks() {
        if (!blocks) return;
        blocks.disconnect();
        for (const block of content.querySelectorAll("pre, .table-scroll")) blocks.observe(block);
    }
    observeBlocks();
    // Direct visits and AJAX navigation share one pinned, integrity-checked script.
    let mermaidReady;
    function loadMermaid() {
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/mermaid@11.15.0/dist/mermaid.min.js";
            script.integrity = "sha384-yQ4mmBBT+vhTAwjFH0toJXNYJ6O4usWnt6EPIdWwrRvx2V/n5lXuDZQwQFeSFydF";
            script.crossOrigin = "anonymous";
            script.referrerPolicy = "no-referrer";
            script.onload = () => resolve(window.mermaid);
            script.onerror = () => {
                script.remove();
                mermaidReady = null;
                reject(new Error("Could not load Mermaid"));
            };
            document.head.append(script);
        }).then((mermaid) => {
            mermaid.initialize({ startOnLoad: false, theme: "default" });
            return mermaid;
        });
    }

    async function renderDiagrams(nodes) {
        try {
            mermaidReady ??= loadMermaid();
            const mermaid = await mermaidReady;
            if (nodes[0].isConnected) await mermaid.run({ nodes });
        } catch {
            // Leave the source readable if the optional renderer is unavailable.
        }
    }
    // Keep source text available offline. Fetch the renderer only near a diagram.
    const diagrams = window.IntersectionObserver && new IntersectionObserver((entries, observer) => {
        const nodes = entries.filter(e => e.isIntersecting && e.target.isConnected).map(e => e.target);
        if (!nodes.length) return;
        for (const node of nodes) observer.unobserve(node);
        void renderDiagrams(nodes);
    }, { rootMargin: "1000px 0px" });

    function observeDiagrams() {
        diagrams?.disconnect();
        const nodes = content.querySelectorAll("pre.mermaid");
        if (!nodes.length) return;
        if (!diagrams) return void renderDiagrams(nodes);
        for (const node of nodes) diagrams.observe(node);
    }
    observeDiagrams();

    let navToken = 0;
    let currentController = null;
    let transition = null;
    reduceMotionQuery.addEventListener("change", () => {
        if (reduceMotionQuery.matches) transition?.skipTransition();
    });
    let currentPage = window.location.pathname + window.location.search;
    let progressTimers = [];

    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    // Save scroll coordinates only when leaving the page, after layout.

    function clearProgressTimers() {
        for (const timer of progressTimers) clearTimeout(timer);
        progressTimers = [];
    }

    function startProgress() {
        clearProgressTimers();
        progress.hidden = true;
        // Avoid flashing the progress bar for fast or cached responses.
        progressTimers.push(setTimeout(function () {
            progress.style.transition = "none";
            progress.style.opacity = "1";
            progress.style.width = "0%";
            progress.hidden = false;
            requestAnimationFrame(() => {
                if (progress.hidden || progress.style.width !== "0%") return;
                progress.style.transition = reduceMotionQuery.matches ? "none" : "width 8s cubic-bezier(0.1, 0.75, 0.2, 1)";
                progress.style.width = "85%";
            });
        }, 120));
    }

    function finishProgress() {
        clearProgressTimers();
        if (progress.hidden) return;
        progress.style.transition = "width 0.2s ease";
        progress.style.width = "100%";
        if (reduceMotionQuery.matches) {
            progress.hidden = true;
            return;
        }
        progressTimers.push(setTimeout(function () {
            progress.style.transition = "opacity 0.3s ease";
            progress.style.opacity = "0";
            progressTimers.push(setTimeout(function () {
                progress.hidden = true;
            }, 320));
        }, 220));
    }

    function applyScroll(url, position) {
        const previousLink = document.links[position?.linkIndex];
        if (previousLink && previousLink.href === position.linkHref && previousLink.getClientRects().length) {
            previousLink.focus({ preventScroll: true });
            window.scrollTo(position.scrollX, position.scrollY);
            return;
        }
        const hash = new URL(url).hash;
        if (hash && window.wikiScrollToHash?.(hash)) return;

        const heading = document.querySelector("header h1");
        const title = heading?.getClientRects().length ? heading : content.querySelector("h1");
        const target = title || content;
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
        window.scrollTo(position?.scrollX || 0, position?.scrollY || 0);
    }

    async function navigate(url, push, savedPosition) {
        const token = ++navToken;
        transition?.skipTransition();
        if (currentController) currentController.abort();
        const controller = new AbortController();
        currentController = controller;
        startProgress();

        let response;
        try {
            response = await fetch(url, { signal: controller.signal });
        } catch (err) {
            if (token === navToken) window.location.href = url;
            return;
        }
        if (token !== navToken) return;
        if (!response.ok) {
            window.location.href = url;
            return;
        }

        let text;
        try {
            text = await response.text();
        } catch (err) {
            if (token === navToken) window.location.href = url;
            return;
        }
        if (token !== navToken) return;

        const doc = new DOMParser().parseFromString(text, "text/html");
        const newContent = doc.getElementById("wiki-content");
        const responseUrl = new URL(response.url || url, window.location.href);
        if (!newContent || responseUrl.origin !== window.location.origin) {
            window.location.href = url;
            return;
        }
        responseUrl.hash = new URL(url).hash;

        // Crossfade viewport snapshots without duplicating links, IDs or focus targets.
        const swap = () => {
            if (token !== navToken) return;
            replacePage(doc, newContent, responseUrl, push, savedPosition);
            finishProgress();
            currentController = null;
        };
        if (!document.startViewTransition || reduceMotionQuery.matches) {
            swap();
            return;
        }

        const active = document.startViewTransition(swap);
        transition = active;
        try {
            await active.finished;
        } finally {
            if (transition === active) transition = null;
        }
    }

    function replacePage(doc, newContent, responseUrl, push, savedPosition) {
        const newHeader = doc.querySelector("body > header");
        const newFooter = doc.querySelector("footer");
        const newToc = doc.getElementById("toc");

        if (push) {
            history.replaceState({ ...history.state, scrollX, scrollY,
                linkIndex: Array.prototype.indexOf.call(document.links, document.activeElement),
                linkHref: document.activeElement?.href,
            }, "");
        }
        content.replaceChildren(...newContent.childNodes);

        observeBlocks();
        const header = document.querySelector("body > header");
        if (header && newHeader) header.replaceChildren(...newHeader.childNodes);

        const footer = document.querySelector("footer");
        if (footer && newFooter) footer.replaceChildren(...newFooter.childNodes);

        const toc = document.getElementById("toc");
        if (toc && newToc) {
            toc.replaceChildren(...newToc.childNodes);
            toc.hidden = newToc.hidden;
            toc.className = newToc.className;
            document.body.className = doc.body.className;
        }

        document.title = doc.title;

        // Keep meta tags in sync so Reader View (Firefox, Safari) picks up
        // the new page's title/description/URL rather than the original page's.
        function syncMeta(selector, attr, newDoc) {
            const src = newDoc.querySelector(selector);
            const dst = document.querySelector(selector);
            if (src && dst) dst.setAttribute(attr, src.getAttribute(attr));
        }
        syncMeta('meta[property="og:title"]',       "content", doc);
        syncMeta('meta[property="og:description"]', "content", doc);
        syncMeta('meta[property="og:url"]',         "content", doc);
        syncMeta('meta[name="description"]',        "content", doc);
        syncMeta('link[rel="canonical"]',           "href",    doc);

        const historyUrl = responseUrl.href;
        if (push) {
            history.pushState({}, "", historyUrl);
        } else if (historyUrl !== window.location.href) {
            history.replaceState(history.state, "", historyUrl);
        }
        const currentUrl = responseUrl;
        currentPage = currentUrl.pathname + currentUrl.search;

        if (typeof window.wikiRebuildToc === "function") window.wikiRebuildToc();

        observeDiagrams();

        applyScroll(historyUrl, savedPosition);
    }

    document.addEventListener("click", function (e) {
        if (e.defaultPrevented) return;
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
            return;
        }

        const link = e.target.closest("a");
        if (!link) return;
        if (!link.getAttribute("href")) return;
        if (link.target && link.target !== "" && link.target !== "_self") return;
        if (link.hasAttribute("download")) return;

        let url;
        try {
            url = new URL(link.href, window.location.href);
        } catch (err) {
            return;
        }
        if (url.origin !== window.location.origin) return;

        // Same-page links (incl. pure #hash) are left to the browser /
        // the inline hash-scroll handler.
        if (
            url.pathname === window.location.pathname &&
            url.search === window.location.search
        ) return;

        // Skip links that point to static asset files (not wiki pages).
        // Page names may legitimately contain dots (e.g. "NixOSCN.org"),
        // so match only known asset extensions rather than "has a dot".
        if (/\.(css|gif|ico|jpe?g|js|png|svg|webp|webm|mp4)$/i.test(url.pathname)) {
            return;
        }

        e.preventDefault();
        navigate(url.href, true, null);
    });

    window.addEventListener("popstate", function (event) {
        const page = window.location.pathname + window.location.search;
        if (page === currentPage) {
            // Let native same-document navigation finish before moving focus.
            const href = window.location.href;
            requestAnimationFrame(() => {
                if (window.location.href === href) applyScroll(href, event.state);
            });
            return;
        }
        navigate(window.location.href, false, event.state);
    });
})();
