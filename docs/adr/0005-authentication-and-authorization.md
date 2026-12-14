# ADR 0005. Autenticación y autorización de OCT

**Propuesta temporal · diciembre de 2026.** P28 elimina este ADR junto con el plan de migración.

El propietario podrá cambiar entre el acceso manual y Better Auth sin mover sus datos ni volver a emitir las claves de sus integraciones. Podrá conectar Claude y ChatGPT por separado, limitar lo que pueden hacer y desconectar uno sin afectar al otro.

[Plan de entrega](../plans/auth/README.md) · [Contrato OAuth](../plans/auth/oauth.md) · [Pruebas y operación](../plans/auth/checks.md) · [Prototipos](../plans/auth/lab.md)

## Qué hay que conservar

Base estudiada [40d1aafc](https://github.com/diegoagd10/open-calorie-tracker/tree/40d1aafc374dc5972945983b51b312645a1a82a1). Estos son los puntos de entrada actuales.

| Entrada                                                            | Identidad y decisión de acceso                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Registro y login](../../apps/api/src/auth/auth.service.ts)        | `UsersService.register` normaliza el nombre y hace la única alta pública con `INSERT … WHERE NOT EXISTS`. Argon2id. Login reserva un intento por IP y nombre normalizado antes del primer `await`, incluye hash señuelo, 401 uniforme, 429 si hay cinco en curso, 423 al quinto fallo durante 15 minutos. Estado por proceso.               |
| [Web](../../apps/web/src/lib/session.ts)                           | Next convierte `accessToken` en cookie `access_token`, deriva su duración del JWT y lo verifica localmente. [El proxy](../../apps/web/src/proxy.ts) pregunta por setup. Logout borra la cookie. El cambio de contraseña comprueba la actual y conserva las sesiones.                                                                        |
| [Claves](../../apps/api/src/settings/api-keys/api-keys.service.ts) | Settings crea, lista con valor recuperable y elimina por dueño. Prefijo `oct_live_`, hash para buscar, AES-256-GCM para recuperar, caducidad y `lastUsedAt` en `registerUse`. `POST /v1/token` acepta la clave en JSON y entrega un JWT con los diez [permisos actuales](../../packages/shared/src/api-keys.ts) durante 600 s, sin refresh. |
| [REST](../../apps/api/src/auth/access-token.guard.ts)              | Ambos JWT usan HS256, secreto, emisor y audiencia compartidos. El web dura 30 días y omite `scope`. El de integración requiere `RequiresScope` del método o, en su defecto, de la clase. Sin declaración se deniega a la integración. Los servicios filtran por dueño en SQL.                                                               |
| [MCP](../../apps/api/src/mcp/mcp.controller.ts)                    | `POST /v1/mcp` Streamable HTTP sin estado. Admite clave directa con todos los permisos o JWT con scopes. Otros métodos devuelven 405. [Las 14 herramientas](../../apps/api/src/mcp/mcp.service.ts) comprueban **todos** sus permisos tanto al listar como al ejecutar.                                                                      |

Eliminar o vencer una clave impide el uso directo y nuevos canjes. Un JWT de API emitido sigue vigente hasta su expiración. La migración conserva esa ventana y la respuesta `{ accessToken, tokenType, expiresIn, scopes }`. Un cambio en esa garantía merece su propia decisión.

## Decisión

Un solo `AuthModule` en `apps/api/src/auth` compone tres responsabilidades independientes al arrancar. El proveedor web se elige una vez mediante `OCT_WEB_AUTH=manual|better-auth`. Los JWT y las claves de API siguen activos en ambos modos. `OCT_MCP_OAUTH=off|read|append` habilita por separado un emisor estable para los dos clientes. Los valores iniciales son `manual` y `off`. Cambiar de proveedor web desactiva el anterior, incluso si el nuevo falla.

```mermaid
flowchart LR
  N[Next] --> W[Sesión y login]
  A[REST] --> G[Guard]
  G --> W
  G --> J[JWT de API]
  K[Clave] --> J
  M["/v1/mcp"] --> J
  M --> K
  C[Claude y ChatGPT] --> O[OAuth y PKCE]
  O --> W
  C --> R["/mcp"]
  R --> I[Introspección y conexión]
  I --> O
  W --> U[(users)]
  G --> P[Política de OCT]
  M --> P
  R --> P
  P --> D[Servicios con userId]
```

