# Architecture

Every feature is a Next.js [route group](node_modules/next/dist/docs/app/getting-started/project-structure.md#route-groups) inside `app/`. A route group, `(name)`, is left out of the URL, so one folder can hold a feature's pages **and** its `api/` route handlers, while `_private` folders next to them hold its logic, components and tests. Next.js never routes `_private` folders or files that are not `page`/`route`/`layout`.

A domain is a route group that contains other route groups. It groups sub-features and may hold a `_shared` folder for code those sub-features share. Domains can nest.

## Tree

```text
app/
  layout.tsx                     root layout, the only file allowed at app/ besides Next.js root files
  _shared/                       code used by more than one feature or domain
    http/responses.ts            jsonError, readJsonObject  (+ responses.test.ts)
    ui/PageShell.tsx             page frame and navigation
  (hello)/                       feature
    page.tsx                     /
    api/hello/route.ts           GET /api/hello  (+ route.test.ts)
  (meals)/                       feature
    meals/page.tsx               /meals
    api/meals/route.ts           GET /api/meals  (+ route.test.ts)
    _lib/meals.ts                in-memory meals  (+ meals.test.ts)
    _components/MealList.tsx
  (auth)/                        domain
    _shared/roles.ts             Role, isRole: shared by its sub-features  (+ roles.test.ts)
    (authentication)/            sub-feature
      login/page.tsx             /login
      api/auth/login/route.ts    POST /api/auth/login  (+ route.test.ts)
      _lib/credentials.ts        in-memory users, authenticate()  (+ credentials.test.ts)
      _components/LoginForm.tsx
    (authorization)/             sub-feature
      admin/page.tsx             /admin?role=admin|user
      api/auth/permissions/route.ts  GET /api/auth/permissions?role=  (+ route.test.ts)
      _lib/permissions.ts        can(), permissionsFor()  (+ permissions.test.ts)
```

## Finding everything for a feature

Open its group folder. `ls -R 'app/(auth)/(authentication)'` lists the page, the route handler, the logic, the components and every test for login, and nothing else. URL segments (`login/`, `api/auth/login/`) are plain folders; everything that is not routable is in a `_private` folder (`_lib`, `_components`, any `_name` you need). Tests sit next to the file they test as `*.test.ts(x)`.

## Adding things

- **New feature:** `app/(feature)/` with URL folders for its pages and `api/…` handlers, and `_lib/`, `_components/` for the rest.
- **New sub-feature of a domain:** `app/(domain)/(sub-feature)/`, same shape.
- **Turning a feature into a domain:** move its files into `app/(domain)/(sub-feature)/`. Once a group contains a group it is a domain and may only hold groups and `_shared/`.
- **Code two features need:** put it in the `_shared/` of their nearest common domain, or in `app/_shared/` when they share no domain.

## Rules (`node scripts/check-architecture.ts`)

Placement:

1. `app/` holds only Next.js root files (`layout`, `not-found`, `global-error`, `globals.css`, `favicon.ico`, metadata files such as `sitemap`, `robots`, `manifest`, `icon`, `opengraph-image`), `_shared/` and `(groups)`.
2. A domain holds only `(groups)` and `_shared/`.
3. In a feature, outside `_private` folders, only Next.js routing files (`page`, `route`, `layout`, `loading`, `error`, …), metadata image files (`icon`, `opengraph-image`, …) and their `.test` files are allowed. A feature may not contain further route groups.
4. Application source outside `app/` is not allowed; only `scripts/`, root `*.config.*` files and the Next.js root files `proxy.ts`, `instrumentation.ts` and `instrumentation-client.ts`.

Imports, checked for every relative `import`, `export … from` and `import()` under `app/`:

| From                   | May import                                                      |
| ---------------------- | --------------------------------------------------------------- |
| a feature              | itself, the `_shared/` of each domain it sits in, `app/_shared` |
| a domain's `_shared/`  | its own and outer domains' `_shared/`, `app/_shared`            |
| `app/_shared`, `app/*` | `app/_shared` only                                              |

So no feature imports another feature, not even a sibling in the same domain, and shared code never imports features. When two features need the same code, it moves up to their lowest common `_shared/`. The check exits 1 and lists each violation, or prints a success line.

## Alternatives rejected

- **`features/<domain>/<feature>/` outside `app/`, with thin `app/` files re-exporting pages and handlers.** Every feature then lives in two trees, the `app/` stubs are boilerplate, and "where is the code for `/login`?" has two answers. Route groups give the same grouping with zero indirection.
- **Colocating by URL (`app/login/`, `app/api/auth/login/`, `app/admin/`).** A feature's page and its API land in different trees because `/api` is a separate URL prefix, so a feature is never in one folder.
- **Layer folders (`components/`, `lib/`, `services/`).** Splits each feature across every layer and makes ownership unclear; it is what feature folders replace.
- **A public `index.ts` per feature that others may import.** Allows coupling between features and needs a barrel per feature. Promoting shared code to a common `_shared/` keeps features independent and makes the dependency visible in the tree. If cross-feature calls become necessary, this is the rule to relax, deliberately.
- **A `@/` path alias.** It would shorten imports, but relative paths need no extra config for Next, TypeScript and the test runner, and the checker resolves them exactly.
