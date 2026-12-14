# ADR 0005. Autenticación y autorización de OCT

**Propuesta temporal · diciembre de 2026.** P32 elimina este ADR junto con el plan de migración.

Better Auth será el único responsable del alta, las contraseñas y las sesiones web. Cada propietario conservará su nombre, contraseña, diario y claves de API. Podrá conectar Claude y ChatGPT por separado, limitar sus permisos y desconectar uno sin afectar al otro.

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

Un solo `AuthModule` en `apps/api/src/auth` compone autenticación web, acceso por clave y autorización delegada. La sustitución del manual es una migración de datos y de código. La aplicación final tiene una sola implementación web. `OCT_MCP_OAUTH=off|read|append` controla por separado las capacidades de los conectores y comienza en `off`.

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

- `auth/web` aplica la reserva de intentos y coordina las operaciones de cuenta. `WebProvider` encapsula el ciclo completo de credenciales. Better Auth es el único escritor de identidad al finalizar. `UsersService` conserva consultas de perfil y setup. La aplicación conserva los ids de dominio y los límites de acceso.
- `auth/api-keys` contiene `ApiKeysService` e implementa `ApiKeyAccess`. Una clave directa y un JWT emitido al canjearla identifican a un `ApiKeyActor`. `ApiKeysModule` conserva la ruta de Settings e importa `AuthModule`. Desaparecen ambos `forwardRef`. MCP deja de importar Settings para autenticar una clave.
- `auth/oauth` contiene el emisor, el consentimiento, las conexiones y la introspección. `OAuthAccess` resuelve un token de acceso como `OAuthActor` y permite al propietario desconectar la autorización por `grantId`. `auth/policy` decide sobre actores ya verificados. Los adaptadores HTTP extraen credenciales y devuelven errores del protocolo. Solo `auth` conoce los SDK de identidad. Los servicios de comida, agua y peso mantienen las consultas por dueño.
- El módulo exporta el guard, decoradores, operaciones de cuenta y resolución por superficie. `McpService` conserva descripciones, validación de argumentos y ejecución. La política recibe requisitos tipados, sin importar el registro de herramientas. Los controladores de negocio no consultan flags.

### Contrato que debe quedar en código

Firmas de diseño. `RegisterInput`, `LoginInput`, `ChangePasswordInput`, `LoginResponse`, `ApiTokenResponse` y `ApiScope` vienen de shared. Los tipos con marca se crean al validar datos en el borde. Solo la implementación conoce cómo emitir o leer su credencial.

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
  signUp(input: RegisterInput): Promise<WebSession>
  signIn(input: LoginInput): Promise<WebSession | null>
  resolve(credential: string): Promise<WebSession | null>
  changePassword(session: WebSession, input: ChangePasswordInput): Promise<void>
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
| Sesión web vigente                                          | Sí                    | Sí                          | 401                                | 401                           |
| JWT de API                                                  | Scope requerido o 403 | 403                         | Todos los scopes de la herramienta | 401                           |
| Clave directa                                               | 401                   | 401                         | Sí, registra uso                   | 401                           |
| Access token OAuth de OCT                                   | 401                   | 401                         | 401                                | Solo herramientas consentidas |
| Código, refresh, aserción del cliente o credencial inválida | 401                   | 401                         | 401                                | 401 y desafío                 |

Exigir una sola cabecera Bearer bien formada. En REST el prefijo `oct_web_` dirige al adaptador web. Para un JWT comprobar una sola vez firma, HS256, emisor, audiencia, expiración y `sub` canónico positivo y seguro. Un `scope` presente debe ser una cadena no vacía de permisos conocidos. Ningún error de formato o verificación permite probar otra vía. La ausencia de `scope` solo se admite en el lector web transitorio descrito abajo. El prefijo por sí solo jamás concede acceso. Mantener un verificador en `auth`, compartido por REST y `ApiKeyAccess.resolveJwt`.

### Identidad y credenciales después del corte