- `auth/web` mantiene el límite de intentos y los casos de uso comunes. Un proveedor implementa las operaciones de sesión. `UsersService` conserva las cuentas y escribe el único hash. `users` y `auth` importan las funciones Argon2id puras sin una dependencia Nest inversa.
- `auth/api-keys` contiene `ApiKeysService` e implementa `ApiKeyAccess`. Una clave directa y un JWT emitido al canjearla identifican a un `ApiKeyActor`. `ApiKeysModule` conserva la ruta de Settings e importa `AuthModule`. Desaparecen ambos `forwardRef`. MCP deja de importar Settings para autenticar una clave.
- `auth/oauth` contiene el emisor, el consentimiento, las conexiones y la introspección. `OAuthAccess` resuelve un token de acceso como `OAuthActor` y permite al propietario desconectar la autorización por `grantId`. `auth/policy` decide sobre actores ya verificados. Los adaptadores HTTP extraen credenciales y devuelven errores del protocolo. Solo `auth` conoce los SDK de identidad. Los servicios de comida, agua y peso mantienen las consultas por dueño.
- El módulo exporta el guard, decoradores, operaciones de cuenta y resolución por superficie. `McpService` conserva descripciones, validación de argumentos y ejecución. La política recibe requisitos tipados, sin importar el registro de herramientas. Los controladores de negocio no consultan flags.

### Contrato que debe quedar en código

Firmas de diseño. `LoginInput`, `LoginResponse`, `ApiTokenResponse` y `ApiScope` vienen de shared. Los tipos con marca se crean al validar datos en el borde. Solo la implementación conoce cómo emitir o leer su credencial.

```ts
type UserId = number & { readonly __brand: 'UserId' }
type WebActor = { kind: 'web'; userId: UserId }
type WebSession = { actor: WebActor; credential: string }
type ApiKeyActor = { kind: 'api-key'; userId: UserId; scopes: readonly ApiScope[] }
type Permission = 'meals:read' | 'meals:append'
type OAuthActor = {
  kind: 'oauth'
  userId: UserId
  clientId: string
  grantId: string
  permissions: readonly Permission[]
}
type RestActor = WebActor | ApiKeyActor
type ToolActor = ApiKeyActor | OAuthActor

interface WebProvider {
  signIn(input: LoginInput): Promise<WebSession | null>
  resolve(credential: string): Promise<WebSession | null>
  verifyCurrent(session: WebSession, password: string): Promise<boolean>
  end(session: WebSession): Promise<void>
}

interface ApiKeyAccess {
  exchange(apiKey: string): Promise<ApiTokenResponse>
  resolveJwt(credential: string): Promise<ApiKeyActor | null>
  resolveKey(apiKey: string): Promise<ApiKeyActor | null>
}

interface OAuthAccess {
  resolve(accessToken: string): Promise<OAuthActor | null>
  disconnect(owner: WebActor, grantId: string): Promise<void>
}

interface AccessPolicy {
  allowsRoute(actor: RestActor, required: ApiScope | undefined): boolean
  allowsTool(actor: ToolActor, name: string, required: readonly ApiScope[]): boolean
}
```

`WebSession` es privada. Serializar solo `{ accessToken: session.credential }` como `LoginResponse`. `null` significa credencial inválida. Un fallo de base de datos o del SDK conserva su categoría operativa y jamás selecciona otro proveedor. Los errores previstos se traducen en el borde de Nest. Las rutas de negocio conservan `@UserId()`. Las de contraseña y conexiones piden la sesión verificada completa.

| Credencial                                                  | REST de negocio       | Cuenta, claves y conexiones | `/v1/mcp`                          | `/mcp` nuevo                  |
| ----------------------------------------------------------- | --------------------- | --------------------------- | ---------------------------------- | ----------------------------- |
| Sesión del proveedor activo                                 | Sí                    | Sí                          | 401                                | 401                           |
| JWT de API                                                  | Scope requerido o 403 | 403                         | Todos los scopes de la herramienta | 401                           |
| Clave directa                                               | 401                   | 401                         | Sí, registra uso                   | 401                           |
| Access token OAuth de OCT                                   | 401                   | 401                         | 401                                | Solo herramientas consentidas |
| Código, refresh, aserción del cliente o credencial inválida | 401                   | 401                         | 401                                | 401 y desafío                 |

Una sola cabecera Bearer bien formada. En REST, un prefijo reservado `oct_web_` identifica la sesión opaca. Para JWT heredados verificar una vez firma, HS256, emisor, audiencia, expiración y `sub` entero positivo seguro en representación decimal canónica. Solo la **ausencia** de `scope` permite evaluar una sesión manual. Un `scope` presente debe ser una cadena no vacía de permisos conocidos. Cualquier otro valor falla. Mantener un único verificador dentro de `auth`. El adaptador REST llama a ese verificador y reparte el resultado tipado entre la política de integración y el adaptador manual. `resolve` y `resolveJwt` reutilizan ese verificador en las superficies que reciben solo una clase de token. Nunca decidir privilegios por el prefijo o decodificando sin verificar.

