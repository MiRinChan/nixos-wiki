export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/" && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.slice(0, -1);
      return Response.redirect(url.toString(), 301);
    }

    // Let the CDN handle cache validation and preserve the origin's cache policy.
    // Follow GitHub Pages' directory redirects internally to keep public URLs slashless.
    return fetch(request, { redirect: "follow" });
  },
};