1. **Mismo dueño.** Configurar el [adaptador de base de datos](https://better-auth.com/docs/concepts/database) Drizzle con `transaction: true` y `advanced.database.generateId: 'serial'`. Su modelo `user` escribe sobre `users`. Conservar `users.id` entero, nombre normalizado y todas las referencias de dominio. Convertir el id decimal del SDK una vez a `UserId` validado. Añadir los campos del SDK, `ba_account`, `ba_session` y `ba_verification`. Migrar cada id a una cuenta `providerId='credential'`, `accountId=String(id)`, `userId=id`, con unicidad por proveedor y cuenta y una credencial por dueño. Sesiones y cuentas referencian `users` por FK. Probar el esquema e índices contra la versión fijada.
2. **Una contraseña por persona.** Durante el [corte](../plans/auth/checks.md) copiar el PHC (la cadena con algoritmo, parámetros, sal y hash) a `ba_account.password` y eliminar `users.password_hash` en la misma transacción. Incluir cuentas inactivas. Better Auth administra el [alta y la contraseña](https://better-auth.com/docs/authentication/email-password). Configurar `emailAndPassword.password.hash/verify` con `@node-rs/argon2`, Argon2id v19, 19 456 KiB, dos pasadas, paralelismo 1 y salida de 32 bytes. El [ensayo Unicode](../plans/auth/lab.md) mostró que el scrypt predeterminado aceptaba otra escritura de la contraseña. Esta elección mantiene la comparación original sin implementar criptografía propia ni imponer un reset. OCT tendrá que actualizar y probar esa dependencia junto con el SDK.
3. **Registro.** Mantener `GET /v1/setup` y `POST /v1/register` con el esquema compartido, confirmación y contraseña de 8–128 caracteres. Configurar [username](https://better-auth.com/docs/plugins/username) de 1 a 32. Validar alfanuméricos al dar de alta y persistir en minúsculas. La aplicación carece de correo verificado. Usar un alias interno único `oct-<id>@oct.invalid` para cada importado y `owner@oct.invalid` para el primer registro público. Marcarlo sin verificar. Prohibir correo saliente, login por correo, recuperación por email y exposición del alias. No montar handlers web genéricos del SDK.
4. **Una sola alta pública.** Reservar antes del primer `await`, comprobar base vacía y ejecutar `signUpEmail` internamente con inicio de sesión automático. Liberar en `finally`. Añadir un trigger que impida insertar el alias público si ya hay cualquier usuario. Conservar la ruta de siembra privada para fixtures con alias únicos. Devolver 201 con la sesión o 409 si hay cuenta o reserva. Si falla la creación de la cuenta, revertir el usuario. Si se perdió la respuesta tras confirmar, setup indica login y el propietario puede entrar sin repetir el alta.
5. **Login y bloqueo.** `signInUsername` valida la contraseña. Dejar pasar al buscador los nombres que permite `loginSchema`, incluidos los que nunca podrían registrarse. El SDK aplica un hash señuelo si no existen. Usar la misma reserva síncrona de OCT por IP y nombre para login y consentimiento. Los [límites del SDK](https://better-auth.com/docs/concepts/rate-limit) no cubren estas llamadas internas. Preservar 401 uniforme, cinco plazas, 429 en saturación, 423 al quinto fallo y 15 minutos de bloqueo. Liberar siempre la plaza, sin sumar fallos de infraestructura. Una sola instancia API hasta tener coordinación compartida y su modelo formal.
6. **Sesión.** Usar `returnHeaders` y [bearer](https://better-auth.com/docs/plugins/bearer) con `requireSignature: true`. Prefijar `set-auth-token` con `oct_web_`. Quitar el prefijo solo en el adaptador, usar `getSession` y rechazar el token crudo. Caducidad fija de 30 días, sin renovación deslizante ni caché de cookie. `signOut` termina la sesión. `POST /v1/logout` repetido devuelve 204.
7. **Cambio de contraseña.** Validar el DTO compartido. Ordenar los cambios por dueño desde antes de verificar la contraseña actual, liberar la cola en `finally` y llamar a [`changePassword`](https://better-auth.com/docs/concepts/users-accounts) con `revokeOtherSessions: false`. Traducir `INVALID_PASSWORD` a 403. Preservar sesiones, claves y conexiones. Dos cambios simultáneos con la misma contraseña previa solo pueden tener un ganador.

### Quién controla la cookie

Next escribe y borra `access_token` (HttpOnly, Secure, Strict, ruta `/`, máximo 30 días). Transporta el valor opaco, sin interpretar JWT ni propagar cookies internas del SDK. El proxy sustituye su lectura de setup por un solo `GET /v1/session` sin caché por navegación. Nest responde `setup | anonymous | authenticated`. Solo una credencial web válida produce el último estado. Ante indisponibilidad mostrar reintento y evitar bucles. El guard de API vuelve a verificar cada acceso. Al salir, Next elimina la cookie aun si falla la API y avisa si no pudo confirmar el cierre remoto.

### Un solo cambio de proveedor

La versión puente elige el adaptador según el esquema confirmado en la base. Antes del corte solo escribe el manual. Desde el commit de la migración solo Better Auth puede dar de alta, autenticar contraseñas y emitir sesiones. Retirar la implementación manual tras verificar la conversión. Los JWT web ya emitidos tienen un **lector temporal** separado que nunca firma y se elimina al vencer la última sesión posible. Mantener la fecha del corte en SQLite para que ningún reinicio amplíe esa ventana.

Durante la ventana, aceptar solo JWT web verificados, sin `scope`, de dueño existente, con `iat`, `exp` enteros, `iat ≤ corte`, `iat < exp ≤ iat + 30 días` y reloj anterior a `exp` y a `corte + 30 días`. Logout conserva su efecto local original. Para cambiar contraseña desde esa sesión verificar el nombre del dueño mediante el login limitado de Better Auth, exigir el mismo id y hacer el cambio con la sesión temporal dentro de la cola del dueño. Traducir contraseña incorrecta a 403 y cerrar en `finally`. Conservar el JWT web hasta su vencimiento original. Al retirar el lector, todo JWT sin `scope` se rechaza. Los JWT de API conservan su vida propia de 600 s.

Para reemplazar Better Auth en el futuro se implementa `WebProvider`, se prueba su contrato y se diseña la migración de datos de ese momento. El registro en Nest queda fijo. El emisor OAuth usa otra instancia, tablas y secretos, dentro del mismo proceso y archivo SQLite. Un nuevo cliente exige su perfil y pruebas de consentimiento. La política y el acceso por clave siguen siendo responsabilidad de OCT. El [plugin de claves](https://better-auth.com/docs/plugins/api-key) ensayado cambia lo que puede recuperar el dueño en Settings y cómo expiran las claves.
