export const rules = {
  'app-root':
    'app/ holds only Next.js root files (layout, not-found, global-error, globals.css, favicon.ico, sitemap, robots, manifest, icon, opengraph-image), _shared/ and (feature) route groups. Move the file into its feature, for example app/(meals)/.',
  'domain-contents':
    'A domain is a route group that contains route groups, for example app/(auth)/(login)/ and app/(auth)/(permissions)/. It holds only those (feature) groups and _shared/. Move the file into one of its features, or into its _shared/ when several of its features use it.',
  'domain-size':
    'A domain groups two or more features. With only one, drop the outer group and keep a single app/(feature)/.',
  'feature-contents':
    "Outside _private folders a feature holds only URL folders, Next.js routing files (route.ts, and .tsx files for page, layout, template, loading, error, not-found, default, forbidden, unauthorized) and metadata images. Put components in the feature's _components/ and logic in its _lib/.",
  'code-folders':
    "Code that is not a Next.js routing or metadata file lives in a _components/ or a _lib/ folder placed right inside its owner: app/_shared/, a domain's _shared/ such as app/(auth)/_shared/, or a feature group such as app/(settings)/. For example app/(settings)/_components/log-out-button.tsx, not app/(settings)/settings/_lib/log-out-button.tsx nor a loose app/_shared/alert.tsx. Where the folder sits says who uses the code; its name says what the code is.",
  'components-contents':
    '_components/ holds only React components, in .tsx files. Move hooks, helpers, constants and server code to the _lib/ beside it.',
  'lib-contents':
    '_lib/ holds only logic, in .ts files without JSX. Move a file that renders JSX to the _components/ beside it.',
  'typescript-only':
    'app/, e2e/ and exploration/ hold only .ts and .tsx files, app/globals.css and metadata images. The type, model and data checks do not read JavaScript, and a configuration file inside these folders could switch off the linter.',
  'ignored-files':
    'A committed file may not be in .gitignore. The linter and the formatter skip ignored files, so nobody would check it. A committed node_modules/ would also replace the tools that run the checks.',
  'feature-nesting':
    'A feature may not contain route groups. To split it, turn it into a domain: app/(domain)/(feature-a)/ and app/(domain)/(feature-b)/.',
  'code-outside-app':
    'Application code lives under app/. Outside it only e2e/, exploration/, scripts/, root *.config.* files, next-env.d.ts, proxy.ts and instrumentation*.ts are allowed.',
  'feature-imports':
    'A feature imports only its own files, the _shared/ of each domain it sits in and app/_shared/. Never another feature, not even a sibling in the same domain. Move code that two features need to their nearest common _shared/.',
  'shared-imports':
    'A _shared/ folder imports only itself, outer _shared/ folders and app/_shared/, never a feature. app/_shared/ and app/ root files import only app/_shared/, except that app/layout.tsx, and only that file, imports app/globals.css.',
  'mcp-imports':
    "Only app/(mcp)/mcp/route.ts imports another feature's tools, and only from its _lib/mcp/<name>-tools.ts files. The route may import nothing else from a feature.",
  'mcp-tools-place':
    'A feature declares its MCP tools in its own _lib/mcp/<name>-tools.ts, for example app/(daily-log)/_lib/mcp/water-tools.ts. registerTool appears nowhere else, and only app/(mcp)/mcp/route.ts creates the McpServer.',
  'mcp-registration':
    'Every _lib/mcp/<name>-tools.ts is imported by app/(mcp)/mcp/route.ts and its register function is listed in MODULES there. Otherwise its tools never reach the connected apps.',
  'relative-imports':
    'Import app code with relative paths. Path aliases such as @/ or ~/ would hide the import from this check.',
  'no-unit-tests':
    'This repo has no unit tests. What a person or a caller sees is an end-to-end Playwright spec in e2e/ that drives the production build through the browser or HTTP. The owner writes e2e/; make the code pass it instead of adding tests elsewhere. A promise that must hold in every order of network failures is a scenario in exploration/<feature>.scenarios.ts.',
  'e2e-black-box':
    'An e2e spec tests the app from outside, through pages and HTTP. It imports only @playwright/test, Node built-ins and other files in e2e/, never code from app/ or scripts/. Only E2E model files may also import Zod.',
} as const
