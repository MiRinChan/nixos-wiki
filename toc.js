/* TOC (Table of Contents) component — vanilla JS, no dependencies.
// Scans rendered Markdown headings, builds a collapsible tree,
// highlights the active section on scroll, and positions responsively.
// buildToc() is re-runnable so AJAX navigation can rebuild the TOC.
*/

(function () {
    const toc = document.getElementById("toc");
    if (!toc) return;
    const mobileQuery = window.matchMedia("(max-width: 47.99em)");

    let programmaticScroll = typeof window.wikiIsProgrammaticScrollActive === "function"
        ? window.wikiIsProgrammaticScrollActive()
        : false;

    document.addEventListener("wiki:programmatic-scroll", function (event) {
        programmaticScroll = Boolean(event.detail?.active);
    });

    let currentObserver = null;
    let collapseToggle = null;

    function escapeHtml(str) {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function buildTree(headings) {
        const root = { level: 1, children: [] };
        const stack = [root];

        for (const el of headings) {
            const level = parseInt(el.tagName.charAt(1), 10);
            const node = {
                level,
                id: el.id || "",
                text: el.textContent.trim(),
                children: [],
            };

            while (stack.length > 0 && stack[stack.length - 1].level >= level) {
                stack.pop();
            }

            stack[stack.length - 1].children.push(node);
            stack.push(node);
        }

        return root.children;
    }

    function buildTreeInner(nodes, prefix = "toc-tree") {
        let html = "";
        for (const [index, node] of nodes.entries()) {
            const id = `${prefix}-${index}`;
            const hasChildren = node.children.length > 0;
            html += `<li${hasChildren ? ' class="collapsed"' : ""}>`;
            html += `<a href="#${encodeURIComponent(node.id)}">${escapeHtml(node.text)}</a>`;
            if (hasChildren) {
                html += `<button type="button" class="toc-toggle" aria-label="${escapeHtml(node.text)}的子目录" aria-expanded="false" aria-controls="${id}"></button>`;
                html += `<ul id="${id}">${buildTreeInner(node.children, id)}</ul>`;
            }
            html += "</li>";
        }
        return html;
    }

    function setBranch(toggle, expanded) {
        toggle.closest("li").classList.toggle("collapsed", !expanded);
        toggle.setAttribute("aria-expanded", String(expanded));
    }

    function setTocCollapsed(collapsed) {
        if (!collapseToggle) return;
        toc.collapsed = Boolean(collapsed);
        toc.classList.toggle("toc-collapsed", mobileQuery.matches && toc.collapsed);
        collapseToggle.setAttribute(
            "aria-expanded",
            String(!mobileQuery.matches || !toc.collapsed),
        );
    }

    mobileQuery.addEventListener("change", function () {
        setTocCollapsed(mobileQuery.matches);
    });

    function buildToc() {
        if (currentObserver) {
            currentObserver.disconnect();
            currentObserver = null;
        }
        collapseToggle = null;
        toc.innerHTML = "";
        toc.hidden = false;
        document.body.classList.remove("has-toc", "toc-pending");

        if (window.location.pathname === "/" || window.location.pathname === "/index.html") {
            toc.hidden = true;
            return;
        }

        const headingElements = Array.from(document.querySelectorAll(
            "#wiki-content h2, #wiki-content h3, #wiki-content h4, #wiki-content h5, #wiki-content h6",
        )).filter((el) => el.id && el.textContent.trim());

        if (headingElements.length === 0) {
            toc.hidden = true;
            return;
        }

        document.body.classList.add("has-toc");

        const tree = buildTree(headingElements);
        const header = document.createElement("div");
        header.className = "toc-header";

        collapseToggle = document.createElement("button");
        collapseToggle.type = "button";
        collapseToggle.className = "toc-collapse-toggle";
        collapseToggle.textContent = "目录";
        header.appendChild(collapseToggle);

        const treeElement = document.createElement("ul");
        treeElement.id = "toc-tree";
        treeElement.innerHTML = buildTreeInner(tree);
        treeElement.addEventListener("click", function (event) {
            const toggle = event.target.closest(".toc-toggle");
            if (!toggle) return;
            setBranch(toggle, toggle.getAttribute("aria-expanded") !== "true");
            updateHighlight();
        });

        collapseToggle.setAttribute("aria-controls", treeElement.id);
        toc.appendChild(header);
        toc.appendChild(treeElement);
        collapseToggle.addEventListener("click", function (event) {
            event.stopPropagation();
            setTocCollapsed(!toc.collapsed);
        });
        setTocCollapsed(mobileQuery.matches);

        const linkMap = new Map();
        for (const a of toc.querySelectorAll("a")) {
            const id = a.getAttribute("href")?.replace(/^#/, "");
            if (id) linkMap.set(decodeURIComponent(id), a);
        }

        // Changing aria-expanded during scrolling can interrupt Orca Say All.
        // Mark the nearest visible section without changing the reader's choices.
        function visibleSection(link) {
            let parent = link?.parentElement.parentElement;
            while (parent && parent !== toc) {
                if (parent.matches("li.collapsed")) link = parent.querySelector(":scope > a");
                parent = parent.parentElement;
            }
            return link;
        }

        let currentActiveLink = null;
        function setActiveLink(activeLink) {
            if (currentActiveLink === activeLink) return;
            currentActiveLink?.removeAttribute("aria-current");
            activeLink?.setAttribute("aria-current", "location");
            currentActiveLink = activeLink;
        }

        function findActiveHeadingEl() {
            const threshold = window.innerHeight * 0.25 + 4;
            if (window.scrollY > 0 && window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1) {
                return headingElements.at(-1);
            }
            let active = null;
            for (const el of headingElements) {
                if (el.getBoundingClientRect().top <= threshold) active = el;
            }
            return active;
        }

        function updateHighlight() {
            const el = findActiveHeadingEl();
            setActiveLink(el ? visibleSection(linkMap.get(el.id)) : null);
        }

        let scrollRAF = null;
        function onScroll() {
            if (programmaticScroll) return;
            if (scrollRAF) return;
            scrollRAF = requestAnimationFrame(function () {
                scrollRAF = null;
                updateHighlight();
            });
        }

        function onScrollEnd(event) {
            if (!event.detail?.active) requestAnimationFrame(updateHighlight);
        }

        // Measure headings after layout, including when fonts or diagrams resize the article.
        const resizeObserver = window.ResizeObserver && new ResizeObserver(updateHighlight);
        currentObserver = {
            disconnect: function () {
                resizeObserver?.disconnect();
                if (scrollRAF) cancelAnimationFrame(scrollRAF);
                window.removeEventListener("scroll", onScroll);
                document.removeEventListener("wiki:programmatic-scroll", onScrollEnd);
            },
        };

        window.addEventListener("scroll", onScroll, { passive: true });
        document.addEventListener("wiki:programmatic-scroll", onScrollEnd);
        if (resizeObserver) resizeObserver.observe(document.getElementById("wiki-content"));
        else updateHighlight();
    }

    window.wikiRebuildToc = buildToc;
    buildToc();
})();
