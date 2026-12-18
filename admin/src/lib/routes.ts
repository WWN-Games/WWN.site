import type { ArticleKind } from "../../shared/types";

export type Route =
  | { view: "dashboard" }
  | { view: "home" }
  | { view: "articles"; kind: ArticleKind; section?: string | undefined }
  | { view: "article"; kind: ArticleKind; slug?: string | undefined; section?: string | undefined }
  | { view: "collections"; name: string }
  | { view: "item"; name: string; id?: string | undefined }
  | { view: "validation" }
  | { view: "git" };

export function articleListPath(kind: ArticleKind): string {
  return kind === "tutorials" ? "/tutorials" : "/articles";
}

export function articleNewPath(kind: ArticleKind, section?: string): string {
  if (kind === "tutorials") return "/tutorials/new";
  return `/articles/new?section=${section ?? ""}`;
}

export function articleEditPath(kind: ArticleKind, slug: string): string {
  return kind === "tutorials" ? `/tutorial/${slug}` : `/article/${slug}`;
}

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#\/?/, "");
  const [pathPart, queryPart = ""] = raw.split("?");
  const parts = (pathPart ?? "").split("/").filter(Boolean);
  const query = new URLSearchParams(queryPart);

  if (parts.length === 0) return { view: "dashboard" };
  if (parts[0] === "home") return { view: "home" };
  if (parts[0] === "tutorials") {
    if (parts[1] === "new") return { view: "article", kind: "tutorials" };
    return { view: "articles", kind: "tutorials" };
  }
  if (parts[0] === "tutorial") {
    const slug = parts.slice(1).join("/");
    return { view: "article", kind: "tutorials", slug: slug || undefined };
  }
  if (parts[0] === "articles") {
    if (parts[1] === "new") {
      return { view: "article", kind: "wiki", section: query.get("section") ?? undefined };
    }
    const slug = parts.slice(1).join("/");
    return { view: "articles", kind: "wiki", section: slug || undefined };
  }
  if (parts[0] === "article") {
    const slug = parts.slice(1).join("/");
    return { view: "article", kind: "wiki", slug: slug || undefined };
  }
  if (parts[0] === "collections") {
    const name = parts[1] ?? "units";
    const id = parts.slice(2).join("/");
    if (!id) return { view: "collections", name };
    if (id === "new") return { view: "item", name };
    return { view: "item", name, id };
  }
  if (parts[0] === "validation") return { view: "validation" };
  if (parts[0] === "git") return { view: "git" };
  return { view: "dashboard" };
}

export function routeKey(route: Route): string {
  switch (route.view) {
    case "dashboard":
      return "dashboard";
    case "home":
      return "home";
    case "articles":
      return `articles:${route.kind}:${route.section ?? ""}`;
    case "article":
      return `article:${route.kind}:${route.slug ?? `new:${route.section ?? ""}`}`;
    case "collections":
      return `collections:${route.name}`;
    case "item":
      return `item:${route.name}:${route.id ?? "new"}`;
    case "validation":
      return "validation";
    case "git":
      return "git";
  }
}