### El mismo propietario con ambos proveedores

1. Preservar `GET /v1/setup`, registro, login y cambio de contraseña. Tras registrar, iniciar sesión con el proveedor seleccionado. Si falla después del alta, la cuenta ya existe y se puede entrar por login. No reintentar el alta. Hacer que el login ordinario y el de consentimiento compartan reserva síncrona, liberación en `finally` y tiempos de bloqueo. Cada intento hace una comprobación costosa incluso para un usuario desconocido. Probar la rama de hash señuelo del SDK. Un error operativo libera la reserva sin contarlo como contraseña incorrecta. Las llamadas internas necesitan este control propio según la [documentación de límites de Better Auth](https://better-auth.com/docs/concepts/rate-limit).
2. El manual conserva JWT. Better Auth usa [username](https://better-auth.com/docs/plugins/username) con normalización OCT, 1–32 alfanuméricos, hash y verificación Argon2id de OCT. Vistas SQLite de lectura `ba_user` y `ba_account` proyectan `users.id` como texto decimal, nombre normalizado, correo técnico `oct-<id>@oct.invalid` y cuenta `credential` sobre `password_hash`. Sin correo saliente, registro del SDK ni rutas públicas de Better Auth web. Las FK de sesiones apuntan a `users`. Tablas propias `ba_session` y `ba_verification`. Declarar esquema, índices y migración Drizzle explícitos. Probar nombres históricos antes del cambio.
3. Usar `signInUsername` con `returnHeaders` y [bearer](https://better-auth.com/docs/plugins/bearer) con `requireSignature: true`. Prefijar `set-auth-token`, quitar el prefijo al resolver, consultar `getSession` y comprobar dueño y generación. Rechazar el token crudo. Duración fija de 30 días, sin refresco deslizante ni caché de cookie. `verifyPassword` con esa sesión traduce `INVALID_PASSWORD` a la misma respuesta 403 del manual. Después de comprobar, actualizar el PHC en OCT con condición sobre id y hash leído antes de verificar. Si ya cambió, exigir repetir la operación. Conservar sesiones y conexiones como hoy.
4. Next sustituye la consulta de setup del proxy por un único `GET /v1/session` sin caché que devuelve `setup | anonymous | authenticated` y acepta solo sesión web para el tercer estado. Si la API falla, mostrar indisponibilidad recuperable sin redirecciones cíclicas. El guard de API sigue siendo obligatorio. Cookie `access_token` HttpOnly, Secure, Strict, ruta `/` y máximo 30 días, sin interpretar el token. `POST /v1/logout` idempotente termina la sesión Better Auth. El manual conserva el cierre local y la validez residual del JWT. Next borra la cookie incluso si falla la API, informa si el cierre remoto quedó sin confirmar y deja de necesitar el secreto JWT.
5. Un registro persistente `web_auth_state(mode, epoch)` inicia en `manual,0`. El arranque validado cambia modo e incrementa el contador en una escritura condicional antes de servir. Guardar época en JWT web y sesión BA. Aceptar JWT web sin época solo en manual 0. Cambiar o volver exige login. Reiniciar sin cambiar conserva sesiones. Excluir JWT de API y concesiones OAuth del contador. El [procedimiento de recuperación](../plans/auth/checks.md) impide que una versión antigua ignore la época.

### Cómo se amplía

Registrar otra implementación de `WebProvider` en la fábrica de Nest, validar configuración y ejecutar la misma batería con el proveedor nuevo. Un método web sin contraseña requeriría rediseñar la reautenticación. Las integraciones que usan claves de API o sus JWT comparten `ApiKeyAccess`. Un nuevo cliente OAuth exige su perfil exacto y pruebas de consentimiento. Ninguno de estos cambios amplía automáticamente los permisos de otra vía.

La alternativa de un único plugin que emitiera todo obligaría a sustituir también los JWT de API al cambiar el login. Un emisor externo con su propia base y cuentas añadiría sincronización y dos recuperaciones. Elegimos el mismo proceso y SQLite, con instancias, tablas y secretos distintos. El coste es una consulta de autorización por petición OAuth y una disciplina de restauración común. La reserva de login sigue limitada a una instancia. Bloquear el despliegue de una segunda réplica hasta tener reserva compartida y su prueba formal.
